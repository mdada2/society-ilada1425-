import test from 'node:test';
import assert from 'node:assert/strict';
import type { PaddyStockShift } from '../types';
import {
  applyPaddyStockShifts,
  getCapacityStatus,
  validatePaddyStockShift
} from './paddyStockShiftUtils.ts';

test('getCapacityStatus detects free space and over-capacity accurately', () => {
  const over = getCapacityStatus(8966, 8750);
  assert.equal(over.isOver, true);
  assert.equal(over.over, 216);
  assert.equal(over.free, 0);

  const exact = getCapacityStatus(10170, 10170);
  assert.equal(exact.isOver, false);
  assert.equal(exact.over, 0);
  assert.equal(exact.free, 0);

  const free = getCapacityStatus(4000, 5000);
  assert.equal(free.isOver, false);
  assert.equal(free.free, 1000);
  assert.equal(free.utilizationPct, 80);
});

test('applyPaddyStockShifts preserves total bags invariant and filters by season', () => {
  const base = { godown: 10000, shed: 8000, open: 1000 };
  const shifts: PaddyStockShift[] = [
    {
      id: 's1',
      date: '2026-12-24',
      season: '26K',
      fromLocation: 'open',
      toLocation: 'shed',
      bags: 300,
      weightQtl: 120,
      createdAt: 1000
    },
    {
      id: 's2',
      date: '2026-12-24',
      season: '26K',
      fromLocation: 'shed',
      toLocation: 'godown',
      bags: 100,
      weightQtl: 40,
      createdAt: 2000
    },
    // Different season — should be ignored for '26K'
    {
      id: 's3',
      date: '2025-12-10',
      season: '25K',
      fromLocation: 'open',
      toLocation: 'godown',
      bags: 500,
      weightQtl: 200,
      createdAt: 500
    }
  ];

  const result = applyPaddyStockShifts(base, shifts, '26K', 0.4);
  assert.equal(result.godown, 10100);
  assert.equal(result.shed, 8200);
  assert.equal(result.open, 700);
  assert.equal(result.godown + result.shed + result.open, 19000);
  assert.equal(result.totalShiftBags, 400);
  assert.equal(result.relevantShifts.length, 2);
});

test('validatePaddyStockShift enforces different locations, positive bags, and available stock', () => {
  const stock = { godown: 100, shed: 50, open: 20 };

  assert.equal(
    validatePaddyStockShift({ fromLocation: 'open', toLocation: 'open', bags: 10 }, stock).ok,
    false
  );
  assert.equal(
    validatePaddyStockShift({ fromLocation: 'open', toLocation: 'shed', bags: 0 }, stock).ok,
    false
  );
  assert.equal(
    validatePaddyStockShift({ fromLocation: 'open', toLocation: 'shed', bags: 25 }, stock).ok,
    false
  );
  assert.equal(
    validatePaddyStockShift({ fromLocation: 'open', toLocation: 'shed', bags: 20 }, stock).ok,
    true
  );
});
