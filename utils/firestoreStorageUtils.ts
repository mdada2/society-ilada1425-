import {
  Member,
  PaddyFarmerProfile,
  PaddySatbaraEntry,
  PaddyTokenRecord
} from '../types';
import { computeSatbaraTotals } from './paddySatbara';

export const FIRESTORE_DOC_LIMIT_BYTES = 1048576; // 1 MB
export const SAFE_CHUNK_BUDGET_BYTES = 380000; // ~371 KB per shard (leaves >63% headroom under 1 MB limit)
export const INLINE_DOC_THRESHOLD_BYTES = 420000; // Split single doc into shards above ~410 KB

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export const sanitizeFirestoreKeyPart = (code?: string): string =>
  (code || 'DEFAULT').trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'DEFAULT';

export const getUtf8ByteLength = (data: unknown): number => {
  try {
    const str = typeof data === 'string' ? data : JSON.stringify(data);
    if (!str) return 0;
    if (utf8Encoder) return utf8Encoder.encode(str).length;
    if (typeof Blob !== 'undefined') return new Blob([str]).size;
    return str.length * 3;
  } catch {
    return 0;
  }
};

/**
 * Splits an array of objects into chunks whose serialized UTF-8 byte size stays under maxChunkBytes.
 * Uses UTF-8 byte counting (Marathi Devanagari uses 3 bytes/char) so chunks never cross Firestore's 1 MB cap.
 */
export const chunkArrayByByteBudget = <T>(
  items: T[],
  maxChunkBytes: number = SAFE_CHUNK_BUDGET_BYTES,
  overheadBytes: number = 1024
): T[][] => {
  if (!Array.isArray(items) || items.length === 0) return [];
  const budget = Math.max(8192, maxChunkBytes - overheadBytes);
  const chunks: T[][] = [];
  let current: T[] = [];
  let currentBytes = 2; // "[]"

  for (const item of items) {
    const itemBytes = getUtf8ByteLength(item);
    const extraComma = current.length > 0 ? 1 : 0;
    if (current.length > 0 && currentBytes + extraComma + itemBytes > budget) {
      chunks.push(current);
      current = [item];
      currentBytes = 2 + itemBytes;
    } else {
      current.push(item);
      currentBytes += extraComma + itemBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
};

/**
 * Splits an arbitrary UTF-8 string (e.g., serialized JSON) into chunks strictly <= maxChunkBytes UTF-8 bytes,
 * preserving surrogate pairs safely.
 */
export const splitStringByUtf8Bytes = (
  raw: string,
  maxChunkBytes: number = SAFE_CHUNK_BUDGET_BYTES
): string[] => {
  if (!raw) return [''];
  const budget = Math.max(4096, maxChunkBytes);
  const chunks: string[] = [];
  let start = 0;

  while (start < raw.length) {
    // Fast char-count estimate; Devanagari chars are <= 3 UTF-8 bytes
    let end = Math.min(raw.length, start + Math.floor(budget / 3));
    if (end <= start) end = Math.min(raw.length, start + 1);

    // Grow conservatively while well below budget
    while (end < raw.length) {
      const nextEnd = Math.min(raw.length, end + 4096);
      const sliceBytes = getUtf8ByteLength(raw.slice(start, nextEnd));
      if (sliceBytes <= budget) {
        end = nextEnd;
      } else {
        break;
      }
    }

    // Refine exact boundary with binary search if we stopped early
    if (end < raw.length) {
      let lo = end;
      let hi = Math.min(raw.length, end + 4096);
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (getUtf8ByteLength(raw.slice(start, mid)) <= budget) {
          lo = mid;
        } else {
          hi = mid - 1;
        }
      }
      end = lo;
    }

    // Avoid splitting a UTF-16 surrogate pair
    if (end > start && end < raw.length) {
      const code = raw.charCodeAt(end - 1);
      if (code >= 0xd800 && code <= 0xdbff) {
        end -= 1;
      }
    }
    if (end <= start) end = Math.min(raw.length, start + 1);

    chunks.push(raw.slice(start, end));
    start = end;
  }

  return chunks;
};

const normStr = (v?: string): string => String(v || '').trim();

/** Resolves Indian Cooperative Financial Year key (Apr 1 - Mar 31) e.g. '2025_26' or '2026_27'. */
export const getFinancialYearKeyFromDate = (
  dateStr?: string,
  fallbackFyStart?: string
): string => {
  const parseYearMonth = (raw?: string): { year: number; month: number } | null => {
    const s = String(raw || '').trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      const y = Number(s.slice(0, 4));
      const m = Number(s.slice(5, 7));
      if (y > 1900 && m >= 1 && m <= 12) return { year: y, month: m };
    }
    const parts = s.split(/[-/.]/);
    if (parts.length === 3 && parts[2].length === 4) {
      const y = Number(parts[2]);
      const m = Number(parts[1]);
      if (y > 1900 && m >= 1 && m <= 12) return { year: y, month: m };
    }
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) {
      return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
    }
    return null;
  };

  const ym = parseYearMonth(dateStr) || parseYearMonth(fallbackFyStart) || {
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1
  };
  const startYear = ym.month >= 4 ? ym.year : ym.year - 1;
  const endShort = String(startYear + 1).slice(-2);
  return `${startYear}_${endShort}`;
};

