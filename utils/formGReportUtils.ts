import type {
  DispatchRecord,
  FormGActualEntry,
  GunnyInwardSource,
  InventoryAdjustment,
  PaddyPurchaseRecord,
} from '../types';
import { fmtSlashDate } from './formAReportUtils.ts';

export type FormGRowKey = 'old_usable' | 'old_torn' | 'new_sbt' | 'used_once' | 'used_torn';

export interface FormGInwardRow {
  srNo: number;
  date: string; // DD/MM/YYYY
  rawDate: string;
  truckNumber: string;
  sourceName: string;
  bagLabel: string;
  newQty: number;
  usedOnceQty: number;
  oldOrUsableQty: number;
  totalQty: number;
}

export interface FormGOutwardRow {
  srNo: number;
  date: string; // DD/MM/YYYY
  rawDate: string;
  truckNumber: string;
  destinationName: string; // Mill name
  bagLabel: string;
  newQty: number;
  oldQty: number;
  usedOnceQty: number;
  totalQty: number;
}

export interface FormGMainRow {
  srNo: number;
  key: FormGRowKey;
  label: string;
  // Opening balance (3, 4, 5)
  openingFilled: number;
  openingEmpty: number;
  openingTotal: number;
  // Inward sources (6..15)
  govtEmpty: number;           // 6
  govtFilled: number;          // 7
  hoEtenderEmpty: number;      // 8
  hoEtenderFarmerEmpty: number;// 9
  millingPaddyEmpty: number;   // 10
  millingRiceFilled: number;   // 11
  riceMillEmpty: number;       // 12
  riceMillExtraEmpty: number;  // 13
  centerEmpty: number;         // 14
  centerFilled: number;        // 15
  // Total Inward (16, 17, 18)
  totalInFilled: number;
  totalInEmpty: number;
  totalInTotal: number;
  // Optional rice / auction out (19..22)
  sbtRiceOut: number;
  sbtMaizeOut: number;
  auctionFilled: number;
  auctionEmpty: number;
  // Outward (23..30)
  otherCenterEmptyA: number;   // 23
  otherCenterEmptyB: number;   // 24
  millingFilled: number;       // 25
  millingEmpty: number;        // 26
  farmerDistEmpty: number;     // 27
  farmerDistFilled: number;    // 28
  totalOutFilled: number;      // 29 = 25 + 27 (matches official PDF Form G)
  totalOutEmpty: number;       // 30 = 23 + 24 + 26 + 28
  // Book Balance (31, 32, 33)
  bookFilled: number;          // 31 = 16 - 25
  bookEmpty: number;           // 32 = 17 - 27 - 23 - 24 - 26
  bookTotal: number;           // 33 = 31 + 32
  // Actual physical balance (34, 35, 36)
  actualFilled: number | null;
  actualEmpty: number | null;
  actualTotal: number | null;
  // Shortage / Excess (37, 38, 39)
  diffQty: number | null;      // 37 = 36 - 33
  shortageValue: number | null;// 38
  remark: string;              // 39
}

export interface FormGDataSummary {
  inwardRows: FormGInwardRow[];
  outwardRows: FormGOutwardRow[];
  mainRows: FormGMainRow[];
}

export const FORM_G_ROW_DEFS: Array<{ key: FormGRowKey; srNo: number; label: string }> = [
  { key: 'old_usable', srNo: 1, label: 'वापरण्यास योग्य जुना' },
  { key: 'old_torn', srNo: 2, label: 'फाटका निरोपयोगी' },
  { key: 'new_sbt', srNo: 3, label: 'नविन SBT बारदाना' },
  { key: 'used_once', srNo: 4, label: 'एकदा वापरलेला' },
  { key: 'used_torn', srNo: 5, label: 'फाटका निरोपयोगी' },
];

function isGunnyAdjustment(adj: InventoryAdjustment): boolean {
  return (
    adj.item === 'NewBags' ||
    adj.item === 'OldBags' ||
    adj.item === 'UsedOnceBags' ||
    adj.item === 'DamagedBags'
  );
}

function getSignedQty(adj: InventoryAdjustment): number {
  const q = Math.abs(Number(adj.quantity) || 0);
  const isNeg =
    adj.type === 'Damage' ||
    (adj.type === 'Correction' && adj.correctionDirection === 'deduct');
  return isNeg ? -q : q;
}

export function classifyAdjustmentRowKey(adj: InventoryAdjustment): FormGRowKey {
  if (adj.item === 'NewBags') return 'new_sbt';
  if (adj.item === 'OldBags') return 'old_usable';
  if (adj.item === 'UsedOnceBags') return 'used_once';
  const lbl = `${adj.bagConditionLabel || ''} ${adj.reason || ''}`;
  if (/एकदा|used/i.test(lbl)) return 'used_torn';
  return 'old_torn';
}

