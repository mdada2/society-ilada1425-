import { Member, PaddySatbaraEntry } from '../types';

const normalizeText = (v?: string): string =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

/** Sum Hectare.Are (Ha.R) values using integer Are (1 Ha = 100 R) to avoid float drift. */
export const sumHectareR = (values: Array<number | undefined | null>): number => {
  const totalR = values.reduce<number>(
    (acc, v) => acc + Math.round((Number(v) || 0) * 100),
    0
  );
  return Number((totalR / 100).toFixed(2));
};

export const formatHaRDisplay = (ha?: number): string => {
  const totalR = Math.round((Number(ha) || 0) * 100);
  const wholeHa = Math.floor(totalR / 100);
  const remR = totalR % 100;
  return `${(totalR / 100).toFixed(2)} Ha (${wholeHa} हे. ${String(remR).padStart(2, '0')} आर)`;
};

export const computeSatbaraTotals = (entries: PaddySatbaraEntry[]) => {
  const totalPaddyAreaHa = sumHectareR(entries.map(e => e.paddyAreaHa));
  const totalLandAreaHa = sumHectareR(
    entries.map(e => (e.totalAreaHa && e.totalAreaHa > 0 ? e.totalAreaHa : e.paddyAreaHa))
  );
  const registeredAcres = Number((totalPaddyAreaHa * 2.47105).toFixed(2));
  return { totalPaddyAreaHa, totalLandAreaHa, registeredAcres };
};

export const satbaraEntryKey = (entry: Pick<PaddySatbaraEntry, 'village' | 'gutNo'>): string =>
  `${normalizeText(entry.village)}|${normalizeText(entry.gutNo)}`;

export const parseNumericInput = (val: unknown): number => {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? '').replace(/[,₹\s]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
};

export const isAsciiEnglishText = (v?: string): boolean => {
  const s = String(v || '').trim();
  return s.length > 0 && /^[A-Za-z][A-Za-z0-9\s.,'()/-]*$/.test(s);
};

export const buildUpdatedMemberFromPatch = (
  member: Member,
  patch?: {
    paddyFarmerId?: string;
    farmerId?: string;
    nameEn?: string;
    villageEn?: string;
    gender?: 'Male' | 'Female' | 'Other';
    dob?: string;
    mobile?: string;
    aadhar?: string;
    bankAccountNo?: string;
    ifscCode?: string;
    overwriteFarmerId?: boolean;
    overwriteKycFields?: boolean;
  }
): Member | null => {
  if (!patch) return null;
  const next: Member = { ...member };
  let changed = false;
  if (patch.paddyFarmerId && !member.paddyFarmerId) {
    next.paddyFarmerId = patch.paddyFarmerId;
    changed = true;
  }
  if (
    patch.farmerId &&
    (!member.farmerId || (patch.overwriteFarmerId && patch.farmerId !== member.farmerId))
  ) {
    next.farmerId = patch.farmerId;
    changed = true;
  }
  if (patch.nameEn && !member.nameEn) {
    next.nameEn = patch.nameEn;
    changed = true;
  }
  if (patch.villageEn && !member.villageEn) {
    next.villageEn = patch.villageEn;
    changed = true;
  }
  if (
    patch.mobile &&
    (!member.mobile || (patch.overwriteKycFields && patch.mobile !== member.mobile))
  ) {
    next.mobile = patch.mobile;
    changed = true;
  }
  if (
    patch.aadhar &&
    (!member.aadhar || (patch.overwriteKycFields && patch.aadhar !== member.aadhar))
  ) {
    next.aadhar = patch.aadhar;
    changed = true;
  }
  if (
    patch.bankAccountNo &&
    (!member.bankAccountNo || (patch.overwriteKycFields && patch.bankAccountNo !== member.bankAccountNo))
  ) {
    next.bankAccountNo = patch.bankAccountNo;
    changed = true;
  }
  const cleanIfsc = patch.ifscCode?.trim().toUpperCase().replace(/\s+/g, '');
  if (
    cleanIfsc &&
    (!member.ifscCode || (patch.overwriteKycFields && cleanIfsc !== member.ifscCode))
  ) {
    next.ifscCode = cleanIfsc;
    changed = true;
  }
  if (
    patch.gender &&
    (!member.gender || (patch.overwriteKycFields && patch.gender !== member.gender))
  ) {
    next.gender = patch.gender;
    changed = true;
  }
  const cleanDob = patch.dob?.trim();
  if (
    cleanDob &&
    (!member.dob || (patch.overwriteKycFields && cleanDob !== member.dob))
  ) {
    next.dob = cleanDob;
    changed = true;
  }
  return changed ? next : null;
};

export const mergeSatbaraLists = (
  existing: PaddySatbaraEntry[] = [],
  incoming: PaddySatbaraEntry[] = []
): PaddySatbaraEntry[] => {
  if (existing.length === 0 && incoming.length === 0) return [];
  const map = new Map<string, PaddySatbaraEntry>();
  existing.forEach(e => map.set(satbaraEntryKey(e), e));
  incoming.forEach(e => {
    const k = satbaraEntryKey(e);
    const prev = map.get(k);
    map.set(k, prev ? { ...prev, ...e, id: prev.id } : e);
  });
  return Array.from(map.values());
};

export const collectUniqueVillages = (
  members: Array<{ village?: string }>,
  farmerProfiles: Array<{ village?: string; satbaraList?: PaddySatbaraEntry[] }>,
  tokens: Array<{ village?: string }>,
  extraVillages: Array<string | undefined> = ['इळदा']
): string[] => {
  const counts = new Map<string, number>();
  const addVillage = (raw?: string, weight = 1) => {
    const v = String(raw || '').trim();
    if (!v || v.toLowerCase() === 'n/a' || v === '-') return;
    counts.set(v, (counts.get(v) || 0) + weight);
  };

  extraVillages.forEach(v => addVillage(v, 5));
  members.forEach(m => addVillage(m.village, 3));
  farmerProfiles.forEach(p => {
    addVillage(p.village, 2);
    p.satbaraList?.forEach(s => addVillage(s.village, 2));
  });
  tokens.forEach(t => addVillage(t.village, 1));

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'mr'))
    .map(([name]) => name);
};

export const getLocalizedText = (
  lang: 'mr' | 'en' | undefined,
  mrVal?: string,
  enVal?: string
): string => {
  const mr = String(mrVal || '').trim();
  const en = String(enVal || '').trim();
  if (lang === 'en') return en || mr;
  return mr || en;
};
