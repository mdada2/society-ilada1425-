import {
  AccountType,
  AppSettings,
  Member,
  Transaction,
  TransactionType,
} from '../types';

export type HistoryFilterType = 'date' | 'current_fy' | 'previous_fy' | 'custom';

export interface HistoryFilterBounds {
  filterType: HistoryFilterType;
  startDate: string;
  endDate: string;
  fyStartForPeriod: string;
  fyLabel: string;
  subtitleText: string;
  fileSuffix: string;
}

export interface EnrichedDisbursementItem {
  id: string;
  date: string;
  memberId: string | null;
  memberName: string;
  amount: number;
  sharesAdded: number;
  netPayable: number;
  loanType: 'Short Term' | 'Medium Term';
  appliedFarmerType: 'Small Farmer' | 'Large Farmer';
  landAcres: number;
  details: string;
  timestamp: number;
  bankId?: string;
  isLegacy?: boolean;
}

export interface StatementBucket {
  count: number;
  land: number;
  loan: number;
  shares: number;
  net: number;
}

export interface HistoryStatementData {
  largeFarmer: StatementBucket;
  smallFarmer: StatementBucket;
  st: StatementBucket;
  sc: StatementBucket;
  nonTribal: StatementBucket;
  female: StatementBucket;
  regular: StatementBucket;
  defaulter: StatementBucket;
  newMember: StatementBucket;
}

export interface BulkDisbursementDraftRow {
  id: string;
  realId: string;
  memberNo: string;
  name: string;
  landArea: string;
  shareAmount: number;
  loanAmount: number;
  loanType: 'Short Term' | 'Medium Term';
  farmerTypeRule: string;
  activeLoanAmt: number;
  activeInterestAmt?: number;
  error: string;
}

const formatFyRangeLabel = (startDate: string, endDate: string): string => {
  const sYear = parseInt(startDate.slice(0, 4), 10);
  const eYear = parseInt(endDate.slice(0, 4), 10);
  if (Number.isFinite(sYear) && Number.isFinite(eYear)) {
    return `${sYear}-${String(eYear).slice(-2)}`;
  }
  return '2026-27';
};

const shiftYear = (isoDate: string, deltaYears: number, fallback: string): string => {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return fallback;
  const yr = parseInt(isoDate.slice(0, 4), 10);
  return `${yr + deltaYears}${isoDate.slice(4)}`;
};

/**
 * Resolves exact date range & FY metadata dynamically from AppSettings.
 */
