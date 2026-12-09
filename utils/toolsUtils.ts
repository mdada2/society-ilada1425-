import {
  AccountType,
  Member,
  PaddyFarmerProfile,
  PaddyTokenRecord,
  SocietyBank,
  Transaction,
  TransactionType,
} from '../types';
import { calculateLoanInterest } from './loanCalculator';

export interface ActiveArchivedSplit {
  activeTransactions: Transaction[];
  archivedTransactions: Transaction[];
  archivedIdSet: Set<string>;
}

/**
 * Splits merged AppContext `transactions` into active-only transactions so batch
 * writes to `setTransactions` (= setActiveTransactions) never duplicate archived rows.
 */
export function splitActiveAndArchived(
  transactions: Transaction[],
  archivedTransactions: Transaction[] = []
): ActiveArchivedSplit {
  const archivedIdSet = new Set<string>(
    (archivedTransactions || []).map((a) => a.id).filter(Boolean)
  );
  const seenActiveIds = new Set<string>();
  const activeTransactions: Transaction[] = [];

  for (const txn of transactions || []) {
    if (!txn) continue;
    if (txn.id && archivedIdSet.has(txn.id)) continue;
    if (txn.id) {
      if (seenActiveIds.has(txn.id)) continue;
      seenActiveIds.add(txn.id);
    }
    activeTransactions.push(txn);
  }

  return {
    activeTransactions,
    archivedTransactions: archivedTransactions || [],
    archivedIdSet,
  };
}

export type HealthSeverity = 'critical' | 'warning' | 'info';

export type HealthCategory =
  | 'missing_loan_date'
  | 'negative_balance'
  | 'duplicate_member_no'
  | 'duplicate_aadhaar'
  | 'duplicate_bank_account'
  | 'duplicate_mobile'
  | 'unlinked_loan_debit'
  | 'invalid_transaction'
  | 'paddy_missing_bank';

export interface DataHealthFinding {
  id: string;
  category: HealthCategory;
  severity: HealthSeverity;
  title: string;
  details: string;
  memberId?: string;
  memberNo?: string;
  village?: string;
  amount?: number;
}

export interface DataHealthReport {
  totalMembers: number;
  activeMembersCount: number;
  activeTransactionsCount: number;
  archivedTransactionsCount: number;
  paddyProfilesCount: number;
  paddyTokensCount: number;
  unlinkedLoanDebitCount: number;
  unlinkedLoanDebitAmount: number;
  invalidTxnCount: number;
  countsBySeverity: {
    critical: number;
    warning: number;
    info: number;
  };
  countsByCategory: Record<HealthCategory, number>;
  findings: DataHealthFinding[];
}

const normalizeDigits = (val?: string): string => String(val || '').replace(/\D/g, '');

const normalizeBankAccount = (val?: string): string => {
  const cleaned = String(val || '').trim().toUpperCase();
  if (!cleaned || cleaned === '0' || cleaned === '-' || cleaned === 'NA' || cleaned === 'N/A' || cleaned.length < 4) {
    return '';
  }
  return cleaned;
};

/**
 * Runs a non-destructive audit across Members, Active Transactions, and Paddy Profiles.
 */
