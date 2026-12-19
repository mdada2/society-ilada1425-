import type {
  DispatchRecord,
  PaddyDO,
  PaddyFarmerProfile,
  PaddyPurchaseRecord,
  PaddySeason,
  PaddyTokenRecord,
} from '../types';

export interface FormADoSummaryRow {
  srNo: number;
  millName: string;
  doNumber: string;
  doDate: string; // DD/MM/YYYY or ''
  weight: number;
  bags: number;
  passRows: Array<{
    tpNumber: string;
    date: string; // DD/MM/YYYY or ''
    rawDate: string;
    weight: number;
    bags: number;
  }>;
}

export interface FormACategorySeasonRow {
  srNo: number;
  seasonCode: string;
  seasonLabel: string;
  commodityLabel: string;
  source: 'tokens' | 'purchases_only';
  tribalFarmers: number;
  tribalWeight: number | null;
  tribalAmount: number | null;
  nonTribalFarmers: number;
  nonTribalWeight: number | null;
  nonTribalAmount: number | null;
  totalFarmers: number;
  totalWeight: number;
  totalAmount: number;
}

export interface FormADataSummary {
  totalPurchaseWeight: number;
  totalPurchaseBags: number;
  doGroups: FormADoSummaryRow[];
  totalDispatchWeight: number;
  totalDispatchBags: number;
  categoryRows: FormACategorySeasonRow[];
}

export const DEFAULT_FORM_A_ORG_HEADER =
  'महाराष्ट्र राज्य सहकारी विकास महामंडळ मर्यादित, नाशिक-2, उप प्रादेशिक कार्यालय नवेगावबांध';

export const round2 = (n: number): number => Number((Number(n) || 0).toFixed(2));

