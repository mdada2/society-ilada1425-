import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFormAData, fmtDotDate, fmtSlashDate } from './formAReportUtils.ts';

test('fmtSlashDate and fmtDotDate format ISO dates cleanly without timezone drift', () => {
  assert.equal(fmtSlashDate('2025-01-20'), '20/01/2025');
  assert.equal(fmtDotDate('2024-04-01'), '1.4.2024');
  assert.equal(fmtSlashDate(''), '');
});

test('buildFormAData groups dispatches by DO + mill and sorts pass rows accurately', () => {
  const result = buildFormAData({
    selectedSeason: '24K',
    seasons: [{ id: 's1', code: '24K', name: 'खरीप 2024-25', type: 'kharif', startDate: '2024-04-01', endDate: '2025-03-31', isActive: true, createdAt: 1 }],
    purchases: [
      {
        id: 'p1', date: '2025-01-10', season: '24K', centerName: 'ईळदा',
        tribalMembers: 10, nonTribalMembers: 5,
        newBags: 100, newWeight: 40, oldBags: 0, oldWeight: 0, usedOnceBags: 0, usedOnceWeight: 0,
        godownBags: 60, godownWeight: 24, shedBags: 40, shedWeight: 16, openBags: 0, openWeight: 0,
        timestamp: 1,
      },
    ],
    dos: [
      { id: 'd1', season: '24K', doNumber: '172308', millName: 'गणेश ॲग्रो', approvedBags: 100, approvedWeight: 40, date: '2025-01-15', timestamp: 1 },
    ],
    dispatches: [
      { id: 'x2', date: '2025-01-21', season: '24K', millName: 'गणेश ॲग्रो', doNumber: '172308', tpNumber: '1753', truckNumber: 'MH01', storageSource: 'Godown', bags: 40, weight: 16.2, newBagsUsed: 40, oldBagsUsed: 0, usedOnceBagsUsed: 0, timestamp: 2 },
      { id: 'x1', date: '2025-01-20', season: '24K', millName: 'गणेश ॲग्रो', doNumber: '172308', tpNumber: '1751', truckNumber: 'MH02', storageSource: 'Godown', bags: 60, weight: 23.8, newBagsUsed: 60, oldBagsUsed: 0, usedOnceBagsUsed: 0, timestamp: 1 },
    ],
    tokens: [],
    mspRate: 2300,
  });

  assert.equal(result.totalPurchaseBags, 100);
  assert.equal(result.totalPurchaseWeight, 40);
  assert.equal(result.doGroups.length, 1);
  assert.equal(result.doGroups[0].doDate, '15/01/2025');
  assert.equal(result.doGroups[0].bags, 100);
  assert.equal(result.doGroups[0].weight, 40);
  assert.deepEqual(result.doGroups[0].passRows.map((p) => p.tpNumber), ['1751', '1753']);
  assert.equal(result.categoryRows[0].source, 'purchases_only');
  assert.equal(result.categoryRows[0].tribalFarmers, 10);
  assert.equal(result.categoryRows[0].nonTribalFarmers, 5);
  assert.equal(result.categoryRows[0].tribalWeight, null);
  assert.equal(result.categoryRows[0].totalWeight, 40);
  assert.equal(result.categoryRows[0].totalAmount, 92000);
});

test('buildFormAData computes exact tribal/non-tribal split when paddy tokens exist', () => {
  const result = buildFormAData({
    selectedSeason: '26K',
    seasons: [{ id: 's2', code: '26K', name: 'खरीप 2026-27', type: 'kharif', startDate: '2026-04-01', endDate: '2027-03-31', isActive: true, createdAt: 1 }],
    purchases: [],
    dos: [],
    dispatches: [],
    farmerProfiles: [
      { id: 'fp1', season: '26K', paddyFarmerId: 'F1', name: 'A', village: 'Ilada', isTribal: true, timestamp: 1 },
    ],
    tokens: [
      {
        id: 't1', season: '26K', paddyFarmerId: 'F1', farmerName: 'A', village: 'Ilada',
        tokenNumber: '1', purchaseDate: '2026-12-10', bags: 50, weightQtl: 20, ratePerQtl: 2300,
        grossAmount: 46000, paidAmount: 0, paymentStatus: 'Pending', timestamp: 1,
      },
      {
        id: 't2', season: '26K', paddyFarmerId: 'F1', farmerName: 'A', village: 'Ilada',
        tokenNumber: '2', purchaseDate: '2026-12-11', bags: 25, weightQtl: 10, ratePerQtl: 2300,
        grossAmount: 23000, paidAmount: 0, paymentStatus: 'Pending', timestamp: 2,
      },
      {
        id: 't3', season: '26K', paddyFarmerId: 'F2', farmerName: 'B', village: 'Ilada', isTribal: false,
        tokenNumber: '3', purchaseDate: '2026-12-11', bags: 100, weightQtl: 40, ratePerQtl: 2300,
        grossAmount: 92000, paidAmount: 0, paymentStatus: 'Pending', timestamp: 3,
      },
    ],
    mspRate: 2300,
  });

  const row = result.categoryRows[0];
  assert.equal(row.source, 'tokens');
  assert.equal(row.tribalFarmers, 1); // deduplicated F1
  assert.equal(row.tribalWeight, 30);
  assert.equal(row.tribalAmount, 69000);
  assert.equal(row.nonTribalFarmers, 1);
  assert.equal(row.nonTribalWeight, 40);
  assert.equal(row.nonTribalAmount, 92000);
  assert.equal(row.totalFarmers, 2);
  assert.equal(row.totalWeight, 70);
  assert.equal(row.totalAmount, 161000);
});