export function resolveHistoryFilterBounds(params: {
  filterType: HistoryFilterType;
  historyDate: string;
  settings?: Partial<AppSettings>;
  customStart?: string;
  customEnd?: string;
}): HistoryFilterBounds {
  const { filterType, historyDate, settings = {}, customStart = '', customEnd = '' } = params;
  const curFyStart = settings.financialYearStart || '2026-04-01';
  const curFyEnd = settings.financialYearEnd || '2027-03-31';

  if (filterType === 'current_fy') {
    const fyLabel = formatFyRangeLabel(curFyStart, curFyEnd);
    return {
      filterType,
      startDate: curFyStart,
      endDate: curFyEnd,
      fyStartForPeriod: curFyStart,
      fyLabel,
      subtitleText: `कालावधी: चालू आर्थिक वर्ष (${fyLabel})`,
      fileSuffix: `FY_${fyLabel}`,
    };
  }

  if (filterType === 'previous_fy') {
    const prevStart = shiftYear(curFyStart, -1, '2025-04-01');
    const prevEnd = shiftYear(curFyEnd, -1, '2026-03-31');
    const fyLabel = formatFyRangeLabel(prevStart, prevEnd);
    return {
      filterType,
      startDate: prevStart,
      endDate: prevEnd,
      fyStartForPeriod: prevStart,
      fyLabel,
      subtitleText: `कालावधी: मागील आर्थिक वर्ष (${fyLabel})`,
      fileSuffix: `FY_${fyLabel}`,
    };
  }

  if (filterType === 'custom') {
    const s = customStart || curFyStart;
    const e = customEnd || curFyEnd;
    const fyLabel = formatFyRangeLabel(curFyStart, curFyEnd);
    return {
      filterType,
      startDate: s <= e ? s : e,
      endDate: s <= e ? e : s,
      fyStartForPeriod: s <= e ? s : e,
      fyLabel,
      subtitleText: `कालावधी: ${s <= e ? s : e} ते ${s <= e ? e : s}`,
      fileSuffix: `${s <= e ? s : e}_to_${s <= e ? e : s}`,
    };
  }

  // Single Date mode: infer Apr-Mar FY containing historyDate
  const safeDate = historyDate || curFyStart;
  const parts = safeDate.split('-').map((p) => parseInt(p, 10));
  const yr = Number.isFinite(parts[0]) ? parts[0] : parseInt(curFyStart.slice(0, 4), 10);
  const mo = Number.isFinite(parts[1]) ? parts[1] : 4;
  const fyStartYear = mo < 4 ? yr - 1 : yr;
  const fyStartForPeriod = `${fyStartYear}-04-01`;
  const fyLabel = `${fyStartYear}-${String(fyStartYear + 1).slice(-2)}`;

  return {
    filterType: 'date',
    startDate: safeDate,
    endDate: safeDate,
    fyStartForPeriod,
    fyLabel,
    subtitleText: `तारीख: ${safeDate} | हंगाम: ${fyLabel}`,
    fileSuffix: safeDate,
  };
}

/**
 * Resolves Loan Type directly from the disbursement record so later member edits never corrupt historical records.
 */
export function extractLoanTypeFromDisbursement(
  item: { details?: string; loanType?: string; isLegacy?: boolean },
  member?: Member
): 'Short Term' | 'Medium Term' {
  if (item.loanType === 'Medium Term') return 'Medium Term';
  if (item.loanType === 'Short Term') return 'Short Term';

  const detailsLower = String(item.details || '').toLowerCase();
  if (detailsLower.includes('medium term') || detailsLower.includes('मध्यम') || detailsLower.includes('mt loan')) {
    return 'Medium Term';
  }
  if (detailsLower.includes('short term') || detailsLower.includes('अल्प')) {
    return 'Short Term';
  }
  if (item.isLegacy && member?.loanType === 'Medium Term') {
    return 'Medium Term';
  }
  return 'Short Term';
}

/**
 * Extracts per-disbursement farmer category override ('Small Farmer' vs 'Large Farmer') uniformly
 * for both the Gozwara Statement and the KCC Excel Export.
 */
export function extractAppliedFarmerType(
  item: { details?: string },
  member?: Member
): 'Small Farmer' | 'Large Farmer' {
  const d = String(item.details || '');
  if (d.includes('[नियम लागू: लघु कृषक]')) return 'Small Farmer';
  if (d.includes('[नियम लागू: मोठे कृषक]')) return 'Large Farmer';
  return member?.farmerType === 'Large Farmer' ? 'Large Farmer' : 'Small Farmer';
}

/**
 * Safely computes NCL max crop loan limit from member.landArea stored in Acres.
 */
export function calculateMaxCropLoanLimit(landAreaStr: string | number | undefined, ratePerAcre: number = 32000): number {
  const landVal = parseFloat(String(landAreaStr ?? '0').trim());
  if (!Number.isFinite(landVal) || landVal <= 0) return 0;
  const safeRate = Number.isFinite(ratePerAcre) && ratePerAcre > 0 ? ratePerAcre : 32000;
  return Math.round(landVal * safeRate);
}

const isDisbursementShareTxn = (t: Transaction): boolean => {
  const d = String(t.details || '').toLowerCase();
  return d.includes('disbursement') || d.includes('कर्ज वाटप') || t.id.startsWith('SH-DISB-');
};

/**
 * Queries loan disbursements for the selected date/FY window and pairs same-day Share credits
 * without ever double-counting a Share transaction across multiple loan rows or dropping extra share entries.
 */
