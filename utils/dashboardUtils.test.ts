import test from 'node:test';
import assert from 'node:assert/strict';
import type { PaddyNoticeRecord, Transaction } from '../types';
import {
  computeDashboardAlerts,
  computeLast7DaysTrend,
  getBackupReminderStatus,
  normalizeDashboardStyle
} from './dashboardUtils.ts';

test('normalizeDashboardStyle supports classic, modern, compact and defaults to classic', () => {
  assert.equal(normalizeDashboardStyle('modern'), 'modern');
  assert.equal(normalizeDashboardStyle('compact'), 'compact');
  assert.equal(normalizeDashboardStyle('classic'), 'classic');
  assert.equal(normalizeDashboardStyle(undefined), 'classic');
  assert.equal(normalizeDashboardStyle('unknown'), 'classic');
});

test('computeLast7DaysTrend aggregates inflows/outflows and excludes waivers & bank transfers', () => {
  const txns: Transaction[] = [
    {
      id: '1', date: '2026-12-25', memberId: 'm1', accountType: 'Savings' as any,
      type: 'Credit' as any, amount: 1500, details: 'Deposit', timestamp: 1
    },
    {
      id: '2', date: '2026-12-25', memberId: null, accountType: 'Expense',
      type: 'Debit' as any, amount: 400, details: 'Stationery', timestamp: 2
    },
    {
      id: '3', date: '2026-12-25', memberId: 'm1', accountType: 'Loan' as any,
      type: 'Credit' as any, amount: 5000, details: 'Waiver', timestamp: 3, isGovtWaiver: true
    },
    {
      id: '4', date: '2026-12-24', memberId: null, accountType: 'BankTransfer',
      type: 'Debit' as any, amount: 10000, details: 'Internal', timestamp: 4, isInternalBankTransfer: true
    },
    {
      id: '5', date: '2026-12-20', memberId: 'm2', accountType: 'Loan' as any,
      type: 'Credit' as any, amount: 2200, details: 'Recovery', timestamp: 5
    },
    // Out of 7-day range
    {
      id: '6', date: '2026-12-01', memberId: 'm2', accountType: 'Savings' as any,
      type: 'Credit' as any, amount: 9999, details: 'Old', timestamp: 6
    }
  ];

  const trend = computeLast7DaysTrend(txns, '2026-12-25');
  assert.equal(trend.length, 7);
  assert.equal(trend[0].date, '2026-12-19');
  assert.equal(trend[6].date, '2026-12-25');
  assert.equal(trend[6].jama, 1500);
  assert.equal(trend[6].kharch, 400);
  assert.equal(trend[5].jama, 0);
  assert.equal(trend[1].jama, 2200);
});

test('computeDashboardAlerts deduplicates pending notice farmers and counts pending audit notes', () => {
  const notices: PaddyNoticeRecord[] = [
    {
      id: 'n1', noticeType: 'daily_farmers', season: '26K', title: 'ईळदा',
      noticeDate: '2026-12-20', createdAt: 1, updatedAt: 1,
      entries: [
        { id: 'e1', paddyFarmerId: 'TAF001', farmerName: 'राम', village: 'ईळदा', hector: 1, bags: 50 },
        { id: 'e2', paddyFarmerId: 'TAF002', farmerName: 'सीता', village: 'ईळदा', hector: 1, bags: 40 }
      ]
    },
    {
      id: 'n2', noticeType: 'daily_farmers', season: '26K', title: 'ईळदा',
      noticeDate: '2026-12-22', createdAt: 2, updatedAt: 2,
      entries: [
        // TAF002 duplicated across notices — should count only ONCE
        { id: 'e3', paddyFarmerId: 'taf002', farmerName: 'सीता', village: 'ईळदा', hector: 1, bags: 20 }
      ]
    }
  ];

  const alerts = computeDashboardAlerts({
    members: [
      { loanPrincipal: 10000, loanInterestDue: 500 },
      { loanPrincipal: 0, loanInterestDue: 0 },
      { loanPrincipal: 25000, loanInterestDue: 1200 }
    ],
    auditNotes: [{ status: 'Pending' }, { status: 'Resolved' }, { status: 'Pending' }],
    paddyNotices: notices,
    paddyTokens: [{ season: '26K', paddyFarmerId: 'TAF001' }],
    seasonCode: '26K'
  });

  assert.equal(alerts.pendingAuditNotes, 2);
  assert.equal(alerts.pendingNoticeFarmers, 1); // Only TAF002 pending
  assert.equal(alerts.activeLoanMembers, 2);
  assert.equal(alerts.totalLoanPrincipal, 35000);
  assert.equal(alerts.totalInterestDue, 1700);
});

test('getBackupReminderStatus detects missing, recent, numeric epoch, and overdue backups', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  assert.deepEqual(getBackupReminderStatus(undefined, now), { daysAgo: null, isOverdue: true });
  assert.deepEqual(getBackupReminderStatus('2026-12-20T12:00:00Z', now), { daysAgo: 5, isOverdue: false });
  assert.deepEqual(getBackupReminderStatus(now - 3 * 86400000, now), { daysAgo: 3, isOverdue: false });
  assert.deepEqual(getBackupReminderStatus('2026-12-05T12:00:00Z', now), { daysAgo: 20, isOverdue: true });
});