export function analyzeDataHealth(params: {
  members: Member[];
  transactions: Transaction[];
  archivedTransactions?: Transaction[];
  paddyFarmerProfiles?: PaddyFarmerProfile[];
  paddyTokens?: PaddyTokenRecord[];
}): DataHealthReport {
  const {
    members = [],
    transactions = [],
    archivedTransactions = [],
    paddyFarmerProfiles = [],
    paddyTokens = [],
  } = params;

  const { activeTransactions } = splitActiveAndArchived(transactions, archivedTransactions);
  const findings: DataHealthFinding[] = [];

  const countsByCategory: Record<HealthCategory, number> = {
    missing_loan_date: 0,
    negative_balance: 0,
    duplicate_member_no: 0,
    duplicate_aadhaar: 0,
    duplicate_bank_account: 0,
    duplicate_mobile: 0,
    unlinked_loan_debit: 0,
    invalid_transaction: 0,
    paddy_missing_bank: 0,
  };

  const pushFinding = (f: DataHealthFinding) => {
    findings.push(f);
    countsByCategory[f.category] += 1;
  };

  const memberNoGroups = new Map<string, Member[]>();
  const aadhaarGroups = new Map<string, Member[]>();
  const bankAccGroups = new Map<string, Member[]>();
  const mobileGroups = new Map<string, Member[]>();

  let activeMembersCount = 0;

  for (const m of members) {
    if (m.isActive !== false) activeMembersCount++;

    const principal = Number(m.loanPrincipal) || 0;
    const interestDue = Number(m.loanInterestDue) || 0;
    const savings = Number(m.savingsBalance) || 0;
    const share = Number(m.shareBalance) || 0;
    const fd = Number(m.fdBalance) || 0;

    if (principal > 0) {
      if (!m.originalLoanDate && !m.lastLoanCalculationDate) {
        pushFinding({
          id: `loan-date-crit-${m.id}`,
          category: 'missing_loan_date',
          severity: 'critical',
          title: `मूळ व शेवटची व्याज तारीख गहाळ (${m.name})`,
          details: `सभासद #${m.memberNo} यांना ₹${principal.toLocaleString()} कर्ज बाकी आहे, पण originalLoanDate व lastLoanCalculationDate दोन्ही रिकाम्या आहेत.`,
          memberId: m.id,
          memberNo: m.memberNo,
          village: m.village,
          amount: principal,
        });
      } else if (!m.originalLoanDate) {
        pushFinding({
          id: `loan-orig-warn-${m.id}`,
          category: 'missing_loan_date',
          severity: 'warning',
          title: `मूळ कर्ज तारीख गहाळ (${m.name})`,
          details: `सभासद #${m.memberNo} यांना ₹${principal.toLocaleString()} कर्ज आहे. originalLoanDate नसल्याने पहिल्या वर्षाच्या व्याज दराचा अचूक फरक ओळखताना अडचण येऊ शकते.`,
          memberId: m.id,
          memberNo: m.memberNo,
          village: m.village,
          amount: principal,
        });
      }
    }

    const negFields: string[] = [];
    if (savings < 0) negFields.push(`बचत ₹${savings}`);
    if (principal < 0) negFields.push(`कर्ज मुद्दल ₹${principal}`);
    if (interestDue < 0) negFields.push(`कर्ज व्याज ₹${interestDue}`);
    if (share < 0) negFields.push(`शेअर्स ₹${share}`);
    if (fd < 0) negFields.push(`FD ₹${fd}`);

    if (negFields.length > 0) {
      pushFinding({
        id: `neg-${m.id}`,
        category: 'negative_balance',
        severity: 'critical',
        title: `नकारात्मक (Negative) शिल्लक: ${m.name}`,
        details: `सभासद #${m.memberNo} (${m.village || '-'}) — ${negFields.join(', ')}`,
        memberId: m.id,
        memberNo: m.memberNo,
        village: m.village,
      });
    }

    const mNoKey = String(m.memberNo || '').trim().toUpperCase();
    if (mNoKey) {
      const list = memberNoGroups.get(mNoKey) || [];
      list.push(m);
      memberNoGroups.set(mNoKey, list);
    }

    const aadhaarDigits = normalizeDigits(m.aadhar);
    if (aadhaarDigits.length >= 12 && !/^0+$/.test(aadhaarDigits)) {
      const list = aadhaarGroups.get(aadhaarDigits) || [];
      list.push(m);
      aadhaarGroups.set(aadhaarDigits, list);
    }

    const bankKey = normalizeBankAccount(m.bankAccountNo);
    if (bankKey) {
      const list = bankAccGroups.get(bankKey) || [];
      list.push(m);
      bankAccGroups.set(bankKey, list);
    }

    const mobDigits = normalizeDigits(m.mobile);
    if (mobDigits.length >= 10) {
      const last10 = mobDigits.slice(-10);
      if (!/^0+$/.test(last10)) {
        const list = mobileGroups.get(last10) || [];
        list.push(m);
        mobileGroups.set(last10, list);
      }
    }
  }

  for (const [key, list] of memberNoGroups.entries()) {
    if (list.length > 1) {
      pushFinding({
        id: `dup-mno-${key}`,
        category: 'duplicate_member_no',
        severity: 'critical',
        title: `दुबार सभासद क्रमांक #${key} (${list.length} नोंदी)`,
        details: list.map((x) => `${x.name} (${x.village || '-'})`).join(' | '),
      });
    }
  }

  for (const [key, list] of aadhaarGroups.entries()) {
    if (list.length > 1) {
      pushFinding({
        id: `dup-aadhaar-${key}`,
        category: 'duplicate_aadhaar',
        severity: 'warning',
        title: `दुबार आधार क्र. ****${key.slice(-4)} (${list.length} सभासद)`,
        details: list.map((x) => `#${x.memberNo} ${x.name}`).join(' | '),
      });
    }
  }

  for (const [key, list] of bankAccGroups.entries()) {
    if (list.length > 1) {
      pushFinding({
        id: `dup-bank-${key}`,
        category: 'duplicate_bank_account',
        severity: 'warning',
        title: `दुबार बँक खाते ...${key.slice(-4)} (${list.length} सभासद)`,
        details: list.map((x) => `#${x.memberNo} ${x.name}`).join(' | '),
      });
    }
  }

  for (const [key, list] of mobileGroups.entries()) {
    if (list.length > 1) {
      pushFinding({
        id: `dup-mob-${key}`,
        category: 'duplicate_mobile',
        severity: 'info',
        title: `समान मोबाईल क्र. ${key} (${list.length} सभासद)`,
        details: list.map((x) => `#${x.memberNo} ${x.name}`).join(' | '),
      });
    }
  }

  let unlinkedLoanDebitCount = 0;
  let unlinkedLoanDebitAmount = 0;
  let invalidTxnCount = 0;

  for (const t of activeTransactions) {
    const amt = Number(t.amount) || 0;
    if (!t.date || !t.accountType || amt <= 0) {
      invalidTxnCount++;
      pushFinding({
        id: `inv-txn-${t.id}`,
        category: 'invalid_transaction',
        severity: 'warning',
        title: `अवैध/शून्य रकमेचा सक्रिय व्यवहार`,
        details: `ID: ${t.id} | दिनांक: ${t.date || 'नाही'} | प्रकार: ${t.accountType || 'नाही'} | रक्कम: ₹${amt}`,
        amount: amt,
      });
    }

    if (t.accountType === AccountType.LOAN && t.type === TransactionType.DEBIT && !t.bankId) {
      unlinkedLoanDebitCount++;
      unlinkedLoanDebitAmount += amt;
    }
  }

  if (unlinkedLoanDebitCount > 0) {
    pushFinding({
      id: 'unlinked-loan-debits',
      category: 'unlinked_loan_debit',
      severity: 'info',
      title: `${unlinkedLoanDebitCount} कर्ज वाटप व्यवहार बँक खात्याशी जोडलेले नाहीत`,
      details: `एकूण ₹${unlinkedLoanDebitAmount.toLocaleString()} चे सक्रिय कर्ज वाटप व्यवहार रोख (Cash) दाखवले जात आहेत. आवश्यक असल्यास "डेटा दुरुस्ती व लिंक" टॅबमधून बँक खात्याशी जोडा.`,
      amount: unlinkedLoanDebitAmount,
    });
  }

  for (const p of paddyFarmerProfiles) {
    if (!p.paddyFarmerId || !normalizeBankAccount(p.bankAccountNo) || !String(p.ifscCode || '').trim()) {
      pushFinding({
        id: `paddy-bank-${p.id}`,
        category: 'paddy_missing_bank',
        severity: 'info',
        title: `धान शेतकरी बँक/ID अपूर्ण: ${p.name}`,
        details: `हंगाम ${p.season} | ID: ${p.paddyFarmerId || 'नाही'} | खाते: ${p.bankAccountNo || 'नाही'} | IFSC: ${p.ifscCode || 'नाही'}`,
        village: p.village,
      });
    }
  }

  const severityOrder: Record<HealthSeverity, number> = { critical: 0, warning: 1, info: 2 };
  findings.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  const countsBySeverity = {
    critical: findings.filter((f) => f.severity === 'critical').length,
    warning: findings.filter((f) => f.severity === 'warning').length,
    info: findings.filter((f) => f.severity === 'info').length,
  };

  return {
    totalMembers: members.length,
    activeMembersCount,
    activeTransactionsCount: activeTransactions.length,
    archivedTransactionsCount: archivedTransactions.length,
    paddyProfilesCount: paddyFarmerProfiles.length,
    paddyTokensCount: paddyTokens.length,
    unlinkedLoanDebitCount,
    unlinkedLoanDebitAmount,
    invalidTxnCount,
    countsBySeverity,
    countsByCategory,
    findings,
  };
}

