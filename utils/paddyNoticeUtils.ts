import {
  Member,
  PaddyDailyNoticeEntry,
  PaddyFarmerProfile,
  PaddyNoticeRecord,
  PaddyScheduleNoticeRow,
  PaddyTokenRecord
} from '../types';
import { formatNoticeDateDMY, toNoticeMarathiDigits } from './noticeExportUtils';

export const DEFAULT_BAGS_PER_HECTOR = 92.5;
export const DEFAULT_BAG_WEIGHT_QTL = 0.4;

export interface NoticeFarmerSuggestion {
  profileId: string;
  paddyFarmerId: string;
  govtFarmerId?: string;
  name: string;
  nameEn?: string;
  village: string;
  hector: number;
  memberNo?: string;
  tokenCount: number;
  source: 'profile' | 'member';
}

export const suggestBagsFromHector = (
  hector: number,
  bagsPerHector = DEFAULT_BAGS_PER_HECTOR,
  roundToStep = 5
): number => {
  const ha = Number(hector);
  const factor = Number(bagsPerHector);
  if (!Number.isFinite(ha) || ha <= 0 || !Number.isFinite(factor) || factor <= 0) {
    return 0;
  }
  const raw = ha * factor;
  if (roundToStep > 1 && raw >= roundToStep) {
    return Math.round(raw / roundToStep) * roundToStep;
  }
  return Math.max(1, Math.round(raw));
};

export const computeDailyNoticeTotals = (
  entries: PaddyDailyNoticeEntry[],
  bagWeightQtl = DEFAULT_BAG_WEIGHT_QTL
) => {
  const totalHector = Number(
    entries.reduce((sum, e) => sum + (Number(e.hector) || 0), 0).toFixed(2)
  );
  const totalBags = entries.reduce((sum, e) => sum + Math.round(Number(e.bags) || 0), 0);
  const estimatedQtl = Number((totalBags * (bagWeightQtl || DEFAULT_BAG_WEIGHT_QTL)).toFixed(2));
  return {
    count: entries.length,
    totalHector,
    totalBags,
    estimatedQtl
  };
};

const resolveProfileHector = (p: PaddyFarmerProfile, linkedMember?: Member): number => {
  const directHa = Number(p.totalPaddyAreaHa) || Number(p.totalLandAreaHa) || 0;
  if (directHa > 0) return Number(directHa.toFixed(2));
  if (p.registeredAcres && p.registeredAcres > 0) {
    return Number((p.registeredAcres / 2.47105).toFixed(2));
  }
  const memberLand = Number(linkedMember?.landArea);
  if (Number.isFinite(memberLand) && memberLand > 0) {
    return Number((memberLand / 2.47105).toFixed(2));
  }
  return 0;
};