export function getDisbursementHistoryWithShares(params: {
  transactions: Transaction[];
  members: Member[];
  filterType: HistoryFilterType;
  historyDate: string;
  settings?: Partial<AppSettings>;
  customStart?: string;
  customEnd?: string;
  searchQuery?: string;
}): {
  items: EnrichedDisbursementItem[];
  totals: { count: number; loan: number; shares: number; net: number; landAcres: number };
  bounds: HistoryFilterBounds;
} {
  const {
    transactions = [],
    members = [],
    filterType,
    historyDate,
    settings = {},
    customStart = '',
    customEnd = '',
    searchQuery = '',
  } = params;

  const bounds = resolveHistoryFilterBounds({
    filterType,
    historyDate,
    settings,
    customStart,
    customEnd,
  });

  const membersMap = new Map<string, Member>(members.map((m) => [m.id, m]));
  const inRange = (d?: string) => Boolean(d) && d! >= bounds.startDate && d! <= bounds.endDate;

  const txnDisb = transactions.filter(
    (t) =>
      inRange(t.date) &&
      t.type === TransactionType.DEBIT &&
      t.accountType === AccountType.LOAN
  );

  const txnMemberIds = new Set(txnDisb.map((t) => t.memberId).filter(Boolean));

  const legacyDisb: Array<Transaction & { isLegacy?: boolean }> = members
    .filter(
      (m) =>
        m.originalLoanDate &&
        inRange(m.originalLoanDate) &&
        (Number(m.loanPrincipal) || 0) > 0 &&
        !txnMemberIds.has(m.id)
    )
    .map((m) => ({
      id: `legacy-${m.id}`,
      date: m.originalLoanDate!,
      memberId: m.id,
      memberName: m.name,
      accountType: AccountType.LOAN,
      type: TransactionType.DEBIT,
      amount: Number(m.loanPrincipal) || 0,
      details: `Loan Disbursed / कर्ज वाटप (Legacy/Imported${m.loanType ? ` - ${m.loanType}` : ''})`,
      timestamp: m.membershipDate ? new Date(m.membershipDate).getTime() : 0,
      isLegacy: true,
    }));

  const combinedRaw = [...txnDisb, ...legacyDisb];

  // Index same-day share credits by memberId|date
  const sharesByMemberDate = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (
      t.memberId &&
      t.date &&
      inRange(t.date) &&
      t.accountType === AccountType.SHARES &&
      t.type === TransactionType.CREDIT
    ) {
      const k = `${t.memberId}|${t.date}`;
      const list = sharesByMemberDate.get(k) || [];
      list.push(t);
      sharesByMemberDate.set(k, list);
    }
  }

  // Group loan rows by memberId|date to prevent double-counting a single share credit across multiple loans
  const loansByMemberDate = new Map<string, Array<Transaction & { isLegacy?: boolean }>>();
  for (const l of combinedRaw) {
    const k = `${l.memberId || 'UNKNOWN'}|${l.date}`;
    const list = loansByMemberDate.get(k) || [];
    list.push(l);
    loansByMemberDate.set(k, list);
  }

  const assignedSharesByLoanId = new Map<string, number>();

  for (const [k, dayLoans] of loansByMemberDate.entries()) {
    const allDayShares = sharesByMemberDate.get(k) || [];
    if (allDayShares.length === 0) {
      dayLoans.forEach((l) => assignedSharesByLoanId.set(l.id, 0));
      continue;
    }

    const disbursementTagged = allDayShares.filter(isDisbursementShareTxn);
    const eligibleShares = disbursementTagged.length > 0 ? disbursementTagged : allDayShares;

    if (dayLoans.length === 1) {
      const sum = eligibleShares.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);
      assignedSharesByLoanId.set(dayLoans[0].id, sum);
    } else {
      // Pair each share transaction to the single closest loan disbursement by timestamp (no double counting!)
      const loanShareSums = new Map<string, number>();
      dayLoans.forEach((l) => loanShareSums.set(l.id, 0));

      for (const s of eligibleShares) {
        let bestLoan = dayLoans[0];
        let bestDiff = Math.abs((s.timestamp || 0) - (bestLoan.timestamp || 0));
        for (let i = 1; i < dayLoans.length; i++) {
          const diff = Math.abs((s.timestamp || 0) - (dayLoans[i].timestamp || 0));
          if (diff < bestDiff) {
            bestDiff = diff;
            bestLoan = dayLoans[i];
          }
        }
        loanShareSums.set(bestLoan.id, (loanShareSums.get(bestLoan.id) || 0) + (Number(s.amount) || 0));
      }

      for (const [loanId, sum] of loanShareSums.entries()) {
        assignedSharesByLoanId.set(loanId, sum);
      }
    }
  }

  const enrichedAll: EnrichedDisbursementItem[] = combinedRaw
    .map((item) => {
      const member = item.memberId ? membersMap.get(item.memberId) : undefined;
      const amt = Number(item.amount) || 0;
      const sharesAdded = assignedSharesByLoanId.get(item.id) || 0;
      const landAcres = parseFloat(String(member?.landArea || '0')) || 0;

      return {
        id: item.id,
        date: item.date,
        memberId: item.memberId,
        memberName: member?.name || item.memberName || 'N/A',
        amount: amt,
        sharesAdded,
        netPayable: amt - sharesAdded,
        loanType: extractLoanTypeFromDisbursement(item, member),
        appliedFarmerType: extractAppliedFarmerType(item, member),
        landAcres,
        details: item.details || '',
        timestamp: item.timestamp || 0,
        bankId: item.bankId,
        isLegacy: (item as any).isLegacy,
      };
    })
    .sort((a, b) => b.timestamp - a.timestamp || b.date.localeCompare(a.date));

  const q = searchQuery.trim().toLowerCase();
  const items = !q
    ? enrichedAll
    : enrichedAll.filter((d) => {
        const m = d.memberId ? membersMap.get(d.memberId) : undefined;
        return (
          d.memberName.toLowerCase().includes(q) ||
          (m?.memberNo || '').toLowerCase().includes(q) ||
          (m?.village || '').toLowerCase().includes(q) ||
          (m?.loanAccountNo || '').toLowerCase().includes(q)
        );
      });

  let loan = 0;
  let shares = 0;
  let net = 0;
  let landAcres = 0;
  for (const it of items) {
    loan += it.amount;
    shares += it.sharesAdded;
    net += it.netPayable;
    landAcres += it.landAcres;
  }

  return {
    items,
    totals: {
      count: items.length,
      loan,
      shares,
      net,
      landAcres,
    },
    bounds,
  };
}

