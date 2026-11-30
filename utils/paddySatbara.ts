import { PaddySatbaraEntry } from '../types';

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
