import type { PaddyDailyNoticeEntry, PaddyNoticeRecord } from '../types';

export interface SavedNoticeTokenSummary {
  tokenCount: number;
  actualBags: number;
  actualQtl: number;
  paidCount?: number;
}

export interface SavedNoticeExportFilters {
  startDate?: string;
  endDate?: string;
  village?: string;
  pendingOnly?: boolean;
}

export type SavedNoticeEntryStatusKey = 'pending' | 'partial' | 'completed';

export interface SavedNoticeSummaryRow {
  srNo: number;
  noticeId: string;
  noticeDate: string;
  noticeDateDisplay: string;
  village: string;
  season: string;
  totalFarmers: number;
  totalHector: number;
  noticedBags: number;
  estimatedQtl: number;
  tokenizedCount: number;
  partialCount: number;
  pendingCount: number;
  actualBags: number;
  actualQtl: number;
}

export interface SavedNoticeFarmerDetailRow {
  srNo: number;
  noticeId: string;
  noticeDate: string;
  noticeDateDisplay: string;
  village: string;
  paddyFarmerId: string;
  farmerName: string;
  hector: number;
  noticedBags: number;
  tokenCount: number;
  actualBags: number;
  actualQtl: number;
  bagsDiff: number;
  statusKey: SavedNoticeEntryStatusKey;
  statusLabel: string;
}

export interface SavedNoticeVillageSummaryRow {
  srNo: number;
  village: string;
  noticesCount: number;
  totalEntries: number;
  uniqueFarmers: number;
  tokenizedEntries: number;
  pendingEntries: number;
  noticedBags: number;
  actualBags: number;
  actualQtl: number;
}

export interface SavedNoticeExportStats {
  totalNotices: number;
  totalEntries: number;
  uniqueFarmers: number;
  tokenizedEntries: number;
  partialEntries: number;
  pendingEntries: number;
  totalHector: number;
  totalNoticeBags: number;
  totalEstimatedQtl: number;
  totalActualBags: number;
  totalActualQtl: number;
}

export interface SavedNoticeExportData {
  filteredNotices: PaddyNoticeRecord[];
  noticeSummaryRows: SavedNoticeSummaryRow[];
  farmerDetailRows: SavedNoticeFarmerDetailRow[];
  pendingFarmerRows: SavedNoticeFarmerDetailRow[];
  villageSummaryRows: SavedNoticeVillageSummaryRow[];
  stats: SavedNoticeExportStats;
}

const DEFAULT_BAG_WEIGHT_QTL = 0.4;

export const normalizeNoticeKey = (id?: string): string =>
  String(id || '').trim().toUpperCase();

export const normalizeVillageName = (village?: string, fallbackTitle?: string): string =>
  String(village || fallbackTitle || 'इतर').trim() || 'इतर';

export const formatIsoDateToDMY = (dateStr?: string): string => {
  const raw = String(dateStr || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!match) return raw || '-';
  return `${match[3]}/${match[2]}/${match[1]}`;
};

const resolveFarmerDedupKey = (entry: PaddyDailyNoticeEntry): string => {
  const pid = normalizeNoticeKey(entry.paddyFarmerId);
  if (pid) return `ID:${pid}`;
  const name = String(entry.farmerName || '').trim().toLowerCase();
  const village = String(entry.village || '').trim().toLowerCase();
  if (name) return `NAME:${name}|${village}`;
  return `ROW:${entry.id}`;
};

const getStatusLabel = (status: SavedNoticeEntryStatusKey): string => {
  if (status === 'completed') return 'पूर्ण';
  if (status === 'partial') return 'अर्धवट';
  return 'बाकी';
};