export const formatFyKeyLabel = (fyKey: string): string => fyKey.replace('_', '-');

export const suggestNextFinancialYear = (
  currentStart?: string
): { start: string; end: string; label: string } => {
  const parsed = currentStart && /^\d{4}-\d{2}-\d{2}/.test(currentStart)
    ? Number(currentStart.slice(0, 4))
    : new Date().getFullYear();
  const nextStartYear = (Number.isFinite(parsed) && parsed > 1900 ? parsed : new Date().getFullYear()) + 1;
  return {
    start: `${nextStartYear}-04-01`,
    end: `${nextStartYear + 1}-03-31`,
    label: `${nextStartYear}-${String(nextStartYear + 1).slice(-2)}`
  };
};

const pruneEmptyFields = <T extends Record<string, any>>(obj: T): T => {
  const out: Record<string, any> = {};
  Object.keys(obj).forEach(k => {
    const val = obj[k];
    if (val === undefined || val === null || val === '') return;
    if (Array.isArray(val) && val.length === 0) return;
    out[k] = val;
  });
  return out as T;
};

const compactSatbaraList = (
  list: PaddySatbaraEntry[] | undefined,
  parentVillage?: string
): PaddySatbaraEntry[] | undefined => {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  return list.map(s => {
    const entry: Record<string, any> = {
      id: s.id,
      gutNo: s.gutNo,
      totalAreaHa: s.totalAreaHa,
      paddyAreaHa: s.paddyAreaHa
    };
    if (normStr(s.village) && normStr(s.village) !== normStr(parentVillage)) {
      entry.village = s.village;
    }
    if (normStr(s.khataNo)) entry.khataNo = s.khataNo;
    return entry as PaddySatbaraEntry;
  });
};

export const buildMemberMap = (members: Member[]): Map<string, Member> => {
  const map = new Map<string, Member>();
  members.forEach(m => {
    if (m.id) map.set(m.id, m);
  });
  return map;
};

const profileLookupKey = (season?: string, paddyFarmerId?: string): string =>
  `${sanitizeFirestoreKeyPart(season)}__${normStr(paddyFarmerId).toLowerCase()}`;

