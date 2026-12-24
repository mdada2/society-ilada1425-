import type { PaddyStockShift, PaddyStorageLocation } from '../types';

export const PADDY_LOCATION_LABELS_MR: Record<PaddyStorageLocation, string> = {
  godown: 'गोदाम',
  shed: 'शेड',
  open: 'उघड्यावर'
};

export interface PaddyLocationStock {
  godown: number;
  shed: number;
  open: number;
}

export interface PaddyCapacityStatus {
  stock: number;
  capacity: number;
  free: number;
  over: number;
  isOver: boolean;
  utilizationPct: number;
}

/**
 * Computes free or over-capacity status for a storage location.
 */
export const getCapacityStatus = (stock: number, capacity: number): PaddyCapacityStatus => {
  const safeStock = Math.max(0, Math.round(Number(stock) || 0));
  const safeCap = Math.max(0, Math.round(Number(capacity) || 0));
  const diff = safeCap - safeStock;
  const free = diff > 0 ? diff : 0;
  const over = diff < 0 ? Math.abs(diff) : 0;
  const utilizationPct = safeCap > 0 ? Math.round((safeStock / safeCap) * 100) : safeStock > 0 ? 100 : 0;
  return {
    stock: safeStock,
    capacity: safeCap,
    free,
    over,
    isOver: over > 0,
    utilizationPct
  };
};

/**
 * Applies stock shift records for the selected season without altering historical purchases.
 * Total bags invariant: (godown + shed + open) always equals the base total.
 */
export const applyPaddyStockShifts = (
  base: PaddyLocationStock,
  shifts: PaddyStockShift[] | undefined,
  seasonCode?: string,
  bagWeightQtl = 0.4
): {
  godown: number;
  shed: number;
  open: number;
  godownWeightDelta: number;
  shedWeightDelta: number;
  openWeightDelta: number;
  shiftDelta: PaddyLocationStock;
  totalShiftBags: number;
  relevantShifts: PaddyStockShift[];
} => {
  const list = Array.isArray(shifts) ? shifts : [];
  const relevantShifts = list
    .filter(s => {
      if (!s || s.fromLocation === s.toLocation) return false;
      const bags = Math.round(Number(s.bags) || 0);
      if (bags <= 0) return false;
      if (seasonCode && seasonCode !== 'all' && s.season !== seasonCode) return false;
      return true;
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const delta: PaddyLocationStock = { godown: 0, shed: 0, open: 0 };
  const weightDelta: PaddyLocationStock = { godown: 0, shed: 0, open: 0 };
  let totalShiftBags = 0;

  relevantShifts.forEach(s => {
    const bags = Math.round(Number(s.bags) || 0);
    const weight = Number(s.weightQtl) > 0 ? Number(s.weightQtl) : Number((bags * bagWeightQtl).toFixed(2));
    delta[s.fromLocation] -= bags;
    delta[s.toLocation] += bags;
    weightDelta[s.fromLocation] = Number((weightDelta[s.fromLocation] - weight).toFixed(2));
    weightDelta[s.toLocation] = Number((weightDelta[s.toLocation] + weight).toFixed(2));
    totalShiftBags += bags;
  });

  return {
    godown: Math.max(0, Math.round((Number(base.godown) || 0) + delta.godown)),
    shed: Math.max(0, Math.round((Number(base.shed) || 0) + delta.shed)),
    open: Math.max(0, Math.round((Number(base.open) || 0) + delta.open)),
    godownWeightDelta: weightDelta.godown,
    shedWeightDelta: weightDelta.shed,
    openWeightDelta: weightDelta.open,
    shiftDelta: delta,
    totalShiftBags,
    relevantShifts
  };
};

/**
 * Validates a proposed stock shift before saving.
 */
export const validatePaddyStockShift = (
  input: {
    fromLocation: PaddyStorageLocation;
    toLocation: PaddyStorageLocation;
    bags: number;
  },
  availableStock: PaddyLocationStock
): { ok: boolean; errorMr?: string } => {
  if (input.fromLocation === input.toLocation) {
    return { ok: false, errorMr: 'मूळ ठिकाण (From) आणि नवीन ठिकाण (To) वेगवेगळे निवडा.' };
  }
  const bags = Math.round(Number(input.bags) || 0);
  if (!Number.isFinite(bags) || bags <= 0) {
    return { ok: false, errorMr: 'कृपया वैध पोती संख्या टाका (0 पेक्षा जास्त).' };
  }
  const avail = Math.max(0, Math.round(Number(availableStock[input.fromLocation]) || 0));
  if (bags > avail) {
    const label = PADDY_LOCATION_LABELS_MR[input.fromLocation];
    return {
      ok: false,
      errorMr: `${label} मध्ये फक्त ${avail} पोती शिल्लक आहेत. त्यापेक्षा जास्त स्थलांतर करता येत नाही.`
    };
  }
  return { ok: true };
};
