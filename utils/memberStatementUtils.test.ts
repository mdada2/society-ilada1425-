import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMemberStatementWhatsappText,
  formatIndianWhatsappPhone
} from './memberStatementUtils.ts';

test('formatIndianWhatsappPhone normalizes valid Indian mobile formats cleanly', () => {
  assert.equal(formatIndianWhatsappPhone('9876543210'), '919876543210');
  assert.equal(formatIndianWhatsappPhone('+91 98765-43210'), '919876543210');
  assert.equal(formatIndianWhatsappPhone('09876543210'), '919876543210');
  assert.equal(formatIndianWhatsappPhone('12345'), '');
  assert.equal(formatIndianWhatsappPhone(undefined), '');
});

test('buildMemberStatementWhatsappText includes savings, shares, loan principal, interest, and total due', () => {
  const text = buildMemberStatementWhatsappText({
    societyName: 'आदिवासी सेवा सहकारी संस्था ईळदा',
    member: {
      name: 'रामराव पाटील',
      memberNo: '105',
      village: 'ईळदा',
      savingsBalance: 2500,
      shareBalance: 5000,
      fdBalance: 10000,
      loanPrincipal: 40000
    },
    totalInterestDue: 2400,
    todayDateDisplay: '25/12/2026'
  });

  assert.ok(text.includes('रामराव पाटील'));
  assert.ok(text.includes('₹2,500'));
  assert.ok(text.includes('₹5,000'));
  assert.ok(text.includes('₹10,000'));
  assert.ok(text.includes('₹40,000'));
  assert.ok(text.includes('₹2,400'));
  assert.ok(text.includes('₹42,400'));
});
