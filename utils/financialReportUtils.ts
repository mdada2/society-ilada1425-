import { format } from 'date-fns';
import {
  TransactionType,
  type AppSettings,
  type Member,
  type PaddySocietyBill,
  type SocietyBank,
  type StaffSalary,
  type Transaction,
} from '../types';
import {
  buildBankPassbook,
  computeCashInHand,
  computeEnhancedTrialBalance,
  type EnhancedTrialBalanceResult,
} from './bankAuditUtils';
import { isExpenseTransaction } from './expenseStatementUtils';

export const FY_ALL_START = '1900-01-01';
export const FY_ALL_END = '2099-12-31';

export interface FinancialPeriodBounds {
  start: string;
  end: string;
  isAllTime: boolean;
  label: string;
}

export interface DaybookRow {
  txn: Transaction;
  id: string;
  date: string;
  type: TransactionType;
  accountType: Transaction['accountType'];
  categoryLabel: string;
  memberDisplayName: string;
  modeLabel: 'Bank' | 'Waiver' | 'Cash';
  details: string;
  amount: number;
  timestamp: number;
}

export interface ReceiptAndPaymentSummary {
  openingCash: number;
  openingBank: number;
  openingTotal: number;
  receiptGroups: Array<[string, number]>;
  paymentGroups: Array<[string, number]>;
  totalReceipts: number;
  totalPayments: number;
  closingCash: number;
  closingBank: number;
  closingTotal: number;
  formulaClosingTotal: number;
  contraTransfersTotal: number;
  internalBankTransfersTotal: number;
  govtWaiverTotal: number;
}

export interface GeneralLedgerRow {
  txn: Transaction;
  id: string;
  date: string;
  type: TransactionType;
  categoryLabel: string;
  memberDisplayName: string;
  modeLabel: 'Bank' | 'Waiver' | 'Cash';
  details: string;
  creditAmount: number;
  debitAmount: number;
  amount: number;
  runningBalance: number;
  timestamp: number;
}

export interface GeneralLedgerSummary {
  accounts: string[];
  openingBalance: number;
  rowsDesc: GeneralLedgerRow[];
  rowsAsc: GeneralLedgerRow[];
  totalCredit: number;
  totalDebit: number;
  closingBalance: number;
}

export interface FinancialProfitAndLossSummary {
  interestCollected: number;
  paddyBillsReceived: number;
  totalIncome: number;
  bookedInterestDue: number;
  expensesPaid: number;
  expenseBreakdown: Array<[string, number]>;
  salariesPaid: number;
  pendingSalaries: number;
  totalExpenditure: number;
  netSurplus: number;
}

function toYMD(dateStr?: string | null): string {
  return String(dateStr || '').trim().slice(0, 10);
}

export function getPreviousDayISO(isoDate: string): string {
  const ymd = toYMD(isoDate);
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) {
    return ymd;
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2] - 1);
  return format(dt, 'yyyy-MM-dd');
}

export function getFinancialPeriodBounds(
  settings: Partial<AppSettings>,
  selectedFYRange: { start: string; end: string } | null
): FinancialPeriodBounds {
  const start = selectedFYRange?.start || settings.financialYearStart || '2026-04-01';
  const end = selectedFYRange?.end || settings.financialYearEnd || '2027-03-31';
  const isAllTime = start === FY_ALL_START && end === FY_ALL_END;

  if (isAllTime) {
    return {
      start,
      end,
      isAllTime: true,
      label: 'सर्व आर्थिक वर्षे (All Time)',
    };
  }

  const startYr = start.slice(0, 4);
  const endYrShort = end.slice(2, 4);
  const fmtDMY = (d: string) => {
    const p = toYMD(d).split('-');
    return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : d;
  };
  return {
    start,
    end,
    isAllTime: false,
    label: `FY ${startYr}-${endYrShort} (${fmtDMY(start)} ते ${fmtDMY(end)})`,
  };
}

export function isDateWithinPeriod(
  dateStr: string | undefined,
  start: string,
  end: string,
  isAllTime: boolean
): boolean {
  if (isAllTime) return true;
  const d = toYMD(dateStr);
  if (!d) return false;
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
}