export function fmtSlashDate(dateStr?: string | null): string {
  const s = (dateStr || '').trim();
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

export function fmtDotDate(dateStr?: string | null): string {
  const s = (dateStr || '').trim();
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return `${Number(m[3])}.${Number(m[2])}.${m[1]}`;
  return s;
}

function normalizeDoKey(millName: string, doNumber?: string): string {
  return `${(doNumber || '').trim().toUpperCase()}__${(millName || '').trim().toLowerCase()}`;
}

export function buildFormAData(params: {
  selectedSeason: string; // 'All' or season code
  seasons: PaddySeason[];
  purchases: PaddyPurchaseRecord[];
  dispatches: DispatchRecord[];
  dos: PaddyDO[];
  tokens: PaddyTokenRecord[];
  farmerProfiles?: PaddyFarmerProfile[];
  mspRate?: number;
  startDate?: string;
  endDate?: string;
}): FormADataSummary {
  const {
    selectedSeason,
    seasons,
    purchases,
    dispatches,
    dos,
    tokens,
    farmerProfiles = [],
    mspRate = 2300,
    startDate,
    endDate,
  } = params;

  const inSeason = (season?: string) =>
    selectedSeason === 'All' || (season || '') === selectedSeason;

  const inDateRange = (date?: string) => {
    const d = (date || '').trim();
    if (!d) return true;
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const filteredPurchases = purchases.filter(
    (p) => inSeason(p.season) && inDateRange(p.date)
  );
  const filteredDispatches = dispatches.filter(
    (d) => inSeason(d.season) && inDateRange(d.date)
  );
  const filteredDos = dos.filter((d) => inSeason(d.season));

  const totalPurchaseWeight = round2(
    filteredPurchases.reduce(
      (sum, p) =>
        sum +
        (Number(p.godownWeight) || 0) +
        (Number(p.shedWeight) || 0) +
        (Number(p.openWeight) || 0),
      0
    )
  );
  const totalPurchaseBags = filteredPurchases.reduce(
    (sum, p) =>
      sum +
      (Number(p.godownBags) || 0) +
      (Number(p.shedBags) || 0) +
      (Number(p.openBags) || 0),
    0
  );

  // Lookup D.O. metadata (date, millName)
  const doByKey = new Map<string, PaddyDO>();
  const doByNumber = new Map<string, PaddyDO>();
  for (const d of filteredDos) {
    const num = (d.doNumber || '').trim().toUpperCase();
    if (num) {
      doByNumber.set(num, d);
      doByKey.set(normalizeDoKey(d.millName, d.doNumber), d);
    }
  }

  // Group dispatches by (doNumber + millName)
  const groupMap = new Map<string, FormADoSummaryRow>();
  for (const disp of filteredDispatches) {
    const doNum = (disp.doNumber || '').trim();
    const mill = (disp.millName || '').trim() || '-';
    const key = normalizeDoKey(mill, doNum);
    const matchingDo = doByKey.get(key) || (doNum ? doByNumber.get(doNum.toUpperCase()) : undefined);

    if (!groupMap.has(key)) {
      groupMap.set(key, {
        srNo: 0,
        millName: mill,
        doNumber: doNum || '-',
        doDate: matchingDo ? fmtSlashDate(matchingDo.date) : '',
        weight: 0,
        bags: 0,
        passRows: [],
      });
    }
    const grp = groupMap.get(key)!;
    const w = Number(disp.weight) || 0;
    const b = Number(disp.bags) || 0;
    grp.weight = round2(grp.weight + w);
    grp.bags += b;
    grp.passRows.push({
      tpNumber: (disp.tpNumber || '').trim() || '-',
      date: fmtSlashDate(disp.date),
      rawDate: disp.date || '',
      weight: round2(w),
      bags: b,
    });
  }

  const doGroups = Array.from(groupMap.values())
    .map((grp) => ({
      ...grp,
      passRows: [...grp.passRows].sort((a, b) => {
        const dc = a.rawDate.localeCompare(b.rawDate);
        if (dc !== 0) return dc;
        return a.tpNumber.localeCompare(b.tpNumber, undefined, { numeric: true });
      }),
    }))
    .sort((a, b) => {
      const aFirst = a.passRows[0]?.rawDate || '';
      const bFirst = b.passRows[0]?.rawDate || '';
      if (aFirst !== bFirst) return aFirst.localeCompare(bFirst);
      return a.doNumber.localeCompare(b.doNumber, undefined, { numeric: true });
    })
    .map((grp, idx) => ({ ...grp, srNo: idx + 1 }));

  const totalDispatchWeight = round2(doGroups.reduce((s, g) => s + g.weight, 0));
  const totalDispatchBags = doGroups.reduce((s, g) => s + g.bags, 0);

  // Build profile lookup for isTribal fallback on tokens
  const profileTribalMap = new Map<string, boolean>();
  for (const prof of farmerProfiles) {
    const key = `${prof.season}__${(prof.paddyFarmerId || '').trim().toUpperCase()}`;
    if (typeof prof.isTribal === 'boolean') {
      profileTribalMap.set(key, prof.isTribal);
    }
  }

  // Category-wise (Tribal / Non-Tribal) season rows
  const targetSeasons: Array<{ code: string; name: string }> =
    selectedSeason === 'All'
      ? seasons.length > 0
        ? seasons.map((s) => ({ code: s.code, name: s.name }))
        : Array.from(
            new Set([
              ...purchases.map((p) => p.season),
              ...tokens.map((t) => t.season),
            ].filter(Boolean))
          ).map((code) => ({ code, name: code }))
      : [
          seasons.find((s) => s.code === selectedSeason) || {
            code: selectedSeason,
            name: selectedSeason,
          },
        ];

  const categoryRows: FormACategorySeasonRow[] = targetSeasons.map((s, idx) => {
    const sTokens = tokens.filter(
      (t) => t.season === s.code && inDateRange(t.purchaseDate)
    );
    if (sTokens.length > 0) {
      const tribalSet = new Set<string>();
      const nonTribalSet = new Set<string>();
      let tribalWeight = 0;
      let tribalAmount = 0;
      let nonTribalWeight = 0;
      let nonTribalAmount = 0;

      for (const tok of sTokens) {
        const fid = (tok.paddyFarmerId || tok.farmerName || tok.id).trim().toUpperCase();
        const profKey = `${tok.season}__${(tok.paddyFarmerId || '').trim().toUpperCase()}`;
        const isTribal =
          typeof tok.isTribal === 'boolean'
            ? tok.isTribal
            : profileTribalMap.get(profKey) ??
              (/आदिवासी|st\b/i.test(tok.farmerCategory || '') && !/गैर|बिगर|non/i.test(tok.farmerCategory || ''));

        const w = Number(tok.weightQtl) || 0;
        const rate = Number(tok.ratePerQtl) > 0 ? Number(tok.ratePerQtl) : mspRate;
        const amt = Number(tok.grossAmount) > 0 ? Number(tok.grossAmount) : round2(w * rate);

        if (isTribal) {
          tribalSet.add(fid);
          tribalWeight += w;
          tribalAmount += amt;
        } else {
          nonTribalSet.add(fid);
          nonTribalWeight += w;
          nonTribalAmount += amt;
        }
      }

      const tW = round2(tribalWeight);
      const nW = round2(nonTribalWeight);
      const tA = Math.round(tribalAmount);
      const nA = Math.round(nonTribalAmount);

      return {
        srNo: idx + 1,
        seasonCode: s.code,
        seasonLabel: s.name,
        commodityLabel: "धान 'क'",
        source: 'tokens',
        tribalFarmers: tribalSet.size,
        tribalWeight: tW,
        tribalAmount: tA,
        nonTribalFarmers: nonTribalSet.size,
        nonTribalWeight: nW,
        nonTribalAmount: nA,
        totalFarmers: tribalSet.size + nonTribalSet.size,
        totalWeight: round2(tW + nW),
        totalAmount: tA + nA,
      };
    }

    // Fallback: Paddy Purchase records (farmer counts + total weight; tribal/non-tribal weight split unavailable)
    const sPurchases = purchases.filter(
      (p) => p.season === s.code && inDateRange(p.date)
    );
    const tFarmers = sPurchases.reduce((sum, p) => sum + (Number(p.tribalMembers) || 0), 0);
    const nFarmers = sPurchases.reduce((sum, p) => sum + (Number(p.nonTribalMembers) || 0), 0);
    const totW = round2(
      sPurchases.reduce(
        (sum, p) =>
          sum +
          (Number(p.godownWeight) || 0) +
          (Number(p.shedWeight) || 0) +
          (Number(p.openWeight) || 0),
        0
      )
    );

    return {
      srNo: idx + 1,
      seasonCode: s.code,
      seasonLabel: s.name,
      commodityLabel: "धान 'क'",
      source: 'purchases_only',
      tribalFarmers: tFarmers,
      tribalWeight: null,
      tribalAmount: null,
      nonTribalFarmers: nFarmers,
      nonTribalWeight: null,
      nonTribalAmount: null,
      totalFarmers: tFarmers + nFarmers,
      totalWeight: totW,
      totalAmount: Math.round(totW * mspRate),
    };
  });

  return {
    totalPurchaseWeight,
    totalPurchaseBags,
    doGroups,
    totalDispatchWeight,
    totalDispatchBags,
    categoryRows,
  };
}
