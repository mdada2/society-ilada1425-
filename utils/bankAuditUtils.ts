import XLSXStyle from 'xlsx-js-style';
import { format } from 'date-fns';
import {
  TransactionType,
  type AuditNote,
  type Member,
  type PaddySocietyBill,
  type SocietyBank,
  type StaffSalary,
  type Transaction,
} from '../types';
import { isExpenseTransaction } from './expenseStatementUtils';
import { buildGenericStyledSheet, saveWorkbookBlob } from './reportExcelBuilders';
import { toMarathiDigits, type SalaryNumeralStyle } from './salaryStatementUtils';

export const formatInrCurrency = (
  amount: number,
  numeralStyle: SalaryNumeralStyle = 'en',
  decimals: number = 2
): string => {
  const num = Number(amount || 0);
  const absVal = Math.abs(num);
  const formattedAbs = absVal.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sign = num < -0.004 ? '-' : '';
  const raw = `${sign}₹${formattedAbs}`;
  return numeralStyle === 'mr' ? toMarathiDigits(raw) : raw;
};

export const formatAuditDate = (
  dateStr?: string,
  numeralStyle: SalaryNumeralStyle = 'en'
): string => {
  if (!dateStr) return '-';
  try {
    const out = format(new Date(dateStr), 'dd-MM-yyyy');
    return numeralStyle === 'mr' ? toMarathiDigits(out) : out;
  } catch {
    return dateStr;
  }
};

export const computeCashInHand = (
  transactions: Transaction[],
  upToDate?: string
): number => {
  let totalCredit = 0;
  let totalDebit = 0;

  transactions.forEach((t) => {
    if (upToDate && (t.date || '').slice(0, 10) > upToDate) return;
    if (t.isGovtWaiver || t.isInternalBankTransfer) return;

    if (t.accountType === 'BankTransfer' && !isExpenseTransaction(t)) {
      if (t.type === TransactionType.DEBIT) totalCredit += Number(t.amount || 0);
      else if (t.type === TransactionType.CREDIT) totalDebit += Number(t.amount || 0);
      return;
    }

    if (!t.bankId) {
      if (t.type === TransactionType.CREDIT) totalCredit += Number(t.amount || 0);
      else if (t.type === TransactionType.DEBIT) totalDebit += Number(t.amount || 0);
    }
  });

  return totalCredit - totalDebit;
};

export interface BankOverviewSummary {
  positiveBankTotal: number;
  kccLiabilitiesTotal: number;
  cashInHand: number;
  netLiquidBalance: number;
  totalAccounts: number;
  savingsCount: number;
  currentCount: number;
  kccCount: number;
}

export const computeBankOverviewSummary = (params: {
  societyBanks: SocietyBank[];
  transactions: Transaction[];
}): BankOverviewSummary => {
  const { societyBanks, transactions } = params;
  const positiveBankTotal = societyBanks
    .filter((b) => Number(b.balance || 0) > 0)
    .reduce((s, b) => s + Number(b.balance || 0), 0);
  const kccLiabilitiesTotal = societyBanks
    .filter((b) => Number(b.balance || 0) < 0)
    .reduce((s, b) => s + Math.abs(Number(b.balance || 0)), 0);
  const cashInHand = computeCashInHand(transactions);

  return {
    positiveBankTotal,
    kccLiabilitiesTotal,
    cashInHand,
    netLiquidBalance: positiveBankTotal + cashInHand - kccLiabilitiesTotal,
    totalAccounts: societyBanks.length,
    savingsCount: societyBanks.filter((b) => b.accountType === 'Savings').length,
    currentCount: societyBanks.filter((b) => b.accountType === 'Current').length,
    kccCount: societyBanks.filter((b) => b.accountType === 'KCC').length,
  };
};

export interface BankPassbookRow {
  txn: Transaction;
  creditAmount: number;
  debitAmount: number;
  runningBalance: number;
}

export interface BankPassbookResult {
  impliedBankOpeningBalance: number;
  periodOpeningBalance: number;
  periodClosingBalance: number;
  totalCredit: number;
  totalDebit: number;
  rows: BankPassbookRow[];
}