/**
 * Computes the 4-section Gozwara statement ensuring Section 1, Section 2, and Section 4 sums match.
 */
export function computeHistoryStatement(
  items: EnrichedDisbursementItem[],
  members: Member[],
  fyStartForPeriod: string
): HistoryStatementData {
  const initRow = (): StatementBucket => ({ count: 0, land: 0, loan: 0, shares: 0, net: 0 });
  const membersMap = new Map<string, Member>(members.map((m) => [m.id, m]));

  const data: HistoryStatementData = {
    largeFarmer: initRow(),
    smallFarmer: initRow(),
    st: initRow(),
    sc: initRow(),
    nonTribal: initRow(),
    female: initRow(),
    regular: initRow(),
    defaulter: initRow(),
    newMember: initRow(),
  };

  const addInto = (bucket: StatementBucket, item: EnrichedDisbursementItem) => {
    bucket.count += 1;
    bucket.land += item.landAcres;
    bucket.loan += item.amount;
    bucket.shares += item.sharesAdded;
    bucket.net += item.netPayable;
  };

  for (const item of items) {
    const m = item.memberId ? membersMap.get(item.memberId) : undefined;
    if (!m) continue;

    // 1. Farmer Type
    if (item.appliedFarmerType === 'Large Farmer') {
      addInto(data.largeFarmer, item);
    } else {
      addInto(data.smallFarmer, item);
    }

    // 2. Caste Category
    if (m.category === 'ST') {
      addInto(data.st, item);
    } else if (m.category === 'SC') {
      addInto(data.sc, item);
    } else {
      addInto(data.nonTribal, item);
    }

    // 3. Female Members
    if (m.gender === 'Female') {
      addInto(data.female, item);
    }

    // 4. Membership Status
    const isNew = Boolean(m.membershipDate && m.membershipDate >= fyStartForPeriod);
    const isDefaulter = m.isActive === false;
    if (isDefaulter) {
      addInto(data.defaulter, item);
    } else if (isNew) {
      addInto(data.newMember, item);
    } else {
      addInto(data.regular, item);
    }
  }

  return data;
}