export interface AnnualSimBorrowerRow {
  memberId: string;
  memberNo: string;
  name: string;
  village: string;
  principal: number;
  bookedInterest: number;
  lastCalcDate: string;
  originalLoanDate?: string;
  currentInterest: number;
  simulatedInterest: number;
  interestDiff: number;
  currentNewAccrued: number;
  simNewAccrued: number;
}

export interface AnnualSimDividendRow {
  memberId: string;
  memberNo: string;
  name: string;
  village: string;
  shareBalance: number;
  dividendAmount: number;
}

export interface AnnualSimulationResult {
  asOfDate: string;
  fyStartStr: string;
  fyEndStr: string;
  currentFirstYearRate: number;
  currentSubsequentRate: number;
  simFirstYearRate: number;
  simSubsequentRate: number;
  dividendRatePct: number;
  borrowerCount: number;
  totalPrincipal: number;
  totalBookedInterest: number;
  totalCurrentInterest: number;
  totalSimulatedInterest: number;
  interestDifference: number;
  totalCurrentNewAccrued: number;
  totalSimNewAccrued: number;
  shareHoldersCount: number;
  totalShares: number;
  totalDividend: number;
  projectedNetInterestAfterDividend: number;
  borrowerRows: AnnualSimBorrowerRow[];
  dividendRows: AnnualSimDividendRow[];
}

/**
 * Read-only Annual Closing Dry-Run using real `calculateLoanInterest` (exact Damdupat & FY split)
 * plus optional Share Dividend projection. Zero live data is mutated.
 */
