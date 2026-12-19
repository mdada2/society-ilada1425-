import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFormFSeasonSummaryRows } from './formFReportUtils.ts';

test('buildFormFSeasonSummaryRows computes opening carryover and actual balance shortage', () => {
  const rows = buildFormFSeasonSummaryRows({
    selectedSeason: '23K',
    seasons: [
      {
        id: 's1',
        code: '23K',
        name: 'खरीप 2023-24',
        type: 'kharif',
        startDate: '2023-04-01',
        endDate: '2024-03-31',
        isActive: false,
        createdAt: 1,
        actualBags: 0,
        actualWeight: 0,
      },
    ],
    purchases: [
      {
        id: 'p1', date: '2023-02-15', season: '23K', centerName: 'ईळदा',
        tribalMembers: 100, nonTribalMembers: 50,
        newBags: 1000, newWeight: 400, oldBags: 0, oldWeight: 0, usedOnceBags: 0, usedOnceWeight: 0,
        godownBags: 1000, godownWeight: 400, shedBags: 0, shedWeight: 0, openBags: 0, openWeight: 0,
        timestamp: 1,
      },
    ],
    dispatches: [
      {
        id: 'd1', date: '2023-05-10', season: '23K', millName: 'गणेश ॲग्रो', doNumber: '118365', tpNumber: '27035',
        truckNumber: 'MH01', storageSource: 'Godown', bags: 990, weight: 392,
        newBagsUsed: 990, oldBagsUsed: 0, usedOnceBagsUsed: 0, timestamp: 1,
      },
    ],
    startDate: '2023-04-01',
    endDate: '2024-03-31',
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].stockSource, 'opening_before_start');
  assert.equal(rows[0].openingBags, 1000);
  assert.equal(rows[0].openingWeight, 400);
  assert.equal(rows[0].dispatchBags, 990);
  assert.equal(rows[0].dispatchWeight, 392);
  assert.equal(rows[0].bookBalanceBags, 10);
  assert.equal(rows[0].bookBalanceWeight, 8);
  assert.equal(rows[0].lossWeight, 8);
  assert.equal(rows[0].lossPercent, 0.02);
});

test('buildFormFSeasonSummaryRows uses active season purchases when no carryover exists before startDate', () => {
  const rows = buildFormFSeasonSummaryRows({
    selectedSeason: '26K',
    seasons: [
      {
        id: 's2', code: '26K', name: 'खरीप 2026-27', type: 'kharif',
        startDate: '2026-04-01', endDate: '2027-03-31', isActive: true, createdAt: 1,
      },
    ],
    purchases: [
      {
        id: 'p2', date: '2026-12-10', season: '26K', centerName: 'ईळदा',
        tribalMembers: 10, nonTribalMembers: 5,
        newBags: 500, newWeight: 200, oldBags: 0, oldWeight: 0, usedOnceBags: 0, usedOnceWeight: 0,
        godownBags: 500, godownWeight: 200, shedBags: 0, shedWeight: 0, openBags: 0, openWeight: 0,
        timestamp: 1,
      },
    ],
    dispatches: [],
    startDate: '2026-04-01',
    endDate: '2027-03-31',
  });

  assert.equal(rows[0].stockSource, 'season_purchases');
  assert.equal(rows[0].openingBags, 500);
  assert.equal(rows[0].openingWeight, 200);
  assert.equal(rows[0].dispatchBags, 0);
  assert.equal(rows[0].bookBalanceBags, 500);
  assert.equal(rows[0].lossWeight, null);
});
