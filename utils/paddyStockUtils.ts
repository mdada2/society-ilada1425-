import { DispatchRecord, InventoryAdjustment, PaddyPurchaseRecord, PaddySeason } from '../types';

export interface StorageStockBucket {
    bags: number;
    weight: number;
    purchaseBags: number;
    purchaseWeight: number;
    dispatchBags: number;
    dispatchWeight: number;
    adjustmentBags: number;
    adjustmentWeight: number;
}

export interface GunnyBagSummary {
    receivedGross: number;
    damageAndDeduct: number;
    receivedNet: number;
    usedInPurchase: number;
    remainingEmpty: number;
    dispatchedWithPaddy: number;
}

export interface PaddyStockSummary {
    godown: StorageStockBucket;
    shed: StorageStockBucket;
    open: StorageStockBucket;
    purchaseTotal: { bags: number; weight: number };
    dispatchTotal: { bags: number; weight: number };
    adjustmentTotal: { bags: number; weight: number };
    closingTotal: { bags: number; weight: number };
    gunnyBags: {
        newBags: GunnyBagSummary;
        oldBags: GunnyBagSummary;
        usedOnceBags: GunnyBagSummary;
    };
}

export interface DOUsageStats {
    bags: number;
    weight: number;
}

export interface ComputePaddyStockParams {
    paddyPurchases: PaddyPurchaseRecord[];
    dispatches: DispatchRecord[];
    inventoryAdjustments: InventoryAdjustment[];
    paddySeasons?: PaddySeason[];
    seasonCode?: string;
    excludePurchaseId?: string | null;
    excludeDispatchId?: string | null;
    excludeAdjustmentId?: string | null;
}

/**
 * Returns the signed delta (positive for inward/add, negative for damage/deduct)
 * for an inventory adjustment record.
 */
export function getAdjustmentSignedDelta(adj: InventoryAdjustment): { bags: number; weight: number } {
    const rawQty = Number(adj.quantity) || 0;
    const rawWeight = Number(adj.weight) || 0;
    const isDeduction =
        adj.type === 'Damage' ||
        (adj.type === 'Correction' && adj.correctionDirection === 'deduct');

    if (isDeduction) {
        return {
            bags: rawQty ? -Math.abs(rawQty) : 0,
            weight: rawWeight ? -Math.abs(rawWeight) : 0,
        };
    }

    return {
        bags: rawQty,
        weight: rawWeight,
    };
}

/**
 * Finds the season code whose [startDate, endDate] range covers a given ISO date.
 */
export function getSeasonCodeForDate(date: string, seasons: PaddySeason[] = []): string | undefined {
    if (!date || seasons.length === 0) return undefined;
    const matched = seasons.find(s => s.startDate && s.endDate && date >= s.startDate && date <= s.endDate);
    return matched?.code;
}

/**
 * Matches an inventory adjustment to a target season code.
 * Prefers explicit `adj.season` and falls back to date range matching for legacy records.
 */
export function doesAdjustmentMatchSeason(
    adj: InventoryAdjustment,
    seasonCode?: string,
    seasons: PaddySeason[] = []
): boolean {
    if (!seasonCode || seasonCode === 'all' || seasonCode === 'All') {
        return true;
    }

    const normalizedTarget = seasonCode.trim();
    if (!normalizedTarget) {
        return true;
    }

    if (adj.season && adj.season.trim() !== '') {
        return adj.season.trim() === normalizedTarget;
    }

    return getSeasonCodeForDate(adj.date, seasons) === normalizedTarget;
}

function emptyBucket(): StorageStockBucket {
    return {
        bags: 0,
        weight: 0,
        purchaseBags: 0,
        purchaseWeight: 0,
        dispatchBags: 0,
        dispatchWeight: 0,
        adjustmentBags: 0,
        adjustmentWeight: 0,
    };
}