export function simulateAnnualLoanAndDividend(params: {
  members: Member[];
  asOfDate: string;
  fyStartStr: string;
  fyEndStr: string;
  currentFirstYearRate: number;
  currentSubsequentRate: number;
  simFirstYearRate: number;
  simSubsequentRate: number;
  dividendRatePct: number;
  hideFirstYearInterest?: boolean;
}): AnnualSimulationResult {
  const {
    members = [],
    asOfDate,
    fyStartStr,
    fyEndStr,
    currentFirstYearRate,
    currentSubsequentRate,
    simFirstYearRate,
    simSubsequentRate,
    dividendRatePct,
    hideFirstYearInterest = true,
  } = params;

  const borrowerRows: AnnualSimBorrowerRow[] = [];
  const dividendRows: AnnualSimDividendRow[] = [];

  let totalPrincipal = 0;
  let totalBookedInterest = 0;
  let totalCurrentInterest = 0;
  let totalSimulatedInterest = 0;
  let totalCurrentNewAccrued = 0;
  let totalSimNewAccrued = 0;
  let totalShares = 0;
  let totalDividend = 0;

  for (const m of members) {
    const principal = Number(m.loanPrincipal) || 0;
    const bookedInterest = Number(m.loanInterestDue) || 0;

    if (principal > 0) {
      const lastDate = m.lastLoanCalculationDate || m.originalLoanDate || fyStartStr;

      const curCalc = calculateLoanInterest(
        principal,
        lastDate,
        asOfDate,
        fyStartStr,
        fyEndStr,
        hideFirstYearInterest,
        m.originalLoanDate,
        currentFirstYearRate,
        currentSubsequentRate,
        bookedInterest
      );

      const simCalc = calculateLoanInterest(
        principal,
        lastDate,
        asOfDate,
        fyStartStr,
        fyEndStr,
        hideFirstYearInterest,
        m.originalLoanDate,
        simFirstYearRate,
        simSubsequentRate,
        bookedInterest
      );

      const currentNewAccrued = Math.max(0, curCalc.interest);
      const simNewAccrued = Math.max(0, simCalc.interest);
      const currentInterest = bookedInterest + currentNewAccrued;
      const simulatedInterest = bookedInterest + simNewAccrued;
      const interestDiff = simulatedInterest - currentInterest;

      totalPrincipal += principal;
      totalBookedInterest += bookedInterest;
      totalCurrentInterest += currentInterest;
      totalSimulatedInterest += simulatedInterest;
      totalCurrentNewAccrued += currentNewAccrued;
      totalSimNewAccrued += simNewAccrued;

      borrowerRows.push({
        memberId: m.id,
        memberNo: m.memberNo,
        name: m.name,
        village: m.village || '-',
        principal,
        bookedInterest,
        lastCalcDate: lastDate,
        originalLoanDate: m.originalLoanDate,
        currentInterest,
        simulatedInterest,
        interestDiff,
        currentNewAccrued,
        simNewAccrued,
      });
    }

    const shares = Number(m.shareBalance) || 0;
    if (shares > 0) {
      const divAmt = Math.round((shares * Math.max(0, dividendRatePct)) / 100);
      totalShares += shares;
      totalDividend += divAmt;
      dividendRows.push({
        memberId: m.id,
        memberNo: m.memberNo,
        name: m.name,
        village: m.village || '-',
        shareBalance: shares,
        dividendAmount: divAmt,
      });
    }
  }

  borrowerRows.sort((a, b) => b.simulatedInterest - a.simulatedInterest);
  dividendRows.sort((a, b) => b.dividendAmount - a.dividendAmount || b.shareBalance - a.shareBalance);

  return {
    asOfDate,
    fyStartStr,
    fyEndStr,
    currentFirstYearRate,
    currentSubsequentRate,
    simFirstYearRate,
    simSubsequentRate,
    dividendRatePct,
    borrowerCount: borrowerRows.length,
    totalPrincipal,
    totalBookedInterest,
    totalCurrentInterest,
    totalSimulatedInterest,
    interestDifference: totalSimulatedInterest - totalCurrentInterest,
    totalCurrentNewAccrued,
    totalSimNewAccrued,
    shareHoldersCount: dividendRows.length,
    totalShares,
    totalDividend,
    projectedNetInterestAfterDividend: totalSimulatedInterest - totalDividend,
    borrowerRows,
    dividendRows,
  };
}

export type CleanupAction = 'duplicates' | 'old' | 'empty' | 'suspicious';

export interface BankDeltaSummary {
  bankId: string;
  bankName: string;
  accountNo: string;
  currentBalance: number;
  delta: number;
  newBalance: number;
}