const sortTxnsChronologicalAsc = (a: Transaction, b: Transaction): number => {
  const dateCmp = (a.date || '').localeCompare(b.date || '');
  if (dateCmp !== 0) return dateCmp;
  return Number(a.timestamp || 0) - Number(b.timestamp || 0);
};

export const buildBankPassbook = (params: {
  bank: SocietyBank;
  transactions: Transaction[];
  fromDate?: string;
  toDate?: string;
  searchQuery?: string;
  sortOrder?: 'asc' | 'desc';
}): BankPassbookResult => {
  const { bank, transactions, fromDate, toDate, searchQuery, sortOrder = 'desc' } = params;
  const allBankTxns = transactions
    .filter((t) => t.bankId === bank.id)
    .sort(sortTxnsChronologicalAsc);

  // Back-calculate opening balance so running balances tie out cleanly with bank.balance
  const netDeltaAll = allBankTxns.reduce((acc, t) => {
    const amt = Number(t.amount || 0);
    return acc + (t.type === TransactionType.CREDIT ? amt : -amt);
  }, 0);
  const impliedBankOpeningBalance = Number(bank.balance || 0) - netDeltaAll;

  let running = impliedBankOpeningBalance;
  const enrichedAsc: BankPassbookRow[] = allBankTxns.map((txn) => {
    const amt = Number(txn.amount || 0);
    const creditAmount = txn.type === TransactionType.CREDIT ? amt : 0;
    const debitAmount = txn.type === TransactionType.DEBIT ? amt : 0;
    running += creditAmount - debitAmount;
    return {
      txn,
      creditAmount,
      debitAmount,
      runningBalance: running,
    };
  });

  const q = (searchQuery || '').trim().toLowerCase();
  let periodOpeningBalance = impliedBankOpeningBalance;
  const filteredAsc: BankPassbookRow[] = [];

  for (const row of enrichedAsc) {
    const d = (row.txn.date || '').slice(0, 10);
    if (fromDate && d < fromDate) {
      periodOpeningBalance = row.runningBalance;
      continue;
    }
    if (toDate && d > toDate) {
      continue;
    }
    if (q) {
      const hay = `${row.txn.details || ''} ${row.txn.memberName || ''} ${row.txn.voucherNo || ''} ${row.txn.payeeName || ''}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    filteredAsc.push(row);
  }

  const totalCredit = filteredAsc.reduce((s, r) => s + r.creditAmount, 0);
  const totalDebit = filteredAsc.reduce((s, r) => s + r.debitAmount, 0);
  const periodClosingBalance =
    filteredAsc.length > 0
      ? filteredAsc[filteredAsc.length - 1].runningBalance
      : periodOpeningBalance;

  const rows = sortOrder === 'desc' ? [...filteredAsc].reverse() : filteredAsc;

  return {
    impliedBankOpeningBalance,
    periodOpeningBalance,
    periodClosingBalance,
    totalCredit,
    totalDebit,
    rows,
  };
};

export interface TrialBalanceLineItem {
  name: string;
  amount: number;
}

export interface EnhancedTrialBalanceResult {
  liabilities: TrialBalanceLineItem[];
  assets: TrialBalanceLineItem[];
  totalLiab: number;
  totalAssets: number;
  difference: number;
  isBalanced: boolean;
  incomeItems: TrialBalanceLineItem[];
  expenditureItems: TrialBalanceLineItem[];
  totalIncome: number;
  totalExpenditure: number;
  netSurplusOrDeficit: number;
}

export const computeEnhancedTrialBalance = (params: {
  members: Member[];
  societyBanks: SocietyBank[];
  transactions: Transaction[];
  staffSalaries: StaffSalary[];
  paddySocietyBills: PaddySocietyBill[];
  fyStart?: string;
  fyEnd?: string;
  asOfDate?: string;
  includeBookedInterestInAssets?: boolean;
}): EnhancedTrialBalanceResult => {
  const {
    members,
    societyBanks,
    transactions,
    staffSalaries,
    paddySocietyBills,
    fyStart,
    fyEnd,
    asOfDate,
    includeBookedInterestInAssets = false,
  } = params;

  const shares = members.reduce((s, m) => s + Number(m.shareBalance || 0), 0);
  const savings = members.reduce((s, m) => s + Number(m.savingsBalance || 0), 0);
  const deposits = members.reduce((s, m) => s + Number(m.fdBalance || 0), 0);
  const loans = members.reduce((s, m) => s + Number(m.loanPrincipal || 0), 0);
  const bookedInterest = members.reduce((s, m) => s + Number(m.loanInterestDue || 0), 0);

  const bankAssets = societyBanks
    .filter((b) => Number(b.balance || 0) > 0)
    .reduce((s, b) => s + Number(b.balance || 0), 0);
  const bankLiabilities = societyBanks
    .filter((b) => Number(b.balance || 0) < 0)
    .reduce((s, b) => s + Math.abs(Number(b.balance || 0)), 0);

  const pendingSalaries = staffSalaries
    .filter((s) => s.paymentStatus !== 'Paid')
    .reduce((s, x) => s + Number(x.netPayable || 0), 0);

  const cashInHand = computeCashInHand(transactions, asOfDate);

  const inFyWindow = (dateStr?: string) => {
    const d = (dateStr || '').slice(0, 10);
    if (!d) return true;
    if (fyStart && d < fyStart) return false;
    const upper = fyEnd && asOfDate ? (fyEnd < asOfDate ? fyEnd : asOfDate) : fyEnd || asOfDate;
    if (upper && d > upper) return false;
    return true;
  };

  const periodTxns = transactions.filter((t) => inFyWindow(t.date));
  const interestCollected = periodTxns.reduce(
    (s, t) => s + Number(t.interestPaid || 0),
    0
  );
  const expensesPaid = periodTxns
    .filter(isExpenseTransaction)
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const paddyBillsReceived = paddySocietyBills
    .filter((b) => inFyWindow(b.receivedDate || b.billDate))
    .reduce((s, b) => s + Number(b.receivedAmount || 0), 0);

  const salariesPaid = staffSalaries
    .filter((s) => s.paymentStatus !== 'Pending' && inFyWindow(s.paymentDate || `${s.month}-01`))
    .reduce((s, x) => s + Number(x.netPayable || 0), 0);

  const liabilities: TrialBalanceLineItem[] = [
    { name: 'Share Capital (भाग भांडवल)', amount: shares },
    { name: 'Member Savings (सभासद बचत)', amount: savings },
    { name: 'Member Deposits (मुदत ठेव - FD)', amount: deposits },
  ];
  if (bankLiabilities > 0) {
    liabilities.push({
      name: 'Bank Loans & KCC Overdraft (बँक कर्ज / केसीसी उचल)',
      amount: bankLiabilities,
    });
  }
  if (pendingSalaries > 0) {
    liabilities.push({
      name: 'Pending Staff Salary (देणे पगार)',
      amount: pendingSalaries,
    });
  }

  const assets: TrialBalanceLineItem[] = [
    { name: 'Outstanding Loan Principal (कर्ज मुद्दल बाकी)', amount: loans },
    ...(includeBookedInterestInAssets && bookedInterest > 0
      ? [{ name: 'Booked Loan Interest Receivable (येणे व्याज)', amount: bookedInterest }]
      : []),
    { name: 'Cash in Hand (हातातील रोख शिल्लक)', amount: cashInHand },
    { name: 'Bank Balances (बँक शिल्लक - सकारात्मक)', amount: bankAssets },
  ];

  const totalLiab = liabilities.reduce((s, x) => s + x.amount, 0);
  const totalAssets = assets.reduce((s, x) => s + x.amount, 0);
  const difference = Math.abs(totalLiab - totalAssets);

  const incomeItems: TrialBalanceLineItem[] = [
    { name: 'कर्ज व्याज वसुली (Interest Collected)', amount: interestCollected },
    { name: 'धान कमिशन व भाडे बिले जमा (Paddy Bills)', amount: paddyBillsReceived },
  ];
  const expenditureItems: TrialBalanceLineItem[] = [
    { name: 'सोसायटी खर्च (Society Expenses)', amount: expensesPaid },
    { name: 'कर्मचारी पगार अदा (Staff Salaries Paid)', amount: salariesPaid },
  ];

  const totalIncome = incomeItems.reduce((s, x) => s + x.amount, 0);
  const totalExpenditure = expenditureItems.reduce((s, x) => s + x.amount, 0);

  return {
    liabilities,
    assets,
    totalLiab,
    totalAssets,
    difference,
    isBalanced: difference < 1,
    incomeItems,
    expenditureItems,
    totalIncome,
    totalExpenditure,
    netSurplusOrDeficit: totalIncome - totalExpenditure,
  };
};

export const exportBankStatementExcel = async (params: {
  societyName: string;
  bank: SocietyBank;
  passbook: BankPassbookResult;
  fromDate?: string;
  toDate?: string;
}) => {
  const { societyName, bank, passbook, fromDate, toDate } = params;
  const ascRows = [...passbook.rows].sort((a, b) =>
    sortTxnsChronologicalAsc(a.txn, b.txn)
  );
  const dateRangeLabel =
    fromDate || toDate
      ? `कालावधी: ${fromDate ? formatAuditDate(fromDate) : 'प्रारंभ'} ते ${toDate ? formatAuditDate(toDate) : 'आजपर्यंत'}`
      : 'संपूर्ण पासबुक स्टेटमेंट';

  const ws = buildGenericStyledSheet({
    title: `${societyName || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्या. ईळदा'} — बँक पासबुक स्टेटमेंट`,
    subtitle: `${bank.bankName} (${bank.accountType} • खाते क्र.: ${bank.accountNo}) | ${dateRangeLabel} | आरंभीची शिल्लक: ${formatInrCurrency(passbook.periodOpeningBalance)}`,
    headers: ['अ.क्र.', 'दिनांक', 'तपशील (Particulars)', 'नावे (Debit ₹)', 'जमा (Credit ₹)', 'शिल्लक (Balance ₹)'],
    rows: ascRows.map((row, idx) => [
      idx + 1,
      formatAuditDate(row.txn.date),
      row.txn.details || '-',
      row.debitAmount > 0 ? Number(row.debitAmount.toFixed(2)) : '',
      row.creditAmount > 0 ? Number(row.creditAmount.toFixed(2)) : '',
      Number(row.runningBalance.toFixed(2)),
    ]),
    totalsRow: [
      '',
      '',
      'एकूण बेरीज व अखेरची शिल्लक :-',
      Number(passbook.totalDebit.toFixed(2)),
      Number(passbook.totalCredit.toFixed(2)),
      Number(passbook.periodClosingBalance.toFixed(2)),
    ],
    alignments: ['center', 'center', 'left', 'right', 'right', 'right'],
    colWidths: [8, 14, 42, 16, 16, 18],
  });

  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, ws, 'Passbook');
  const safeName = `${bank.bankName}_${bank.accountNo}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  await saveWorkbookBlob(wb, `${safeName}_Passbook_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);
};