export const compactPaddyFarmerProfile = (
  p: PaddyFarmerProfile,
  memberById: Map<string, Member>
): PaddyFarmerProfile => {
  const m = p.memberId ? memberById.get(p.memberId) : undefined;
  const resolvedVillage = normStr(p.village) || normStr(m?.village);
  const satbaraList = compactSatbaraList(p.satbaraList, resolvedVillage);
  const hasSatbara = Boolean(satbaraList && satbaraList.length > 0);
  const standardCategory =
    p.isTribal === true ? 'आदिवासी (ST)' : p.isTribal === false ? 'गैर-आदिवासी' : undefined;

  const compact: Record<string, any> = {
    id: p.id,
    season: p.season,
    paddyFarmerId: p.paddyFarmerId,
    timestamp: p.timestamp
  };

  if (p.memberId) compact.memberId = p.memberId;
  if (normStr(p.memberNo) && normStr(p.memberNo) !== normStr(m?.memberNo)) compact.memberNo = p.memberNo;
  if (normStr(p.name) && normStr(p.name) !== normStr(m?.name)) compact.name = p.name;
  if (normStr(p.nameEn) && normStr(p.nameEn) !== normStr(m?.nameEn)) compact.nameEn = p.nameEn;
  if (normStr(p.village) && normStr(p.village) !== normStr(m?.village)) compact.village = p.village;
  if (normStr(p.villageEn) && normStr(p.villageEn) !== normStr(m?.villageEn)) compact.villageEn = p.villageEn;
  if (p.gender && p.gender !== m?.gender) compact.gender = p.gender;
  if (normStr(p.dob) && normStr(p.dob) !== normStr(m?.dob)) compact.dob = p.dob;
  if (normStr(p.mobile) && normStr(p.mobile) !== normStr(m?.mobile)) compact.mobile = p.mobile;
  if (normStr(p.aadhar) && normStr(p.aadhar) !== normStr(m?.aadhar)) compact.aadhar = p.aadhar;
  if (normStr(p.bankAccountNo) && normStr(p.bankAccountNo) !== normStr(m?.bankAccountNo)) {
    compact.bankAccountNo = p.bankAccountNo;
  }
  if (normStr(p.ifscCode) && normStr(p.ifscCode) !== normStr(m?.ifscCode)) compact.ifscCode = p.ifscCode;
  if (normStr(p.govtFarmerId) && normStr(p.govtFarmerId) !== normStr(m?.farmerId)) {
    compact.govtFarmerId = p.govtFarmerId;
  }

  const memberIsTribal = m?.category ? m.category === 'ST' : undefined;
  if (p.isTribal !== undefined && p.isTribal !== memberIsTribal) {
    compact.isTribal = p.isTribal;
  }
  if (normStr(p.farmerCategory) && p.farmerCategory !== standardCategory) {
    compact.farmerCategory = p.farmerCategory;
  }

  if (hasSatbara) {
    compact.satbaraList = satbaraList;
  } else {
    if (p.totalLandAreaHa) compact.totalLandAreaHa = p.totalLandAreaHa;
    if (p.totalPaddyAreaHa) compact.totalPaddyAreaHa = p.totalPaddyAreaHa;
    if (p.registeredAcres) compact.registeredAcres = p.registeredAcres;
  }

  return compact as PaddyFarmerProfile;
};

export const hydratePaddyFarmerProfile = (
  p: PaddyFarmerProfile,
  memberById: Map<string, Member>
): PaddyFarmerProfile => {
  const m = p.memberId ? memberById.get(p.memberId) : undefined;
  const name = normStr(p.name) || normStr(m?.name) || p.paddyFarmerId;
  const village = normStr(p.village) || normStr(m?.village) || 'इळदा';
  const isTribal =
    p.isTribal !== undefined ? p.isTribal : m?.category ? m.category === 'ST' : undefined;
  const farmerCategory =
    normStr(p.farmerCategory) ||
    (isTribal === true ? 'आदिवासी (ST)' : isTribal === false ? 'गैर-आदिवासी' : undefined);
  const satbaraList =
    Array.isArray(p.satbaraList) && p.satbaraList.length > 0
      ? p.satbaraList.map(s => ({ ...s, village: normStr(s.village) || village }))
      : undefined;
  const totals = satbaraList ? computeSatbaraTotals(satbaraList) : null;

  return pruneEmptyFields({
    ...p,
    memberNo: normStr(p.memberNo) || normStr(m?.memberNo) || undefined,
    name,
    nameEn: normStr(p.nameEn) || normStr(m?.nameEn) || undefined,
    village,
    villageEn: normStr(p.villageEn) || normStr(m?.villageEn) || undefined,
    gender: p.gender || m?.gender,
    dob: normStr(p.dob) || normStr(m?.dob) || undefined,
    mobile: normStr(p.mobile) || normStr(m?.mobile) || undefined,
    aadhar: normStr(p.aadhar) || normStr(m?.aadhar) || undefined,
    bankAccountNo: normStr(p.bankAccountNo) || normStr(m?.bankAccountNo) || undefined,
    ifscCode: normStr(p.ifscCode) || normStr(m?.ifscCode) || undefined,
    govtFarmerId: normStr(p.govtFarmerId) || normStr(m?.farmerId) || undefined,
    isTribal,
    farmerCategory,
    satbaraList,
    totalLandAreaHa: totals ? totals.totalLandAreaHa : p.totalLandAreaHa,
    totalPaddyAreaHa: totals ? totals.totalPaddyAreaHa : p.totalPaddyAreaHa,
    registeredAcres: totals ? totals.registeredAcres : p.registeredAcres
  }) as PaddyFarmerProfile;
};