export function getFinancialLedgerCategory(t: Transaction): string {
  if (isExpenseTransaction(t)) {
    return t.expenseCategory || 'General Expense';
  }
  if (t.isInternalBankTransfer) {
    return 'बँक अंतर्गत ट्रान्सफर (Bank Transfer)';
  }
  if (t.accountType === 'BankTransfer') {
    return t.type === TransactionType.CREDIT
      ? 'रोख → बँक भरणा (Cash to Bank)'
      : 'बँक → रोख उचल (Bank to Cash)';
  }
  if (t.isGovtWaiver) {
    return 'सरकारी कर्जमाफी (Govt Waiver)';
  }
  switch (t.accountType) {
    case 'Shares':
      return 'भागभांडवल (Shares)';
    case 'Savings':
      return 'बचत खाते (Savings)';
    case 'FD':
      return 'मुदत ठेव (FD)';
    case 'Loan':
      return 'कर्ज खाते (Loan)';
    default:
      return String(t.accountType || 'Other');
  }
}

function buildMemberLookup(members: Member[]): Map<string, Member> {
  const map = new Map<string, Member>();
  for (const m of members) {
    map.set(m.id, m);
  }
  return map;
}

function resolveMemberLabel(t: Transaction, memberMap: Map<string, Member>): string {
  if (t.memberName && t.memberName.trim()) return t.memberName.trim();
  if (t.memberId) {
    const m = memberMap.get(t.memberId);
    if (m) return `${m.name} (#${m.memberNo})`;
  }
  if (t.payeeName && t.payeeName.trim()) return t.payeeName.trim();
  return '-';
}

function resolveModeLabel(t: Transaction): 'Bank' | 'Waiver' | 'Cash' {
  if (t.bankId) return 'Bank';
  if (t.isGovtWaiver) return 'Waiver';
  return 'Cash';
}

export function buildDaybookRows(params: {
  transactions: Transaction[];
  members: Member[];
  startDate: string;
  endDate: string;
  isAllTime: boolean;
}): DaybookRow[] {
  const { transactions, members, startDate, endDate, isAllTime } = params;
  const memberMap = buildMemberLookup(members);

  return transactions
    .filter(t => isDateWithinPeriod(t.date, startDate, endDate, isAllTime))
    .map(t => ({
      txn: t,
      id: t.id,
      date: toYMD(t.date),
      type: t.type,
      accountType: t.accountType,
      categoryLabel: getFinancialLedgerCategory(t),
      memberDisplayName: resolveMemberLabel(t, memberMap),
      modeLabel: resolveModeLabel(t),
      details: t.details || '',
      amount: Number(t.amount || 0),
      timestamp: Number(t.timestamp || 0),
    }))
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.timestamp - a.timestamp;
    });
}

/**
 * Computes Liquid Fund (Cash + Bank) Receipt & Payment summary for a period
 * such that Opening(Cash+Bank) + Receipts - Payments === Closing(Cash+Bank).
 */