export const exportTrialBalanceExcel = async (params: {
  societyName: string;
  trial: EnhancedTrialBalanceResult;
  asOfDate: string;
}) => {
  const { societyName, trial, asOfDate } = params;
  const maxLen = Math.max(trial.liabilities.length, trial.assets.length);
  const tbRows: Array<Array<string | number>> = [];
  for (let i = 0; i < maxLen; i++) {
    const l = trial.liabilities[i];
    const a = trial.assets[i];
    tbRows.push([
      l ? l.name : '',
      l ? Number(l.amount.toFixed(2)) : '',
      a ? a.name : '',
      a ? Number(a.amount.toFixed(2)) : '',
    ]);
  }

  const ws1 = buildGenericStyledSheet({
    title: `${societyName || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्या. ईळदा'} — कच्चा ताळेबंद (Trial Balance)`,
    subtitle: `दिनांक ${formatAuditDate(asOfDate)} अखेर आर्थिक स्थिती | फरक: ${formatInrCurrency(trial.difference)}`,
    headers: ['देणी / भांडवल (Liabilities)', 'रक्कम (₹)', 'येणी / मालमत्ता (Assets)', 'रक्कम (₹)'],
    rows: tbRows,
    totalsRow: [
      'एकूण देणी (Total Liabilities)',
      Number(trial.totalLiab.toFixed(2)),
      'एकूण येणी (Total Assets)',
      Number(trial.totalAssets.toFixed(2)),
    ],
    alignments: ['left', 'right', 'left', 'right'],
    colWidths: [36, 18, 36, 18],
  });

  const plMax = Math.max(trial.incomeItems.length, trial.expenditureItems.length);
  const plRows: Array<Array<string | number>> = [];
  for (let i = 0; i < plMax; i++) {
    const inc = trial.incomeItems[i];
    const exp = trial.expenditureItems[i];
    plRows.push([
      inc ? inc.name : '',
      inc ? Number(inc.amount.toFixed(2)) : '',
      exp ? exp.name : '',
      exp ? Number(exp.amount.toFixed(2)) : '',
    ]);
  }

  const ws2 = buildGenericStyledSheet({
    title: 'उत्पन्न व खर्च गोषवारा (Income & Expenditure)',
    subtitle: `निव्वळ शिल्लक (Surplus / Deficit): ${formatInrCurrency(trial.netSurplusOrDeficit)}`,
    headers: ['उत्पन्न (Income)', 'रक्कम (₹)', 'खर्च (Expenditure)', 'रक्कम (₹)'],
    rows: plRows,
    totalsRow: [
      'एकूण उत्पन्न',
      Number(trial.totalIncome.toFixed(2)),
      'एकूण खर्च',
      Number(trial.totalExpenditure.toFixed(2)),
    ],
    alignments: ['left', 'right', 'left', 'right'],
    colWidths: [34, 18, 34, 18],
  });

  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, ws1, 'Trial_Balance');
  XLSXStyle.utils.book_append_sheet(wb, ws2, 'Income_Expenditure');
  await saveWorkbookBlob(wb, `Trial_Balance_${formatAuditDate(asOfDate)}.xlsx`);
};

