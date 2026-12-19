import type {
  DispatchRecord,
  InventoryAdjustment,
  PaddyPurchaseRecord,
  PaddySeason,
} from '../types';
import { round2 } from './formAReportUtils.ts';

export interface FormFSeasonSummaryRow {
  srNo: number;
  seasonCode: string;
  seasonLabel: string;
  stockSource: 'opening_before_start' | 'season_purchases';
  openingBags: number;
  openingWeight: number;
  dispatchBags: number;
  dispatchWeight: number;
  auctionSaleBags: number;
  auctionSaleWeight: number;
  otherTransferBags: number;
  otherTransferWeight: number;
  totalOutBags: number;
  totalOutWeight: number;
  bookBalanceBags: number;
  bookBalanceWeight: number;
  actualBalanceBags: number | null;
  actualBalanceWeight: number | null;
  lossBags: number | null;
  lossWeight: number | null;
  lossPercent: number | null; // ratio 0..1 for Excel 0.00%
}

function sumPurchaseBags(list: PaddyPurchaseRecord[]): number {
  return list.reduce(
    (sum, p) =>
      sum +
      (Number(p.godownBags) || 0) +
      (Number(p.shedBags) || 0) +
      (Number(p.openBags) || 0),
    0
  );
}

function sumPurchaseWeight(list: PaddyPurchaseRecord[]): number {
  return list.reduce(
    (sum, p) =>
      sum +
      (Number(p.godownWeight) || 0) +
      (Number(p.shedWeight) || 0) +
      (Number(p.openWeight) || 0),
    0
  );
}

function sumDispatchBags(list: DispatchRecord[]): number {
  return list.reduce((sum, d) => sum + (Number(d.bags) || 0), 0);
}

function sumDispatchWeight(list: DispatchRecord[]): number {
  return list.reduce((sum, d) => sum + (Number(d.weight) || 0), 0);
}

function signedAdjustment(adj: InventoryAdjustment): { bags: number; weight: number } {
  if (
    adj.item !== 'PaddyGodown' &&
    adj.item !== 'PaddyShed' &&
    adj.item !== 'PaddyOpen'
  ) {
    return { bags: 0, weight: 0 };
  }
  const b = Number(adj.quantity) || 0;
  const w = Number(adj.weight) || 0;
  const isNegative =
    adj.type === 'Damage' ||
    (adj.type === 'Correction' && adj.correctionDirection === 'deduct');
  return isNegative ? { bags: -Math.abs(b), weight: -Math.abs(w) } : { bags: b, weight: w };
}

export function buildFormFSeasonSummaryRows(params: {
  selectedSeason: string;
  seasons: PaddySeason[];
  purchases: PaddyPurchaseRecord[];
  dispatches: DispatchRecord[];
  adjustments?: InventoryAdjustment[];
  startDate: string;
  endDate: string;
}): FormFSeasonSummaryRow[] {
  const {
    selectedSeason,
    seasons,
    purchases,
    dispatches,
    adjustments = [],
    startDate,
    endDate,
  } = params;

  const targetSeasons: PaddySeason[] =
    selectedSeason === 'All'
      ? seasons
      : seasons.filter((s) => s.code === selectedSeason);

  return targetSeasons.map((season, idx) => {
    const sPurchases = purchases.filter((p) => p.season === season.code);
    const sDispatches = dispatches.filter((d) => d.season === season.code);
    const sAdjust = adjustments.filter((a) => !a.season || a.season === season.code);

    const pBefore = startDate ? sPurchases.filter((p) => (p.date || '') < startDate) : [];
    const dBefore = startDate ? sDispatches.filter((d) => (d.date || '') < startDate) : [];
    const aBefore = startDate ? sAdjust.filter((a) => (a.date || '') < startDate) : [];

    const adjBeforeBags = aBefore.reduce((sum, a) => sum + signedAdjustment(a).bags, 0);
    const adjBeforeWeight = aBefore.reduce((sum, a) => sum + signedAdjustment(a).weight, 0);

    const openingBeforeBags = sumPurchaseBags(pBefore) + adjBeforeBags - sumDispatchBags(dBefore);
    const openingBeforeWeight = round2(
      sumPurchaseWeight(pBefore) + adjBeforeWeight - sumDispatchWeight(dBefore)
    );

    const pInRange = sPurchases.filter((p) => {
      const d = p.date || '';
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });
    const dInRange = sDispatches.filter((d) => {
      const dt = d.date || '';
      if (startDate && dt < startDate) return false;
      if (endDate && dt > endDate) return false;
      return true;
    });
    const aInRange = sAdjust.filter((a) => {
      const dt = a.date || '';
      if (startDate && dt < startDate) return false;
      if (endDate && dt > endDate) return false;
      return true;
    });

    const adjRangeBags = aInRange.reduce((sum, a) => sum + signedAdjustment(a).bags, 0);
    const adjRangeWeight = aInRange.reduce((sum, a) => sum + signedAdjustment(a).weight, 0);

    // If stock already carried over before startDate, use true opening balance; otherwise show total available season purchases
    const hasOpeningCarryover = openingBeforeBags > 0 || openingBeforeWeight > 0;
    const stockSource: FormFSeasonSummaryRow['stockSource'] = hasOpeningCarryover
      ? 'opening_before_start'
      : 'season_purchases';

    const openingBags = hasOpeningCarryover
      ? openingBeforeBags + sumPurchaseBags(pInRange) + adjRangeBags
      : sumPurchaseBags(pInRange) + adjRangeBags;
    const openingWeight = round2(
      hasOpeningCarryover
        ? openingBeforeWeight + sumPurchaseWeight(pInRange) + adjRangeWeight
        : sumPurchaseWeight(pInRange) + adjRangeWeight
    );

    const dispatchBags = sumDispatchBags(dInRange);
    const dispatchWeight = round2(sumDispatchWeight(dInRange));
    const totalOutBags = dispatchBags;
    const totalOutWeight = dispatchWeight;

    const bookBalanceBags = openingBags - totalOutBags;
    const bookBalanceWeight = round2(openingWeight - totalOutWeight);

    const hasActual =
      typeof season.actualBags === 'number' ||
      typeof season.actualWeight === 'number';
    const actualBalanceBags =
      typeof season.actualBags === 'number' ? season.actualBags : null;
    const actualBalanceWeight =
      typeof season.actualWeight === 'number' ? round2(season.actualWeight) : null;

    const lossBags = actualBalanceBags !== null ? bookBalanceBags - actualBalanceBags : null;
    const lossWeight =
      actualBalanceWeight !== null ? round2(bookBalanceWeight - actualBalanceWeight) : null;
    const lossPercent =
      lossWeight !== null && openingWeight > 0 ? lossWeight / openingWeight : null;

    return {
      srNo: idx + 1,
      seasonCode: season.code,
      seasonLabel: season.name || (season.type === 'rabi' ? 'रब्बी' : 'खरीप'),
      stockSource,
      openingBags,
      openingWeight,
      dispatchBags,
      dispatchWeight,
      auctionSaleBags: 0,
      auctionSaleWeight: 0,
      otherTransferBags: 0,
      otherTransferWeight: 0,
      totalOutBags,
      totalOutWeight,
      bookBalanceBags,
      bookBalanceWeight,
      actualBalanceBags: hasActual ? actualBalanceBags : null,
      actualBalanceWeight: hasActual ? actualBalanceWeight : null,
      lossBags,
      lossWeight,
      lossPercent,
    };
  });
}