export const getFarmerSuggestionsForNotice = (
  profiles: PaddyFarmerProfile[],
  members: Member[],
  tokens: PaddyTokenRecord[],
  season: string,
  searchQuery = '',
  villageFilter = 'ALL'
): NoticeFarmerSuggestion[] => {
  const memberById = new Map<string, Member>(members.map(m => [m.id, m]));
  const tokenCountByFarmerId = new Map<string, number>();

  tokens.forEach(t => {
    if (season !== 'ALL' && t.season !== season) return;
    const key = String(t.paddyFarmerId || '').trim().toUpperCase();
    if (!key) return;
    tokenCountByFarmerId.set(key, (tokenCountByFarmerId.get(key) || 0) + 1);
  });

  const seasonProfiles =
    season === 'ALL' ? profiles : profiles.filter(p => p.season === season);
  const poolProfiles = seasonProfiles.length > 0 ? seasonProfiles : profiles;

  const seenIds = new Set<string>();
  const suggestions: NoticeFarmerSuggestion[] = [];

  poolProfiles.forEach(p => {
    const pid = String(p.paddyFarmerId || '').trim();
    const dedupKey = pid ? pid.toUpperCase() : p.id;
    if (seenIds.has(dedupKey)) return;
    seenIds.add(dedupKey);

    const linkedM = p.memberId ? memberById.get(p.memberId) : undefined;
    suggestions.push({
      profileId: p.id,
      paddyFarmerId: pid,
      govtFarmerId: p.govtFarmerId || linkedM?.farmerId,
      name: p.name || linkedM?.name || '',
      nameEn: p.nameEn || linkedM?.nameEn,
      village: p.village || linkedM?.village || '',
      hector: resolveProfileHector(p, linkedM),
      memberNo: p.memberNo || linkedM?.memberNo,
      tokenCount: pid ? tokenCountByFarmerId.get(pid.toUpperCase()) || 0 : 0,
      source: 'profile'
    });
  });

  // Also include members with paddyFarmerId or farmerId not yet imported into season profiles
  members.forEach(m => {
    const pid = String(m.paddyFarmerId || m.farmerId || '').trim();
    const dedupKey = pid ? pid.toUpperCase() : `member_${m.id}`;
    if (seenIds.has(dedupKey)) return;
    seenIds.add(dedupKey);

    const landAcres = Number(m.landArea);
    suggestions.push({
      profileId: `member_${m.id}`,
      paddyFarmerId: pid || (m.memberNo ? `M-${m.memberNo}` : ''),
      govtFarmerId: m.farmerId,
      name: m.name,
      nameEn: m.nameEn,
      village: m.village || '',
      hector: Number.isFinite(landAcres) && landAcres > 0 ? Number((landAcres / 2.47105).toFixed(2)) : 0,
      memberNo: m.memberNo,
      tokenCount: pid ? tokenCountByFarmerId.get(pid.toUpperCase()) || 0 : 0,
      source: 'member'
    });
  });

  const q = searchQuery.trim().toLowerCase();
  const vNorm = villageFilter.trim().toLowerCase();

  return suggestions
    .filter(item => {
      if (vNorm && vNorm !== 'all') {
        const iv = item.village.trim().toLowerCase();
        if (!iv.includes(vNorm) && !vNorm.includes(iv)) return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.nameEn || '').toLowerCase().includes(q) ||
        item.paddyFarmerId.toLowerCase().includes(q) ||
        (item.govtFarmerId || '').toLowerCase().includes(q) ||
        item.village.toLowerCase().includes(q) ||
        (item.memberNo || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (a.tokenCount !== b.tokenCount) return a.tokenCount - b.tokenCount; // Zero-token farmers first!
      return a.name.localeCompare(b.name, 'mr');
    });
};

export const buildDefaultScheduleNoticeTemplate = (
  seasonLabel: string,
  villages: string[] = []
): Omit<PaddyNoticeRecord, 'id' | 'createdAt' | 'updatedAt'> => {
  const cleanSeason = seasonLabel || 'खरीप 2025-26';
  const defaultVillages =
    villages.length > 0
      ? villages.slice(0, 12)
      : [
          'ईळदा',
          'जुनेवानी + जांभळी',
          'भरनोली + तिरखुरी',
          'राजोली',
          'धमदीटोला',
          'परसटोला',
          'कन्हाळगाव',
          'अरततोंडी',
          'सायगाव + खडकी'
        ];

  const scheduleRows: PaddyScheduleNoticeRow[] = defaultVillages.map((v, idx) => ({
    id: `srow_${Date.now()}_${idx}`,
    village: v,
    date1: '',
    date2: '',
    dates: ['', '']
  }));

  return {
    noticeType: 'village_schedule',
    season: cleanSeason,
    title: 'नोटीस',
    noticeDate: new Date().toISOString().slice(0, 10),
    bodyText: `शेतकरी बांधवाना सुचना आहे की, गाव निहाय ${cleanSeason} च्या धान्य खरेदीला सुरुवात झाली आहे. १४ क्विंटल प्रती एकर प्रमाणे खरेदी केंद्रावर धान्य विक्री करीता आणावे त्या पेक्षा जास्त धान आणू नये, अन्यथा काटा होणार नाही. संस्थेच्या नोटीस बोर्डावर गावाचे व शेतकऱ्याचे नाव असेल त्यांनीच धान्य विक्रीला आणावे.\nगावाची यादी पुढील प्रमाणे:-`,
    scheduleCol1Label: 'दिनांक',
    scheduleCol2Label: 'दिनांक',
    scheduleDateColumns: ['दिनांक', 'दिनांक'],
    scheduleRows,
    notesList: [
      'धान्य विक्री करीता यापुर्वी संस्थेकडे ऑनलाईन रजिस्ट्रेशन केल्यानंतर काही कागदपत्रे बाकी असतील ते आणावे.',
      'तांत्रिक अडचण निर्माण झाल्यास गावनिहाय येणाऱ्या गावाचे नंबर पुढे ढकलण्यात येईल.'
    ],
    signatoryLabel: 'आदेशान्वये',
    useMarathiNumerals: true,
    visualStyle: 'classic',
    fontScale: 'auto'
  };
};

export const buildDailyNoticeWhatsappText = (
  notice: Pick<PaddyNoticeRecord, 'village' | 'title' | 'noticeDate' | 'entries' | 'useMarathiNumerals'>,
  societyName?: string,
  bagWeightQtl = DEFAULT_BAG_WEIGHT_QTL
): string => {
  const entries = notice.entries || [];
  const totals = computeDailyNoticeTotals(entries, bagWeightQtl);
  const useMr = notice.useMarathiNumerals !== false;
  const dateText = formatNoticeDateDMY(notice.noticeDate, useMr);
  const headerPlace = (notice.village || notice.title || 'गाव यादी').trim();

  const lines = [
    societyName ? `🏛️ *${societyName}*` : '',
    `📢 *धान खरेदी दैनिक नोटीस — ${headerPlace}*`,
    `📅 *दिनांक:* ${dateText}`,
    `──────────────────`,
    ...entries.map(
      (e, idx) =>
        `${idx + 1}. *${e.farmerName}* (${e.paddyFarmerId || '-'}) — ${Number(e.hector || 0).toFixed(2)} Ha | *${e.bags} पोती*`
    ),
    `──────────────────`,
    `✅ *एकूण शेतकरी:* ${entries.length} | *एकूण क्षेत्र:* ${totals.totalHector.toFixed(2)} Ha | *एकूण पोती:* ${totals.totalBags} (≈ ${totals.estimatedQtl} Qtl)`,
    `कृपया नोटीस यादीतील शेतकऱ्यांनीच धान्य विक्रीस आणावे.`
  ].filter(Boolean);

  return lines.join('\n');
};

export interface FarmerSeasonTokenSummary {
  tokenCount: number;
  actualBags: number;
  actualQtl: number;
  paidCount: number;
}

export interface FarmerPriorNoticeSummary {
  noticeCount: number;
  totalNoticedBags: number;
  lastNoticeDate: string;
  lastVillage: string;
}

export type NoticeEntryStatus = 'pending' | 'partial' | 'completed';

export interface NoticeEntryComparison {
  noticedBags: number;
  actualBags: number;
  actualQtl: number;
  tokenCount: number;
  status: NoticeEntryStatus;
  bagsDiff: number;
}

export interface SavedNoticeComparisonSummary {
  totalFarmers: number;
  tokenizedFarmers: number;
  pendingFarmers: number;
  totalNoticedBags: number;
  totalActualBags: number;
  totalActualQtl: number;
}

const normalizeNoticeFarmerId = (id?: string): string =>
  String(id || '').trim().toUpperCase();

/**
 * Aggregates token count, purchased bags, weight (Qtl), and paid status per farmer ID for a season.
 */
export const summarizeFarmerTokensInSeason = (
  tokens: PaddyTokenRecord[],
  season: string
): Map<string, FarmerSeasonTokenSummary> => {
  const map = new Map<string, FarmerSeasonTokenSummary>();
  tokens.forEach(t => {
    if (season !== 'ALL' && t.season !== season) return;
    const key = normalizeNoticeFarmerId(t.paddyFarmerId);
    if (!key) return;
    const prev = map.get(key) || { tokenCount: 0, actualBags: 0, actualQtl: 0, paidCount: 0 };
    const nextQtl = Number((prev.actualQtl + (Number(t.weightQtl) || 0)).toFixed(2));
    map.set(key, {
      tokenCount: prev.tokenCount + 1,
      actualBags: prev.actualBags + Math.round(Number(t.bags) || 0),
      actualQtl: nextQtl,
      paidCount: prev.paidCount + (t.paymentStatus === 'Paid' ? 1 : 0)
    });
  });
  return map;
};

/**
 * Finds farmers already included in other saved daily notices in the selected season
 * to prevent accidental duplicate scheduling while still allowing split deliveries.
 */
export const summarizeFarmerPriorNotices = (
  notices: PaddyNoticeRecord[],
  season: string,
  excludeNoticeId?: string | null
): Map<string, FarmerPriorNoticeSummary> => {
  const map = new Map<string, FarmerPriorNoticeSummary>();
  notices.forEach(n => {
    if (n.noticeType !== 'daily_farmers') return;
    if (excludeNoticeId && n.id === excludeNoticeId) return;
    if (season !== 'ALL' && n.season && n.season !== season) return;
    const noticeDate = n.noticeDate || '';
    const noticeVillage = n.village || n.title || '';

    (n.entries || []).forEach(entry => {
      const key = normalizeNoticeFarmerId(entry.paddyFarmerId);
      if (!key) return;
      const prev = map.get(key);
      const entryBags = Math.round(Number(entry.bags) || 0);
      if (!prev) {
        map.set(key, {
          noticeCount: 1,
          totalNoticedBags: entryBags,
          lastNoticeDate: noticeDate,
          lastVillage: entry.village || noticeVillage
        });
      } else {
        const isNewer = noticeDate >= prev.lastNoticeDate;
        map.set(key, {
          noticeCount: prev.noticeCount + 1,
          totalNoticedBags: prev.totalNoticedBags + entryBags,
          lastNoticeDate: isNewer ? noticeDate : prev.lastNoticeDate,
          lastVillage: isNewer ? (entry.village || noticeVillage) : prev.lastVillage
        });
      }
    });
  });
  return map;
};

/**
 * Compares one notice entry's planned bags against actual purchased tokens for that farmer.
 */
export const evaluateNoticeEntryComparison = (
  entry: Pick<PaddyDailyNoticeEntry, 'paddyFarmerId' | 'bags'>,
  tokenSummaryMap: Map<string, FarmerSeasonTokenSummary>
): NoticeEntryComparison => {
  const noticedBags = Math.round(Number(entry.bags) || 0);
  const key = normalizeNoticeFarmerId(entry.paddyFarmerId);
  const tok = key ? tokenSummaryMap.get(key) : undefined;
  const tokenCount = tok?.tokenCount || 0;
  const actualBags = tok?.actualBags || 0;
  const actualQtl = tok?.actualQtl || 0;

  let status: NoticeEntryStatus = 'pending';
  if (tokenCount > 0) {
    status = noticedBags > 0 && actualBags < noticedBags ? 'partial' : 'completed';
  }

  return {
    noticedBags,
    actualBags,
    actualQtl,
    tokenCount,
    status,
    bagsDiff: actualBags - noticedBags
  };
};

/**
 * Computes aggregate notice vs procurement progress across all entries of a saved daily notice.
 */
export const computeSavedNoticeComparisonSummary = (
  entries: PaddyDailyNoticeEntry[],
  tokenSummaryMap: Map<string, FarmerSeasonTokenSummary>
): SavedNoticeComparisonSummary => {
  let tokenizedFarmers = 0;
  let totalNoticedBags = 0;
  let totalActualBags = 0;
  let totalActualQtl = 0;

  const countedFarmerKeys = new Set<string>();
  entries.forEach(e => {
    const comp = evaluateNoticeEntryComparison(e, tokenSummaryMap);
    totalNoticedBags += comp.noticedBags;
    if (comp.tokenCount > 0) {
      tokenizedFarmers += 1;
      const key = normalizeNoticeFarmerId(e.paddyFarmerId);
      if (key && !countedFarmerKeys.has(key)) {
        countedFarmerKeys.add(key);
        totalActualBags += comp.actualBags;
        totalActualQtl += comp.actualQtl;
      }
    }
  });

  return {
    totalFarmers: entries.length,
    tokenizedFarmers,
    pendingFarmers: Math.max(0, entries.length - tokenizedFarmers),
    totalNoticedBags,
    totalActualBags,
    totalActualQtl: Number(totalActualQtl.toFixed(2))
  };
};

export const resolveScheduleRowDates = (
  row: PaddyScheduleNoticeRow,
  colCount: number
): string[] => {
  const base =
    Array.isArray(row.dates) && row.dates.length > 0
      ? [...row.dates]
      : [row.date1 || '', row.date2 || ''];
  while (base.length < colCount) base.push('');
  return base.slice(0, colCount);
};

export const buildScheduleNoticeWhatsappText = (
  notice: Pick<
    PaddyNoticeRecord,
    'title' | 'bodyText' | 'scheduleRows' | 'scheduleDateColumns' | 'notesList' | 'signatoryLabel' | 'useMarathiNumerals'
  >,
  societyName?: string
): string => {
  const useMr = notice.useMarathiNumerals !== false;
  const fmt = (s: string | number) => (useMr ? toNoticeMarathiDigits(s) : String(s));
  const rows = notice.scheduleRows || [];
  const colCount = notice.scheduleDateColumns?.length ?? 2;
  const notes = notice.notesList || [];

  const lines = [
    societyName ? `🏛️ *${societyName}*` : '',
    `📢 *${notice.title || 'नोटीस'}*`,
    notice.bodyText || '',
    '',
    ...rows.map((r, i) => {
      const dateStr = resolveScheduleRowDates(r, colCount)
        .filter(Boolean)
        .map(d => formatNoticeDateDMY(d, useMr))
        .join(' / ');
      return `${fmt(i + 1)}) *${r.village}*${dateStr ? ` — ${dateStr}` : ''}`;
    }),
    '',
    notes.length > 0 ? `*टिप:-*` : '',
    ...notes.map((n, i) => `${fmt(i + 1)}) ${n}`),
    notice.signatoryLabel ? `\n_${notice.signatoryLabel}_` : ''
  ].filter(Boolean);

  return lines.join('\n');
};
