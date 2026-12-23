import test from 'node:test';
import assert from 'node:assert/strict';
import type { Member, NclRecord } from '../types';
import {
  computeMoveNclUpdates,
  computeSnapshotSortUpdates,
  computeVillageResetUpdates,
  getNextNclSortOrder,
  sortNclRecords
} from './nclSortUtils.ts';

const members: Array<Pick<Member, 'id' | 'village' | 'farmerType' | 'memberNo'>> = [
  { id: 'm1', village: 'ईळदा', farmerType: 'Small Farmer', memberNo: '10' },
  { id: 'm2', village: 'परसटोला', farmerType: 'Small Farmer', memberNo: '20' },
  { id: 'm3', village: 'ईळदा', farmerType: 'Large Farmer', memberNo: '30' },
  { id: 'm4', village: 'ईळदा', farmerType: 'Small Farmer', memberNo: '40' }
];

const makeRec = (id: string, memberId: string, sortOrder?: number): NclRecord => ({
  id,
  memberId,
  revenueCircle: 'कनेरी',
  landArea: 1,
  wetPaddyAcres: 1,
  dryPaddyAcres: 0,
  summerCropAcres: 0,
  ...(sortOrder !== undefined ? { sortOrder } : {})
});

test('falls back to village order and Large Farmer first when sortOrder is unset', () => {
  const recs = [
    makeRec('ncl_m2_1000', 'm2'), // परसटोला
    makeRec('ncl_m1_2000', 'm1'), // ईळदा Small
    makeRec('ncl_m3_3000', 'm3')  // ईळदा Large
  ];
  const sorted = sortNclRecords(recs, members);
  assert.deepEqual(sorted.map(r => r.memberId), ['m3', 'm1', 'm2']);
});

test('new member appended with getNextNclSortOrder stays at the bottom regardless of village', () => {
  const initial = [
    makeRec('ncl_m3_1000', 'm3'), // ईळदा Large
    makeRec('ncl_m2_2000', 'm2')  // परसटोला
  ];
  const currentSorted = sortNclRecords(initial, members);
  const snapshotUpdates = computeSnapshotSortUpdates(currentSorted);
  const persisted = currentSorted.map(r => snapshotUpdates.find(u => u.id === r.id) || r);

  // Add brand-new member m4 from ईळदा (first village)
  const newMemberRec = makeRec('ncl_m4_9000', 'm4', getNextNclSortOrder(persisted));
  const afterAdd = sortNclRecords([...persisted, newMemberRec], members);

  // Existing members m3 (#1) and m2 (#2) DO NOT shift! New member m4 is #3 at the bottom.
  assert.deepEqual(afterAdd.map(r => r.memberId), ['m3', 'm2', 'm4']);
  assert.equal(newMemberRec.sortOrder, 3);
});

test('computeMoveNclUpdates swaps adjacent rows and preserves contiguous sortOrder', () => {
  const ordered = [
    makeRec('ncl_m3_1000', 'm3', 1),
    makeRec('ncl_m2_2000', 'm2', 2),
    makeRec('ncl_m4_3000', 'm4', 3)
  ];

  // Move m4 UP above m2
  const updates = computeMoveNclUpdates(ordered, 'ncl_m4_3000', 'up');
  const nextList = ordered.map(r => updates.find(u => u.id === r.id) || r);
  const resorted = sortNclRecords(nextList, members);
  assert.deepEqual(resorted.map(r => r.memberId), ['m3', 'm4', 'm2']);
  assert.deepEqual(resorted.map(r => r.sortOrder), [1, 2, 3]);

  // Moving first item up returns empty array
  assert.deepEqual(computeMoveNclUpdates(resorted, 'ncl_m3_1000', 'up'), []);
});

test('computeVillageResetUpdates re-groups by village and Large Farmer', () => {
  const ordered = [
    makeRec('ncl_m2_1000', 'm2', 1), // परसटोला
    makeRec('ncl_m1_2000', 'm1', 2), // ईळदा Small
    makeRec('ncl_m3_3000', 'm3', 3)  // ईळदा Large
  ];
  const updates = computeVillageResetUpdates(ordered, members);
  const nextList = ordered.map(r => updates.find(u => u.id === r.id) || r);
  const resorted = sortNclRecords(nextList, members);
  assert.deepEqual(resorted.map(r => r.memberId), ['m3', 'm1', 'm2']);
});