function emptyGunnySummary(): GunnyBagSummary {
    return {
        receivedGross: 0,
        damageAndDeduct: 0,
        receivedNet: 0,
        usedInPurchase: 0,
        remainingEmpty: 0,
        dispatchedWithPaddy: 0,
    };
}

function matchesSeasonCode(recordSeason: string | undefined, targetSeason: string): boolean {
    if (!targetSeason || targetSeason === 'all' || targetSeason === 'All') {
        return true;
    }
    return (recordSeason || '').trim() === targetSeason.trim();
}

/**
 * Computes consistent storage-wise paddy stock and gunny bag balances across
 * Purchases, Dispatches, and Inventory Adjustments (OpeningStock, NewStock, Damage, Correction).
 */
export function computePaddyStockSummary(params: ComputePaddyStockParams): PaddyStockSummary {
    const {
        paddyPurchases = [],
        dispatches = [],
        inventoryAdjustments = [],
        paddySeasons = [],
        seasonCode = 'all',
        excludePurchaseId = null,
        excludeDispatchId = null,
        excludeAdjustmentId = null,
    } = params;

    const godown = emptyBucket();
    const shed = emptyBucket();
    const open = emptyBucket();

    const newBags = emptyGunnySummary();
    const oldBags = emptyGunnySummary();
    const usedOnceBags = emptyGunnySummary();

    const targetSeason = (seasonCode || 'all').trim();

    for (const p of paddyPurchases) {
        if (excludePurchaseId && p.id === excludePurchaseId) continue;
        if (!matchesSeasonCode(p.season, targetSeason)) continue;

        godown.purchaseBags += Number(p.godownBags) || 0;
        godown.purchaseWeight += Number(p.godownWeight) || 0;

        shed.purchaseBags += Number(p.shedBags) || 0;
        shed.purchaseWeight += Number(p.shedWeight) || 0;

        open.purchaseBags += Number(p.openBags) || 0;
        open.purchaseWeight += Number(p.openWeight) || 0;

        newBags.usedInPurchase += Number(p.newBags) || 0;
        oldBags.usedInPurchase += Number(p.oldBags) || 0;
        usedOnceBags.usedInPurchase += Number(p.usedOnceBags) || 0;
    }

    for (const d of dispatches) {
        if (excludeDispatchId && d.id === excludeDispatchId) continue;
        const effectiveSeason = (d.season || '').trim() || getSeasonCodeForDate(d.date, paddySeasons) || '';
        if (!matchesSeasonCode(effectiveSeason, targetSeason)) continue;

        const bags = Number(d.bags) || 0;
        const weight = Number(d.weight) || 0;

        if (d.storageSource === 'Godown') {
            godown.dispatchBags += bags;
            godown.dispatchWeight += weight;
        } else if (d.storageSource === 'Shed') {
            shed.dispatchBags += bags;
            shed.dispatchWeight += weight;
        } else if (d.storageSource === 'Open') {
            open.dispatchBags += bags;
            open.dispatchWeight += weight;
        }

        newBags.dispatchedWithPaddy += Number(d.newBagsUsed) || 0;
        oldBags.dispatchedWithPaddy += Number(d.oldBagsUsed) || 0;
        usedOnceBags.dispatchedWithPaddy += Number(d.usedOnceBagsUsed) || 0;
    }

    const storageMap: Record<'PaddyGodown' | 'PaddyShed' | 'PaddyOpen', StorageStockBucket> = {
        PaddyGodown: godown,
        PaddyShed: shed,
        PaddyOpen: open,
    };

    const gunnyMap: Record<'NewBags' | 'OldBags' | 'UsedOnceBags', GunnyBagSummary> = {
        NewBags: newBags,
        OldBags: oldBags,
        UsedOnceBags: usedOnceBags,
    };

    for (const adj of inventoryAdjustments) {
        if (excludeAdjustmentId && adj.id === excludeAdjustmentId) continue;
        if (!doesAdjustmentMatchSeason(adj, targetSeason, paddySeasons)) continue;

        const delta = getAdjustmentSignedDelta(adj);

        if (adj.item === 'PaddyGodown' || adj.item === 'PaddyShed' || adj.item === 'PaddyOpen') {
            const bucket = storageMap[adj.item];
            bucket.adjustmentBags += delta.bags;
            bucket.adjustmentWeight += delta.weight;
        } else if (adj.item === 'NewBags' || adj.item === 'OldBags' || adj.item === 'UsedOnceBags') {
            const gunny = gunnyMap[adj.item];
            if (delta.bags >= 0) {
                gunny.receivedGross += delta.bags;
            } else {
                gunny.damageAndDeduct += Math.abs(delta.bags);
            }
            gunny.receivedNet += delta.bags;
        }
    }

    for (const bucket of [godown, shed, open]) {
        bucket.bags = bucket.purchaseBags + bucket.adjustmentBags - bucket.dispatchBags;
        bucket.weight = bucket.purchaseWeight + bucket.adjustmentWeight - bucket.dispatchWeight;
    }

    for (const gunny of [newBags, oldBags, usedOnceBags]) {
        gunny.remainingEmpty = gunny.receivedNet - gunny.usedInPurchase;
    }

    const purchaseTotal = {
        bags: godown.purchaseBags + shed.purchaseBags + open.purchaseBags,
        weight: godown.purchaseWeight + shed.purchaseWeight + open.purchaseWeight,
    };
    const dispatchTotal = {
        bags: godown.dispatchBags + shed.dispatchBags + open.dispatchBags,
        weight: godown.dispatchWeight + shed.dispatchWeight + open.dispatchWeight,
    };
    const adjustmentTotal = {
        bags: godown.adjustmentBags + shed.adjustmentBags + open.adjustmentBags,
        weight: godown.adjustmentWeight + shed.adjustmentWeight + open.adjustmentWeight,
    };
    const closingTotal = {
        bags: godown.bags + shed.bags + open.bags,
        weight: godown.weight + shed.weight + open.weight,
    };

    return {
        godown,
        shed,
        open,
        purchaseTotal,
        dispatchTotal,
        adjustmentTotal,
        closingTotal,
        gunnyBags: {
            newBags,
            oldBags,
            usedOnceBags,
        },
    };
}