export interface BulkCleanupPreview {
  action: CleanupAction;
  activeInputCount: number;
  archivedProtectedCount: number;
  matchedTransactions: Transaction[];
  nextActiveTransactions: Transaction[];
  removedCount: number;
  bankDeltas: BankDeltaSummary[];
  nextBanks: SocietyBank[];
  warnings: string[];
}

export function getTransactionDuplicateKey(t: Transaction): string {
  return [
    t.date || '',
    t.memberId || 'SOCIETY',
    t.accountType || '',
    t.type || '',
    String(Number(t.amount) || 0),
    t.bankId || '',
    String(t.voucherNo || '').trim().toLowerCase(),
    String(t.details || '').trim().replace(/\s+/g, ' ').toLowerCase(),
  ].join('|');
}

/**
 * Previews bulk cleanup STRICTLY on active transactions:
 * - Never copies archivedTransactions back into activeTransactions
 * - Never deletes valid Expense or BankTransfer rows in `empty` mode
 * - Reverts bank balances ONLY on the exact `bankId` of each removed transaction
 */
export function previewBulkCleanup(params: {
  transactions: Transaction[];
  archivedTransactions?: Transaction[];
  societyBanks: SocietyBank[];
  action: CleanupAction;
  cutoffDate?: string;
}): BulkCleanupPreview {
  const {
    transactions = [],
    archivedTransactions = [],
    societyBanks = [],
    action,
    cutoffDate = '',
  } = params;

  const { activeTransactions } = splitActiveAndArchived(transactions, archivedTransactions);
  const matchedTransactions: Transaction[] = [];
  const nextActiveTransactions: Transaction[] = [];
  const warnings: string[] = [];

  if (action === 'duplicates') {
    const seen = new Set<string>();
    for (const t of activeTransactions) {
      const sig = getTransactionDuplicateKey(t);
      if (seen.has(sig)) {
        matchedTransactions.push(t);
      } else {
        seen.add(sig);
        nextActiveTransactions.push(t);
      }
    }
  } else if (action === 'empty') {
    for (const t of activeTransactions) {
      const amt = Number(t.amount) || 0;
      const isInvalid = !t.date || !t.accountType || amt <= 0;
      if (isInvalid) {
        matchedTransactions.push(t);
      } else {
        nextActiveTransactions.push(t);
      }
    }
  } else if (action === 'old') {
    if (!cutoffDate) {
      warnings.push('कृपया जुने व्यवहार तपासण्यासाठी Cut-off दिनांक निवडा.');
      nextActiveTransactions.push(...activeTransactions);
    } else {
      for (const t of activeTransactions) {
        if (t.date && t.date < cutoffDate) {
          matchedTransactions.push(t);
        } else {
          nextActiveTransactions.push(t);
        }
      }
      if (matchedTransactions.length > 0) {
        warnings.push('टीप: नियमित आर्थिक वर्षांचे व्यवहार हटवण्याऐवजी "Settings > क्लाउड व बॅकअप > नवीन आर्थिक वर्ष" मधून वर्षनिहाय आर्काइव्ह करणे सुरक्षित असते.');
      }
    }
  } else if (action === 'suspicious') {
    for (const t of activeTransactions) {
      const amt = Number(t.amount) || 0;
      if (amt > 5000000) {
        matchedTransactions.push(t);
      } else {
        nextActiveTransactions.push(t);
      }
    }
  }

  // Per-bank balance reversion matching AppContext.deleteTransaction
  const deltaByBankId = new Map<string, number>();
  for (const t of matchedTransactions) {
    if (!t.bankId) continue;
    const amt = Number(t.amount) || 0;
    const revertDelta = t.type === TransactionType.CREDIT ? -amt : amt;
    deltaByBankId.set(t.bankId, (deltaByBankId.get(t.bankId) || 0) + revertDelta);
  }

  const bankDeltas: BankDeltaSummary[] = [];
  const nextBanks = societyBanks.map((b) => {
    const delta = deltaByBankId.get(b.id) || 0;
    if (delta !== 0) {
      bankDeltas.push({
        bankId: b.id,
        bankName: b.bankName,
        accountNo: b.accountNo,
        currentBalance: b.balance,
        delta,
        newBalance: b.balance + delta,
      });
      return { ...b, balance: b.balance + delta };
    }
    return b;
  });

  return {
    action,
    activeInputCount: activeTransactions.length,
    archivedProtectedCount: (archivedTransactions || []).length,
    matchedTransactions,
    nextActiveTransactions,
    removedCount: matchedTransactions.length,
    bankDeltas,
    nextBanks,
    warnings,
  };
}

export interface LoanBankLinkPreview {
  matchedLoans: Transaction[];
  matchedCount: number;
  totalAmount: number;
  nextActiveTransactions: Transaction[];
  nextBanks: SocietyBank[];
  targetBank?: SocietyBank;
}

/**
 * Safely previews and prepares active-only Loan Debit linking to a chosen bank account.
 */