export const hydratePaddyFarmerProfiles = (
  profiles: PaddyFarmerProfile[],
  members: Member[]
): PaddyFarmerProfile[] => {
  if (!Array.isArray(profiles) || profiles.length === 0) return [];
  const memberById = buildMemberMap(members);
  return profiles.map(p => hydratePaddyFarmerProfile(p, memberById));
};

export const compactPaddyTokenRecord = (
  t: PaddyTokenRecord,
  hydratedProfileByKey: Map<string, PaddyFarmerProfile>,
  memberById: Map<string, Member>
): PaddyTokenRecord => {
  const prof = hydratedProfileByKey.get(profileLookupKey(t.season, t.paddyFarmerId));
  const m = t.memberId ? memberById.get(t.memberId) : undefined;

  const refName = normStr(prof?.name) || normStr(m?.name);
  const refNameEn = normStr(prof?.nameEn) || normStr(m?.nameEn);
  const refVillage = normStr(prof?.village) || normStr(m?.village);
  const refMemberNo = normStr(prof?.memberNo) || normStr(m?.memberNo);
  const refGender = prof?.gender || m?.gender;
  const refDob = normStr(prof?.dob) || normStr(m?.dob);
  const refMobile = normStr(prof?.mobile) || normStr(m?.mobile);
  const refAadhar = normStr(prof?.aadhar) || normStr(m?.aadhar);
  const refBank = normStr(prof?.bankAccountNo) || normStr(m?.bankAccountNo);
  const refIfsc = normStr(prof?.ifscCode) || normStr(m?.ifscCode);
  const refGovt = normStr(prof?.govtFarmerId) || normStr(m?.farmerId);
  const refTribal =
    prof?.isTribal !== undefined ? prof.isTribal : m?.category ? m.category === 'ST' : undefined;
  const standardCategory =
    t.isTribal === true ? 'आदिवासी (ST)' : t.isTribal === false ? 'गैर-आदिवासी' : undefined;

  const compact: Record<string, any> = {
    id: t.id,
    season: t.season,
    paddyFarmerId: t.paddyFarmerId,
    tokenNumber: t.tokenNumber,
    purchaseDate: t.purchaseDate,
    bags: t.bags,
    weightQtl: t.weightQtl,
    ratePerQtl: t.ratePerQtl,
    grossAmount: t.grossAmount,
    paidAmount: t.paidAmount,
    paymentStatus: t.paymentStatus,
    timestamp: t.timestamp
  };

  if (t.memberId) compact.memberId = t.memberId;
  if (normStr(t.memberNo) && normStr(t.memberNo) !== refMemberNo) compact.memberNo = t.memberNo;
  if (normStr(t.farmerName) && normStr(t.farmerName) !== refName) compact.farmerName = t.farmerName;
  if (normStr(t.farmerNameEn) && normStr(t.farmerNameEn) !== refNameEn) compact.farmerNameEn = t.farmerNameEn;
  if (normStr(t.village) && normStr(t.village) !== refVillage) compact.village = t.village;
  if (t.gender && t.gender !== refGender) compact.gender = t.gender;
  if (normStr(t.dob) && normStr(t.dob) !== refDob) compact.dob = t.dob;
  if (normStr(t.mobile) && normStr(t.mobile) !== refMobile) compact.mobile = t.mobile;
  if (normStr(t.aadhar) && normStr(t.aadhar) !== refAadhar) compact.aadhar = t.aadhar;
  if (normStr(t.bankAccountNo) && normStr(t.bankAccountNo) !== refBank) compact.bankAccountNo = t.bankAccountNo;
  if (normStr(t.ifscCode) && normStr(t.ifscCode) !== refIfsc) compact.ifscCode = t.ifscCode;
  if (normStr(t.govtFarmerId) && normStr(t.govtFarmerId) !== refGovt) compact.govtFarmerId = t.govtFarmerId;
  if (t.isTribal !== undefined && t.isTribal !== refTribal) compact.isTribal = t.isTribal;
  if (normStr(t.farmerCategory) && t.farmerCategory !== standardCategory) compact.farmerCategory = t.farmerCategory;
  if (normStr(t.paddyVariety)) compact.paddyVariety = t.paddyVariety;
  if (normStr(t.paymentDate)) compact.paymentDate = t.paymentDate;
  if (normStr(t.utrOrRef)) compact.utrOrRef = t.utrOrRef;
  if (normStr(t.remarks)) compact.remarks = t.remarks;

  return compact as PaddyTokenRecord;
};