export function computeReceiptAndPaymentSummary(params: {
  transactions: Transaction[];
  societyBanks: SocietyBank[];
  startDate: string;
  endDate: string;
  isAllTime: boolean;
}): ReceiptAndPaymentSummary {
  const { transactions, societyBanks, startDate, endDate, isAllTime } = params;

  const openingCash = isAllTime
    ? 0
    : computeCashInHand(transactions, getPreviousDayISO(startDate));
  const closingCash = computeCashInHand(
    transactions,
    isAllTime ? undefined : endDate
  );

  let openingBank = 0;
  let closingBank = 0;
  for (const bank of societyBanks) {
    const passbook = buildBankPassbook({
      bank,
      transactions,
      fromDate: isAllTime ? undefined : startDate,
      toDate: isAllTime ? undefined : endDate,
    });
    openingBank += passbook.periodOpeningBalance;
    closingBank += passbook.periodClosingBalance;
  }

  const receiptMap: Record<string, number> = {};
  const paymentMap: Record<string, number> = {};
  let contraTransfersTotal = 0;
  let internalBankTransfersTotal = 0;
  let govtWaiverTotal = 0;

  for (const t of transactions) {
    if (!isDateWithinPeriod(t.date, startDate, endDate, isAllTime)) continue;
    const amt = Number(t.amount || 0);

    if (t.isInternalBankTransfer) {
      if (t.type === TransactionType.CREDIT) {
        internalBankTransfersTotal += amt;
      }
      continue;
    }

    if (t.isGovtWaiver && !t.bankId) {
      govtWaiverTotal += amt;
      continue;
    }

    if (t.accountType === 'BankTransfer' && !isExpenseTransaction(t)) {
      contraTransfersTotal += amt;
      continue;
    }

    const cat = getFinancialLedgerCategory(t);
    if (t.type === TransactionType.CREDIT) {
      receiptMap[cat] = (receiptMap[cat] || 0) + amt;
    } else if (t.type === TransactionType.DEBIT) {
      paymentMap[cat] = (paymentMap[cat] || 0) + amt;
    }
  }

  const receiptGroups = Object.entries(receiptMap).sort((a, b) => b[1] - a[1]);
  const paymentGroups = Object.entries(paymentMap).sort((a, b) => b[1] - a[1]);

  const totalReceipts = receiptGroups.reduce((s, [, v]) => s + v, 0);
  const totalPayments = paymentGroups.reduce((s, [, v]) => s + v, 0);

  const openingTotal = openingCash + openingBank;
  const closingTotal = closingCash + closingBank;
  const formulaClosingTotal = openingTotal + totalReceipts - totalPayments;

  return {
    openingCash,
    openingBank,
    openingTotal,
    receiptGroups,
    paymentGroups,
    totalReceipts,
    totalPayments,
    closingCash,
    closingBank,
    closingTotal,
    formulaClosingTotal,
    contraTransfersTotal,
    internalBankTransfersTotal,
    govtWaiverTotal,
  };
}

/**
 * Computes General Ledger rows with chronological running balance and
 * pre-FY opening balance for the selected account category.
 */
export function computeGeneralLedgerData(params: {
  transactions: Transaction[];
  members: Member[];
  selectedAccount: string;
  startDate: string;
  endDate: string;
  isAllTime: boolean;
}): GeneralLedgerSummary {
  const { transactions, members, selectedAccount, startDate, endDate, isAllTime } = params;
  const memberMap = buildMemberLookup(members);

  const accountSet = new Set<string>();
  for (const t of transactions) {
    accountSet.add(getFinancialLedgerCategory(t));
  }
  const accounts = ['All', ...Array.from(accountSet).sort((a, b) => a.localeCompare(b, ['mr', 'en']))];

  const isSelectedAccount = (t: Transaction) =>
    selectedAccount === 'All' || getFinancialLedgerCategory(t) === selectedAccount;

  const matchingAsc = transactions
    .filter(isSelectedAccount)
    .sort((a, b) => {
      const dateCmp = toYMD(a.date).localeCompare(toYMD(b.date));
      if (dateCmp !== 0) return dateCmp;
      return Number(a.timestamp || 0) - Number(b.timestamp || 0);
    });

  let openingBalance = 0;
  const periodTxns: Transaction[] = [];

  for (const t of matchingAsc) {
    const d = toYMD(t.date);
    const amt = Number(t.amount || 0);
    const signed = t.type === TransactionType.CREDIT ? amt : -amt;

    if (!isAllTime && d < startDate) {
      openingBalance += signed;
      continue;
    }
    if (!isAllTime && d > endDate) {
      continue;
    }
    periodTxns.push(t);
  }

  let running = openingBalance;
  let totalCredit = 0;
  let totalDebit = 0;

  const rowsAsc: GeneralLedgerRow[] = periodTxns.map(t => {
    const amt = Number(t.amount || 0);
    const creditAmount = t.type === TransactionType.CREDIT ? amt : 0;
    const debitAmount = t.type === TransactionType.DEBIT ? amt : 0;
    totalCredit += creditAmount;
    totalDebit += debitAmount;
    running += creditAmount - debitAmount;

    return {
      txn: t,
      id: t.id,
      date: toYMD(t.date),
      type: t.type,
      categoryLabel: getFinancialLedgerCategory(t),
      memberDisplayName: resolveMemberLabel(t, memberMap),
      modeLabel: resolveModeLabel(t),
      details: t.details || '',
      creditAmount,
      debitAmount,
      amount: amt,
      runningBalance: running,
      timestamp: Number(t.timestamp || 0),
    };
  });

  const rowsDesc = [...rowsAsc].reverse();

  return {
    accounts,
    openingBalance,
    rowsDesc,
    rowsAsc,
    totalCredit,
    totalDebit,
    closingBalance: running,
  };
}