export function previewLoanBankLinks(params: {
  transactions: Transaction[];
  archivedTransactions?: Transaction[];
  societyBanks: SocietyBank[];
  targetBankId: string;
  startDate?: string;
  endDate?: string;
}): LoanBankLinkPreview {
  const {
    transactions = [],
    archivedTransactions = [],
    societyBanks = [],
    targetBankId,
    startDate = '',
    endDate = '',
  } = params;

  const { activeTransactions } = splitActiveAndArchived(transactions, archivedTransactions);
  const targetBank = societyBanks.find((b) => b.id === targetBankId);
  const matchedLoans: Transaction[] = [];
  let totalAmount = 0;

  const nextActiveTransactions = activeTransactions.map((t) => {
    const inStart = !startDate || (t.date && t.date >= startDate);
    const inEnd = !endDate || (t.date && t.date <= endDate);
    if (
      t.accountType === AccountType.LOAN &&
      t.type === TransactionType.DEBIT &&
      !t.bankId &&
      inStart &&
      inEnd
    ) {
      matchedLoans.push(t);
      totalAmount += Number(t.amount) || 0;
      if (targetBank) {
        return {
          ...t,
          bankId: targetBank.id,
          details: `${t.details || ''} (ऑटो-लिंक: ${targetBank.bankName} A/c ${targetBank.accountNo})`.trim(),
        };
      }
    }
    return t;
  });

  const nextBanks = targetBank
    ? societyBanks.map((b) =>
        b.id === targetBank.id ? { ...b, balance: b.balance - totalAmount } : b
      )
    : societyBanks;

  return {
    matchedLoans,
    matchedCount: matchedLoans.length,
    totalAmount,
    nextActiveTransactions,
    nextBanks,
    targetBank,
  };
}

export interface ConsolidatorRawRow {
  colA: string;
  colB: string;
  colC: string;
  colD: string;
  colE: string;
  colF: string;
  colK: number;
  colL: number;
}

export interface ConsolidatedOutputRow {
  colA: string;
  colB: string;
  colC: string;
  colD: string;
  colE: string;
  colF: string;
  totalK: number;
  totalL: number;
  count: number;
}