export const hydratePaddyTokens = (
  tokens: PaddyTokenRecord[],
  hydratedProfiles: PaddyFarmerProfile[],
  members: Member[]
): PaddyTokenRecord[] => {
  if (!Array.isArray(tokens) || tokens.length === 0) return [];
  const memberById = buildMemberMap(members);
  const profileMap = new Map<string, PaddyFarmerProfile>();
  hydratedProfiles.forEach(p => {
    profileMap.set(profileLookupKey(p.season, p.paddyFarmerId), p);
  });

  return tokens.map(t => {
    const prof = profileMap.get(profileLookupKey(t.season, t.paddyFarmerId));
    const m = t.memberId ? memberById.get(t.memberId) : undefined;
    const isTribal =
      t.isTribal !== undefined
        ? t.isTribal
        : prof?.isTribal !== undefined
        ? prof.isTribal
        : m?.category
        ? m.category === 'ST'
        : undefined;
    const farmerCategory =
      normStr(t.farmerCategory) ||
      normStr(prof?.farmerCategory) ||
      (isTribal === true ? 'आदिवासी (ST)' : isTribal === false ? 'गैर-आदिवासी' : undefined);

    return pruneEmptyFields({
      ...t,
      memberNo: normStr(t.memberNo) || normStr(prof?.memberNo) || normStr(m?.memberNo) || undefined,
      farmerName: normStr(t.farmerName) || normStr(prof?.name) || normStr(m?.name) || t.paddyFarmerId,
      farmerNameEn: normStr(t.farmerNameEn) || normStr(prof?.nameEn) || normStr(m?.nameEn) || undefined,
      village: normStr(t.village) || normStr(prof?.village) || normStr(m?.village) || 'इळदा',
      gender: t.gender || prof?.gender || m?.gender,
      dob: normStr(t.dob) || normStr(prof?.dob) || normStr(m?.dob) || undefined,
      mobile: normStr(t.mobile) || normStr(prof?.mobile) || normStr(m?.mobile) || undefined,
      aadhar: normStr(t.aadhar) || normStr(prof?.aadhar) || normStr(m?.aadhar) || undefined,
      bankAccountNo: normStr(t.bankAccountNo) || normStr(prof?.bankAccountNo) || normStr(m?.bankAccountNo) || undefined,
      ifscCode: normStr(t.ifscCode) || normStr(prof?.ifscCode) || normStr(m?.ifscCode) || undefined,
      govtFarmerId: normStr(t.govtFarmerId) || normStr(prof?.govtFarmerId) || normStr(m?.farmerId) || undefined,
      isTribal,
      farmerCategory
    }) as PaddyTokenRecord;
  });
};

