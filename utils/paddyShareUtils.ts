import type { PaddyShareSectionKey } from '../types';

export const DEFAULT_PADDY_SHARE_SECTION_ORDER: PaddyShareSectionKey[] = [
  'total_bags',
  'total_weight',
  'godown',
  'shed',
  'open',
];

export const PADDY_SHARE_SECTION_LABELS: Record<PaddyShareSectionKey, string> = {
  total_bags: 'एकूण पोते',
  total_weight: 'एकूण वजन',
  godown: 'गोदामात खरेदी',
  shed: 'शेडमध्ये खरेदी',
  open: 'उघडयावर खरेदी',
};

const VALID_KEYS = new Set<PaddyShareSectionKey>(DEFAULT_PADDY_SHARE_SECTION_ORDER);

const TOTAL_KEYS = new Set<PaddyShareSectionKey>(['total_bags', 'total_weight']);

export function normalizePaddyShareSectionOrder(
  order?: readonly string[] | null
): PaddyShareSectionKey[] {
  const result: PaddyShareSectionKey[] = [];
  if (Array.isArray(order)) {
    for (const raw of order) {
      const key = raw as PaddyShareSectionKey;
      if (VALID_KEYS.has(key) && !result.includes(key)) {
        result.push(key);
      }
    }
  }
  for (const fallback of DEFAULT_PADDY_SHARE_SECTION_ORDER) {
    if (!result.includes(fallback)) {
      result.push(fallback);
    }
  }
  return result;
}

export function movePaddyShareSection(
  order: readonly PaddyShareSectionKey[],
  key: PaddyShareSectionKey,
  direction: 'up' | 'down'
): PaddyShareSectionKey[] {
  const normalized = normalizePaddyShareSectionOrder(order);
  const idx = normalized.indexOf(key);
  if (idx === -1) return normalized;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= normalized.length) return normalized;
  const next = [...normalized];
  [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
  return next;
}

export interface PaddyShareSectionStats {
  totalRecBags: number;
  totalRecWeight: number;
  totalGodown: number;
  totalGodownW: number;
  totalShed: number;
  totalShedW: number;
  totalOpen: number;
  totalOpenW: number;
}

export function buildPaddyShareSectionsText(
  order: readonly PaddyShareSectionKey[] | undefined | null,
  stats: PaddyShareSectionStats,
  pad: (num: number) => string | number
): string {
  const normalized = normalizePaddyShareSectionOrder(order);

  const renderSection = (key: PaddyShareSectionKey): string => {
    switch (key) {
      case 'total_bags':
        return `> *एकुण पोते:-*   *${pad(stats.totalRecBags)}*`;
      case 'total_weight':
        return `> *एकुण वजन:-* *${stats.totalRecWeight.toFixed(2)}*`;
      case 'godown':
        return `> *गोदामात खरेदी*
* पोते   :- ${pad(stats.totalGodown)}
* वजन :- ${stats.totalGodownW.toFixed(2)}`;
      case 'shed':
        return `> *शेडमध्ये खरेदी*
* पोते   :- ${pad(stats.totalShed)}
* वजन :- ${stats.totalShedW.toFixed(2)}`;
      case 'open':
        return `> *उघडयावर खरेदी*
* पोते    :- ${pad(stats.totalOpen)}
* वजन  :- ${stats.totalOpenW.toFixed(2)}`;
    }
  };

  let out = '';
  for (let i = 0; i < normalized.length; i++) {
    const key = normalized[i];
    if (i > 0) {
      const prevIsTotal = TOTAL_KEYS.has(normalized[i - 1]);
      const currIsTotal = TOTAL_KEYS.has(key);
      out += prevIsTotal !== currIsTotal ? '\n\n' : '\n';
    }
    out += renderSection(key);
  }
  return out;
}

export function formatWhatsAppDate(dateStr: string): string {
  const trimmed = (dateStr || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yyyy = parsed.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return trimmed;
}

export type NoPurchaseTemplateKey = 'office' | 'farmer_kata_band';

export function generateNoPurchaseShareText(params: {
  shareHeader?: string;
  centerName?: string;
  dateStr: string;
  reason?: string;
  template?: NoPurchaseTemplateKey;
  dayWord?: 'उद्या' | 'आज';
}): string {
  const formattedDate = formatWhatsAppDate(params.dateStr);
  const cleanReason = (params.reason || '').trim();

  if (params.template === 'farmer_kata_band') {
    const dayWord = params.dayWord === 'आज' ? 'आज' : 'उद्या';
    const cause =
      !cleanReason || cleanReason === 'तांत्रिक अडचण'
        ? 'तांत्रिक अडचण निर्माण झाल्यामुळे'
        : `${cleanReason} असल्यामुळे`;
    return `${cause} ${dayWord} दिनांक ${formattedDate} ला धान काटा बंद राहील येणाऱ्या गावांचे नंबर पुढे ढकलण्यात आले आहे`;
  }

  const header = (params.shareHeader || '_*Online खरेदी*_').trim();
  const center = (params.centerName || 'ईळदा').trim();
  const base = `${header}\n\`खरेदी केंद्राचे नाव:-${center}\`\nदिनांक:- ${formattedDate} ला खरेदी नाही`;
  return cleanReason ? `${base}\nकारण:- ${cleanReason}` : base;
}