function getBagShortLabel(adj: InventoryAdjustment): string {
  if (adj.bagConditionLabel?.trim()) return adj.bagConditionLabel.trim();
  switch (adj.item) {
    case 'NewBags': return 'नविन SBT';
    case 'OldBags': return 'जुना योग्य';
    case 'UsedOnceBags': return 'एकदा वापरलेला';
    case 'DamagedBags': return 'फाटका';
    default: return '';
  }
}

export function buildFormGData(params: {
  selectedSeason: string;
  purchases: PaddyPurchaseRecord[];
  dispatches: DispatchRecord[];
  adjustments: InventoryAdjustment[];
  startDate?: string;
  endDate?: string;
  actualsMap?: Record<string, FormGActualEntry>;
}): FormGDataSummary {
  const {
    selectedSeason,
    purchases,
    dispatches,
    adjustments,
    startDate,
    endDate,
    actualsMap = {},
  } = params;

  const inSeason = (season?: string) =>
    selectedSeason === 'All' || !season || season === selectedSeason;

  const inDateRange = (date?: string) => {
    const d = (date || '').trim();
    if (!d) return true;
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  // Helper buckets keyed by FormGRowKey
  const makeRowMap = (): Record<FormGRowKey, FormGMainRow> => {
    const map = {} as Record<FormGRowKey, FormGMainRow>;
    for (const def of FORM_G_ROW_DEFS) {
      map[def.key] = {
        srNo: def.srNo,
        key: def.key,
        label: def.label,
        openingFilled: 0,
        openingEmpty: 0,
        openingTotal: 0,
        govtEmpty: 0,
        govtFilled: 0,
        hoEtenderEmpty: 0,
        hoEtenderFarmerEmpty: 0,
        millingPaddyEmpty: 0,
        millingRiceFilled: 0,
        riceMillEmpty: 0,
        riceMillExtraEmpty: 0,
        centerEmpty: 0,
        centerFilled: 0,
        totalInFilled: 0,
        totalInEmpty: 0,
        totalInTotal: 0,
        sbtRiceOut: 0,
        sbtMaizeOut: 0,
        auctionFilled: 0,
        auctionEmpty: 0,
        otherCenterEmptyA: 0,
        otherCenterEmptyB: 0,
        millingFilled: 0,
        millingEmpty: 0,
        farmerDistEmpty: 0,
        farmerDistFilled: 0,
        totalOutFilled: 0,
        totalOutEmpty: 0,
        bookFilled: 0,
        bookEmpty: 0,
        bookTotal: 0,
        actualFilled: null,
        actualEmpty: null,
        actualTotal: null,
        diffQty: null,
        shortageValue: null,
        remark: '',
      };
    }
    return map;
  };

  const rowsByKey = makeRowMap();
  const inwardRows: FormGInwardRow[] = [];

  const relevantAdjustments = adjustments
    .filter((a) => isGunnyAdjustment(a) && inSeason(a.season))
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.timestamp || 0) - (b.timestamp || 0));

  for (const adj of relevantAdjustments) {
    const key = classifyAdjustmentRowKey(adj);
    const row = rowsByKey[key];
    const signedQty = getSignedQty(adj);
    const dt = (adj.date || '').trim();
    const isBeforeStart = Boolean(startDate && dt && dt < startDate);

    if (isBeforeStart || adj.type === 'OpeningStock') {
      // Opening stock or historical carryover before startDate
      row.openingEmpty += signedQty;
      continue;
    }

    if (!inDateRange(dt)) continue;

    if (signedQty > 0) {
      const src: GunnyInwardSource = adj.inwardSource || 'procurement_center';
      if (src === 'govt_supplied') row.govtEmpty += signedQty;
      else if (src === 'ho_etender') row.hoEtenderEmpty += signedQty;
      else if (src === 'milling_center') row.millingPaddyEmpty += signedQty;
      else if (src === 'rice_mill') row.riceMillEmpty += signedQty;
      else row.centerEmpty += signedQty;

      if (!adj.isInternalTransfer) {
        inwardRows.push({
          srNo: inwardRows.length + 1,
          date: fmtSlashDate(dt),
          rawDate: dt,
          truckNumber: (adj.truckNumber || '').trim() || '-',
          sourceName: (adj.sourceName || '').trim() || (adj.reason || '').trim() || '-',
          bagLabel: getBagShortLabel(adj),
          newQty: adj.item === 'NewBags' ? signedQty : 0,
          usedOnceQty: adj.item === 'UsedOnceBags' ? signedQty : 0,
          oldOrUsableQty: adj.item === 'OldBags' || adj.item === 'DamagedBags' ? signedQty : 0,
          totalQty: signedQty,
        });
      }
    } else if (signedQty < 0) {
      // Deductions / damages reduce empty stock cleanly
      row.centerEmpty += signedQty;
    }
  }

  // Purchases -> farmer bag distribution (27)
  const relevantPurchases = purchases.filter(
    (p) => (selectedSeason === 'All' || p.season === selectedSeason)
  );
  for (const p of relevantPurchases) {
    const dt = (p.date || '').trim();
    if (startDate && dt && dt < startDate) {
      rowsByKey.new_sbt.openingEmpty -= Number(p.newBags) || 0;
      rowsByKey.old_usable.openingEmpty -= Number(p.oldBags) || 0;
      rowsByKey.used_once.openingEmpty -= Number(p.usedOnceBags) || 0;
      continue;
    }
    if (!inDateRange(dt)) continue;
    rowsByKey.new_sbt.farmerDistEmpty += Number(p.newBags) || 0;
    rowsByKey.old_usable.farmerDistEmpty += Number(p.oldBags) || 0;
    rowsByKey.used_once.farmerDistEmpty += Number(p.usedOnceBags) || 0;
  }

  // Dispatches -> outward supporting rows + milling filled (25)
  const relevantDispatches = dispatches
    .filter((d) => (selectedSeason === 'All' || d.season === selectedSeason))
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.timestamp || 0) - (b.timestamp || 0));

  const outwardRows: FormGOutwardRow[] = [];
  for (const d of relevantDispatches) {
    const dt = (d.date || '').trim();
    const nB = Number(d.newBagsUsed) || 0;
    const oB = Number(d.oldBagsUsed) || 0;
    const uB = Number(d.usedOnceBagsUsed) || 0;

    if (startDate && dt && dt < startDate) {
      rowsByKey.new_sbt.openingFilled -= nB;
      rowsByKey.old_usable.openingFilled -= oB;
      rowsByKey.used_once.openingFilled -= uB;
      continue;
    }
    if (!inDateRange(dt)) continue;

    rowsByKey.new_sbt.millingFilled += nB;
    rowsByKey.old_usable.millingFilled += oB;
    rowsByKey.used_once.millingFilled += uB;

    const totalB = nB + oB + uB;
    if (totalB > 0) {
      outwardRows.push({
        srNo: outwardRows.length + 1,
        date: fmtSlashDate(dt),
        rawDate: dt,
        truckNumber: (d.truckNumber || '').trim() || '-',
        destinationName: (d.millName || '').trim() || '-',
        bagLabel: '',
        newQty: nB,
        oldQty: oB,
        usedOnceQty: uB,
        totalQty: totalB,
      });
    }
  }

  // Finalize totals + apply saved actual physical balances
  const mainRows = FORM_G_ROW_DEFS.map((def) => {
    const r = rowsByKey[def.key];
    r.openingTotal = r.openingFilled + r.openingEmpty;
    r.totalInFilled = r.openingFilled + r.govtFilled + r.millingRiceFilled + r.centerFilled;
    r.totalInEmpty =
      r.openingEmpty +
      r.govtEmpty +
      r.hoEtenderEmpty +
      r.hoEtenderFarmerEmpty +
      r.millingPaddyEmpty +
      r.riceMillEmpty +
      r.riceMillExtraEmpty +
      r.centerEmpty;
    r.totalInTotal = r.totalInFilled + r.totalInEmpty;

    r.totalOutFilled = r.millingFilled + r.farmerDistEmpty;
    r.totalOutEmpty = r.otherCenterEmptyA + r.otherCenterEmptyB + r.millingEmpty + r.farmerDistFilled;

    r.bookFilled = r.totalInFilled - r.millingFilled;
    r.bookEmpty = r.totalInEmpty - r.farmerDistEmpty - r.otherCenterEmptyA - r.otherCenterEmptyB - r.millingEmpty;
    r.bookTotal = r.bookFilled + r.bookEmpty;

    const actual = actualsMap[def.key];
    if (actual) {
      const hasF = typeof actual.filled === 'number';
      const hasE = typeof actual.empty === 'number';
      if (hasF || hasE) {
        r.actualFilled = hasF ? actual.filled! : 0;
        r.actualEmpty = hasE ? actual.empty! : 0;
        r.actualTotal = r.actualFilled + r.actualEmpty;
        r.diffQty = r.actualTotal - r.bookTotal;
      }
      if (typeof actual.shortageValue === 'number') {
        r.shortageValue = actual.shortageValue;
      }
      if (actual.remark) {
        r.remark = actual.remark;
      }
    }

    return r;
  });

  return { inwardRows, outwardRows, mainRows };
}