/**
 * Uniform validator for Excel Bulk Loan Disbursement rows:
 * checks member existence, inactive status, existing principal OR interest due,
 * valid positive loan amount, non-negative shares, and duplicate member numbers in the same upload.
 */
export function validateBulkImportDisbursements(
  rows: BulkDisbursementDraftRow[],
  members: Member[]
): BulkDisbursementDraftRow[] {
  const byExactNo = new Map<string, Member>();
  const byLowerNo = new Map<string, Member>();

  for (const m of members) {
    const raw = String(m.memberNo || '').trim();
    if (raw) {
      if (!byExactNo.has(raw)) byExactNo.set(raw, m);
      const lower = raw.toLowerCase();
      if (!byLowerNo.has(lower)) byLowerNo.set(lower, m);
    }
  }

  // Track duplicate non-empty resolved member IDs inside the batch
  const countByResolvedId = new Map<string, number>();
  const matchedPerRow = rows.map((row) => {
    const trimmedNo = String(row.memberNo || '').trim();
    const m = byExactNo.get(trimmedNo) || byLowerNo.get(trimmedNo.toLowerCase());
    if (m) {
      countByResolvedId.set(m.id, (countByResolvedId.get(m.id) || 0) + 1);
    }
    return m;
  });

  return rows.map((row, idx) => {
    const m = matchedPerRow[idx];
    const safeLoan = Number(row.loanAmount);
    const safeShares = Number(row.shareAmount);

    if (!m) {
      return {
        ...row,
        realId: '',
        name: '',
        activeLoanAmt: 0,
        activeInterestAmt: 0,
        error: 'सभासद सापडला नाही (Member Not Found)',
      };
    }

    const activeLoanAmt = Number(m.loanPrincipal) || 0;
    const activeInterestAmt = Number(m.loanInterestDue) || 0;
    let error = '';

    if (activeLoanAmt > 0 || activeInterestAmt > 0) {
      error = `आधीचे कर्ज बाकी (मुद्दल ₹${activeLoanAmt.toLocaleString()}${activeInterestAmt > 0 ? ` + व्याज ₹${activeInterestAmt.toLocaleString()}` : ''})`;
    } else if (m.isActive === false) {
      error = 'निष्क्रिय (Inactive) सभासद';
    } else if ((countByResolvedId.get(m.id) || 0) > 1) {
      error = 'फाईलमध्ये दुबार सभासद क्र. (Duplicate in batch)';
    } else if (!Number.isFinite(safeLoan) || safeLoan <= 0) {
      error = 'कर्ज रक्कम ₹0 पेक्षा जास्त असावी';
    } else if (!Number.isFinite(safeShares) || safeShares < 0) {
      error = 'शेअर्स रक्कम नकारात्मक नसावी';
    }

    return {
      ...row,
      realId: m.id,
      name: m.name,
      activeLoanAmt,
      activeInterestAmt,
      loanAmount: Number.isFinite(safeLoan) ? safeLoan : 0,
      shareAmount: Number.isFinite(safeShares) ? safeShares : 0,
      error,
    };
  });
}
