import type { Member, NclRecord } from '../types';

export const DEFAULT_NCL_VILLAGE_ORDER = [
  'ईळदा',
  'परसटोला',
  'अरततोंडी',
  'धमदिटोला',
  'धमदीटोला',
  'जुनेवानी',
  'जांभळी',
  'कन्हाळगाव',
  'सायगाव',
  'सायगांव',
  'राजोली',
  'भरनोली',
  'खडकी',
  'तिरखुरी',
  'दतरखुरी'
];

const parseNclTimestamp = (idStr: string): number => {
  const parts = String(idStr || '').split('_');
  const ts = parseInt(parts[2], 10);
  return Number.isNaN(ts) ? 0 : ts;
};

const hasFiniteOrder = (record: Pick<NclRecord, 'sortOrder'>): boolean =>
  typeof record.sortOrder === 'number' && Number.isFinite(record.sortOrder);

/**
 * Default automatic comparator: Village custom order -> Large Farmer first -> addition timestamp -> memberNo.
 */
export const compareNclByVillageAndType = (
  a: NclRecord,
  b: NclRecord,
  memberMap: Map<string, Pick<Member, 'id' | 'village' | 'farmerType' | 'memberNo'>>,
  villageOrder: string[] = DEFAULT_NCL_VILLAGE_ORDER
): number => {
  const memberA = memberMap.get(a.memberId);
  const memberB = memberMap.get(b.memberId);
  if (!memberA && !memberB) return 0;
  if (!memberA) return 1;
  if (!memberB) return -1;

  const vA = String(memberA.village || '').toLowerCase();
  const vB = String(memberB.village || '').toLowerCase();
  const idxA = villageOrder.findIndex(v => vA.includes(v.toLowerCase()) || v.toLowerCase().includes(vA));
  const idxB = villageOrder.findIndex(v => vB.includes(v.toLowerCase()) || v.toLowerCase().includes(vB));
  const valA = idxA === -1 ? 999 : idxA;
  const valB = idxB === -1 ? 999 : idxB;
  if (valA !== valB) return valA - valB;

  const typeA = memberA.farmerType === 'Large Farmer' ? 0 : 1;
  const typeB = memberB.farmerType === 'Large Farmer' ? 0 : 1;
  if (typeA !== typeB) return typeA - typeB;

  const tsA = parseNclTimestamp(a.id);
  const tsB = parseNclTimestamp(b.id);
  if (tsA !== tsB) return tsA - tsB;

  return String(memberA.memberNo || '').localeCompare(String(memberB.memberNo || ''));
};

/**
 * Hybrid NCL sorter:
 * - Records with explicit `sortOrder` keep their exact manual order (so old Sr. Nos. never shift).
 * - Records with `sortOrder` stay ahead of records without `sortOrder`.
 * - Records without `sortOrder` fall back to village + Large Farmer + timestamp order.
 */
export const sortNclRecords = (
  records: NclRecord[],
  members: Array<Pick<Member, 'id' | 'village' | 'farmerType' | 'memberNo'>>,
  villageOrder: string[] = DEFAULT_NCL_VILLAGE_ORDER
): NclRecord[] => {
  const memberMap = new Map(members.map(m => [m.id, m]));
  return [...records].sort((a, b) => {
    const aHas = hasFiniteOrder(a);
    const bHas = hasFiniteOrder(b);
    if (aHas && bHas) {
      const diff = (a.sortOrder as number) - (b.sortOrder as number);
      if (diff !== 0) return diff;
    } else if (aHas !== bHas) {
      return aHas ? -1 : 1;
    }
    return compareNclByVillageAndType(a, b, memberMap, villageOrder);
  });
};

/**
 * Returns the next 1-based `sortOrder` so newly added members always append at the bottom.
 */
export const getNextNclSortOrder = (records: NclRecord[]): number => {
  let maxOrder = 0;
  records.forEach(r => {
    if (hasFiniteOrder(r) && (r.sortOrder as number) > maxOrder) {
      maxOrder = r.sortOrder as number;
    }
  });
  return Math.max(maxOrder, records.length) + 1;
};

/**
 * Assigns stable 1-based `sortOrder` matching the currently displayed order.
 * Returns only the records whose `sortOrder` needs updating.
 */
export const computeSnapshotSortUpdates = (orderedRecords: NclRecord[]): NclRecord[] => {
  const updates: NclRecord[] = [];
  orderedRecords.forEach((rec, idx) => {
    const desired = idx + 1;
    if (rec.sortOrder !== desired) {
      updates.push({ ...rec, sortOrder: desired });
    }
  });
  return updates;
};

/**
 * Moves a single NCL record one position up or down inside the full ordered list.
 * Returns only the records whose `sortOrder` changed.
 */
export const computeMoveNclUpdates = (
  orderedRecords: NclRecord[],
  recordId: string,
  direction: 'up' | 'down'
): NclRecord[] => {
  const index = orderedRecords.findIndex(r => r.id === recordId);
  if (index === -1) return [];
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= orderedRecords.length) return [];

  const next = [...orderedRecords];
  const temp = next[index];
  next[index] = next[targetIndex];
  next[targetIndex] = temp;

  return computeSnapshotSortUpdates(next);
};

/**
 * Re-sorts all records by the default village + Large Farmer order and assigns fresh 1-based `sortOrder`.
 */
export const computeVillageResetUpdates = (
  records: NclRecord[],
  members: Array<Pick<Member, 'id' | 'village' | 'farmerType' | 'memberNo'>>,
  villageOrder: string[] = DEFAULT_NCL_VILLAGE_ORDER
): NclRecord[] => {
  const memberMap = new Map(members.map(m => [m.id, m]));
  const resort = [...records].sort((a, b) => compareNclByVillageAndType(a, b, memberMap, villageOrder));
  return computeSnapshotSortUpdates(resort);
};
