import test from 'node:test';
import assert from 'node:assert/strict';
import type { PaddyNoticeRecord } from '../types';
import {
  buildSavedNoticeExportData,
  getAvailableVillagesFromNotices
} from './savedNoticeExcelUtils.ts';
import type { SavedNoticeTokenSummary } from './savedNoticeExcelUtils.ts';

const sampleNotices: PaddyNoticeRecord[] = [
  {
    id: 'n1',
    noticeType: 'daily_farmers',
    season: '26K',
    title: 'ईळदा',
    noticeDate: '2026-12-10',
    village: 'ईळदा',
    createdAt: 1000,
    updatedAt: 1000,
    entries: [
      { id: 'e1', paddyFarmerId: 'TAF001', farmerName: 'राम पाटील', village: 'ईळदा', hector: 1.5, bags: 100 },
      { id: 'e2', paddyFarmerId: 'TAF002', farmerName: 'सीता देव', village: 'ईळदा', hector: 1.0, bags: 60 }
    ]
  },
  {
    id: 'n2',
    noticeType: 'daily_farmers',
    season: '26K',
    title: 'ईळदा',
    noticeDate: '2026-12-12',
    village: 'ईळदा',
    createdAt: 2000,
    updatedAt: 2000,
    entries: [
      // TAF001 appears again on a different date!
      { id: 'e3', paddyFarmerId: 'taf001', farmerName: 'राम पाटील', village: 'ईळदा', hector: 1.0, bags: 40 },
      { id: 'e4', paddyFarmerId: 'TAF003', farmerName: 'गणेश राऊत', village: 'ईळदा', hector: 2.0, bags: 120 }
    ]
  },
  {
    id: 'n3',
    noticeType: 'daily_farmers',
    season: '26K',
    title: 'राजोली',
    noticeDate: '2026-12-15',
    village: 'राजोली',
    createdAt: 3000,
    updatedAt: 3000,
    entries: [
      { id: 'e5', paddyFarmerId: 'TAF004', farmerName: 'विजय काळे', village: 'राजोली', hector: 1.2, bags: 80 }
    ]
  },
  {
    id: 'sched1',
    noticeType: 'village_schedule',
    season: '26K',
    title: 'नोटीस',
    noticeDate: '2026-12-09',
    createdAt: 500,
    updatedAt: 500,
    scheduleRows: []
  }
];

const tokenMap = new Map<string, SavedNoticeTokenSummary>([
  ['TAF001', { tokenCount: 1, actualBags: 100, actualQtl: 40 }],
  ['TAF002', { tokenCount: 1, actualBags: 30, actualQtl: 12 }]
]);

test('deduplicates unique farmers across dates and avoids double-counting actual tokens', () => {
  const data = buildSavedNoticeExportData({
    notices: sampleNotices,
    farmerTokenSummaryMap: tokenMap,
    bagWeightQtl: 0.4,
    selectedSeason: '26K'
  });

  assert.equal(data.stats.totalNotices, 3);
  assert.equal(data.stats.totalEntries, 5);
  assert.equal(data.stats.uniqueFarmers, 4); // TAF001, TAF002, TAF003, TAF004
  assert.equal(data.stats.tokenizedEntries, 3); // e1 (completed), e2 (partial), e3 (completed)
  assert.equal(data.stats.partialEntries, 1); // e2
  assert.equal(data.stats.pendingEntries, 2); // e4, e5
  assert.equal(data.stats.totalNoticeBags, 400);
  assert.equal(data.stats.totalEstimatedQtl, 160);
  // TAF001 actualBags (100) counted ONCE globally, plus TAF002 (30) = 130
  assert.equal(data.stats.totalActualBags, 130);
  assert.equal(data.stats.totalActualQtl, 52);
  assert.equal(data.pendingFarmerRows.length, 2);

  // Village summary
  assert.equal(data.villageSummaryRows.length, 2);
  const ilada = data.villageSummaryRows.find(v => v.village === 'ईळदा')!;
  assert.equal(ilada.noticesCount, 2);
  assert.equal(ilada.totalEntries, 4);
  assert.equal(ilada.uniqueFarmers, 3);
  assert.equal(ilada.actualBags, 130);
  assert.equal(ilada.actualQtl, 52);
});

test('filters by date range, village, and pendingOnly correctly', () => {
  const byDate = buildSavedNoticeExportData({
    notices: sampleNotices,
    farmerTokenSummaryMap: tokenMap,
    selectedSeason: '26K',
    filters: { startDate: '2026-12-11', endDate: '2026-12-14' }
  });
  assert.equal(byDate.stats.totalNotices, 1);
  assert.equal(byDate.stats.totalEntries, 2);

  const byVillage = buildSavedNoticeExportData({
    notices: sampleNotices,
    farmerTokenSummaryMap: tokenMap,
    selectedSeason: '26K',
    filters: { village: 'राजोली' }
  });
  assert.equal(byVillage.stats.totalNotices, 1);
  assert.equal(byVillage.farmerDetailRows[0].farmerName, 'विजय काळे');

  const pendingOnly = buildSavedNoticeExportData({
    notices: sampleNotices,
    farmerTokenSummaryMap: tokenMap,
    selectedSeason: '26K',
    filters: { pendingOnly: true }
  });
  assert.equal(pendingOnly.stats.totalNotices, 2); // n1 has no pending farmers
  assert.equal(pendingOnly.stats.totalEntries, 2); // TAF003 & TAF004
  assert.ok(pendingOnly.farmerDetailRows.every(r => r.statusKey === 'pending'));
});

test('getAvailableVillagesFromNotices returns unique sorted villages from daily notices only', () => {
  const villages = getAvailableVillagesFromNotices(sampleNotices, '26K');
  assert.deepEqual(villages.sort(), ['ईळदा', 'राजोली'].sort());
});