export const compactPaddySeasonForStorage = (
  profiles: PaddyFarmerProfile[],
  tokens: PaddyTokenRecord[],
  members: Member[]
): {
  profiles: PaddyFarmerProfile[];
  tokens: PaddyTokenRecord[];
  rawBytes: number;
  compactBytes: number;
} => {
  const memberById = buildMemberMap(members);
  const hydratedProfiles = profiles.map(p => hydratePaddyFarmerProfile(p, memberById));
  const profileMap = new Map<string, PaddyFarmerProfile>();
  hydratedProfiles.forEach(p => {
    profileMap.set(profileLookupKey(p.season, p.paddyFarmerId), p);
  });
  const hydratedToks = hydratePaddyTokens(tokens, hydratedProfiles, members);

  const compactProfiles = hydratedProfiles.map(p => compactPaddyFarmerProfile(p, memberById));
  const compactTokens = hydratedToks.map(t => compactPaddyTokenRecord(t, profileMap, memberById));

  const rawBytes = getUtf8ByteLength({ farmerProfiles: hydratedProfiles, tokens: hydratedToks });
  const compactBytes = getUtf8ByteLength({ farmerProfiles: compactProfiles, tokens: compactTokens });

  return {
    profiles: compactProfiles,
    tokens: compactTokens,
    rawBytes: Math.max(rawBytes, compactBytes),
    compactBytes
  };
};

/**
 * Copies registered farmers & 7/12 land records from a source season into a new season
 * without carrying over old season tokens, and skips farmers already present in targetSeason.
 */
export const carryForwardFarmersToSeason = ({
  sourceProfiles,
  targetSeason,
  existingTargetProfiles,
  members
}: {
  sourceProfiles: PaddyFarmerProfile[];
  targetSeason: string;
  existingTargetProfiles: PaddyFarmerProfile[];
  members: Member[];
}): PaddyFarmerProfile[] => {
  const cleanTarget = sanitizeFirestoreKeyPart(targetSeason);
  const memberById = buildMemberMap(members);
  const hydratedTargets = existingTargetProfiles
    .filter(p => sanitizeFirestoreKeyPart(p.season) === cleanTarget)
    .map(p => hydratePaddyFarmerProfile(p, memberById));

  const existingPids = new Set(hydratedTargets.map(p => normStr(p.paddyFarmerId).toLowerCase()).filter(Boolean));
  const existingGovtIds = new Set(hydratedTargets.map(p => normStr(p.govtFarmerId).toLowerCase()).filter(Boolean));
  const existingAadhars = new Set(
    hydratedTargets.map(p => normStr(p.aadhar).replace(/\D/g, '')).filter(Boolean)
  );
  const existingMemberIds = new Set(hydratedTargets.map(p => p.memberId).filter(Boolean) as string[]);

  const nowTs = Date.now();
  const created: PaddyFarmerProfile[] = [];

  sourceProfiles.forEach((rawSrc, idx) => {
    const src = hydratePaddyFarmerProfile(rawSrc, memberById);
    const pid = normStr(src.paddyFarmerId).toLowerCase();
    const gid = normStr(src.govtFarmerId).toLowerCase();
    const aad = normStr(src.aadhar).replace(/\D/g, '');
    if (
      (pid && existingPids.has(pid)) ||
      (gid && existingGovtIds.has(gid)) ||
      (aad && existingAadhars.has(aad)) ||
      (src.memberId && existingMemberIds.has(src.memberId))
    ) {
      return;
    }

    if (pid) existingPids.add(pid);
    if (gid) existingGovtIds.add(gid);
    if (aad) existingAadhars.add(aad);
    if (src.memberId) existingMemberIds.add(src.memberId);

    const clonedSatbara = Array.isArray(src.satbaraList) && src.satbaraList.length > 0
      ? src.satbaraList.map((s, sIdx) => ({
          ...s,
          id: `sat_${cleanTarget}_${nowTs}_${idx}_${sIdx}`
        }))
      : undefined;

    const totals = clonedSatbara ? computeSatbaraTotals(clonedSatbara) : null;

    created.push({
      ...src,
      id: `pprof_${cleanTarget}_${src.paddyFarmerId}`,
      season: cleanTarget,
      satbaraList: clonedSatbara,
      totalLandAreaHa: totals ? totals.totalLandAreaHa : src.totalLandAreaHa,
      totalPaddyAreaHa: totals ? totals.totalPaddyAreaHa : src.totalPaddyAreaHa,
      registeredAcres: totals ? totals.registeredAcres : src.registeredAcres,
      timestamp: nowTs + idx
    });
  });

  return created;
};