export function makeDOStatsKey(season: string | undefined, doNumber: string | undefined): string {
    return `${(season || '').trim()}__${(doNumber || '').trim().toUpperCase()}`;
}

/**
 * Aggregates dispatched bags and weight grouped by normalized (season + doNumber).
 */
export function computeDOStatsMap(
    dispatches: DispatchRecord[],
    paddySeasons: PaddySeason[] = [],
    excludeDispatchId?: string | null
): Record<string, DOUsageStats> {
    const stats: Record<string, DOUsageStats> = {};

    for (const d of dispatches) {
        if (excludeDispatchId && d.id === excludeDispatchId) continue;
        if (!d.doNumber || !d.doNumber.trim()) continue;

        const effectiveSeason = (d.season || '').trim() || getSeasonCodeForDate(d.date, paddySeasons) || '';
        const key = makeDOStatsKey(effectiveSeason, d.doNumber);
        if (!stats[key]) {
            stats[key] = { bags: 0, weight: 0 };
        }
        stats[key].bags += Number(d.bags) || 0;
        stats[key].weight += Number(d.weight) || 0;
    }

    return stats;
}

/**
 * Looks up aggregated dispatched bags and weight for a given season and D.O. number.
 */
export function lookupDOStats(
    statsMap: Record<string, DOUsageStats>,
    season: string | undefined,
    doNumber: string | undefined
): DOUsageStats {
    if (!doNumber || !doNumber.trim()) return { bags: 0, weight: 0 };
    return statsMap[makeDOStatsKey(season, doNumber)] || { bags: 0, weight: 0 };
}
