import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFormGData } from './formGReportUtils.ts';

test('buildFormGData reconciles official PDF Form G Row 4 (एकदा वापरलेला) math exactly', () => {
  const res = buildFormGData({
    selectedSeason: '24K',
    startDate: '2024-04-01',
    endDate: '2025-03-31',
    adjustments: [
      {
        id: 'op1', date: '2024-04-01', season: '24K', type: 'OpeningStock',
        item: 'UsedOnceBags', quantity: 60602, reason: 'Opening', timestamp: 1,
      },
      {
        id: 'in1', date: '2024-12-23', season: '24K', type: 'NewStock',
        item: 'UsedOnceBags', quantity: 20600, reason: 'E-tender', timestamp: 2,
        truckNumber: 'MH 35 AJ 2026', sourceName: 'श्री कृष्ण एसो. गोंदिया', inwardSource: 'ho_etender',
      },
      {
        id: 'in2', date: '2025-01-22', season: '24K', type: 'NewStock',
        item: 'UsedOnceBags', quantity: 10000, reason: 'Rice Mill', timestamp: 3,
        truckNumber: 'MH 15 EG 2042', sourceName: 'गोठणगांव', inwardSource: 'rice_mill',
      },
    ],
    purchases: [
      {
        id: 'p1', date: '2024-12-28', season: '24K', centerName: 'ईळदा',
        tribalMembers: 10, nonTribalMembers: 10,
        newBags: 0, newWeight: 0, oldBags: 0, oldWeight: 0, usedOnceBags: 60602, usedOnceWeight: 24240.8,
        godownBags: 60602, godownWeight: 24240.8, shedBags: 0, shedWeight: 0, openBags: 0, openWeight: 0,
        timestamp: 1,
      },
    ],
    dispatches: [
      {
        id: 'd1', date: '2025-01-20', season: '24K', millName: 'गणेश ॲग्रो', doNumber: '112308',
        truckNumber: 'MH 35 K 3731', storageSource: 'Godown', bags: 13867, weight: 5546.8,
        newBagsUsed: 0, oldBagsUsed: 0, usedOnceBagsUsed: 13867, timestamp: 1,
      },
    ],
    actualsMap: {
      used_once: { filled: 7182, empty: 9551 },
    },
  });

  const used = res.mainRows.find((r) => r.key === 'used_once')!;
  assert.equal(used.openingEmpty, 60602);
  assert.equal(used.hoEtenderEmpty, 20600);
  assert.equal(used.riceMillEmpty, 10000);
  assert.equal(used.totalInEmpty, 91202);
  assert.equal(used.millingFilled, 13867);
  assert.equal(used.farmerDistEmpty, 60602);
  assert.equal(used.totalOutFilled, 74469);
  assert.equal(used.bookFilled, -13867);
  assert.equal(used.bookEmpty, 30600);
  assert.equal(used.bookTotal, 16733);
  assert.equal(used.actualTotal, 16733);
  assert.equal(used.diffQty, 0);

  assert.equal(res.inwardRows.length, 2);
  assert.equal(res.inwardRows[0].truckNumber, 'MH 35 AJ 2026');
  assert.equal(res.inwardRows[0].sourceName, 'श्री कृष्ण एसो. गोंदिया');
  assert.equal(res.outwardRows.length, 1);
  assert.equal(res.outwardRows[0].truckNumber, 'MH 35 K 3731');
});

test('buildFormGData classifies torn/damaged bags into old_torn and used_torn rows', () => {
  const res = buildFormGData({
    selectedSeason: '26K',
    startDate: '2026-04-01',
    endDate: '2027-03-31',
    adjustments: [
      {
        id: 't1', date: '2026-04-01', season: '26K', type: 'OpeningStock',
        item: 'DamagedBags', quantity: 100, reason: 'जुना फाटका', timestamp: 1,
      },
      {
        id: 't2', date: '2026-04-01', season: '26K', type: 'OpeningStock',
        item: 'DamagedBags', quantity: 250, reason: 'Opening', bagConditionLabel: 'एकदा वापरलेला फाटका', timestamp: 2,
      },
    ],
    purchases: [],
    dispatches: [],
  });

  assert.equal(res.mainRows.find((r) => r.key === 'old_torn')!.openingEmpty, 100);
  assert.equal(res.mainRows.find((r) => r.key === 'used_torn')!.openingEmpty, 250);
});

test('buildFormGData handles internal damaged transfer without double counting or inwardRows entry', () => {
  const res = buildFormGData({
    selectedSeason: '26K',
    startDate: '2026-04-01',
    endDate: '2027-03-31',
    adjustments: [
      {
        id: 'op1', date: '2026-04-01', season: '26K', type: 'OpeningStock',
        item: 'OldBags', quantity: 20000, reason: 'Opening', timestamp: 1,
      },
      {
        id: 'tr_out', date: '2026-12-19', season: '26K', type: 'Correction',
        correctionDirection: 'deduct', item: 'OldBags', quantity: 500,
        reason: 'फाटलेले बारदाना वर्ग', isInternalTransfer: true, transferGroupId: 'grp1', timestamp: 2,
      },
      {
        id: 'tr_in', date: '2026-12-19', season: '26K', type: 'Correction',
        correctionDirection: 'add', item: 'DamagedBags', quantity: 500,
        bagConditionLabel: 'जुना फाटका', reason: 'फाटलेले बारदाना वर्ग',
        isInternalTransfer: true, transferGroupId: 'grp1', timestamp: 3,
      },
    ],
    purchases: [],
    dispatches: [],
  });

  const oldUsable = res.mainRows.find((r) => r.key === 'old_usable')!;
  const oldTorn = res.mainRows.find((r) => r.key === 'old_torn')!;
  assert.equal(oldUsable.bookTotal, 19500);
  assert.equal(oldTorn.bookTotal, 500);
  assert.equal(res.mainRows.reduce((s, r) => s + r.bookTotal, 0), 20000);
  assert.equal(res.inwardRows.length, 0);
});
