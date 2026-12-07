import { format } from 'date-fns';
import { Member, PaddyFarmerProfile, PaddySatbaraEntry, PaddyTokenRecord } from '../types';
import {
  computeSatbaraTotals,
  isAsciiEnglishText,
  mergeSatbaraLists,
  parseNumericInput
} from './paddySatbara';

export const normalizeText = (v?: string): string =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const normalizeLookupKey = (v?: string): string =>
  normalizeText(v)
    .replace(/ई/g, 'इ')
    .replace(/ऊ/g, 'उ')
    .replace(/ी/g, 'ि')
    .replace(/ू/g, 'ु');

export const normalizeDigitsOnly = (v?: string): string => String(v || '').replace(/\D/g, '');

export const isFallbackFarmerId = (id?: string): boolean =>
  Boolean(id && /^(GOVT-|AAD-|MEM-|NM-)/i.test(id.trim()));

export const formatPaddyDate = (iso?: string): string => {
  if (!iso) return '-';
  const p = iso.split('-');
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : iso;
};

export const parseOptionalExcelDateToISO = (val: unknown): string | undefined => {
  if (val === undefined || val === null || val === '') return undefined;
  if (val instanceof Date && !isNaN(val.getTime())) return format(val, 'yyyy-MM-dd');
  if (typeof val === 'number') {
    const dt = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!isNaN(dt.getTime())) return format(dt, 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parts = s.split(/[-/.]/);
  if (parts.length === 3) {
    if (parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
    if (parts[0].length === 4) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
  }
  return undefined;
};

export const parseExcelDateToISO = (val: any): string =>
  parseOptionalExcelDateToISO(val) || format(new Date(), 'yyyy-MM-dd');

export const parseFarmerGender = (val: unknown): 'Male' | 'Female' | 'Other' | undefined => {
  const raw = String(val ?? '').trim().toLowerCase();
  if (!raw) return undefined;
  if (/female|\bf\b|woman|mahila|lady|mrs\.?|ms\.?|स्त्री|महिला/.test(raw)) return 'Female';
  if (/male|\bm\b|man|purush|mr\.?|पुरुष/.test(raw)) return 'Male';
  if (/other|trans|इतर/.test(raw)) return 'Other';
  return undefined;
};

export const formatFarmerGender = (
  gender?: string,
  style: 'short' | 'full' = 'short'
): string => {
  if (gender === 'Male') return style === 'full' ? 'पुरुष (Male)' : 'पुरुष';
  if (gender === 'Female') return style === 'full' ? 'स्त्री (Female)' : 'स्त्री';
  if (gender === 'Other') return style === 'full' ? 'इतर (Other)' : 'इतर';
  return '-';
};

export const parseTribalStatus = (
  val: any,
  matchedMember?: Member
): { isTribal?: boolean; farmerCategory?: string } => {
  const raw = String(val ?? '').trim().toLowerCase();
  if (raw) {
    // Check explicit non-tribal markers first because "गैर-आदिवासी" contains "आदिवासी"
    if (/गैर|non[\s_-]*tribal|non[\s_-]*st|obc|sc|open|gen|general|other|no|false|0|इतर/.test(raw)) {
      return { isTribal: false, farmerCategory: 'गैर-आदिवासी' };
    }
    if (/आदि|tribal|\bst\b|scheduled\s*tribe|yes|true|1/.test(raw)) {
      return { isTribal: true, farmerCategory: 'आदिवासी (ST)' };
    }
  }
  if (matchedMember?.category) {
    const isSt = matchedMember.category === 'ST';
    return {
      isTribal: isSt,
      farmerCategory: isSt ? 'आदिवासी (ST)' : 'गैर-आदिवासी'
    };
  }
  return {};
};

/**
 * Generates a deterministic farmer ID when Mahamandal paddyFarmerId is absent.
 * Never uses mobile number so shared family mobiles stay distinct per farmer.
 */
export const makeFallbackFarmerId = (
  member: Member | undefined,
  govtId: string,
  name: string,
  village: string,
  _mobile?: string,
  aadhar?: string
): string => {
  if (member?.paddyFarmerId) return member.paddyFarmerId;
  const cleanGovt = String(govtId || '').trim();
  if (cleanGovt) return `GOVT-${cleanGovt}`;
  const cleanAad = normalizeDigitsOnly(aadhar);
  if (cleanAad.length >= 8) return `AAD-${cleanAad}`;
  if (member?.farmerId) return `GOVT-${String(member.farmerId).trim()}`;
  const memberAad = normalizeDigitsOnly(member?.aadhar);
  if (memberAad.length >= 8) return `AAD-${memberAad}`;
  if (member?.memberNo) return `MEM-${member.memberNo}`;
  const nameKey = (normalizeLookupKey(name) || 'farmer').replace(/\s+/g, '_');
  const villageKey = (normalizeLookupKey(village || 'इळदा') || 'village').replace(/\s+/g, '_');
  return `NM-${nameKey}_${villageKey}`;
};

/**
 * Finds an existing profile in the same season using unique farmer identifiers only
 * (Mahamandal PaddyFarmerID, Govt 7/12 Farmer ID, Aadhar). Never matches by mobile number.
 */
export const findExistingProfileByUniqueIds = (
  profiles: PaddyFarmerProfile[],
  season: string,
  ids: { paddyFarmerId?: string; govtFarmerId?: string; aadhar?: string }
): PaddyFarmerProfile | undefined => {
  const targetPid = normalizeText(ids.paddyFarmerId);
  const targetGovt = normalizeText(ids.govtFarmerId);
  const targetAad = normalizeDigitsOnly(ids.aadhar);

  const seasonProfiles = profiles.filter(p => !season || p.season === season);

  if (targetPid) {
    const byPid = seasonProfiles.find(p => normalizeText(p.paddyFarmerId) === targetPid);
    if (byPid) return byPid;
  }

  const incomingHasRealPid = Boolean(targetPid && !isFallbackFarmerId(ids.paddyFarmerId));
  const hasRealPidConflict = (p: PaddyFarmerProfile) => {
    const pPid = normalizeText(p.paddyFarmerId);
    return (
      incomingHasRealPid &&
      Boolean(pPid) &&
      !isFallbackFarmerId(p.paddyFarmerId) &&
      pPid !== targetPid
    );
  };

  if (targetGovt) {
    const byGovt = seasonProfiles.find(
      p => normalizeText(p.govtFarmerId) === targetGovt && !hasRealPidConflict(p)
    );
    if (byGovt) return byGovt;
  }

  if (targetAad.length >= 8) {
    const byAad = seasonProfiles.find(
      p => normalizeDigitsOnly(p.aadhar) === targetAad && !hasRealPidConflict(p)
    );
    if (byAad) return byAad;
  }

  return undefined;
};

const hasUniqueIdConflictWithMember = (
  m: Member,
  paddyFarmerId?: string,
  govtFarmerId?: string,
  aadhar?: string,
  strictIdConflict: boolean = false
): boolean => {
  const cleanAad = normalizeDigitsOnly(aadhar);
  const memberAad = normalizeDigitsOnly(m.aadhar);
  if (cleanAad.length >= 8 && memberAad.length >= 8 && cleanAad !== memberAad) {
    return true;
  }
  if (strictIdConflict) {
    const normPid = normalizeText(paddyFarmerId);
    const memberPid = normalizeText(m.paddyFarmerId);
    if (normPid && memberPid && normPid !== memberPid) return true;

    const normGovt = normalizeText(govtFarmerId);
    const memberGovt = normalizeText(m.farmerId);
    if (normGovt && memberGovt && normGovt !== memberGovt) return true;
  }
  return false;
};

export const createMemberMatchLookup = (members: Member[]) => {
  const byMemberNo = new Map<string, Member>();
  const byPaddyId = new Map<string, Member>();
  const byFarmerId = new Map<string, Member>();
  const byAadhar = new Map<string, Member>();
  const byBank = new Map<string, Member>();
  const nameVillageExactBuckets = new Map<string, Member[]>();
  const nameVillageLooseBuckets = new Map<string, Member[]>();
  const nameBuckets = new Map<string, Member[]>();

  const pushBucket = (bucketMap: Map<string, Member[]>, key: string, m: Member) => {
    if (!key) return;
    const list = bucketMap.get(key) || [];
    if (!list.includes(m)) list.push(m);
    bucketMap.set(key, list);
  };

  members.forEach(m => {
    if (m.memberNo) byMemberNo.set(normalizeText(m.memberNo), m);
    if (m.paddyFarmerId) byPaddyId.set(normalizeText(m.paddyFarmerId), m);
    if (m.farmerId) byFarmerId.set(normalizeText(m.farmerId), m);

    const cleanAad = normalizeDigitsOnly(m.aadhar);
    if (cleanAad.length >= 8) byAadhar.set(cleanAad, m);

    const cleanBank = normalizeDigitsOnly(m.bankAccountNo);
    if (cleanBank.length >= 6) byBank.set(cleanBank, m);

    const nameVariants = [m.name, m.nameEn].filter((v): v is string => !!v && v.trim().length > 0);
    const villageVariants = [m.village, m.villageEn].filter((v): v is string => !!v && v.trim().length > 0);

    for (const nv of nameVariants) {
      pushBucket(nameBuckets, normalizeLookupKey(nv), m);
      for (const vv of villageVariants) {
        pushBucket(nameVillageExactBuckets, `${normalizeText(nv)}|${normalizeText(vv)}`, m);
        pushBucket(nameVillageLooseBuckets, `${normalizeLookupKey(nv)}|${normalizeLookupKey(vv)}`, m);
      }
    }
  });

  const pickSingleNonConflicting = (
    candidates: Member[] | undefined,
    paddyFarmerId?: string,
    govtFarmerId?: string,
    aadhar?: string
  ): Member | undefined => {
    if (!candidates || candidates.length === 0) return undefined;
    const eligible = candidates.filter(
      m => !hasUniqueIdConflictWithMember(m, paddyFarmerId, govtFarmerId, aadhar, true)
    );
    return eligible.length === 1 ? eligible[0] : undefined;
  };

  return {
    findMatch: (
      paddyFarmerId?: string,
      aadhar?: string,
      bankAcc?: string,
      name?: string,
      village?: string,
      govtFarmerId?: string,
      _mobile?: string,
      nameEn?: string,
      villageEn?: string,
      memberNo?: string
    ): Member | undefined => {
      if (memberNo) {
        const hit = byMemberNo.get(normalizeText(memberNo));
        if (hit && !hasUniqueIdConflictWithMember(hit, paddyFarmerId, govtFarmerId, aadhar, false)) {
          return hit;
        }
      }
      if (paddyFarmerId) {
        const key = normalizeText(paddyFarmerId);
        const hit = byPaddyId.get(key) || byFarmerId.get(key);
        if (hit && !hasUniqueIdConflictWithMember(hit, paddyFarmerId, govtFarmerId, aadhar, false)) {
          return hit;
        }
      }
      if (govtFarmerId) {
        const key = normalizeText(govtFarmerId);
        const hit = byFarmerId.get(key) || byPaddyId.get(key);
        if (hit && !hasUniqueIdConflictWithMember(hit, paddyFarmerId, govtFarmerId, aadhar, false)) {
          return hit;
        }
      }
      const cleanAad = normalizeDigitsOnly(aadhar);
      if (cleanAad.length >= 8) {
        const hit = byAadhar.get(cleanAad);
        if (hit) return hit;
      }
      const cleanBank = normalizeDigitsOnly(bankAcc);
      if (cleanBank.length >= 6) {
        const hit = byBank.get(cleanBank);
        if (hit && !hasUniqueIdConflictWithMember(hit, paddyFarmerId, govtFarmerId, aadhar, true)) {
          return hit;
        }
      }

      // Note: Do NOT match strictly by shared mobile number (family members often share one phone).
      const nCands = [name, nameEn].filter((v): v is string => !!v && v.trim().length > 0);
      const vCands = [village, villageEn].filter((v): v is string => !!v && v.trim().length > 0);
      for (const nc of nCands) {
        for (const vc of vCands) {
          const hit = pickSingleNonConflicting(
            nameVillageExactBuckets.get(`${normalizeText(nc)}|${normalizeText(vc)}`),
            paddyFarmerId,
            govtFarmerId,
            aadhar
          );
          if (hit) return hit;
        }
      }
      for (const nc of nCands) {
        for (const vc of vCands) {
          const hit = pickSingleNonConflicting(
            nameVillageLooseBuckets.get(`${normalizeLookupKey(nc)}|${normalizeLookupKey(vc)}`),
            paddyFarmerId,
            govtFarmerId,
            aadhar
          );
          if (hit) return hit;
        }
      }
      for (const nc of nCands) {
        const hit = pickSingleNonConflicting(
          nameBuckets.get(normalizeLookupKey(nc)),
          paddyFarmerId,
          govtFarmerId,
          aadhar
        );
        if (hit) return hit;
      }
      return undefined;
    }
  };
};

export interface MahamandalMemberUpdate {
  memberId: string;
  farmerId?: string;
  paddyFarmerId?: string;
  nameEn?: string;
  villageEn?: string;
  ifscCode?: string;
  gender?: 'Male' | 'Female' | 'Other';
  dob?: string;
}

export interface ProcessMahamandalImportParams {
  rows: any[][];
  targetSeason: string;
  members: Member[];
  existingProfiles: PaddyFarmerProfile[];
  resolveMspForVariety: (variety?: string) => number;
  saveMatchedPaddyIdToMembers: boolean;
  overwriteExistingFarmerIds: boolean;
}

export interface ProcessMahamandalImportResult {
  error?: 'EMPTY_SHEET' | 'MISSING_NAME_COLUMN';
  newProfiles: PaddyFarmerProfile[];
  newTokens: PaddyTokenRecord[];
  memberUpdates: MahamandalMemberUpdate[];
  upgradedFallbackIds: Array<{ season: string; oldPaddyFarmerId: string; newPaddyFarmerId: string }>;
  stats: {
    linkedCount: number;
    nonMemberCount: number;
    farmerIdFilledCount: number;
    nameEnFilledCount: number;
    tribalRowCount: number;
    nonTribalRowCount: number;
    satbaraRowCount: number;
  };
}

/**
 * Merges incoming PaddyFarmerProfile fields into an existing stored/batch profile,
 * upgrading fallback IDs (`GOVT-`/`AAD-`/`MEM-`/`NM-`) if a real Mahamandal ID arrives.
 */
export const mergePaddyFarmerProfileRecord = (
  existing: PaddyFarmerProfile,
  incoming: PaddyFarmerProfile
): { merged: PaddyFarmerProfile; upgradedFromId?: string } => {
  const mergedSatbara = mergeSatbaraLists(existing.satbaraList || [], incoming.satbaraList || []);
  const totals = mergedSatbara.length > 0 ? computeSatbaraTotals(mergedSatbara) : null;

  const shouldUpgradeId =
    Boolean(incoming.paddyFarmerId) &&
    !isFallbackFarmerId(incoming.paddyFarmerId) &&
    isFallbackFarmerId(existing.paddyFarmerId) &&
    normalizeText(incoming.paddyFarmerId) !== normalizeText(existing.paddyFarmerId);

  const finalPaddyId = shouldUpgradeId ? incoming.paddyFarmerId : existing.paddyFarmerId;
  const isExistingNameAscii = isAsciiEnglishText(existing.name);
  const isIncomingNameNonAscii = Boolean(incoming.name && !isAsciiEnglishText(incoming.name));

  const merged: PaddyFarmerProfile = {
    ...existing,
    ...incoming,
    id: existing.id,
    paddyFarmerId: finalPaddyId,
    name: isExistingNameAscii && isIncomingNameNonAscii ? incoming.name : (existing.name || incoming.name),
    nameEn: incoming.nameEn || existing.nameEn,
    villageEn: incoming.villageEn || existing.villageEn,
    memberId: incoming.memberId || existing.memberId,
    memberNo: incoming.memberNo || existing.memberNo,
    gender: incoming.gender || existing.gender,
    dob: incoming.dob || existing.dob,
    mobile: incoming.mobile || existing.mobile,
    aadhar: incoming.aadhar || existing.aadhar,
    bankAccountNo: incoming.bankAccountNo || existing.bankAccountNo,
    ifscCode: incoming.ifscCode || existing.ifscCode,
    govtFarmerId: incoming.govtFarmerId || existing.govtFarmerId,
    isTribal: incoming.isTribal !== undefined ? incoming.isTribal : existing.isTribal,
    farmerCategory: incoming.farmerCategory || existing.farmerCategory,
    satbaraList: mergedSatbara.length > 0 ? mergedSatbara : existing.satbaraList,
    totalPaddyAreaHa: totals ? totals.totalPaddyAreaHa : (incoming.totalPaddyAreaHa ?? existing.totalPaddyAreaHa),
    totalLandAreaHa: totals ? totals.totalLandAreaHa : (incoming.totalLandAreaHa ?? existing.totalLandAreaHa),
    registeredAcres: totals ? totals.registeredAcres : (incoming.registeredAcres ?? existing.registeredAcres)
  };

  return {
    merged,
    upgradedFromId: shouldUpgradeId ? existing.paddyFarmerId : undefined
  };
};

/**
 * Parses Mahamandal / Token Excel rows, resolves unique farmer profiles by
 * (Mahamandal PaddyFarmerID, Govt 7/12 FarmerID, Aadhar) — never by shared mobile number —
 * and preserves farmers whose names appear only in English.
 */
export const processMahamandalImportRows = ({
  rows,
  targetSeason,
  members,
  existingProfiles,
  resolveMspForVariety,
  saveMatchedPaddyIdToMembers,
  overwriteExistingFarmerIds
}: ProcessMahamandalImportParams): ProcessMahamandalImportResult => {
  if (!rows || rows.length < 2) {
    return {
      error: 'EMPTY_SHEET',
      newProfiles: [],
      newTokens: [],
      memberUpdates: [],
      upgradedFallbackIds: [],
      stats: {
        linkedCount: 0, nonMemberCount: 0, farmerIdFilledCount: 0, nameEnFilledCount: 0,
        tribalRowCount: 0, nonTribalRowCount: 0, satbaraRowCount: 0
      }
    };
  }

  const headers = (rows[0] as any[]).map(h => String(h || '').trim().toLowerCase());
  const findCol = (candidates: string[]) => {
    for (const c of candidates) {
      const exactIdx = headers.findIndex(h => h === c);
      if (exactIdx !== -1) return exactIdx;
    }
    for (const c of candidates) {
      const partialIdx = headers.findIndex(h => h.includes(c));
      if (partialIdx !== -1) return partialIdx;
    }
    return -1;
  };

  const idxMemberNo = findCol(['memberno', 'member no', 'सभासद क्र.', 'सभासद क्र']);
  const idxPaddyId = findCol(['paddyfarmerid', 'paddy farmer id', 'mahamandal id', 'procurement id', 'किसान आयडी', 'महामंडळ id', 'mahamandal', 'महामंडळ', 'farmerid', 'farmer id', 'kisan id']);
  const idxGovtId = findCol(['govtfarmerid', 'govt farmer id', 'agristack', '७/१२ id', '7/12 id', '७/१२', '7/12']);
  const idxNameEn = findCol([
    'nameen', 'name (english)', 'name(english)', 'name in english',
    'farmernameen', 'farmer name en', 'farmer name (english)', 'farmer name(english)',
    'farmer name in english', 'english name', 'englishname',
    'शेतकरी नाव (इंग्रजी)', 'शेतकऱ्याचे नाव (इंग्रजी)', 'इंग्रजी नाव'
  ]);
  const nonFarmerNameCols = /bank|scheme|yojana|village|center|centre|variety|crop|father|husband|mother|spouse|बँक|योजना|गाव|केंद्र|प्रकार|वडील|पती|आई/;
  const idxNameRaw = findCol([
    'farmername', 'farmer name', 'शेतकऱ्याचे नाव', 'शेतकरी नाव',
    'नाव (मराठी)', 'beneficiary name', 'kisan name', 'applicant name', 'नाव', 'name'
  ]);
  const idxName =
    idxNameRaw !== -1 && (headers[idxNameRaw] === 'name' || headers[idxNameRaw] === 'नाव' || !nonFarmerNameCols.test(headers[idxNameRaw]))
      ? idxNameRaw
      : headers.findIndex(h => (h.includes('name') || h.includes('नाव')) && !nonFarmerNameCols.test(h));
  const idxVillageEn = findCol([
    'villageen', 'village (english)', 'village(english)', 'village en',
    'english village', 'गावाचे इंग्रजी नाव', 'गाव (इंग्रजी)'
  ]);
  const idxVillage = findCol(['village', 'गाव (मराठी)', 'गाव', 'city']);
  const idxGender = findCol(['gender', 'sex', 'लिंग']);
  const idxDob = findCol(['dob', 'date of birth', 'dateofbirth', 'birth date', 'birthdate', 'जन्मतारीख', 'जन्म तारीख']);
  const idxTribal = findCol(['tribalstatus', 'tribal status', 'tribal', 'is tribal', 'istribal', 'आदिवासी', 'आदि / गैर-आदि', 'प्रवर्ग', 'caste', 'category']);
  const idxGutNo = findCol(['gutno', 'gut no', 'surveyno', 'survey no', 'gat no', 'gatno', '7/12 no', 'satbara', 'गट क्र.', 'गट क्र', 'सर्व्हे क्र', 'सातबारा']);
  const idxKhataNo = findCol(['khatano', 'khata no', '8a', '८-अ', 'खाते क्र.', 'खाते क्र', 'खाता क्र']);
  const idxSatbaraVillage = findCol(['satbaravillage', 'landvillage', 'satbara village', '७/१२ गाव', 'जमीन गाव', 'शिवार']);
  const idxTotalHa = findCol(['totalareaha', 'total area ha', 'total ha', 'total area', 'एकूण हेक्टर', 'एकूण आराजी']);
  const idxPaddyHa = findCol(['paddyareaha', 'paddy area ha', 'paddy ha', 'paddy area', 'sownarea', 'croparea', 'धान क्षेत्र', 'धान हेक्टर', 'धान आराजी', 'areaha', 'area ha', 'hectare', 'आराजी', 'हेक्टर']);
  const idxMobile = findCol(['mobile', 'phone', 'मोबाईल']);
  const idxAadhar = findCol(['aadhar', 'aadhaar', 'uid', 'आधार']);
  const idxBank = findCol(['bankaccountno', 'bank account', 'bank acc', 'बँक खाते', 'account no']);
  const idxIfsc = findCol(['ifsccode', 'ifsc code', 'bankifsc', 'bank ifsc', 'ifsc', 'आयएफएससी']);
  const idxToken = findCol(['tokenno', 'token no', 'token number', 'टोकन', 'receipt']);
  const idxDate = findCol(['purchasedate', 'purchase date', 'date', 'दिनांक', 'तारीख']);
  const idxVariety = findCol(['variety', 'grade', 'धान प्रकार', 'प्रकार']);
  const idxBags = findCol(['bags', 'पोती', 'पोते']);
  const idxWeight = findCol(['weightqtl', 'weight', 'qtl', 'quantity', 'वजन', 'क्विंटल']);
  const idxRate = findCol(['rateperqtl', 'rate', 'msp', 'दर']);
  const idxGross = findCol(['grossamount', 'gross', 'total amount', 'amount', 'रक्कम', 'देय']);
  const idxPaid = findCol(['paidamount', 'paid', 'जमा रक्कम', 'जमा']);
  const idxPayDate = findCol(['paymentdate', 'payment date', 'जमा तारीख']);
  const idxPayStatus = findCol(['paymentstatus', 'payment status', 'status', 'स्थिती']);
  const idxUtr = findCol(['utr', 'ref', 'संदर्भ']);
  const idxRemarks = findCol(['remarks', 'note', 'शेरा']);

  if (idxName === -1 && idxNameEn === -1 && idxMemberNo === -1) {
    return {
      error: 'MISSING_NAME_COLUMN',
      newProfiles: [],
      newTokens: [],
      memberUpdates: [],
      upgradedFallbackIds: [],
      stats: {
        linkedCount: 0, nonMemberCount: 0, farmerIdFilledCount: 0, nameEnFilledCount: 0,
        tribalRowCount: 0, nonTribalRowCount: 0, satbaraRowCount: 0
      }
    };
  }

  const memberMatchLookup = createMemberMatchLookup(members);
  const batchProfiles: PaddyFarmerProfile[] = [];
  const newTokens: PaddyTokenRecord[] = [];
  const upgradedFallbackIds: Array<{ season: string; oldPaddyFarmerId: string; newPaddyFarmerId: string }> = [];
  const memberUpdatesMap = new Map<string, MahamandalMemberUpdate>();

  let linkedCount = 0;
  let nonMemberCount = 0;
  let farmerIdFilledCount = 0;
  let nameEnFilledCount = 0;
  let tribalRowCount = 0;
  let nonTribalRowCount = 0;
  let satbaraRowCount = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] as any[];
    if (!row || row.every(c => c === undefined || c === null || String(c).trim() === '')) continue;

    const memberNoCell = idxMemberNo !== -1 ? String(row[idxMemberNo] || '').trim() : '';
    const rawNameCell = idxName !== -1 ? String(row[idxName] || '').trim() : '';
    const explicitNameEn = idxNameEn !== -1 ? String(row[idxNameEn] || '').trim() : '';
    const effectiveRowName = rawNameCell || explicitNameEn;
    const detectedNameEn = explicitNameEn || (isAsciiEnglishText(rawNameCell) ? rawNameCell : '');

    const rawVillageCell = idxVillage !== -1 ? String(row[idxVillage] || '').trim() : '';
    const explicitVillageEn = idxVillageEn !== -1 ? String(row[idxVillageEn] || '').trim() : '';
    const rawVillage = rawVillageCell || explicitVillageEn;
    const detectedVillageEn = explicitVillageEn || (isAsciiEnglishText(rawVillageCell) ? rawVillageCell : '');

    const paddyFarmerId = idxPaddyId !== -1 ? String(row[idxPaddyId] || '').trim() : '';
    const govtFarmerId = idxGovtId !== -1 ? String(row[idxGovtId] || '').trim() : '';
    const mobile = idxMobile !== -1 ? String(row[idxMobile] || '').trim() : '';
    const aadhar = idxAadhar !== -1 ? String(row[idxAadhar] || '').trim() : '';
    const bankAcc = idxBank !== -1 ? String(row[idxBank] || '').trim() : '';
    const ifscCode = idxIfsc !== -1 ? String(row[idxIfsc] || '').trim().toUpperCase().replace(/\s+/g, '') : '';
    const parsedGender = idxGender !== -1 ? parseFarmerGender(row[idxGender]) : undefined;
    const parsedDob = idxDob !== -1 ? parseOptionalExcelDateToISO(row[idxDob]) : undefined;

    const matchedMember = memberMatchLookup.findMatch(
      paddyFarmerId,
      aadhar,
      bankAcc,
      rawNameCell,
      rawVillage,
      govtFarmerId,
      mobile,
      detectedNameEn,
      detectedVillageEn,
      memberNoCell
    );

    const prevInBatch = findExistingProfileByUniqueIds(batchProfiles, targetSeason, {
      paddyFarmerId,
      govtFarmerId,
      aadhar
    });
    const storedProfile = findExistingProfileByUniqueIds(existingProfiles, targetSeason, {
      paddyFarmerId,
      govtFarmerId,
      aadhar
    });

    const rawName =
      effectiveRowName ||
      matchedMember?.name ||
      matchedMember?.nameEn ||
      prevInBatch?.name ||
      prevInBatch?.nameEn ||
      storedProfile?.name ||
      storedProfile?.nameEn ||
      '';
    if (!rawName) continue;

    const tribalParsed = parseTribalStatus(idxTribal !== -1 ? row[idxTribal] : '', matchedMember);
    if (tribalParsed.isTribal === true) tribalRowCount++;
    else if (tribalParsed.isTribal === false) nonTribalRowCount++;

    if (matchedMember) {
      linkedCount++;
      if (saveMatchedPaddyIdToMembers) {
        const existingUpd: MahamandalMemberUpdate = memberUpdatesMap.get(matchedMember.id) || {
          memberId: matchedMember.id
        };
        const shouldOverwrite = overwriteExistingFarmerIds;
        const farmerIdCandidate =
          govtFarmerId ||
          (!matchedMember.farmerId || (shouldOverwrite && matchedMember.farmerId === matchedMember.paddyFarmerId)
            ? paddyFarmerId
            : '');
        let touched = memberUpdatesMap.has(matchedMember.id);

        if (
          paddyFarmerId &&
          (!matchedMember.paddyFarmerId || (shouldOverwrite && paddyFarmerId !== matchedMember.paddyFarmerId)) &&
          !existingUpd.paddyFarmerId
        ) {
          existingUpd.paddyFarmerId = paddyFarmerId;
          touched = true;
        }
        if (
          farmerIdCandidate &&
          (!matchedMember.farmerId || (shouldOverwrite && farmerIdCandidate !== matchedMember.farmerId)) &&
          !existingUpd.farmerId
        ) {
          existingUpd.farmerId = farmerIdCandidate;
          farmerIdFilledCount++;
          touched = true;
        }
        if (detectedNameEn && !matchedMember.nameEn && !existingUpd.nameEn) {
          existingUpd.nameEn = detectedNameEn;
          nameEnFilledCount++;
          touched = true;
        }
        if (detectedVillageEn && !matchedMember.villageEn && !existingUpd.villageEn) {
          existingUpd.villageEn = detectedVillageEn;
          touched = true;
        }
        if (ifscCode && !matchedMember.ifscCode && !existingUpd.ifscCode) {
          existingUpd.ifscCode = ifscCode;
          touched = true;
        }
        if (parsedGender && !matchedMember.gender && !existingUpd.gender) {
          existingUpd.gender = parsedGender;
          touched = true;
        }
        if (parsedDob && !matchedMember.dob && !existingUpd.dob) {
          existingUpd.dob = parsedDob;
          touched = true;
        }
        if (touched) {
          memberUpdatesMap.set(matchedMember.id, existingUpd);
        }
      }
    } else {
      nonMemberCount++;
    }

    const displayName =
      isAsciiEnglishText(rawName) && matchedMember?.name ? matchedMember.name : rawName;
    const displayVillage =
      (isAsciiEnglishText(rawVillage) && matchedMember?.village ? matchedMember.village : rawVillage) ||
      matchedMember?.village ||
      prevInBatch?.village ||
      storedProfile?.village ||
      'इळदा';

    const effectivePaddyId =
      paddyFarmerId ||
      prevInBatch?.paddyFarmerId ||
      storedProfile?.paddyFarmerId ||
      makeFallbackFarmerId(matchedMember, govtFarmerId, displayName, displayVillage, mobile, aadhar);

    const resolvedNameEn = detectedNameEn || matchedMember?.nameEn || undefined;
    const resolvedVillageEn = detectedVillageEn || matchedMember?.villageEn || undefined;
    const resolvedGovtId = govtFarmerId || matchedMember?.farmerId || undefined;
    const resolvedIfscCode = ifscCode || matchedMember?.ifscCode || undefined;
    const resolvedGender = parsedGender || matchedMember?.gender || undefined;
    const resolvedDob = parsedDob || matchedMember?.dob || undefined;

    const tokenNo = idxToken !== -1 ? String(row[idxToken] || '').trim() : '';
    const varietyStr = idxVariety !== -1 ? String(row[idxVariety] || '').trim() : '';
    const bags = idxBags !== -1 ? Math.round(parseNumericInput(row[idxBags])) : 0;
    const weightQtl = idxWeight !== -1 ? parseNumericInput(row[idxWeight]) : 0;
    const seasonDefaultRate = resolveMspForVariety(varietyStr);
    const parsedRate = idxRate !== -1 ? parseNumericInput(row[idxRate]) : 0;
    const ratePerQtl = parsedRate > 0 ? parsedRate : seasonDefaultRate;
    const grossAmount =
      idxGross !== -1 && parseNumericInput(row[idxGross]) > 0
        ? Math.round(parseNumericInput(row[idxGross]))
        : Math.round(weightQtl * ratePerQtl);
    let paidAmount = idxPaid !== -1 ? Math.round(parseNumericInput(row[idxPaid])) : 0;
    const rawStatusStr = idxPayStatus !== -1 ? String(row[idxPayStatus] || '').trim().toLowerCase() : '';
    if (paidAmount === 0 && grossAmount > 0 && /paid|पूर्ण|जमा|completed|done/.test(rawStatusStr)) {
      paidAmount = grossAmount;
    }
    const hasTokenData = Boolean(tokenNo || weightQtl > 0 || bags > 0 || grossAmount > 0);

    const gutNo = idxGutNo !== -1 ? String(row[idxGutNo] || '').trim() : '';
    const khataNo = idxKhataNo !== -1 ? String(row[idxKhataNo] || '').trim() : '';
    const satbaraVillage =
      (idxSatbaraVillage !== -1 ? String(row[idxSatbaraVillage] || '').trim() : '') || displayVillage;
    const parsedTotalHa = idxTotalHa !== -1 ? parseNumericInput(row[idxTotalHa]) : 0;
    const parsedPaddyHa = idxPaddyHa !== -1 ? parseNumericInput(row[idxPaddyHa]) : 0;
    const paddyAreaHa = parsedPaddyHa > 0 ? Number(parsedPaddyHa.toFixed(2)) : Number(parsedTotalHa.toFixed(2));
    const totalAreaHa = parsedTotalHa > 0 ? Number(parsedTotalHa.toFixed(2)) : paddyAreaHa;

    const existingInMap =
      prevInBatch ||
      batchProfiles.find(p => normalizeText(p.paddyFarmerId) === normalizeText(effectivePaddyId));
    const currentSatbaraList = existingInMap?.satbaraList || [];

    let incomingSatbara: PaddySatbaraEntry[] = [];
    if (gutNo) {
      incomingSatbara = [{
        id: `sat_${Date.now()}_${r}`,
        village: satbaraVillage,
        khataNo: khataNo || undefined,
        gutNo,
        totalAreaHa,
        paddyAreaHa
      }];
      satbaraRowCount++;
    } else if (!hasTokenData && (paddyAreaHa > 0 || totalAreaHa > 0)) {
      incomingSatbara = [{
        id: `sat_${Date.now()}_${r}`,
        village: satbaraVillage,
        khataNo: khataNo || undefined,
        gutNo: `७/१२-${currentSatbaraList.length + 1}`,
        totalAreaHa,
        paddyAreaHa
      }];
      satbaraRowCount++;
    } else if (hasTokenData && (paddyAreaHa > 0 || totalAreaHa > 0) && currentSatbaraList.length === 0) {
      incomingSatbara = [{
        id: `sat_${Date.now()}_${r}`,
        village: satbaraVillage,
        khataNo: khataNo || undefined,
        gutNo: 'मुख्य ७/१२',
        totalAreaHa,
        paddyAreaHa
      }];
      satbaraRowCount++;
    }

    const incomingProfile: PaddyFarmerProfile = {
      id: existingInMap?.id || storedProfile?.id || `pprof_${targetSeason}_${effectivePaddyId}`,
      season: targetSeason,
      paddyFarmerId: effectivePaddyId,
      memberId: matchedMember?.id,
      memberNo: matchedMember?.memberNo,
      name: displayName,
      nameEn: resolvedNameEn,
      village: displayVillage,
      villageEn: resolvedVillageEn,
      gender: resolvedGender,
      dob: resolvedDob,
      isTribal: tribalParsed.isTribal,
      farmerCategory: tribalParsed.farmerCategory,
      mobile: mobile || matchedMember?.mobile || undefined,
      aadhar: aadhar || matchedMember?.aadhar || undefined,
      bankAccountNo: bankAcc || matchedMember?.bankAccountNo || undefined,
      ifscCode: resolvedIfscCode,
      govtFarmerId: resolvedGovtId,
      satbaraList: incomingSatbara.length > 0 ? incomingSatbara : undefined,
      timestamp: Date.now()
    };

    let resolvedProfileIdForToken = effectivePaddyId;
    if (existingInMap) {
      const { merged, upgradedFromId } = mergePaddyFarmerProfileRecord(existingInMap, incomingProfile);
      const idx = batchProfiles.indexOf(existingInMap);
      if (idx !== -1) batchProfiles[idx] = merged;
      resolvedProfileIdForToken = merged.paddyFarmerId;
      if (upgradedFromId) {
        upgradedFallbackIds.push({
          season: targetSeason,
          oldPaddyFarmerId: upgradedFromId,
          newPaddyFarmerId: merged.paddyFarmerId
        });
        newTokens.forEach(tok => {
          if (normalizeText(tok.paddyFarmerId) === normalizeText(upgradedFromId)) {
            tok.paddyFarmerId = merged.paddyFarmerId;
          }
        });
      }
    } else {
      const mergedSatbara = mergeSatbaraLists([], incomingSatbara);
      const totals = mergedSatbara.length > 0 ? computeSatbaraTotals(mergedSatbara) : null;
      const finalizedProfile = totals
        ? { ...incomingProfile, satbaraList: mergedSatbara, ...totals }
        : incomingProfile;
      batchProfiles.push(finalizedProfile);
      if (
        storedProfile &&
        paddyFarmerId &&
        !isFallbackFarmerId(paddyFarmerId) &&
        isFallbackFarmerId(storedProfile.paddyFarmerId) &&
        normalizeText(paddyFarmerId) !== normalizeText(storedProfile.paddyFarmerId)
      ) {
        upgradedFallbackIds.push({
          season: targetSeason,
          oldPaddyFarmerId: storedProfile.paddyFarmerId,
          newPaddyFarmerId: paddyFarmerId
        });
      }
    }

    if (hasTokenData) {
      const paymentStatus: PaddyTokenRecord['paymentStatus'] =
        grossAmount > 0 && paidAmount >= grossAmount ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Pending';
      const purchaseDateIso = idxDate !== -1 ? parseExcelDateToISO(row[idxDate]) : format(new Date(), 'yyyy-MM-dd');

      newTokens.push({
        id: `ptok_${Date.now()}_${r}`,
        season: targetSeason,
        paddyFarmerId: resolvedProfileIdForToken,
        govtFarmerId: resolvedGovtId,
        memberId: matchedMember?.id,
        memberNo: matchedMember?.memberNo,
        farmerName: displayName,
        farmerNameEn: resolvedNameEn,
        village: displayVillage,
        gender: resolvedGender,
        dob: resolvedDob,
        mobile: mobile || matchedMember?.mobile || undefined,
        aadhar: aadhar || matchedMember?.aadhar || undefined,
        bankAccountNo: bankAcc || matchedMember?.bankAccountNo || undefined,
        ifscCode: resolvedIfscCode,
        isTribal: tribalParsed.isTribal,
        farmerCategory: tribalParsed.farmerCategory,
        tokenNumber: tokenNo || `AUTO-${purchaseDateIso.replace(/-/g, '')}-${r}`,
        purchaseDate: purchaseDateIso,
        paddyVariety: varietyStr || undefined,
        bags,
        weightQtl,
        ratePerQtl,
        grossAmount,
        paidAmount,
        paymentDate: paidAmount > 0 && idxPayDate !== -1 ? parseExcelDateToISO(row[idxPayDate]) : undefined,
        paymentStatus,
        utrOrRef: idxUtr !== -1 ? String(row[idxUtr] || '').trim() || undefined : undefined,
        remarks: idxRemarks !== -1 ? String(row[idxRemarks] || '').trim() || undefined : undefined,
        timestamp: Date.now()
      });
    }
  }

  return {
    newProfiles: batchProfiles,
    newTokens,
    memberUpdates: Array.from(memberUpdatesMap.values()),
    upgradedFallbackIds,
    stats: {
      linkedCount,
      nonMemberCount,
      farmerIdFilledCount,
      nameEnFilledCount,
      tribalRowCount,
      nonTribalRowCount,
      satbaraRowCount
    }
  };
};