const normalizeExcelKeyPart = (val: string): string =>
  String(val || '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Consolidates rows sharing normalized (colA, colB) keys while preserving original display text.
 */
export function consolidateExcelRows(rawRows: ConsolidatorRawRow[]): ConsolidatedOutputRow[] {
  const map = new Map<string, ConsolidatedOutputRow>();

  for (const row of rawRows) {
    const key = `${normalizeExcelKeyPart(row.colA)}|||${normalizeExcelKeyPart(row.colB)}`;
    const existing = map.get(key);
    if (existing) {
      existing.totalK += Number(row.colK) || 0;
      existing.totalL += Number(row.colL) || 0;
      existing.count += 1;
      if (!existing.colA && row.colA) existing.colA = row.colA;
      if (!existing.colB && row.colB) existing.colB = row.colB;
      if (!existing.colC && row.colC) existing.colC = row.colC;
      if (!existing.colD && row.colD) existing.colD = row.colD;
      if (!existing.colE && row.colE) existing.colE = row.colE;
      if (!existing.colF && row.colF) existing.colF = row.colF;
    } else {
      map.set(key, {
        colA: row.colA.trim(),
        colB: row.colB.trim(),
        colC: row.colC.trim(),
        colD: row.colD.trim(),
        colE: row.colE.trim(),
        colF: row.colF.trim(),
        totalK: Number(row.colK) || 0,
        totalL: Number(row.colL) || 0,
        count: 1,
      });
    }
  }

  return Array.from(map.values());
}

export interface MergeExcelResult {
  headers: string[];
  rows: any[][];
  matchedCount: number;
  onlyFile1Count: number;
  onlyFile2Count: number;
  duplicateKeysInFile2Count: number;
}

/**
 * Outer-joins two spreadsheets by first `keyColCount` normalized columns, using exact
 * positional extra-column offsets so duplicate column names in File 2 never collide with key columns.
 */
export function mergeTwoExcelSheets(params: {
  headers1: string[];
  rows1: any[][];
  headers2: string[];
  rows2: any[][];
  keyColCount: number;
}): MergeExcelResult {
  const { headers1, rows1, headers2, rows2, keyColCount } = params;
  const kc = Math.max(1, keyColCount);

  const buildKey = (row: any[]) =>
    row
      .slice(0, kc)
      .map((c) => normalizeExcelKeyPart(String(c ?? '')))
      .join('|||');

  const extra1Hdrs = headers1.slice(kc);
  const extra2Entries = headers2.slice(kc).map((h, relIdx) => ({
    header: h,
    colIdx: kc + relIdx,
    isSharedWithFile1: extra1Hdrs.includes(h),
  }));

  const sharedFrom2 = extra2Entries.filter((e) => e.isSharedWithFile1);
  const onlyIn2 = extra2Entries.filter((e) => !e.isSharedWithFile1);
  const orderedExtra2 = [...sharedFrom2, ...onlyIn2];

  const extra1Final = extra1Hdrs.map((h) =>
    extra2Entries.some((e) => e.header === h) ? `${h} (File1)` : h
  );
  const extra2Final = orderedExtra2.map((e) =>
    e.isSharedWithFile1 ? `${e.header} (File2)` : e.header
  );

  const headers = [...headers1.slice(0, kc), ...extra1Final, ...extra2Final];

  const map2 = new Map<string, any[]>();
  let duplicateKeysInFile2Count = 0;

  for (const row of rows2) {
    const key = buildKey(row);
    if (map2.has(key)) {
      duplicateKeysInFile2Count++;
    }
    map2.set(
      key,
      orderedExtra2.map((e) => row[e.colIdx] ?? '')
    );
  }

  const blank1 = extra1Final.map(() => '');
  const blank2 = extra2Final.map(() => '');
  const merged: any[][] = [];
  const matchedKeys = new Set<string>();

  let matchedCount = 0;
  let onlyFile1Count = 0;
  let onlyFile2Count = 0;

  for (const row of rows1) {
    const key = buildKey(row);
    matchedKeys.add(key);
    const from2 = map2.get(key);
    if (from2) matchedCount++;
    else onlyFile1Count++;

    const extra1Vals = extra1Hdrs.map((_, i) => row[kc + i] ?? '');
    merged.push([...row.slice(0, kc), ...extra1Vals, ...(from2 ?? blank2)]);
  }

  for (const row of rows2) {
    const key = buildKey(row);
    if (!matchedKeys.has(key)) {
      onlyFile2Count++;
      merged.push([
        ...row.slice(0, kc),
        ...blank1,
        ...orderedExtra2.map((e) => row[e.colIdx] ?? ''),
      ]);
    }
  }

  return {
    headers,
    rows: merged,
    matchedCount,
    onlyFile1Count,
    onlyFile2Count,
    duplicateKeysInFile2Count,
  };
}

export interface SplitExcelGroup {
  groupValue: string;
  sheetName: string;
  rowCount: number;
  rows: any[][];
}

/**
 * Generates an Excel-compliant unique sheet name (<= 31 chars, strips forbidden characters).
 */
export function sanitizeExcelSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = (String(raw || '').trim() || 'इतर')
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned.slice(0, 31) || 'Sheet';
  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = base.slice(0, Math.max(1, 31 - suffix.length)) + suffix;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Splits tabular rows into named sheets grouped by a selected column (e.g., Village or Season).
 */
export function splitExcelRowsByColumn(
  headers: string[],
  rows: any[][],
  colIndex: number
): { headers: string[]; groups: SplitExcelGroup[]; totalRows: number } {
  const safeIdx = Math.max(0, Math.min(colIndex, Math.max(0, headers.length - 1)));
  const grouped = new Map<string, { displayName: string; rows: any[][] }>();

  for (const row of rows) {
    const rawVal = String(row[safeIdx] ?? '').trim() || 'रिक्त (Blank)';
    const key = rawVal.toLowerCase();
    const bucket = grouped.get(key);
    if (bucket) {
      bucket.rows.push(row);
    } else {
      grouped.set(key, { displayName: rawVal, rows: [row] });
    }
  }

  const usedNames = new Set<string>(['summary']);
  const groups: SplitExcelGroup[] = Array.from(grouped.values())
    .sort((a, b) => b.rows.length - a.rows.length || a.displayName.localeCompare(b.displayName))
    .map((g) => ({
      groupValue: g.displayName,
      sheetName: sanitizeExcelSheetName(g.displayName, usedNames),
      rowCount: g.rows.length,
      rows: g.rows,
    }));

  return {
    headers,
    groups,
    totalRows: rows.length,
  };
}

export type NoticeAudience = 'loan_defaulters' | 'paddy_farmers' | 'all_active_members';

export interface NoticeRecipient {
  id: string;
  memberNo: string;
  name: string;
  village: string;
  mobile: string;
  whatsappUrl: string;
  principal: number;
  interest: number;
  totalDue: number;
  tokensCount: number;
  bagsCount: number;
  weightQtl: number;
  message: string;
}

export const formatIndianWhatsAppUrl = (mobile: string, message: string): string => {
  const digits = normalizeDigits(mobile);
  if (digits.length < 10) return '';
  const phone10 = digits.slice(-10);
  if (/^0+$/.test(phone10)) return '';
  return `https://wa.me/91${phone10}?text=${encodeURIComponent(message)}`;
};

/**
 * Generates customized Marathi notice / reminder messages and WhatsApp links for selected audiences.
 */
export function buildNoticeRecipients(params: {
  members: Member[];
  paddyFarmerProfiles?: PaddyFarmerProfile[];
  paddyTokens?: PaddyTokenRecord[];
  activeSeason?: string;
  audience: NoticeAudience;
  villageFilter?: string;
  minAmount?: number;
  societyName?: string;
  template: string;
}): NoticeRecipient[] {
  const {
    members = [],
    paddyFarmerProfiles = [],
    paddyTokens = [],
    activeSeason = '',
    audience,
    villageFilter = 'ALL',
    minAmount = 0,
    societyName = 'आदिवासी विविध कार्यकारी सहकारी संस्था',
    template,
  } = params;

  const fillTemplate = (vals: {
    name: string;
    memberNo: string;
    village: string;
    principal: number;
    interest: number;
    totalDue: number;
    tokensCount: number;
    bagsCount: number;
    weightQtl: number;
  }): string => {
    return template
      .replace(/\{name\}/g, vals.name)
      .replace(/\{memberNo\}/g, vals.memberNo || '-')
      .replace(/\{village\}/g, vals.village || '-')
      .replace(/\{principal\}/g, Math.round(vals.principal).toLocaleString('en-IN'))
      .replace(/\{interest\}/g, Math.round(vals.interest).toLocaleString('en-IN'))
      .replace(/\{totalDue\}/g, Math.round(vals.totalDue).toLocaleString('en-IN'))
      .replace(/\{tokens\}/g, String(vals.tokensCount))
      .replace(/\{bags\}/g, String(vals.bagsCount))
      .replace(/\{weightQtl\}/g, vals.weightQtl.toFixed(2))
      .replace(/\{societyName\}/g, societyName);
  };

  const results: NoticeRecipient[] = [];

  if (audience === 'paddy_farmers') {
    const seasonTokens = activeSeason
      ? paddyTokens.filter((t) => t.season === activeSeason)
      : paddyTokens;
    const seasonProfiles = activeSeason
      ? paddyFarmerProfiles.filter((p) => p.season === activeSeason)
      : paddyFarmerProfiles;

    const statsByFarmerId = new Map<string, { tokens: number; bags: number; weight: number; due: number }>();
    for (const tk of seasonTokens) {
      const key = tk.paddyFarmerId || tk.farmerName;
      const cur = statsByFarmerId.get(key) || { tokens: 0, bags: 0, weight: 0, due: 0 };
      cur.tokens += 1;
      cur.bags += Number(tk.bags) || 0;
      cur.weight += Number(tk.weightQtl) || 0;
      cur.due += Math.max(0, (Number(tk.grossAmount) || 0) - (Number(tk.paidAmount) || 0));
      statsByFarmerId.set(key, cur);
    }

    for (const p of seasonProfiles) {
      const village = p.village || '-';
      if (villageFilter !== 'ALL' && village !== villageFilter) continue;
      const st = statsByFarmerId.get(p.paddyFarmerId) || { tokens: 0, bags: 0, weight: 0, due: 0 };
      const mobile = p.mobile || '';
      const message = fillTemplate({
        name: p.name,
        memberNo: p.memberNo || p.paddyFarmerId || '-',
        village,
        principal: 0,
        interest: 0,
        totalDue: st.due,
        tokensCount: st.tokens,
        bagsCount: st.bags,
        weightQtl: st.weight,
      });
      results.push({
        id: p.id,
        memberNo: p.memberNo || p.paddyFarmerId || '-',
        name: p.name,
        village,
        mobile,
        whatsappUrl: formatIndianWhatsAppUrl(mobile, message),
        principal: 0,
        interest: 0,
        totalDue: st.due,
        tokensCount: st.tokens,
        bagsCount: st.bags,
        weightQtl: st.weight,
        message,
      });
    }
    return results;
  }

  for (const m of members) {
    if (m.isActive === false) continue;
    const village = m.village || '-';
    if (villageFilter !== 'ALL' && village !== villageFilter) continue;

    const principal = Number(m.loanPrincipal) || 0;
    const interest = Number(m.loanInterestDue) || 0;
    const totalDue = principal + interest;

    if (audience === 'loan_defaulters') {
      if (principal <= 0 && interest <= 0) continue;
      if (totalDue < (minAmount || 0)) continue;
    }

    const message = fillTemplate({
      name: m.name,
      memberNo: m.memberNo || '-',
      village,
      principal,
      interest,
      totalDue,
      tokensCount: 0,
      bagsCount: 0,
      weightQtl: 0,
    });

    results.push({
      id: m.id,
      memberNo: m.memberNo || '-',
      name: m.name,
      village,
      mobile: m.mobile || '',
      whatsappUrl: formatIndianWhatsAppUrl(m.mobile || '', message),
      principal,
      interest,
      totalDue,
      tokensCount: 0,
      bagsCount: 0,
      weightQtl: 0,
      message,
    });
  }

  return results.sort((a, b) => b.totalDue - a.totalDue || a.name.localeCompare(b.name));
}