export const getAvailableVillagesFromNotices = (
  notices: PaddyNoticeRecord[],
  selectedSeason = 'ALL'
): string[] => {
  const seen = new Map<string, string>();
  notices.forEach(n => {
    if (n.noticeType !== 'daily_farmers') return;
    if (selectedSeason !== 'ALL' && n.season && n.season !== selectedSeason) return;
    const primary = String(n.village || '').trim();
    if (primary) {
      const k = primary.toLowerCase();
      if (!seen.has(k)) seen.set(k, primary);
    }
    (n.entries || []).forEach(e => {
      const v = String(e.village || '').trim();
      if (v) {
        const k = v.toLowerCase();
        if (!seen.has(k)) seen.set(k, v);
      }
    });
  });
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'mr'));
};

export interface BuildSavedNoticeExportInput {
  notices: PaddyNoticeRecord[];
  farmerTokenSummaryMap: Map<string, SavedNoticeTokenSummary>;
  bagWeightQtl?: number;
  selectedSeason?: string;
  filters?: SavedNoticeExportFilters;
}

export const buildSavedNoticeExportData = ({
  notices,
  farmerTokenSummaryMap,
  bagWeightQtl = DEFAULT_BAG_WEIGHT_QTL,
  selectedSeason = 'ALL',
  filters = {}
}: BuildSavedNoticeExportInput): SavedNoticeExportData => {
  const weightPerBag = Number(bagWeightQtl) > 0 ? Number(bagWeightQtl) : DEFAULT_BAG_WEIGHT_QTL;
  const startDate = String(filters.startDate || '').trim();
  const endDate = String(filters.endDate || '').trim();
  const villageFilter = String(filters.village || 'ALL').trim();
  const villageFilterNorm = villageFilter.toLowerCase();
  const pendingOnly = Boolean(filters.pendingOnly);

  const matchingNotices = notices
    .filter(n => {
      if (n.noticeType !== 'daily_farmers') return false;
      if (selectedSeason !== 'ALL' && n.season && n.season !== selectedSeason) return false;
      const nd = String(n.noticeDate || '').trim().slice(0, 10);
      if (startDate && nd && nd < startDate) return false;
      if (endDate && nd && nd > endDate) return false;
      if (villageFilter && villageFilter !== 'ALL') {
        const noticeVillage = normalizeVillageName(n.village, n.title).toLowerCase();
        const hasEntryInVillage = (n.entries || []).some(
          e => String(e.village || '').trim().toLowerCase() === villageFilterNorm
        );
        if (noticeVillage !== villageFilterNorm && !hasEntryInVillage) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const dateCmp = String(a.noticeDate || '').localeCompare(String(b.noticeDate || ''));
      if (dateCmp !== 0) return dateCmp;
      return normalizeVillageName(a.village, a.title).localeCompare(
        normalizeVillageName(b.village, b.title),
        'mr'
      );
    });

  const evalEntry = (entry: PaddyDailyNoticeEntry) => {
    const noticedBags = Math.round(Number(entry.bags) || 0);
    const key = normalizeNoticeKey(entry.paddyFarmerId);
    const tok = key ? farmerTokenSummaryMap.get(key) : undefined;
    const tokenCount = tok?.tokenCount || 0;
    const actualBags = Math.round(Number(tok?.actualBags) || 0);
    const actualQtl = Number((Number(tok?.actualQtl) || 0).toFixed(2));
    let statusKey: SavedNoticeEntryStatusKey = 'pending';
    if (tokenCount > 0) {
      statusKey = noticedBags > 0 && actualBags < noticedBags ? 'partial' : 'completed';
    }
    return {
      noticedBags,
      tokenCount,
      actualBags,
      actualQtl,
      bagsDiff: actualBags - noticedBags,
      statusKey
    };
  };

  const filteredNotices: PaddyNoticeRecord[] = [];
  const noticeSummaryRows: SavedNoticeSummaryRow[] = [];
  const allFarmerRows: SavedNoticeFarmerDetailRow[] = [];
  const villageBuckets = new Map<
    string,
    {
      village: string;
      noticeIds: Set<string>;
      totalEntries: number;
      uniqueFarmerKeys: Set<string>;
      countedActualKeys: Set<string>;
      tokenizedEntries: number;
      pendingEntries: number;
      noticedBags: number;
      actualBags: number;
      actualQtl: number;
    }
  >();

  const globalUniqueFarmerKeys = new Set<string>();
  const globalCountedActualKeys = new Set<string>();
  let globalTotalHector = 0;
  let globalTotalNoticeBags = 0;
  let globalTotalActualBags = 0;
  let globalTotalActualQtl = 0;
  let globalTokenizedEntries = 0;
  let globalPartialEntries = 0;
  let globalPendingEntries = 0;

  matchingNotices.forEach(notice => {
    const rawEntries = notice.entries || [];
    const noticeVillage = normalizeVillageName(notice.village, notice.title);

    const villageFilteredEntries =
      villageFilter && villageFilter !== 'ALL'
        ? rawEntries.filter(e => {
            const ev = String(e.village || noticeVillage).trim().toLowerCase();
            return ev === villageFilterNorm || noticeVillage.toLowerCase() === villageFilterNorm;
          })
        : rawEntries;

    const evaluated = villageFilteredEntries.map(entry => ({
      entry,
      comp: evalEntry(entry)
    }));

    const kept = pendingOnly
      ? evaluated.filter(item => item.comp.statusKey === 'pending')
      : evaluated;

    if (pendingOnly && kept.length === 0) return;

    filteredNotices.push(notice);

    const noticeCountedActualKeys = new Set<string>();
    let nHector = 0;
    let nBags = 0;
    let nTokenized = 0;
    let nPartial = 0;
    let nPending = 0;
    let nActualBags = 0;
    let nActualQtl = 0;

    kept.forEach(({ entry, comp }) => {
      const entryVillage = String(entry.village || noticeVillage).trim() || noticeVillage;
      const ha = Number(entry.hector) || 0;
      const dedupKey = resolveFarmerDedupKey(entry);
      const pidNorm = normalizeNoticeKey(entry.paddyFarmerId);

      nHector += ha;
      nBags += comp.noticedBags;
      globalTotalHector += ha;
      globalTotalNoticeBags += comp.noticedBags;
      globalUniqueFarmerKeys.add(dedupKey);

      if (comp.statusKey === 'pending') {
        nPending += 1;
        globalPendingEntries += 1;
      } else {
        nTokenized += 1;
        globalTokenizedEntries += 1;
        if (comp.statusKey === 'partial') {
          nPartial += 1;
          globalPartialEntries += 1;
        }
        if (pidNorm && !noticeCountedActualKeys.has(pidNorm)) {
          noticeCountedActualKeys.add(pidNorm);
          nActualBags += comp.actualBags;
          nActualQtl += comp.actualQtl;
        }
        if (pidNorm && !globalCountedActualKeys.has(pidNorm)) {
          globalCountedActualKeys.add(pidNorm);
          globalTotalActualBags += comp.actualBags;
          globalTotalActualQtl += comp.actualQtl;
        }
      }

      const detailRow: SavedNoticeFarmerDetailRow = {
        srNo: allFarmerRows.length + 1,
        noticeId: notice.id,
        noticeDate: notice.noticeDate || '',
        noticeDateDisplay: formatIsoDateToDMY(notice.noticeDate),
        village: entryVillage,
        paddyFarmerId: entry.paddyFarmerId || '',
        farmerName: entry.farmerName || '',
        hector: Number(ha.toFixed(2)),
        noticedBags: comp.noticedBags,
        tokenCount: comp.tokenCount,
        actualBags: comp.actualBags,
        actualQtl: comp.actualQtl,
        bagsDiff: comp.bagsDiff,
        statusKey: comp.statusKey,
        statusLabel: getStatusLabel(comp.statusKey)
      };
      allFarmerRows.push(detailRow);

      // Village bucket aggregation
      const vKey = entryVillage.toLowerCase();
      let bucket = villageBuckets.get(vKey);
      if (!bucket) {
        bucket = {
          village: entryVillage,
          noticeIds: new Set<string>(),
          totalEntries: 0,
          uniqueFarmerKeys: new Set<string>(),
          countedActualKeys: new Set<string>(),
          tokenizedEntries: 0,
          pendingEntries: 0,
          noticedBags: 0,
          actualBags: 0,
          actualQtl: 0
        };
        villageBuckets.set(vKey, bucket);
      }
      bucket.noticeIds.add(notice.id);
      bucket.totalEntries += 1;
      bucket.uniqueFarmerKeys.add(dedupKey);
      bucket.noticedBags += comp.noticedBags;
      if (comp.statusKey === 'pending') {
        bucket.pendingEntries += 1;
      } else {
        bucket.tokenizedEntries += 1;
        if (pidNorm && !bucket.countedActualKeys.has(pidNorm)) {
          bucket.countedActualKeys.add(pidNorm);
          bucket.actualBags += comp.actualBags;
          bucket.actualQtl += comp.actualQtl;
        }
      }
    });

    // Ensure notice with 0 entries (when not pendingOnly) still appears in village bucket
    if (kept.length === 0 && !pendingOnly) {
      const vKey = noticeVillage.toLowerCase();
      if (!villageBuckets.has(vKey)) {
        villageBuckets.set(vKey, {
          village: noticeVillage,
          noticeIds: new Set<string>([notice.id]),
          totalEntries: 0,
          uniqueFarmerKeys: new Set<string>(),
          countedActualKeys: new Set<string>(),
          tokenizedEntries: 0,
          pendingEntries: 0,
          noticedBags: 0,
          actualBags: 0,
          actualQtl: 0
        });
      } else {
        villageBuckets.get(vKey)!.noticeIds.add(notice.id);
      }
    }

    noticeSummaryRows.push({
      srNo: noticeSummaryRows.length + 1,
      noticeId: notice.id,
      noticeDate: notice.noticeDate || '',
      noticeDateDisplay: formatIsoDateToDMY(notice.noticeDate),
      village: noticeVillage,
      season: notice.season || '',
      totalFarmers: kept.length,
      totalHector: Number(nHector.toFixed(2)),
      noticedBags: nBags,
      estimatedQtl: Number((nBags * weightPerBag).toFixed(2)),
      tokenizedCount: nTokenized,
      partialCount: nPartial,
      pendingCount: nPending,
      actualBags: nActualBags,
      actualQtl: Number(nActualQtl.toFixed(2))
    });
  });

  const pendingFarmerRows = allFarmerRows
    .filter(r => r.statusKey === 'pending')
    .map((r, idx) => ({ ...r, srNo: idx + 1 }));

  const villageSummaryRows: SavedNoticeVillageSummaryRow[] = Array.from(villageBuckets.values())
    .sort((a, b) => a.village.localeCompare(b.village, 'mr'))
    .map((b, idx) => ({
      srNo: idx + 1,
      village: b.village,
      noticesCount: b.noticeIds.size,
      totalEntries: b.totalEntries,
      uniqueFarmers: b.uniqueFarmerKeys.size,
      tokenizedEntries: b.tokenizedEntries,
      pendingEntries: b.pendingEntries,
      noticedBags: b.noticedBags,
      actualBags: b.actualBags,
      actualQtl: Number(b.actualQtl.toFixed(2))
    }));

  const stats: SavedNoticeExportStats = {
    totalNotices: filteredNotices.length,
    totalEntries: allFarmerRows.length,
    uniqueFarmers: globalUniqueFarmerKeys.size,
    tokenizedEntries: globalTokenizedEntries,
    partialEntries: globalPartialEntries,
    pendingEntries: globalPendingEntries,
    totalHector: Number(globalTotalHector.toFixed(2)),
    totalNoticeBags: globalTotalNoticeBags,
    totalEstimatedQtl: Number((globalTotalNoticeBags * weightPerBag).toFixed(2)),
    totalActualBags: globalTotalActualBags,
    totalActualQtl: Number(globalTotalActualQtl.toFixed(2))
  };

  return {
    filteredNotices,
    noticeSummaryRows,
    farmerDetailRows: allFarmerRows,
    pendingFarmerRows,
    villageSummaryRows,
    stats
  };
};