export const exportAuditNotesExcel = async (params: {
  societyName: string;
  auditNotes: AuditNote[];
}) => {
  const { societyName, auditNotes } = params;
  const pendingCount = auditNotes.filter((n) => n.status === 'Pending').length;
  const resolvedCount = auditNotes.length - pendingCount;

  const ws = buildGenericStyledSheet({
    title: `${societyName || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्या. ईळदा'} — लेखापरीक्षण शेरे व अनुपालन रजिस्टर`,
    subtitle: `एकूण शेरे: ${auditNotes.length} | प्रलंबित: ${pendingCount} | पूर्ण: ${resolvedCount}`,
    headers: ['अ.क्र.', 'दिनांक', 'ऑडिट वर्ष', 'वर्ग', 'विषय', 'तपशील', 'स्थिती', 'अंमलबजावणी व टिप्पणी'],
    rows: auditNotes.map((n, idx) => [
      idx + 1,
      formatAuditDate(n.date),
      n.auditYear || '-',
      n.auditGrade || 'सामान्य',
      n.subject,
      n.description,
      n.status === 'Resolved' ? 'पूर्ण (Resolved)' : 'प्रलंबित (Pending)',
      n.complianceRemarks
        ? `${n.complianceDate ? `[${formatAuditDate(n.complianceDate)}] ` : ''}${n.complianceRemarks}`
        : n.complianceDate
          ? formatAuditDate(n.complianceDate)
          : '-',
    ]),
    alignments: ['center', 'center', 'center', 'center', 'left', 'left', 'center', 'left'],
    colWidths: [8, 13, 12, 10, 26, 36, 16, 28],
  });

  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, ws, 'Audit_Register');
  await saveWorkbookBlob(wb, `Audit_Notes_Register_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);
};
