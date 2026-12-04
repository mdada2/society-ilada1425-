import { format } from 'date-fns';
import { Member } from '../types';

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

export const formatPaddyDate = (iso?: string): string => {
  if (!iso) return '-';
  const p = iso.split('-');
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : iso;
};

export const parseExcelDateToISO = (val: any): string => {
  if (val === undefined || val === null || val === '') return format(new Date(), 'yyyy-MM-dd');
  if (val instanceof Date && !isNaN(val.getTime())) return format(val, 'yyyy-MM-dd');
  if (typeof val === 'number') {
    const dt = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!isNaN(dt.getTime())) return format(dt, 'yyyy-MM-dd');
  }
  const s = String(val).trim();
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
  return format(new Date(), 'yyyy-MM-dd');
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

export const makeFallbackFarmerId = (
  member: Member | undefined,
  govtId: string,
  name: string,
  village: string,
  mobile: string
): string => {
  if (member?.paddyFarmerId) return member.paddyFarmerId;
  if (govtId) return `GOVT-${govtId}`;
  if (member?.memberNo) return `MEM-${member.memberNo}`;
  const nameKey = (normalizeLookupKey(name) || 'farmer').replace(/\s+/g, '_');
  const cleanMob = normalizeDigitsOnly(mobile);
  if (cleanMob.length >= 10) return `NM-${nameKey}-${cleanMob.slice(-6)}`;
  const villageKey = (normalizeLookupKey(village || 'इळदा') || 'village').replace(/\s+/g, '_');
  return `NM-${nameKey}_${villageKey}`;
};

export const createMemberMatchLookup = (members: Member[]) => {
  const byMemberNo = new Map<string, Member>();
  const byPaddyId = new Map<string, Member>();
  const byFarmerId = new Map<string, Member>();
  const byAadhar = new Map<string, Member>();
  const byBank = new Map<string, Member>();
  const mobileBuckets = new Map<string, Member[]>();
  const byNameVillage = new Map<string, Member>();
  const byNameVillageLoose = new Map<string, Member>();
  const nameBuckets = new Map<string, Member[]>();

  members.forEach(m => {
    if (m.memberNo) byMemberNo.set(normalizeText(m.memberNo), m);
    if (m.paddyFarmerId) byPaddyId.set(normalizeText(m.paddyFarmerId), m);
    if (m.farmerId) byFarmerId.set(normalizeText(m.farmerId), m);

    const cleanAad = normalizeDigitsOnly(m.aadhar);
    if (cleanAad.length >= 8) byAadhar.set(cleanAad, m);

    const cleanBank = normalizeDigitsOnly(m.bankAccountNo);
    if (cleanBank.length >= 6) byBank.set(cleanBank, m);

    const cleanMob = normalizeDigitsOnly(m.mobile);
    if (cleanMob.length >= 10) {
      const last10 = cleanMob.slice(-10);
      const list = mobileBuckets.get(last10) || [];
      list.push(m);
      mobileBuckets.set(last10, list);
    }

    const nameVariants = [m.name, m.nameEn].filter((v): v is string => !!v && v.trim().length > 0);
    const villageVariants = [m.village, m.villageEn].filter((v): v is string => !!v && v.trim().length > 0);

    for (const nv of nameVariants) {
      const nkLoose = normalizeLookupKey(nv);
      if (nkLoose) {
        const b = nameBuckets.get(nkLoose) || [];
        b.push(m);
        nameBuckets.set(nkLoose, b);
      }
      for (const vv of villageVariants) {
        byNameVillage.set(`${normalizeText(nv)}|${normalizeText(vv)}`, m);
        byNameVillageLoose.set(`${normalizeLookupKey(nv)}|${normalizeLookupKey(vv)}`, m);
      }
    }
  });

  const byUniqueMobile = new Map<string, Member>();
  mobileBuckets.forEach((list, k) => {
    if (list.length === 1) byUniqueMobile.set(k, list[0]);
  });

  const byUniqueName = new Map<string, Member>();
  nameBuckets.forEach((list, k) => {
    if (list.length === 1) byUniqueName.set(k, list[0]);
  });

  return {
    findMatch: (
      paddyFarmerId?: string,
      aadhar?: string,
      bankAcc?: string,
      name?: string,
      village?: string,
      govtFarmerId?: string,
      mobile?: string,
      nameEn?: string,
      villageEn?: string,
      memberNo?: string
    ): Member | undefined => {
      if (memberNo) {
        const hit = byMemberNo.get(normalizeText(memberNo));
        if (hit) return hit;
      }
      if (paddyFarmerId) {
        const key = normalizeText(paddyFarmerId);
        const hit = byPaddyId.get(key) || byFarmerId.get(key);
        if (hit) return hit;
      }
      if (govtFarmerId) {
        const key = normalizeText(govtFarmerId);
        const hit = byFarmerId.get(key) || byPaddyId.get(key);
        if (hit) return hit;
      }
      const cleanAad = normalizeDigitsOnly(aadhar);
      if (cleanAad.length >= 8) {
        const hit = byAadhar.get(cleanAad);
        if (hit) return hit;
      }
      const cleanBank = normalizeDigitsOnly(bankAcc);
      if (cleanBank.length >= 6) {
        const hit = byBank.get(cleanBank);
        if (hit) return hit;
      }
      const cleanMob = normalizeDigitsOnly(mobile);
      if (cleanMob.length >= 10) {
        const hit = byUniqueMobile.get(cleanMob.slice(-10));
        if (hit) return hit;
      }

      const nCands = [name, nameEn].filter((v): v is string => !!v && v.trim().length > 0);
      const vCands = [village, villageEn].filter((v): v is string => !!v && v.trim().length > 0);
      for (const nc of nCands) {
        for (const vc of vCands) {
          const exact = byNameVillage.get(`${normalizeText(nc)}|${normalizeText(vc)}`);
          if (exact) return exact;
        }
      }
      for (const nc of nCands) {
        for (const vc of vCands) {
          const loose = byNameVillageLoose.get(`${normalizeLookupKey(nc)}|${normalizeLookupKey(vc)}`);
          if (loose) return loose;
        }
      }
      for (const nc of nCands) {
        const uniq = byUniqueName.get(normalizeLookupKey(nc));
        if (uniq) return uniq;
      }
      return undefined;
    }
  };
};