/**
 * Computes Profit & Loss statement matching Bank & Audit's realized income/expenditure engine
 * (Loan Interest + Paddy Bills vs Cash & Bank Expenses + Paid Staff Salaries).
 */
export function computeFinancialProfitAndLoss(params: {
  members: Member[];
  societyBanks: SocietyBank[];
  transactions: Transaction[];
  staffSalaries: StaffSalary[];
  paddySocietyBills: PaddySocietyBill[];
  startDate: string;
  endDate: string;
  isAllTime: boolean;
}): FinancialProfitAndLossSummary {
  const {
    members,
    societyBanks,
    transactions,
    staffSalaries,
    paddySocietyBills,
    startDate,
    endDate,
    isAllTime,
  } = params;

  const trial = computeEnhancedTrialBalance({
    members,
    societyBanks,
    transactions,
    staffSalaries,
    paddySocietyBills,
    fyStart: isAllTime ? undefined : startDate,
    fyEnd: isAllTime ? undefined : endDate,
    asOfDate: isAllTime ? undefined : endDate,
    includeBookedInterestInAssets: false,
  });

  const interestCollected = trial.incomeItems[0]?.amount || 0;
  const paddyBillsReceived = trial.incomeItems[1]?.amount || 0;
  const expensesPaid = trial.expenditureItems[0]?.amount || 0;
  const salariesPaid = trial.expenditureItems[1]?.amount || 0;

  const expenseMap: Record<string, number> = {};
  for (const t of transactions) {
    if (!isDateWithinPeriod(t.date, startDate, endDate, isAllTime)) continue;
    if (!isExpenseTransaction(t)) continue;
    const cat = t.expenseCategory || 'General Expense';
    expenseMap[cat] = (expenseMap[cat] || 0) + Number(t.amount || 0);
  }
  const expenseBreakdown = Object.entries(expenseMap).sort((a, b) => b[1] - a[1]);

  const bookedInterestDue = members.reduce(
    (sum, m) => sum + Number(m.loanInterestDue || 0),
    0
  );
  const pendingSalaries = staffSalaries
    .filter(s => s.paymentStatus !== 'Paid')
    .reduce((sum, s) => sum + Number(s.netPayable || 0), 0);

  return {
    interestCollected,
    paddyBillsReceived,
    totalIncome: trial.totalIncome,
    bookedInterestDue,
    expensesPaid,
    expenseBreakdown,
    salariesPaid,
    pendingSalaries,
    totalExpenditure: trial.totalExpenditure,
    netSurplus: trial.netSurplusOrDeficit,
  };
}

export function computeFinancialBalanceSheet(params: {
  members: Member[];
  societyBanks: SocietyBank[];
  transactions: Transaction[];
  staffSalaries: StaffSalary[];
  paddySocietyBills: PaddySocietyBill[];
  startDate: string;
  endDate: string;
  isAllTime: boolean;
  includeBookedInterestInAssets?: boolean;
}): EnhancedTrialBalanceResult {
  const {
    members,
    societyBanks,
    transactions,
    staffSalaries,
    paddySocietyBills,
    startDate,
    endDate,
    isAllTime,
    includeBookedInterestInAssets = false,
  } = params;

  return computeEnhancedTrialBalance({
    members,
    societyBanks,
    transactions,
    staffSalaries,
    paddySocietyBills,
    fyStart: isAllTime ? undefined : startDate,
    fyEnd: isAllTime ? undefined : endDate,
    asOfDate: isAllTime ? undefined : endDate,
    includeBookedInterestInAssets,
  });
}
