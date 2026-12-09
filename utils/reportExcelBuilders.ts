import XLSXStyle from 'xlsx-js-style';
import { differenceInDays } from 'date-fns';
import { Member, Transaction, AppSettings, SocietyBank } from '../types';
import { calculateLoanInterest } from './loanCalculator';
import { downloadBlob } from './downloadUtils';

const normalizeDigits = (val?: string | number): string =>
  String(val ?? '')
    .trim()
    .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)));

export const compareLedgerPageAsc = (
  pageA?: string | number,
  pageB?: string | number,
  fallbackA?: string,
  fallbackB?: string
): number => {
  const rawA = normalizeDigits(pageA);
  const rawB = normalizeDigits(pageB);
  const isBlankA = !rawA || rawA === '-';
  const isBlankB = !rawB || rawB === '-';

  if (isBlankA && !isBlankB) return 1;
  if (!isBlankA && isBlankB) return -1;

  if (!isBlankA && !isBlankB) {
    const matchA = rawA.match(/\d+/);
    const matchB = rawB.match(/\d+/);
    const numA = matchA ? parseInt(matchA[0], 10) : Number.MAX_SAFE_INTEGER;
    const numB = matchB ? parseInt(matchB[0], 10) : Number.MAX_SAFE_INTEGER;
    if (numA !== numB) return numA - numB;
    const strCmp = rawA.localeCompare(rawB, ['mr', 'en'], { numeric: true, sensitivity: 'base' });
    if (strCmp !== 0) return strCmp;
  }

  return (fallbackA || '').trim().localeCompare((fallbackB || '').trim(), ['mr', 'en'], {
    sensitivity: 'base',
    numeric: true
  });
};

export const saveWorkbookBlob = async (wb: any, filename: string) => {
  const excelBuffer = XLSXStyle.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([excelBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  await downloadBlob(blob, filename);
};

export interface GenericSheetOptions {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  totalsRow?: Array<string | number>;
  alignments?: Array<'left' | 'center' | 'right'>;
  colWidths?: number[];
}

export const buildGenericStyledSheet = ({
  title,
  subtitle,
  headers,
  rows,
  totalsRow,
  alignments,
  colWidths
}: GenericSheetOptions) => {
  const ws: any = {};
  const merges: any[] = [];
  const colCount = Math.max(1, headers.length);
  const lastCol = colCount - 1;

  const thinBorder = {
    top: { style: 'thin', color: { rgb: '000000' } },
    bottom: { style: 'thin', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } },
    right: { style: 'thin', color: { rgb: '000000' } }
  };

  const titleStyle = {
    font: { name: 'Calibri', sz: 14, bold: true },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: thinBorder
  };

  const subtitleStyle = {
    font: { name: 'Calibri', sz: 11, bold: true },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: thinBorder
  };

  const headerStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    fill: { fgColor: { rgb: 'E2EFDA' } },
    border: thinBorder
  };

  const setCell = (r: number, c: number, v: any, s: any) => {
    const ref = XLSXStyle.utils.encode_cell({ r, c });
    ws[ref] = { v: v ?? '', t: typeof v === 'number' ? 'n' : 's', s };
  };

  let curRow = 0;

  // Title
  merges.push({ s: { r: curRow, c: 0 }, e: { r: curRow, c: lastCol } });
  setCell(curRow, 0, title, titleStyle);
  for (let c = 1; c <= lastCol; c++) setCell(curRow, c, '', titleStyle);
  curRow++;

  // Subtitle
  if (subtitle) {
    merges.push({ s: { r: curRow, c: 0 }, e: { r: curRow, c: lastCol } });
    setCell(curRow, 0, subtitle, subtitleStyle);
    for (let c = 1; c <= lastCol; c++) setCell(curRow, c, '', subtitleStyle);
    curRow++;
  }

  // Headers
  headers.forEach((h, c) => setCell(curRow, c, h, headerStyle));
  curRow++;

  // Rows
  rows.forEach((row) => {
    row.forEach((val, c) => {
      const isNum = typeof val === 'number';
      const align = alignments?.[c] || (isNum ? 'right' : 'left');
      const style: any = {
        font: { name: 'Calibri', sz: 10 },
        alignment: { horizontal: align, vertical: 'center' },
        border: thinBorder
      };
      if (isNum) style.numFmt = Number.isInteger(val) ? '#,##0' : '#,##0.00';
      setCell(curRow, c, val, style);
    });
    curRow++;
  });

  // Totals row
  if (totalsRow && totalsRow.length > 0) {
    totalsRow.forEach((val, c) => {
      const isNum = typeof val === 'number';
      const align = alignments?.[c] || (isNum ? 'right' : 'center');
      const style: any = {
        font: { name: 'Calibri', sz: 10, bold: true },
        alignment: { horizontal: align, vertical: 'center' },
        fill: { fgColor: { rgb: 'F2F2F2' } },
        border: thinBorder
      };
      if (isNum) style.numFmt = Number.isInteger(val) ? '#,##0' : '#,##0.00';
      setCell(curRow, c, val, style);
    });
    curRow++;
  }

  ws['!merges'] = merges;
  ws['!ref'] = `A1:${XLSXStyle.utils.encode_col(lastCol)}${curRow}`;
  ws['!cols'] = headers.map((h, c) => ({
    wch: colWidths?.[c] || Math.min(34, Math.max(12, h.length + 4))
  }));

  return ws;
};

const normalizeYmdDate = (value?: string | null): string => {
  const clean = normalizeDigits(value);
  if (!clean) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(clean)) return clean.slice(0, 10);
  const parts = clean.split(/[-/]/);
  if (parts.length === 3) {
    if (parts[0].length <= 2 && parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
    if (parts[0].length === 4) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
  }
  return clean;
};

export { normalizeYmdDate };

export const parseLocalYmdDate = (value?: string | null): Date => {
  const ymd = normalizeYmdDate(value);
  if (!ymd) return new Date(NaN);
  const parts = ymd.split('-');
  if (parts.length === 3) {
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const d = Number(parts[2]);
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
      return new Date(y, m - 1, d);
    }
  }
  return new Date(ymd);
};

export const getFinancialYearStart = (d: Date): number =>
  d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;

export const extractLoanPrincipalCashPaid = (t: Transaction): number => {
  if (t.isGovtWaiver) return 0;
  return typeof t.principalPaid === 'number'
    ? Math.max(0, t.principalPaid)
    : Math.max(0, (Number(t.amount) || 0) - (Number(t.interestPaid) || 0));
};

export const extractLoanWaiverAmount = (t: Transaction): number => {
  if (t.isGovtWaiver) {
    if (typeof t.waivedAmount === 'number' && t.waivedAmount > 0) return t.waivedAmount;
    if (typeof t.principalPaid === 'number') return Math.max(0, t.principalPaid);
    return Math.max(0, (Number(t.amount) || 0) - (Number(t.interestPaid) || 0));
  }
  if (t.waivedAmount && t.waivedAmount > 0) return t.waivedAmount;
  if (t.details) {
    const match = t.details.match(/कर्ज माफी: ₹(\d+)/);
    if (match) return parseInt(match[1], 10) || 0;
  }
  return 0;
};

export const extractLoanPrincipalRepaid = (t: Transaction): number =>
  extractLoanPrincipalCashPaid(t) + extractLoanWaiverAmount(t);

interface ResolvedDemandLoanState {
  loanDateStr: string;
  loanType: 'Short Term' | 'Medium Term';
  remainingPrincipal: number;
  lastRepayDate: string;
  interestCalcStart: string;
  interestOnlyPaidInCycle: number;
}

const resolveMemberDemandLoanState = (
  m: Member,
  memberTxns: Transaction[],
  normDemandDate: string,
  targetFY: number
): ResolvedDemandLoanState | null => {
  const loanTxns = memberTxns
    .map(t => ({ t, txDate: normalizeYmdDate(t.date) }))
    .filter(({ txDate }) => Boolean(txDate))
    .sort((a, b) => {
      const cmp = a.txDate.localeCompare(b.txDate);
      if (cmp !== 0) return cmp;
      const aDebit = a.t.type?.toLowerCase().trim() === 'debit' ? 0 : 1;
      const bDebit = b.t.type?.toLowerCase().trim() === 'debit' ? 0 : 1;
      if (aDebit !== bDebit) return aDebit - bDebit;
      return (a.t.timestamp || 0) - (b.t.timestamp || 0);
    });

  const txnsUpToDemand = loanTxns.filter(({ txDate }) => txDate <= normDemandDate);
  const txnsAfterDemand = loanTxns.filter(({ txDate }) => txDate > normDemandDate);
  const hasDebitUpToDemand = txnsUpToDemand.some(({ t }) => t.type?.toLowerCase().trim() === 'debit');

  const defaultType: 'Short Term' | 'Medium Term' = m.loanType === 'Medium Term' ? 'Medium Term' : 'Short Term';

  if (hasDebitUpToDemand) {
    let cyclePrin = 0;
    let cycleStartDate = '';
    let cycleLoanType: 'Short Term' | 'Medium Term' = defaultType;
    let lastRepayDate = '-';
    let interestCalcStart = '';
    let interestOnlyPaidInCycle = 0;

    for (const { t, txDate } of txnsUpToDemand) {
      const txKind = t.type?.toLowerCase().trim();
      if (txKind === 'debit') {
        if (cyclePrin <= 5) {
          cycleStartDate = txDate;
          cycleLoanType = (t as any).loanType === 'Medium Term' ? 'Medium Term' : defaultType;
          cyclePrin = Math.max(0, t.amount || 0);
          lastRepayDate = '-';
          interestCalcStart = txDate;
          interestOnlyPaidInCycle = 0;
        } else {
          cyclePrin += Math.max(0, t.amount || 0);
        }
      } else if (txKind === 'credit' && cyclePrin > 0) {
        const repaidPrin = extractLoanPrincipalRepaid(t);
        const intPaid = Math.max(0, t.interestPaid || 0);
        cyclePrin = Math.max(0, cyclePrin - repaidPrin);
        lastRepayDate = txDate;

        if (repaidPrin > 0 && intPaid > 0) {
          interestCalcStart = txDate;
          interestOnlyPaidInCycle = 0;
        } else if (intPaid > 0) {
          interestOnlyPaidInCycle += intPaid;
        }

        if (cyclePrin <= 5) {
          cyclePrin = 0;
          cycleStartDate = '';
          lastRepayDate = '-';
          interestCalcStart = '';
          interestOnlyPaidInCycle = 0;
        }
      }
    }

    if (cyclePrin <= 5 || !cycleStartDate) return null;

    return {
      loanDateStr: cycleStartDate,
      loanType: cycleLoanType,
      remainingPrincipal: Math.round(cyclePrin),
      lastRepayDate,
      interestCalcStart: interestCalcStart || cycleStartDate,
      interestOnlyPaidInCycle
    };
  }

  // Fallback for Excel/opening-imported loans without prior Debit transactions up to demandDate.
  // Roll back post-demand repayments/disbursements against current member master principal cleanly.
  const debitedAfterDemand = txnsAfterDemand
    .filter(({ t }) => t.type?.toLowerCase().trim() === 'debit')
    .reduce((sum, { t }) => sum + (t.amount || 0), 0);
  const creditsAfterDemand = txnsAfterDemand.filter(({ t }) => t.type?.toLowerCase().trim() === 'credit');
  const repaidAfterDemand = creditsAfterDemand.reduce((sum, { t }) => sum + extractLoanPrincipalRepaid(t), 0);

  const remainingPrincipal = Math.max(0, Math.round((m.loanPrincipal || 0) + repaidAfterDemand - debitedAfterDemand));
  if (remainingPrincipal <= 0) return null;

  const normOrigDate = normalizeYmdDate(m.originalLoanDate);
  const normLastCalcDate = normalizeYmdDate(m.lastLoanCalculationDate);
  let loanDateStr = '';

  if (normOrigDate && normOrigDate <= normDemandDate) {
    loanDateStr = normOrigDate;
  } else if (repaidAfterDemand > 0) {
    const prevDateFromCredit = creditsAfterDemand
      .map(({ t }) => normalizeYmdDate(t.previousLoanCalculationDate))
      .find(Boolean);
    loanDateStr = prevDateFromCredit || `${targetFY - 1}-04-01`;
  } else if (normOrigDate && normOrigDate > normDemandDate) {
    // Loan only started after demandDate
    return null;
  } else if (normLastCalcDate && normLastCalcDate <= normDemandDate) {
    loanDateStr = normLastCalcDate;
  } else {
    loanDateStr = `${targetFY - 1}-04-01`;
  }

  const creditsInCycle = txnsUpToDemand.filter(({ t, txDate }) => t.type?.toLowerCase().trim() === 'credit' && txDate >= loanDateStr);
  const lastRepayDate = creditsInCycle.length > 0 ? creditsInCycle[creditsInCycle.length - 1].txDate : '-';

  let interestCalcStart = loanDateStr;
  let interestOnlyPaidInCycle = 0;
  for (const { t, txDate } of creditsInCycle) {
    const repaidPrin = extractLoanPrincipalRepaid(t);
    const intPaid = Math.max(0, t.interestPaid || 0);
    if (repaidPrin > 0 && intPaid > 0) {
      interestCalcStart = txDate;
      interestOnlyPaidInCycle = 0;
    } else if (intPaid > 0) {
      interestOnlyPaidInCycle += intPaid;
    }
  }

  return {
    loanDateStr,
    loanType: defaultType,
    remainingPrincipal,
    lastRepayDate,
    interestCalcStart,
    interestOnlyPaidInCycle
  };
};

// --- Demand Register Computation & Builders ---

export const computeDemandRegisterData = (
  members: Member[],
  transactions: Transaction[],
  settings: AppSettings,
  demandDate: string
) => {
  const normDemandDate = normalizeYmdDate(demandDate) || demandDate;
  const demandDtObj = parseLocalYmdDate(normDemandDate);
  const targetYear = !isNaN(demandDtObj.getTime())
    ? getFinancialYearStart(demandDtObj)
    : new Date().getFullYear();

  const loanTxnsByMember = new Map<string, Transaction[]>();
  transactions.forEach((t) => {
    if (!t.memberId || t.accountType?.toLowerCase().trim() !== 'loan') return;
    const list = loanTxnsByMember.get(t.memberId);
    if (list) list.push(t);
    else loanTxnsByMember.set(t.memberId, [t]);
  });

  const demandData = members.map((m) => {
    const resolved = resolveMemberDemandLoanState(
      m,
      loanTxnsByMember.get(m.id) || [],
      normDemandDate,
      targetYear
    );
    if (!resolved) return null;

    const {
      loanDateStr,
      loanType,
      remainingPrincipal,
      lastRepayDate,
      interestCalcStart,
      interestOnlyPaidInCycle
    } = resolved;

    const isShortTerm = loanType === 'Short Term';
    const loanDtObj = parseLocalYmdDate(loanDateStr);
    const loanFY = !isNaN(loanDtObj.getTime()) ? getFinancialYearStart(loanDtObj) : targetYear - 1;
    const fyDiff = Math.max(0, targetYear - loanFY);

    // Uniform Financial Year rule for both ST (अमु) and MT (ममु):
    // Only current FY loans (loanFY >= targetYear, e.g. >= 01-04-2026) are 'चालु'.
    // Previous FYs (e.g. 01-04-2025..31-03-2026 as of 31-10-2026) are overdue by fyDiff years (1, 2, 3...).
    const isCurrentFYLoan = fyDiff === 0;
    const isCurrent = isCurrentFYLoan;
    const overdueYearsLabel = isCurrent ? 'चालु' : String(fyDiff);

    let calculatedInterest = 0;
    if (!isCurrentFYLoan) {
      const { interest: accInt } = calculateLoanInterest(
        remainingPrincipal,
        interestCalcStart,
        normDemandDate,
        settings.financialYearStart,
        settings.financialYearEnd,
        false,
        loanDateStr,
        settings.firstYearInterestRate || 6,
        settings.subsequentYearInterestRate || 12,
        0
      );
      const netAccrued = Math.max(0, accInt - interestOnlyPaidInCycle);
      calculatedInterest = Math.min(netAccrued, remainingPrincipal);
    }

    const isSt = isShortTerm;
    const stOverduePrin = isSt && !isCurrent ? remainingPrincipal : 0;
    const stCurrentPrin = isSt && isCurrent ? remainingPrincipal : 0;
    const stOverdueInt = isSt ? calculatedInterest : 0;

    const mtOverduePrin = !isSt && !isCurrent ? remainingPrincipal : 0;
    const mtCurrentPrin = !isSt && isCurrent ? remainingPrincipal : 0;
    const mtOverdueInt = !isSt ? calculatedInterest : 0;

    const totalDemand = stOverduePrin + stCurrentPrin + stOverdueInt + mtOverduePrin + mtCurrentPrin + mtOverdueInt;

    return {
      id: m.id,
      memberNo: m.memberNo,
      name: m.name,
      village: m.village,
      ledgerPageNo: m.ledgerPageNo || '',
      overdueYears: overdueYearsLabel,
      loanType: isSt ? 'कि.क्रे.' : 'म.मु.',
      loanDate: loanDateStr,
      principal: remainingPrincipal,
      stOverduePrin,
      stCurrentPrin,
      stOverdueInt,
      mtOverduePrin,
      mtCurrentPrin,
      mtOverdueInt,
      totalDemand,
      isCurrentFY: isCurrentFYLoan,
      remarks: lastRepayDate !== '-' ? `मागील भरणा: ${lastRepayDate.split('-').reverse().join('-')}` : '-'
    };
  }).filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => compareLedgerPageAsc(a.ledgerPageNo, b.ledgerPageNo, a.name, b.name));

  const memberMap = new Map(members.map(m => [m.id, m]));
  const demandWithMaster = demandData.map(d => {
    const m = memberMap.get(d.id);
    return {
      ...d,
      farmerType: m?.farmerType || 'Small Farmer',
      category: m?.category || 'OPEN',
      landArea: parseFloat(m?.landArea || '0')
    };
  });

  const getStats = (filterFn: (item: any) => boolean) => {
    const list = demandWithMaster.filter(filterFn);
    const stList = list.filter(d => d.loanType === 'कि.क्रे.');
    const mtList = list.filter(d => d.loanType === 'म.मु.');
    const stOverdueList = stList.filter(d => d.stOverduePrin > 0);
    const stCurrentList = stList.filter(d => d.stCurrentPrin > 0);
    const mtOverdueList = mtList.filter(d => d.mtOverduePrin > 0);
    const mtCurrentList = mtList.filter(d => d.mtCurrentPrin > 0);

    const stAmount = stList.reduce((sum, d) => sum + d.principal, 0);
    const mtAmount = mtList.reduce((sum, d) => sum + d.principal, 0);

    return {
      stCount: stList.length,
      stAmount,
      mtCount: mtList.length,
      mtAmount,
      stOverdueCount: stOverdueList.length,
      stOverdueAmount: stOverdueList.reduce((sum, d) => sum + d.stOverduePrin, 0),
      stCurrentCount: stCurrentList.length,
      stCurrentAmount: stCurrentList.reduce((sum, d) => sum + d.stCurrentPrin, 0),
      stTotalCount: stList.length,
      stTotalAmount: stAmount,
      mtOverdueCount: mtOverdueList.length,
      mtOverdueAmount: mtOverdueList.reduce((sum, d) => sum + d.mtOverduePrin, 0),
      mtCurrentCount: mtCurrentList.length,
      mtCurrentAmount: mtCurrentList.reduce((sum, d) => sum + d.mtCurrentPrin, 0),
      mtTotalCount: mtList.length,
      mtTotalAmount: mtAmount,
      combOverdueCount: list.filter(d => d.stOverduePrin > 0 || d.mtOverduePrin > 0).length,
      combOverdueAmount: list.reduce((sum, d) => sum + d.stOverduePrin + d.mtOverduePrin, 0),
      combCurrentCount: list.filter(d => d.stCurrentPrin > 0 || d.mtCurrentPrin > 0).length,
      combCurrentAmount: list.reduce((sum, d) => sum + d.stCurrentPrin + d.mtCurrentPrin, 0),
      combTotalCount: list.length,
      combTotalAmount: list.reduce((sum, d) => sum + d.principal, 0)
    };
  };

  const largeStats = getStats(d => d.farmerType === 'Large Farmer' || d.landArea > 5);
  const smallStats = getStats(d => d.farmerType !== 'Large Farmer' && d.landArea <= 5);
  const totalStats1 = {
    stCount: largeStats.stCount + smallStats.stCount,
    stAmount: largeStats.stAmount + smallStats.stAmount,
    mtCount: largeStats.mtCount + smallStats.mtCount,
    mtAmount: largeStats.mtAmount + smallStats.mtAmount,
    stOverdueCount: largeStats.stOverdueCount + smallStats.stOverdueCount,
    stOverdueAmount: largeStats.stOverdueAmount + smallStats.stOverdueAmount,
    stCurrentCount: largeStats.stCurrentCount + smallStats.stCurrentCount,
    stCurrentAmount: largeStats.stCurrentAmount + smallStats.stCurrentAmount,
    stTotalCount: largeStats.stTotalCount + smallStats.stTotalCount,
    stTotalAmount: largeStats.stTotalAmount + smallStats.stTotalAmount,
    mtOverdueCount: largeStats.mtOverdueCount + smallStats.mtOverdueCount,
    mtOverdueAmount: largeStats.mtOverdueAmount + smallStats.mtOverdueAmount,
    mtCurrentCount: largeStats.mtCurrentCount + smallStats.mtCurrentCount,
    mtCurrentAmount: largeStats.mtCurrentAmount + smallStats.mtCurrentAmount,
    mtTotalCount: largeStats.mtTotalCount + smallStats.mtTotalCount,
    mtTotalAmount: largeStats.mtTotalAmount + smallStats.mtTotalAmount,
    combOverdueCount: largeStats.combOverdueCount + smallStats.combOverdueCount,
    combOverdueAmount: largeStats.combOverdueAmount + smallStats.combOverdueAmount,
    combCurrentCount: largeStats.combCurrentCount + smallStats.combCurrentCount,
    combCurrentAmount: largeStats.combCurrentAmount + smallStats.combCurrentAmount,
    combTotalCount: largeStats.combTotalCount + smallStats.combTotalCount,
    combTotalAmount: largeStats.combTotalAmount + smallStats.combTotalAmount
  };

  const adivasiStats = getStats(d => d.category === 'ST');
  const nonAdivasiStats = getStats(d => d.category !== 'ST');
  const stTotalInterest = demandData.filter(d => d.loanType === 'कि.क्रे.').reduce((sum, d) => sum + d.stOverdueInt, 0);
  const mtTotalInterest = demandData.filter(d => d.loanType === 'म.मु.').reduce((sum, d) => sum + d.mtOverdueInt, 0);

  return {
    targetYear,
    demandData,
    largeStats,
    smallStats,
    totalStats1,
    adivasiStats,
    nonAdivasiStats,
    stTotalInterest,
    mtTotalInterest
  };
};

export const buildDemandDetailedSheet = (
  rows: any[],
  demandDate: string,
  targetYear: number,
  demandFilter: 'all' | 'current' | 'current_new' | 'current_old' | 'overdue' = 'all'
) => {
  const ws: any = {};
  const merges: any[] = [];
  const formattedDemandDate = demandDate.split('-').reverse().join('/');
  const fyLabel = `${targetYear}-${String(targetYear + 1).substring(2)}`;

  const thinBorder = {
    top: { style: 'thin', color: { rgb: '000000' } },
    bottom: { style: 'thin', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } },
    right: { style: 'thin', color: { rgb: '000000' } }
  };

  const titleStyle1 = { font: { name: 'Calibri', sz: 15, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, border: thinBorder };
  const titleStyle2 = { font: { name: 'Calibri', sz: 12, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, border: thinBorder };
  const headerStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border: thinBorder };
  const cellCenterStyle = { font: { name: 'Calibri', sz: 10 }, alignment: { horizontal: 'center', vertical: 'center' }, border: thinBorder };
  const cellLeftStyle = { font: { name: 'Calibri', sz: 10 }, alignment: { horizontal: 'left', vertical: 'center' }, border: thinBorder };
  const cellRightAmtStyle = { font: { name: 'Calibri', sz: 10 }, alignment: { horizontal: 'right', vertical: 'center' }, border: thinBorder, numFmt: '#,##0' };
  const cellRightBoldAmtStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'right', vertical: 'center' }, border: thinBorder, numFmt: '#,##0' };
  const totalLabelStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, border: thinBorder, fill: { fgColor: { rgb: 'F2F2F2' } } };
  const totalAmtStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'right', vertical: 'center' }, border: thinBorder, fill: { fgColor: { rgb: 'F2F2F2' } }, numFmt: '#,##0' };

  const setCell = (r: number, c: number, v: any, s: any) => {
    const ref = XLSXStyle.utils.encode_cell({ r, c });
    ws[ref] = { v, t: typeof v === 'number' ? 'n' : 's', s };
  };

  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 15 } });
  setCell(0, 0, 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र.नं. १४२५', titleStyle1);
  for (let c = 1; c <= 15; c++) setCell(0, c, '', titleStyle1);

  const filterSuffix =
    demandFilter === 'overdue' ? ' (फक्त थकीत)'
    : demandFilter === 'current' || demandFilter === 'current_new' ? ' (फक्त चालू)'
    : demandFilter === 'current_old' ? ' (चालू मागील)'
    : '';
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 15 } });
  setCell(1, 0, `दिनांक ${formattedDemandDate} ची अमु /ममु /चालू /थकीत कर्ज बाकी /कर्ज मागणी यादी सन ${fyLabel}${filterSuffix}`, titleStyle2);
  for (let c = 1; c <= 15; c++) setCell(1, c, '', titleStyle2);

  const rowSpan2Headers: Array<[number, string]> = [
    [0, 'अ.\nक्र.'],
    [1, 'कर्जदार सभासदाचे नाव'],
    [2, 'गाव'],
    [3, 'खाते\nपान\nक्रमांक'],
    [4, 'चालू\nथकीत\nवर्ष'],
    [5, 'कर्ज\nप्रकार'],
    [6, 'कर्ज उचल\nतारीख'],
    [7, 'कर्ज बाकी\nरक्कम'],
    [14, 'एकूण कर्ज\nमागणी रक्कम'],
    [15, 'शेरा']
  ];
  rowSpan2Headers.forEach(([colIdx, label]) => {
    merges.push({ s: { r: 2, c: colIdx }, e: { r: 3, c: colIdx } });
    setCell(2, colIdx, label, headerStyle);
    setCell(3, colIdx, '', headerStyle);
  });

  merges.push({ s: { r: 2, c: 8 }, e: { r: 2, c: 10 } });
  setCell(2, 8, `दि. ${formattedDemandDate} ची अमु कर्ज मागणी`, headerStyle);
  setCell(2, 9, '', headerStyle);
  setCell(2, 10, '', headerStyle);

  merges.push({ s: { r: 2, c: 11 }, e: { r: 2, c: 13 } });
  setCell(2, 11, `दि. ${formattedDemandDate} ची ममु कर्ज मागणी`, headerStyle);
  setCell(2, 12, '', headerStyle);
  setCell(2, 13, '', headerStyle);

  ['थकीत मुद्दल', 'चालू मुद्दल', 'थकीत व्याज', 'थकीत मुद्दल', 'चालू मुद्दल', 'थकीत व्याज'].forEach((lbl, idx) => {
    setCell(3, 8 + idx, lbl, headerStyle);
  });

  const totals = {
    principal: 0, stOverduePrin: 0, stCurrentPrin: 0, stOverdueInt: 0,
    mtOverduePrin: 0, mtCurrentPrin: 0, mtOverdueInt: 0, totalDemand: 0
  };
  const rowHeights: any[] = [{ hpt: 28 }, { hpt: 24 }, { hpt: 26 }, { hpt: 26 }];

  const sortedRows = [...rows].sort((a, b) => compareLedgerPageAsc(a.ledgerPageNo, b.ledgerPageNo, a.name, b.name));
  sortedRows.forEach((item, idx) => {
    const r = 4 + idx;
    rowHeights.push({ hpt: 20 });

    const pageRaw = String(item.ledgerPageNo || '').trim();
    const pageVal = pageRaw !== '' && /^\d+$/.test(pageRaw) ? Number(pageRaw) : pageRaw;
    const yearsVal = item.overdueYears !== 'चालु' && /^\d+$/.test(item.overdueYears)
      ? Number(item.overdueYears)
      : item.overdueYears;

    setCell(r, 0, idx + 1, cellCenterStyle);
    setCell(r, 1, item.name, cellLeftStyle);
    setCell(r, 2, item.village, cellCenterStyle);
    setCell(r, 3, pageVal, cellCenterStyle);
    setCell(r, 4, yearsVal, cellCenterStyle);
    setCell(r, 5, item.loanType, cellCenterStyle);
    setCell(r, 6, item.loanDate.split('-').reverse().join('-'), cellCenterStyle);
    setCell(r, 7, item.principal > 0 ? item.principal : '', cellRightAmtStyle);
    setCell(r, 8, item.stOverduePrin > 0 ? item.stOverduePrin : '', cellRightAmtStyle);
    setCell(r, 9, item.stCurrentPrin > 0 ? item.stCurrentPrin : '', cellRightAmtStyle);
    setCell(r, 10, item.stOverdueInt > 0 ? item.stOverdueInt : '', cellRightAmtStyle);
    setCell(r, 11, item.mtOverduePrin > 0 ? item.mtOverduePrin : '', cellRightAmtStyle);
    setCell(r, 12, item.mtCurrentPrin > 0 ? item.mtCurrentPrin : '', cellRightAmtStyle);
    setCell(r, 13, item.mtOverdueInt > 0 ? item.mtOverdueInt : '', cellRightAmtStyle);
    setCell(r, 14, item.totalDemand > 0 ? item.totalDemand : '', cellRightBoldAmtStyle);
    setCell(r, 15, item.remarks === '-' ? '' : item.remarks, cellLeftStyle);

    totals.principal += item.principal;
    totals.stOverduePrin += item.stOverduePrin;
    totals.stCurrentPrin += item.stCurrentPrin;
    totals.stOverdueInt += item.stOverdueInt;
    totals.mtOverduePrin += item.mtOverduePrin;
    totals.mtCurrentPrin += item.mtCurrentPrin;
    totals.mtOverdueInt += item.mtOverdueInt;
    totals.totalDemand += item.totalDemand;
  });

  const totalRowIdx = 4 + rows.length;
  rowHeights.push({ hpt: 22 });
  merges.push({ s: { r: totalRowIdx, c: 0 }, e: { r: totalRowIdx, c: 6 } });
  setCell(totalRowIdx, 0, `एकूण (${rows.length} सभासद)`, totalLabelStyle);
  for (let c = 1; c <= 6; c++) setCell(totalRowIdx, c, '', totalLabelStyle);

  setCell(totalRowIdx, 7, totals.principal, totalAmtStyle);
  setCell(totalRowIdx, 8, totals.stOverduePrin, totalAmtStyle);
  setCell(totalRowIdx, 9, totals.stCurrentPrin, totalAmtStyle);
  setCell(totalRowIdx, 10, totals.stOverdueInt, totalAmtStyle);
  setCell(totalRowIdx, 11, totals.mtOverduePrin, totalAmtStyle);
  setCell(totalRowIdx, 12, totals.mtCurrentPrin, totalAmtStyle);
  setCell(totalRowIdx, 13, totals.mtOverdueInt, totalAmtStyle);
  setCell(totalRowIdx, 14, totals.totalDemand, totalAmtStyle);
  setCell(totalRowIdx, 15, '', totalLabelStyle);

  ws['!merges'] = merges;
  ws['!rows'] = rowHeights;
  ws['!ref'] = `A1:P${totalRowIdx + 1}`;
  ws['!cols'] = [
    { wch: 6 }, { wch: 28 }, { wch: 10 }, { wch: 9 }, { wch: 9 }, { wch: 9 },
    { wch: 13 }, { wch: 14 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 },
    { wch: 13 }, { wch: 13 }, { wch: 15 }, { wch: 20 }
  ];

  return ws;
};

export const buildDemandSummarySheet = (params: {
  demandDate: string;
  targetYear: number;
  largeStats: any;
  smallStats: any;
  totalStats1: any;
  adivasiStats: any;
  nonAdivasiStats: any;
  stTotalInterest: number;
  mtTotalInterest: number;
}) => {
  const {
    demandDate, targetYear, largeStats, smallStats,
    totalStats1, adivasiStats, nonAdivasiStats,
    stTotalInterest, mtTotalInterest
  } = params;

  const ws: any = {};
  const merges: any[] = [];
  const formattedDemandDate = demandDate.split('-').reverse().join('/');

  const setCell = (r: number, c: number, v: any, s: any) => {
    const ref = XLSXStyle.utils.encode_cell({ r, c });
    ws[ref] = { v, t: typeof v === 'number' ? 'n' : 's', s };
  };

  const thinBorder = {
    top: { style: 'thin', color: { rgb: '000000' } },
    bottom: { style: 'thin', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } },
    right: { style: 'thin', color: { rgb: '000000' } }
  };
  const lightBorder = {
    top: { style: 'thin', color: { rgb: 'D3D3D3' } },
    bottom: { style: 'thin', color: { rgb: 'D3D3D3' } },
    left: { style: 'thin', color: { rgb: 'D3D3D3' } },
    right: { style: 'thin', color: { rgb: 'D3D3D3' } }
  };
  const doubleBorder = {
    top: { style: 'double', color: { rgb: '000000' } },
    bottom: { style: 'double', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } },
    right: { style: 'thin', color: { rgb: '000000' } }
  };

  const headerStyle = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border: thinBorder, fill: { fgColor: { rgb: 'E2EFDA' } } };
  const subHeaderStyle = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, border: thinBorder, fill: { fgColor: { rgb: 'F2F2F2' } } };
  const cellCenterStyle = { font: { name: 'Calibri', sz: 10 }, alignment: { horizontal: 'center', vertical: 'center' }, border: lightBorder };
  const cellLeftStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'left', vertical: 'center' }, border: lightBorder };
  const cellRightStyle = { font: { name: 'Calibri', sz: 10 }, alignment: { horizontal: 'right', vertical: 'center' }, border: lightBorder, numFmt: '#,##0' };
  const totalStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, border: doubleBorder, fill: { fgColor: { rgb: 'EAEAEA' } } };
  const totalAmtStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'right', vertical: 'center' }, border: doubleBorder, fill: { fgColor: { rgb: 'EAEAEA' } }, numFmt: '#,##0' };

  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 23 } });
  setCell(0, 0, 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र.नं. १४२५', { font: { name: 'Calibri', sz: 14, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } });
  for (let col = 1; col <= 23; col++) setCell(0, col, '', {});

  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 23 } });
  setCell(1, 0, `दिनांक ${formattedDemandDate} ची अमु/ममु/चालू/थकीत कर्ज बाकी/कर्ज मागणी ( गोषवारा ) सन ${targetYear}-${String(targetYear + 1).substring(2)}`, { font: { name: 'Calibri', sz: 11, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } });
  for (let col = 1; col <= 23; col++) setCell(1, col, '', {});

  const writeTableHeader = (startRowIdx: number) => {
    merges.push({ s: { r: startRowIdx, c: 0 }, e: { r: startRowIdx + 2, c: 0 } });
    setCell(startRowIdx, 0, 'अ. क्र.', headerStyle);
    setCell(startRowIdx + 1, 0, '', headerStyle);
    setCell(startRowIdx + 2, 0, '', headerStyle);

    merges.push({ s: { r: startRowIdx, c: 1 }, e: { r: startRowIdx + 2, c: 1 } });
    setCell(startRowIdx, 1, 'कृषकाचे प्रकार', headerStyle);
    setCell(startRowIdx + 1, 1, '', headerStyle);
    setCell(startRowIdx + 2, 1, '', headerStyle);

    merges.push({ s: { r: startRowIdx, c: 2 }, e: { r: startRowIdx, c: 5 } });
    setCell(startRowIdx, 2, 'एकूण कर्ज बाकी रक्कम', headerStyle);
    for (let c = 3; c <= 5; c++) setCell(startRowIdx, c, '', headerStyle);

    merges.push({ s: { r: startRowIdx + 1, c: 2 }, e: { r: startRowIdx + 1, c: 3 } });
    setCell(startRowIdx + 1, 2, 'अल्प मुदती', headerStyle);
    setCell(startRowIdx + 1, 3, '', headerStyle);

    merges.push({ s: { r: startRowIdx + 1, c: 4 }, e: { r: startRowIdx + 1, c: 5 } });
    setCell(startRowIdx + 1, 4, 'मध्यम मुदती', headerStyle);
    setCell(startRowIdx + 1, 5, '', headerStyle);

    const groups = [
      { c: 6, label: `दि. ${formattedDemandDate} ची अमु कर्ज मागणी` },
      { c: 12, label: `दि. ${formattedDemandDate} ची ममु कर्ज मागणी` },
      { c: 18, label: `दि. ${formattedDemandDate} ची अमु/ममु एकूण कर्ज मागणी` }
    ];
    groups.forEach(g => {
      merges.push({ s: { r: startRowIdx, c: g.c }, e: { r: startRowIdx, c: g.c + 5 } });
      setCell(startRowIdx, g.c, g.label, headerStyle);
      for (let c = g.c + 1; c <= g.c + 5; c++) setCell(startRowIdx, c, '', headerStyle);

      ['थकीत', 'चालु', 'एकुण'].forEach((sub, idx) => {
        const sc = g.c + idx * 2;
        merges.push({ s: { r: startRowIdx + 1, c: sc }, e: { r: startRowIdx + 1, c: sc + 1 } });
        setCell(startRowIdx + 1, sc, sub, headerStyle);
        setCell(startRowIdx + 1, sc + 1, '', headerStyle);
      });
    });

    for (let c = 2; c <= 23; c += 2) {
      setCell(startRowIdx + 2, c, 'सभा.', subHeaderStyle);
      setCell(startRowIdx + 2, c + 1, 'रक्कम', subHeaderStyle);
    }
  };

  const writeDataRow = (rowIdx: number, srNo: string, title: string, stats: any, isTotal = false) => {
    const st = isTotal ? totalStyle : cellCenterStyle;
    const stL = isTotal ? totalStyle : cellLeftStyle;
    const stA = isTotal ? totalAmtStyle : cellRightStyle;

    setCell(rowIdx, 0, srNo, st);
    setCell(rowIdx, 1, title, stL);
    setCell(rowIdx, 2, stats.stCount, st);
    setCell(rowIdx, 3, stats.stAmount, stA);
    setCell(rowIdx, 4, stats.mtCount, st);
    setCell(rowIdx, 5, stats.mtAmount, stA);
    setCell(rowIdx, 6, stats.stOverdueCount, st);
    setCell(rowIdx, 7, stats.stOverdueAmount, stA);
    setCell(rowIdx, 8, stats.stCurrentCount, st);
    setCell(rowIdx, 9, stats.stCurrentAmount, stA);
    setCell(rowIdx, 10, stats.stTotalCount, st);
    setCell(rowIdx, 11, stats.stTotalAmount, stA);
    setCell(rowIdx, 12, stats.mtOverdueCount, st);
    setCell(rowIdx, 13, stats.mtOverdueAmount, stA);
    setCell(rowIdx, 14, stats.mtCurrentCount, st);
    setCell(rowIdx, 15, stats.mtCurrentAmount, stA);
    setCell(rowIdx, 16, stats.mtTotalCount, st);
    setCell(rowIdx, 17, stats.mtTotalAmount, stA);
    setCell(rowIdx, 18, stats.combOverdueCount, st);
    setCell(rowIdx, 19, stats.combOverdueAmount, stA);
    setCell(rowIdx, 20, stats.combCurrentCount, st);
    setCell(rowIdx, 21, stats.combCurrentAmount, stA);
    setCell(rowIdx, 22, stats.combTotalCount, st);
    setCell(rowIdx, 23, stats.combTotalAmount, stA);
  };

  setCell(3, 0, '१. कृषक प्रकारानुसार वर्गीकरण (Classification by Farmer Type)', { font: { name: 'Calibri', sz: 11, bold: true } });
  writeTableHeader(4);
  writeDataRow(7, '१', 'मोठे कृषक', largeStats);
  writeDataRow(8, '२', 'लघु कृषक', smallStats);
  writeDataRow(9, '', 'एकूण बेरीज', totalStats1, true);

  setCell(11, 0, '२. प्रवर्गानुसार वर्गीकरण (Classification by Category)', { font: { name: 'Calibri', sz: 11, bold: true } });
  writeTableHeader(12);
  writeDataRow(15, '१', 'आदिवासी कृषक', adivasiStats);
  writeDataRow(16, '२', 'गैर-आदिवासी कृषक', nonAdivasiStats);
  writeDataRow(17, '', 'एकूण बेरीज', totalStats1, true);

  setCell(19, 0, '३. मुदतीनुसार वर्गीकरण (Classification by Term)', { font: { name: 'Calibri', sz: 11, bold: true } });
  merges.push({ s: { r: 20, c: 0 }, e: { r: 21, c: 0 } });
  setCell(20, 0, 'अ. क्र.', headerStyle);
  setCell(21, 0, '', headerStyle);
  merges.push({ s: { r: 20, c: 1 }, e: { r: 21, c: 1 } });
  setCell(20, 1, 'कृषकाचे प्रकार', headerStyle);
  setCell(21, 1, '', headerStyle);
  merges.push({ s: { r: 20, c: 2 }, e: { r: 20, c: 3 } });
  setCell(20, 2, 'एकूण कर्ज बाकी रक्कम', headerStyle);
  setCell(20, 3, '', headerStyle);
  merges.push({ s: { r: 20, c: 4 }, e: { r: 20, c: 5 } });
  setCell(20, 4, 'एकूण थकीत रक्कम', headerStyle);
  setCell(20, 5, '', headerStyle);
  merges.push({ s: { r: 20, c: 6 }, e: { r: 21, c: 6 } });
  setCell(20, 6, 'एकूण व्याज (रक्कम)', headerStyle);
  setCell(21, 6, '', headerStyle);
  setCell(21, 2, 'सभा.', subHeaderStyle);
  setCell(21, 3, 'रक्कम', subHeaderStyle);
  setCell(21, 4, 'सभा.', subHeaderStyle);
  setCell(21, 5, 'रक्कम', subHeaderStyle);

  const writeTable3Row = (rowIdx: number, srNo: string, termTitle: string, count: number, amt: number, odCount: number, odAmt: number, interest: number, isTotal = false) => {
    const st = isTotal ? totalStyle : cellCenterStyle;
    const stL = isTotal ? totalStyle : cellLeftStyle;
    const stA = isTotal ? totalAmtStyle : cellRightStyle;
    setCell(rowIdx, 0, srNo, st);
    setCell(rowIdx, 1, termTitle, stL);
    setCell(rowIdx, 2, count, st);
    setCell(rowIdx, 3, amt, stA);
    setCell(rowIdx, 4, odCount, st);
    setCell(rowIdx, 5, odAmt, stA);
    setCell(rowIdx, 6, interest, stA);
  };

  writeTable3Row(22, '१', 'अल्प मुदती', totalStats1.stCount, totalStats1.stAmount, totalStats1.stOverdueCount, totalStats1.stOverdueAmount, stTotalInterest);
  writeTable3Row(23, '२', 'मध्यम मुदती', totalStats1.mtCount, totalStats1.mtAmount, totalStats1.mtOverdueCount, totalStats1.mtOverdueAmount, mtTotalInterest);
  writeTable3Row(24, '', 'एकूण', totalStats1.stCount + totalStats1.mtCount, totalStats1.stAmount + totalStats1.mtAmount, totalStats1.stOverdueCount + totalStats1.mtOverdueCount, totalStats1.stOverdueAmount + totalStats1.mtOverdueAmount, stTotalInterest + mtTotalInterest, true);

  ws['!merges'] = merges;
  ws['!ref'] = 'A1:X25';
  ws['!cols'] = [
    { wch: 6 }, { wch: 22 },
    ...Array.from({ length: 11 }, () => [{ wch: 8 }, { wch: 14 }]).flat()
  ];

  return ws;
};

// --- Dr. P. Deshmukh Govt Scheme Computation & Builders ---

const MARATHI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export const toMarathiDigits = (value: string | number): string =>
  String(value).replace(/\d/g, d => MARATHI_DIGITS[Number(d)] ?? d);

export const formatPercentMarathi = (rate: number): string => {
  const clean = Number.isInteger(rate) ? String(rate) : String(Number(rate.toFixed(2)));
  return toMarathiDigits(clean);
};

export const formatLimitLabelMarathi = (limit: number, withSpaceBeforeSuffix = false): string => {
  if (limit === 300000) {
    return withSpaceBeforeSuffix ? 'रु. ३ लाखा ' : 'रु. ३ लाखा';
  }
  if (limit >= 100000 && limit % 100000 === 0) {
    return `रु. ${toMarathiDigits(limit / 100000)} लाख${withSpaceBeforeSuffix ? ' ' : ''}`;
  }
  return `रु. ${toMarathiDigits(limit.toLocaleString('en-IN'))}${withSpaceBeforeSuffix ? ' ' : ''}`;
};

export interface DeshmukhSchemeConfigInput {
  subsidyRatePercent?: number;
  maxPrincipalLimit?: number;
  ratesByFY?: Record<string, number>;
  deshmukhSubsidyRate?: number;
  deshmukhMaxPrincipalLimit?: number;
  deshmukhRatesByFY?: Record<string, number>;
}

export const resolveDeshmukhSchemeConfig = (
  deshmukhFY: string,
  settings?: Partial<AppSettings> | DeshmukhSchemeConfigInput,
  overrideOptions?: DeshmukhSchemeConfigInput
) => {
  const fyOverrideOverride =
    overrideOptions?.ratesByFY?.[deshmukhFY] ?? overrideOptions?.deshmukhRatesByFY?.[deshmukhFY];
  const fyOverrideSettings =
    settings?.deshmukhRatesByFY?.[deshmukhFY] ?? (settings as DeshmukhSchemeConfigInput | undefined)?.ratesByFY?.[deshmukhFY];
  const hasFYOverride =
    (fyOverrideOverride !== undefined && Number.isFinite(Number(fyOverrideOverride))) ||
    (fyOverrideSettings !== undefined && Number.isFinite(Number(fyOverrideSettings)));

  const candidateRate =
    overrideOptions?.subsidyRatePercent ??
    fyOverrideOverride ??
    fyOverrideSettings ??
    (settings as DeshmukhSchemeConfigInput | undefined)?.deshmukhSubsidyRate ??
    (settings as DeshmukhSchemeConfigInput | undefined)?.subsidyRatePercent ??
    3;
  const parsedRate = Number(candidateRate);
  const subsidyRatePercent = Number.isFinite(parsedRate) && parsedRate >= 0 && parsedRate <= 100 ? parsedRate : 3;

  const candidateLimit =
    overrideOptions?.maxPrincipalLimit ??
    overrideOptions?.deshmukhMaxPrincipalLimit ??
    settings?.deshmukhMaxPrincipalLimit ??
    (settings as DeshmukhSchemeConfigInput | undefined)?.maxPrincipalLimit ??
    300000;
  const parsedLimit = Number(candidateLimit);
  const maxPrincipalLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 300000;

  return {
    subsidyRatePercent,
    subsidyRateDecimal: subsidyRatePercent / 100,
    maxPrincipalLimit,
    hasFYOverride
  };
};

const isMediumTermLoanTxn = (t: Transaction): boolean => {
  const d = String(t.details || '').toLowerCase();
  return d.includes('medium term') || d.includes('मध्यम') || d.includes('mt loan');
};

export const computeDeshmukhIncentiveData = (
  members: Member[],
  transactions: Transaction[],
  deshmukhFY: string,
  settings?: Partial<AppSettings> | DeshmukhSchemeConfigInput,
  overrideOptions?: DeshmukhSchemeConfigInput
) => {
  const schemeConfig = resolveDeshmukhSchemeConfig(deshmukhFY, settings, overrideOptions);
  const startYear = parseInt(deshmukhFY.split('-')[0], 10);
  const endYear = startYear + 1;
  const fyStartStr = `${startYear}-04-01`;
  const fyEndStr = `${endYear}-03-31`;
  const cutoffStr = `${endYear}-06-30`;

  const startDate = parseLocalYmdDate(fyStartStr);
  const endDate = parseLocalYmdDate(fyEndStr);
  const deshmukCutoff = parseLocalYmdDate(cutoffStr);

  const allResolvedIncentiveData = members
    .map(m => {
      const fyDebitsAll = transactions
        .filter(t => {
          if (t.memberId !== m.id || t.type?.toLowerCase().trim() !== 'debit' || t.accountType?.toLowerCase().trim() !== 'loan') {
            return false;
          }
          const d = parseLocalYmdDate(t.date);
          return !isNaN(d.getTime()) && d >= startDate && d <= endDate;
        })
        .sort((a, b) => normalizeYmdDate(a.date).localeCompare(normalizeYmdDate(b.date)));

      // Only Short-Term Crop Loans qualify for Dr. Panjabrao Deshmukh Interest Subvention
      const fyDebits = fyDebitsAll.filter(t => !isMediumTermLoanTxn(t));
      if (fyDebitsAll.length > 0 && fyDebits.length === 0) {
        return null; // All FY loans were Medium Term
      }
      if (fyDebits.length === 0 && m.loanType === 'Medium Term') {
        return null;
      }

      const totalDisbursed = fyDebits.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      const currentLoanDateStr = normalizeYmdDate(m.originalLoanDate || m.lastLoanCalculationDate);
      const currentLoanDateObj = parseLocalYmdDate(currentLoanDateStr);
      const currentLoanInFY = Boolean(
        currentLoanDateStr &&
        !isNaN(currentLoanDateObj.getTime()) &&
        currentLoanDateObj >= startDate &&
        currentLoanDateObj <= endDate
      );

      // Cash/Bank prompt credits inside the FY + grace window up to June 30 of endYear (never Govt Waivers!)
      const candidateCredits = transactions
        .filter(t => {
          if (t.memberId !== m.id || t.type?.toLowerCase().trim() !== 'credit' || t.accountType?.toLowerCase().trim() !== 'loan') {
            return false;
          }
          if (t.isGovtWaiver) return false;
          const d = parseLocalYmdDate(t.date);
          return !isNaN(d.getTime()) && d >= startDate && d <= deshmukCutoff;
        })
        .sort((a, b) => normalizeYmdDate(a.date).localeCompare(normalizeYmdDate(b.date)));

      // Legacy fallback only when we have concrete FY evidence (currentLoanInFY OR previousLoanCalculationDate in target FY)
      const legacyCreditWithFyPrevDate = candidateCredits.find(t => {
        if (!t.previousLoanCalculationDate) return false;
        const prevD = parseLocalYmdDate(t.previousLoanCalculationDate);
        return !isNaN(prevD.getTime()) && prevD >= startDate && prevD <= endDate;
      });

      if (totalDisbursed === 0 && !currentLoanInFY && !legacyCreditWithFyPrevDate) {
        return null;
      }

      let loanDate = fyStartStr;
      if (fyDebits.length > 0) {
        loanDate = normalizeYmdDate(fyDebits[0].date);
      } else if (currentLoanInFY) {
        loanDate = currentLoanDateStr;
      } else if (legacyCreditWithFyPrevDate?.previousLoanCalculationDate) {
        loanDate = normalizeYmdDate(legacyCreditWithFyPrevDate.previousLoanCalculationDate);
      }

      const loanDateObj = parseLocalYmdDate(loanDate);
      if (isNaN(loanDateObj.getTime()) || loanDateObj < startDate || loanDateObj > endDate) {
        return null;
      }

      // Filter credits that belong strictly on or after this FY's loan disbursement date up to 30 June cutoff
      const eligibleWindowCredits = candidateCredits.filter(t => {
        const d = parseLocalYmdDate(t.date);
        return !isNaN(d.getTime()) && d >= loanDateObj && d <= deshmukCutoff;
      });

      // Avoid picking credits from a newer next-FY loan taken in Apr-Jun (if target FY loan closed before it)
      let principal = totalDisbursed;
      if (principal <= 0) {
        const paidInWindow = eligibleWindowCredits.reduce((sum, t) => sum + extractLoanPrincipalCashPaid(t), 0);
        const outstanding = currentLoanInFY ? Math.max(0, Number(m.loanPrincipal) || 0) : 0;
        principal = paidInWindow + outstanding;
      }
      if (principal <= 0) return null;

      // Chronologically accumulate principal repayments until this FY loan reaches zero (stops before counting next-FY repayments!)
      let cumulativeRepaid = 0;
      let closingCreditDate = '';
      for (const t of eligibleWindowCredits) {
        const paid = extractLoanPrincipalCashPaid(t);
        if (paid <= 0) continue;
        cumulativeRepaid += paid;
        closingCreditDate = normalizeYmdDate(t.date);
        if (cumulativeRepaid >= principal - 5) {
          break;
        }
      }

      const isRepaidInCutoff = cumulativeRepaid >= principal - 5;
      if (!isRepaidInCutoff || !closingCreditDate) return null;

      const repaymentDateObj = parseLocalYmdDate(closingCreditDate);
      const days = Math.max(0, differenceInDays(repaymentDateObj, loanDateObj));
      // Dr. Panjabrao Deshmukh scheme caps eligible short-term crop loan principal at configured limit (default ₹3,00,000)
      const eligiblePrincipal = Math.min(schemeConfig.maxPrincipalLimit, principal);
      const productValue = eligiblePrincipal * days;
      const incentive = Math.round((productValue * schemeConfig.subsidyRateDecimal) / 365);
      if (productValue <= 0 || (schemeConfig.subsidyRatePercent > 0 && incentive <= 0)) return null;

      return {
        realId: m.id,
        name: m.name,
        category: m.category,
        village: m.village,
        loanDate,
        repaymentDate: closingCreditDate,
        days,
        principal: eligiblePrincipal,
        actualPrincipal: principal,
        isCapped3Lakh: principal > schemeConfig.maxPrincipalLimit,
        isCapped: principal > schemeConfig.maxPrincipalLimit,
        product: productValue,
        subsidy: incentive,
        bankAccount: m.bankAccountNo || 'N/A',
        ledgerPageNo: m.ledgerPageNo || ''
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((a, b) => compareLedgerPageAsc(a.ledgerPageNo, b.ledgerPageNo, a.name, b.name));

  const getCategoryLabel = (cat: string) => {
    switch (cat) {
      case 'ST': return 'आदिवासी घटक (ST)';
      case 'SC': return 'विशेष घटक (SC)';
      case 'OBC': return 'सर्व साधारण (OBC)';
      case 'OPEN': return 'इतर (OPEN)';
      default: return cat;
    }
  };

  const summaryData = ['ST', 'OBC', 'SC', 'OPEN'].map((cat, idx) => {
    const catItems = allResolvedIncentiveData.filter(item =>
      item.category === cat &&
      item.repaymentDate !== 'Ongoing (सुरु)' &&
      (schemeConfig.subsidyRatePercent === 0 ? item.product > 0 : item.subsidy > 0)
    );
    let disbursement = 0, repayment = 0, totalProduct = 0, incentive = 0;
    catItems.forEach(item => {
      disbursement += item.principal;
      repayment += item.principal;
      totalProduct += item.product;
      incentive += item.subsidy || 0;
    });
    return {
      id: idx + 1,
      category: getCategoryLabel(cat),
      crop: 'भात पिक',
      memberCount: catItems.length,
      disbursement,
      repayment,
      product: totalProduct,
      subsidy: incentive,
      totalBenefit: incentive
    };
  }).filter(item => item.memberCount > 0);

  return {
    startYear,
    endYear,
    subsidyRatePercent: schemeConfig.subsidyRatePercent,
    maxPrincipalLimit: schemeConfig.maxPrincipalLimit,
    hasFYOverride: schemeConfig.hasFYOverride,
    allResolvedIncentiveData,
    summaryData
  };
};

const pickPrimarySocietyBank = (societyBanks?: SocietyBank[]) => {
  if (!societyBanks || societyBanks.length === 0) return undefined;
  return (
    societyBanks.find(b => String(b.accountType || '').toLowerCase() === 'kcc' || String(b.bankName || '').toLowerCase().includes('kcc')) ||
    societyBanks[0]
  );
};

export const buildDeshmukhDetailedSheet = (
  incentiveData: any[],
  startYear: number,
  endYear: number,
  deshmukhCategory: string,
  fmtDateDMY: (d: string) => string,
  settings?: Partial<AppSettings>,
  societyBanks?: SocietyBank[],
  overrideOptions?: DeshmukhSchemeConfigInput
) => {
  const ws: any = {};
  const merges: any[] = [];
  const fyKey = `${startYear}-${String(endYear).slice(-2)}`;
  const { subsidyRatePercent, maxPrincipalLimit } = resolveDeshmukhSchemeConfig(fyKey, settings, overrideOptions);
  const limitWithSpace = formatLimitLabelMarathi(maxPrincipalLimit, true);
  const limitCompact = formatLimitLabelMarathi(maxPrincipalLimit, false);
  const ratePhrase = subsidyRatePercent === 3 ? 'तीन टक्के' : `${formatPercentMarathi(subsidyRatePercent)}%`;

  const primaryBank = pickPrimarySocietyBank(societyBanks);
  const branchText = primaryBank?.branchName?.trim() || 'केशोरी';
  const ifscText = primaryBank?.ifscCode?.trim() || 'UTIB0SGDC01';
  const accountText = primaryBank?.accountNo?.trim() || '०२००३०२०००००००२';
  const societyTitle = settings?.societyName?.trim() || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्या. ईळदा र.नं. १४२५';

  const getCategoryHeaderLabel = (cat: string) => {
    switch (cat) {
      case 'ST': return ' अनुसूचित जमाती (ST)';
      case 'SC': return 'अनुसूचित जाती (SC)';
      case 'OBC': return 'इतर मागासवर्गीय (OBC)';
      case 'OPEN': return 'सर्वसाधारण (OPEN)';
      default: return 'सर्व';
    }
  };

  const subtitleStyle = { font: { name: 'Calibri', sz: 12, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const metaStyleLeft = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'left', vertical: 'center' } };
  const metaStyleRight = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'right', vertical: 'center' } };
  const metaStyleCenter = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const thinBlack = {
    top: { style: 'thin', color: { rgb: '000000' } }, bottom: { style: 'thin', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } }, right: { style: 'thin', color: { rgb: '000000' } }
  };
  const headerStyle = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, fill: { fgColor: { rgb: 'F5EBE6' } }, border: thinBlack };
  const cellCenter = { font: { name: 'Calibri', sz: 9 }, alignment: { horizontal: 'center', vertical: 'center' }, border: thinBlack };
  const cellLeft = { font: { name: 'Calibri', sz: 9 }, alignment: { horizontal: 'left', vertical: 'center' }, border: thinBlack };
  const cellRight = { font: { name: 'Calibri', sz: 9 }, alignment: { horizontal: 'right', vertical: 'center' }, border: thinBlack };
  const totalBorder = {
    top: { style: 'thin', color: { rgb: '000000' } }, bottom: { style: 'double', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } }, right: { style: 'thin', color: { rgb: '000000' } }
  };
  const totalStyle = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, border: totalBorder };
  const totalStyleRight = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'right', vertical: 'center' }, border: totalBorder };

  ws['A1'] = { v: 'डॉ.पंजाबराव देशमुख व्याज सवलत योजना - व्याज सवलत अनुदान मागणी प्रस्ताव', t: 's', s: subtitleStyle };
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 14 } });
  ws['A2'] = { v: societyTitle, t: 's', s: subtitleStyle };
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 14 } });
  ws['A3'] = { v: 'तालुका:- अर्जुनी/मोरगाव जिल्हा:- गोंदिया', t: 's', s: subtitleStyle };
  merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: 14 } });

  ws['A5'] = { v: `बँक शाखा:- ${branchText}`, t: 's', s: metaStyleLeft };
  merges.push({ s: { r: 4, c: 0 }, e: { r: 4, c: 3 } });
  ws['E5'] = { v: `IFS Code:- ${ifscText}`, t: 's', s: metaStyleCenter };
  merges.push({ s: { r: 4, c: 4 }, e: { r: 4, c: 8 } });
  ws['J5'] = { v: `खाते क्र. :- ${accountText}`, t: 's', s: metaStyleRight };
  merges.push({ s: { r: 4, c: 9 }, e: { r: 4, c: 14 } });

  ws['A6'] = { v: `पिक कर्ज वाटप वर्ष :- ०१/०४/${startYear} ते ३१/०३/${endYear} (परतफेड कटऑफ: ३०/०६/${endYear})`, t: 's', s: metaStyleLeft };
  merges.push({ s: { r: 5, c: 0 }, e: { r: 5, c: 9 } });
  ws['K6'] = { v: `प्रवर्ग - ${getCategoryHeaderLabel(deshmukhCategory)}`, t: 's', s: metaStyleRight };
  merges.push({ s: { r: 5, c: 10 }, e: { r: 5, c: 14 } });

  const row8 = ['अ.क्र.', 'खाते पान क्र.', 'शेतकऱ्याचे पूर्ण नाव', 'जात', 'गाव', 'पिकाचे नाव', `पीक कर्ज उचल (${limitWithSpace}पर्यंत)`, '', 'कर्ज वसुली', '', '', 'कर्ज वाटप दिवस उचल तारखेपासून वसूल तारखे पर्यंत', 'प्रॉडक्ट', `वार्षिक ${ratePhrase} दराने व्याज सवलतीची रक्कम`, 'बचत खात्याचा तपशील (बँक शाखा. IFSC, खाते क्र.)'];
  row8.forEach((val, colIdx) => { ws[XLSXStyle.utils.encode_cell({ r: 7, c: colIdx })] = { v: val, t: 's', s: headerStyle }; });

  const row9 = ['', '', '', '', '', '', 'दिनांक', 'रक्कम', 'दिनांक', 'रक्कम', 'व्याज', '', '', '', ''];
  row9.forEach((val, colIdx) => { ws[XLSXStyle.utils.encode_cell({ r: 8, c: colIdx })] = { v: val, t: 's', s: headerStyle }; });

  for (let colIdx = 0; colIdx < 15; colIdx++) {
    ws[XLSXStyle.utils.encode_cell({ r: 9, c: colIdx })] = { v: colIdx + 1, t: 'n', s: headerStyle };
  }

  [[7,0,8,0],[7,1,8,1],[7,2,8,2],[7,3,8,3],[7,4,8,4],[7,5,8,5],[7,6,7,7],[7,8,7,10],[7,11,8,11],[7,12,8,12],[7,13,8,13],[7,14,8,14]]
    .forEach(([sr, sc, er, ec]) => merges.push({ s: { r: sr, c: sc }, e: { r: er, c: ec } }));

  let rowIdx = 10, totalPrincipal = 0, totalRecovery = 0, totalProduct = 0, totalSubsidy = 0;
  const sortedData = [...incentiveData].sort((a, b) =>
    compareLedgerPageAsc(a.ledgerPageNo, b.ledgerPageNo, a.name, b.name)
  );
  sortedData.forEach((item, idx) => {
    const isRepaidVal = item.repaymentDate !== 'Ongoing (सुरु)' && item.repaymentDate !== '-';
    const recAmt = isRepaidVal ? item.principal : 0;
    const subAmt = item.subsidy || 0;
    totalPrincipal += item.principal;
    totalRecovery += recAmt;
    totalProduct += (item.principal * item.days);
    totalSubsidy += subAmt;

    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 0 })] = { v: idx + 1, t: 'n', s: cellCenter };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 1 })] = { v: item.ledgerPageNo || '', t: 's', s: cellCenter };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 2 })] = { v: item.name, t: 's', s: cellLeft };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 3 })] = { v: item.category, t: 's', s: cellCenter };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 4 })] = { v: item.village, t: 's', s: cellCenter };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 5 })] = { v: 'भात पिक', t: 's', s: cellCenter };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 6 })] = { v: fmtDateDMY(item.loanDate), t: 's', s: cellCenter };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 7 })] = { v: item.principal, t: 'n', s: cellRight };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 8 })] = { v: isRepaidVal ? fmtDateDMY(item.repaymentDate) : '-', t: 's', s: cellCenter };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 9 })] = { v: recAmt, t: 'n', s: cellRight };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 10 })] = { v: '', t: 's', s: cellRight };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 11 })] = { v: item.days, t: 'n', s: cellCenter };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 12 })] = { v: item.principal * item.days, t: 'n', s: cellRight };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 13 })] = { v: subAmt > 0 ? subAmt : '', t: subAmt > 0 ? 'n' : 's', s: cellRight };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 14 })] = { v: item.bankAccount || '', t: 's', s: cellCenter };
    rowIdx++;
  });

  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 0 })] = { v: '', t: 's', s: totalStyle };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 1 })] = { v: '', t: 's', s: totalStyle };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 2 })] = { v: 'एकूण', t: 's', s: totalStyle };
  merges.push({ s: { r: rowIdx, c: 2 }, e: { r: rowIdx, c: 5 } });
  for (let c = 3; c <= 5; c++) ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c })] = { v: '', t: 's', s: totalStyle };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 6 })] = { v: '', t: 's', s: totalStyle };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 7 })] = { v: totalPrincipal, t: 'n', s: totalStyleRight };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 8 })] = { v: '', t: 's', s: totalStyle };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 9 })] = { v: totalRecovery, t: 'n', s: totalStyleRight };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 10 })] = { v: '', t: 's', s: totalStyle };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 11 })] = { v: '', t: 's', s: totalStyle };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 12 })] = { v: totalProduct, t: 'n', s: totalStyleRight };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 13 })] = { v: totalSubsidy, t: 'n', s: totalStyleRight };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 14 })] = { v: '', t: 's', s: totalStyle };

  rowIdx += 2;
  const certStyleTitle = { font: { name: 'Calibri', sz: 12, bold: true, underline: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const certStyleBody = { font: { name: 'Calibri', sz: 10 }, alignment: { horizontal: 'left', vertical: 'center', wrapText: true } };
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 0 })] = { v: 'प्रमाणपत्र-', t: 's', s: certStyleTitle };
  merges.push({ s: { r: rowIdx, c: 0 }, e: { r: rowIdx, c: 14 } });
  rowIdx++;

  const formattedTotal = incentiveData.length < 10 ? `०${incentiveData.length}` : String(incentiveData.length);
  const certText = `प्रमाणित करण्यात येते कि , १) उक्त विवरणपत्राप्रमाणे नमुद ०१ ते ${formattedTotal} लाभार्थी संस्थेचे कर्जदार असुन विवरणपत्रात नमुद कर्जे ही अल्पमुदत पीक कर्जे आहेत (${limitCompact}पर्यंत). २) सदर कर्जाची उचल दिनांक ०१/०४/${startYear} ते ३१/०३/${endYear} दरम्यान झाली आहे. ३) उचल केलेल्या पीक कर्जाची ३०/०६/${endYear} या विहीत मुदतीत संपुर्ण वसुली झाली आहे व सदर शेतकरी डॉ. पंजाबराव देशमुख व्याज सवलत योजने अंतर्गत लाभास पात्र आहेत.`;
  ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 0 })] = { v: certText, t: 's', s: certStyleBody };
  merges.push({ s: { r: rowIdx, c: 0 }, e: { r: rowIdx + 2, c: 14 } });

  ws['!merges'] = merges;
  ws['!ref'] = `A1:O${rowIdx + 3}`;
  ws['!cols'] = [
    { wch: 6 }, { wch: 10 }, { wch: 25 }, { wch: 8 }, { wch: 12 },
    { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
    { wch: 8 }, { wch: 10 }, { wch: 16 }, { wch: 14 }, { wch: 22 }
  ];
  return ws;
};

export const buildDeshmukhSummarySheet = (
  summaryData: any[],
  deshmukhFY: string,
  startYear: number,
  endYear: number,
  settings?: Partial<AppSettings>,
  societyBanks?: SocietyBank[],
  overrideOptions?: DeshmukhSchemeConfigInput
) => {
  const ws: any = {};
  const merges: any[] = [];
  const { subsidyRatePercent } = resolveDeshmukhSchemeConfig(deshmukhFY, settings, overrideOptions);
  const rateMr = formatPercentMarathi(subsidyRatePercent);

  const primaryBank = pickPrimarySocietyBank(societyBanks);
  const societyTitle = settings?.societyName?.trim() || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं. १४२५';
  const branchText = primaryBank?.branchName?.trim() || 'केशोरी';

  const titleStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const subtitleStyle = { font: { name: 'Calibri', sz: 12, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const metaStyleLeft = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'left', vertical: 'center' } };
  const metaStyleRight = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'right', vertical: 'center' } };
  const headerBorder = { top: { style: 'thin', color: { rgb: '000000' } }, bottom: { style: 'thin', color: { rgb: '000000' } }, left: { style: 'thin', color: { rgb: '000000' } }, right: { style: 'thin', color: { rgb: '000000' } } };
  const lightBorder = { top: { style: 'thin', color: { rgb: 'D3D3D3' } }, bottom: { style: 'thin', color: { rgb: 'D3D3D3' } }, left: { style: 'thin', color: { rgb: 'D3D3D3' } }, right: { style: 'thin', color: { rgb: 'D3D3D3' } } };
  const totalBorder = { top: { style: 'thin', color: { rgb: '000000' } }, bottom: { style: 'double', color: { rgb: '000000' } }, left: { style: 'thin', color: { rgb: '000000' } }, right: { style: 'thin', color: { rgb: '000000' } } };

  const headerStyle = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, fill: { fgColor: { rgb: 'E2E8F0' } }, border: headerBorder };
  const cellCenter = { font: { name: 'Calibri', sz: 9 }, alignment: { horizontal: 'center', vertical: 'center' }, border: lightBorder };
  const cellLeft = { font: { name: 'Calibri', sz: 9 }, alignment: { horizontal: 'left', vertical: 'center' }, border: lightBorder };
  const cellRight = { font: { name: 'Calibri', sz: 9 }, alignment: { horizontal: 'right', vertical: 'center' }, border: lightBorder };
  const totalStyle = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, fill: { fgColor: { rgb: 'F1F5F9' } }, border: totalBorder };
  const totalStyleRight = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'right', vertical: 'center' }, fill: { fgColor: { rgb: 'F1F5F9' } }, border: totalBorder };

  ws['A1'] = { v: `संस्थेचे नाव :- ${societyTitle}`, t: 's', s: subtitleStyle };
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } });
  ws['A2'] = { v: `डॉ. पंजाबराव देशमुख ${rateMr}% दराने पीक प्रोत्साहन व्याज सवलत योजना अनुदान मागणी प्रस्ताव`, t: 's', s: subtitleStyle };
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 8 } });
  ws['A4'] = { v: `बँकेचे व शाखेचे नाव :- ${branchText}`, t: 's', s: metaStyleLeft };
  merges.push({ s: { r: 3, c: 0 }, e: { r: 3, c: 3 } });
  ws['G4'] = { v: `हंगाम वर्ष (कर्ज वाटप) :- ${deshmukhFY}`, t: 's', s: metaStyleRight };
  merges.push({ s: { r: 3, c: 6 }, e: { r: 3, c: 8 } });
  ws['A5'] = { v: `पिक कर्ज वाटप वर्ष :- ०१/०४/${startYear} ते ३१/०३/${endYear} (कटऑफ: ३०/०६/${endYear}) (एकत्रीकरण)`, t: 's', s: titleStyle };
  merges.push({ s: { r: 4, c: 0 }, e: { r: 4, c: 8 } });

  const headers1 = ['अ. क्र.', 'प्रकार', 'पिकाचे नाव', 'सभासद संख्या', 'कर्जवाटप रक्कम', 'कर्ज परतफेड', 'प्रॉडक्ट', `${rateMr}% व्याज सवलत रुपये`, 'एकूण व्याज सवलत लाभाची रक्कम'];
  headers1.forEach((val, colIdx) => { ws[XLSXStyle.utils.encode_cell({ r: 6, c: colIdx })] = { v: val, t: 's', s: headerStyle }; });
  for (let colIdx = 0; colIdx < 9; colIdx++) {
    ws[XLSXStyle.utils.encode_cell({ r: 7, c: colIdx })] = { v: colIdx + 1, t: 'n', s: headerStyle };
  }

  let rowIdx = 8;
  const allDataRows = [...summaryData];
  if (allDataRows.length > 0 && !allDataRows.some(r => r.id === 0)) {
    const totals = allDataRows.reduce((acc, curr) => ({
      id: 0, category: 'एकूण', crop: '',
      memberCount: acc.memberCount + curr.memberCount,
      disbursement: acc.disbursement + curr.disbursement,
      repayment: acc.repayment + curr.repayment,
      product: acc.product + curr.product,
      subsidy: acc.subsidy + curr.subsidy,
      totalBenefit: acc.totalBenefit + curr.totalBenefit
    }), { memberCount: 0, disbursement: 0, repayment: 0, product: 0, subsidy: 0, totalBenefit: 0 } as any);
    allDataRows.push(totals);
  }

  allDataRows.forEach((item) => {
    const isTotal = item.id === 0;
    const st = isTotal ? totalStyle : cellCenter;
    const stR = isTotal ? totalStyleRight : cellRight;
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 0 })] = { v: isTotal ? '' : item.id, t: isTotal ? 's' : 'n', s: st };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 1 })] = { v: item.category, t: 's', s: isTotal ? totalStyle : cellLeft };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 2 })] = { v: isTotal ? '' : item.crop, t: 's', s: st };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 3 })] = { v: item.memberCount, t: 'n', s: st };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 4 })] = { v: item.disbursement, t: 'n', s: stR };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 5 })] = { v: item.repayment, t: 'n', s: stR };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 6 })] = { v: item.product, t: 'n', s: stR };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 7 })] = { v: item.subsidy, t: 'n', s: stR };
    ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 8 })] = { v: item.totalBenefit, t: 'n', s: stR };
    rowIdx++;
  });

  ws['!merges'] = merges;
  ws['!ref'] = `A1:I${rowIdx}`;
  ws['!cols'] = [{ wch: 8 }, { wch: 25 }, { wch: 15 }, { wch: 15 }, { wch: 18 }, { wch: 18 }, { wch: 20 }, { wch: 18 }, { wch: 22 }];
  return ws;
};

// --- FY Loan Statuses & Bank Incentive Computations (Shared by Bank Incentive, Repaid FY, NPA, Voter List) ---

export interface FYLoanStatusItem {
  member: Member;
  loanDate: string;
  loanAmount: number;
  remainingPrincipal: number;
  repaymentDate: string;
  repaymentAmount: number;
  farmerRepaidAmount: number;
  waiverAmount: number;
  days: number;
  product: number;
  interest3: number | null;
  interest2_5: number | null;
  isRepaid: boolean;
  isIncentiveEligible: boolean;
  daysUpToCutoff: number;
  interest6: number | null;
}

export const computeFYLoanStatuses = (
  members: Member[],
  transactions: Transaction[],
  settings: Partial<AppSettings>,
  startDateStr: string,
  endDateStr: string,
  isNPAMode: boolean = false
): FYLoanStatusItem[] => {
  const normStartDateStr = normalizeYmdDate(startDateStr);
  const normEndDateStr = normalizeYmdDate(endDateStr);
  const startDate = parseLocalYmdDate(normStartDateStr);
  const endDate = parseLocalYmdDate(normEndDateStr);
  const cutoffDate = endDate;
  const effectiveStartDate = isNPAMode ? parseLocalYmdDate('1970-01-01') : startDate;

  return members
    .map(m => {
      // 1. Loan Debit transactions inside [effectiveStartDate .. endDate]
      const debitsInWindow = transactions
        .filter(t => {
          if (
            t.memberId !== m.id ||
            t.type?.toLowerCase().trim() !== 'debit' ||
            t.accountType?.toLowerCase().trim() !== 'loan'
          ) {
            return false;
          }
          const d = parseLocalYmdDate(t.date);
          return !isNaN(d.getTime()) && d >= effectiveStartDate && d <= endDate;
        })
        .sort((a, b) => normalizeYmdDate(a.date).localeCompare(normalizeYmdDate(b.date)));

      const totalDebitsInFY = debitsInWindow.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      // 2. Credit transactions inside [effectiveStartDate .. endDate]
      const creditsInWindow = transactions
        .filter(t => {
          if (
            t.memberId !== m.id ||
            t.type?.toLowerCase().trim() !== 'credit' ||
            t.accountType?.toLowerCase().trim() !== 'loan'
          ) {
            return false;
          }
          const d = parseLocalYmdDate(t.date);
          return !isNaN(d.getTime()) && d >= effectiveStartDate && d <= endDate;
        })
        .sort((a, b) => normalizeYmdDate(a.date).localeCompare(normalizeYmdDate(b.date)));

      // 3. Member active/recorded loan date check
      const currentLoanDateStr = normalizeYmdDate(m.originalLoanDate || m.lastLoanCalculationDate);
      const currentLoanDateObj = parseLocalYmdDate(currentLoanDateStr);
      const currentLoanInFY = Boolean(
        currentLoanDateStr &&
        !isNaN(currentLoanDateObj.getTime()) &&
        currentLoanDateObj >= effectiveStartDate &&
        currentLoanDateObj <= endDate
      );

      // Find any credit pointing via previousLoanCalculationDate into this FY
      const creditWithFyOrigin = creditsInWindow.find(t => {
        if (!t.previousLoanCalculationDate) return false;
        const prevD = parseLocalYmdDate(t.previousLoanCalculationDate);
        return !isNaN(prevD.getTime()) && prevD >= effectiveStartDate && prevD <= endDate;
      });

      if (debitsInWindow.length === 0 && !currentLoanInFY && !creditWithFyOrigin) {
        return null;
      }

      let loanDate = normStartDateStr;
      if (debitsInWindow.length > 0) {
        loanDate = normalizeYmdDate(debitsInWindow[0].date);
      } else if (currentLoanInFY) {
        loanDate = currentLoanDateStr;
      } else if (creditWithFyOrigin?.previousLoanCalculationDate) {
        loanDate = normalizeYmdDate(creditWithFyOrigin.previousLoanCalculationDate);
      }

      const loanDateObj = parseLocalYmdDate(loanDate);
      if (isNaN(loanDateObj.getTime()) || loanDateObj < effectiveStartDate || loanDateObj > endDate) {
        return null;
      }

      // Credits on or after loanDate up to cutoffDate
      const creditTxnsBeforeCutoff = creditsInWindow.filter(t => {
        const d = parseLocalYmdDate(t.date);
        return !isNaN(d.getTime()) && d >= loanDateObj && d <= cutoffDate;
      });

      const farmerPrincipalPaid = creditTxnsBeforeCutoff.reduce(
        (sum, t) => sum + extractLoanPrincipalCashPaid(t),
        0
      );
      const waivedBeforeCutoff = creditTxnsBeforeCutoff.reduce(
        (sum, t) => sum + extractLoanWaiverAmount(t),
        0
      );
      const totalRepaidBeforeCutoff = farmerPrincipalPaid + waivedBeforeCutoff;

      // Determine true disbursed / original principal (NEVER invent fake ₹30,000!)
      let loanAmount = totalDebitsInFY;
      if (loanAmount <= 0) {
        const outstanding = currentLoanInFY || isNPAMode ? Math.max(0, Number(m.loanPrincipal) || 0) : 0;
        loanAmount = totalRepaidBeforeCutoff + outstanding;
      }
      if (loanAmount <= 0) {
        return null;
      }

      const lastCalcObj = m.lastLoanCalculationDate ? parseLocalYmdDate(m.lastLoanCalculationDate) : null;
      const actuallyRepaidAsOfCutoff = Boolean(
        (Number(m.loanPrincipal) || 0) <= 0 &&
        lastCalcObj &&
        !isNaN(lastCalcObj.getTime()) &&
        lastCalcObj >= loanDateObj &&
        lastCalcObj <= cutoffDate
      );

      const isRepaid = totalRepaidBeforeCutoff >= (loanAmount - 5) || actuallyRepaidAsOfCutoff;

      // Show exact repayment amount including partial repayments (never hide ₹40,000 repaid as 0!)
      const repaymentAmount = creditTxnsBeforeCutoff.length > 0
        ? Math.min(loanAmount, totalRepaidBeforeCutoff)
        : (isRepaid ? loanAmount : 0);

      const lastCreditDate = creditTxnsBeforeCutoff.length > 0
        ? normalizeYmdDate(creditTxnsBeforeCutoff[creditTxnsBeforeCutoff.length - 1].date)
        : '';

      const repaymentDate = creditTxnsBeforeCutoff.length > 0
        ? lastCreditDate
        : (actuallyRepaidAsOfCutoff && m.lastLoanCalculationDate
            ? normalizeYmdDate(m.lastLoanCalculationDate)
            : '-');

      // Eligible for prompt Bank Incentive (3% / 2.50%) only when fully repaid via farmer prompt payment (not pure Govt waiver write-off)
      const isPromptRepaid = farmerPrincipalPaid >= (loanAmount - 5) ||
        (actuallyRepaidAsOfCutoff && waivedBeforeCutoff === 0 && creditTxnsBeforeCutoff.every(t => !t.isGovtWaiver));
      const isIncentiveEligible = isRepaid && isPromptRepaid && repaymentDate !== '-';

      const days = isRepaid && repaymentDate !== '-'
        ? Math.max(0, differenceInDays(parseLocalYmdDate(repaymentDate), loanDateObj))
        : 0;

      const productValue = isIncentiveEligible ? (loanAmount * days) : 0;
      const interest3 = isIncentiveEligible ? Math.round((productValue * 0.03) / 365) : null;
      const interest2_5 = isIncentiveEligible ? Math.round((productValue * 0.025) / 365) : null;

      const remainingPrincipal = isRepaid ? 0 : Math.max(0, loanAmount - totalRepaidBeforeCutoff);

      const lastInterestPaymentTxn = transactions
        .filter(t => {
          if (
            t.memberId !== m.id ||
            t.type?.toLowerCase().trim() !== 'credit' ||
            t.accountType?.toLowerCase().trim() !== 'loan' ||
            !(t.interestPaid && t.interestPaid > 0)
          ) {
            return false;
          }
          const d = parseLocalYmdDate(t.date);
          return !isNaN(d.getTime()) && d <= cutoffDate;
        })
        .sort((a, b) => normalizeYmdDate(b.date).localeCompare(normalizeYmdDate(a.date)))[0];

      const calculationStartDate = lastInterestPaymentTxn
        ? normalizeYmdDate(lastInterestPaymentTxn.date)
        : (lastCalcObj && !isNaN(lastCalcObj.getTime()) && lastCalcObj <= cutoffDate && lastCalcObj >= loanDateObj
            ? normalizeYmdDate(m.lastLoanCalculationDate)
            : loanDate);

      const daysUpToCutoff = !isRepaid
        ? Math.max(0, differenceInDays(cutoffDate, parseLocalYmdDate(calculationStartDate)))
        : days;

      let interest6: number | null = null;
      if (!isRepaid) {
        const result = calculateLoanInterest(
          remainingPrincipal,
          calculationStartDate,
          normEndDateStr,
          settings.financialYearStart,
          settings.financialYearEnd,
          false,
          loanDate,
          settings.firstYearInterestRate || 6,
          settings.subsequentYearInterestRate || 12,
          0
        );
        interest6 = result.interest;
      }

      return {
        member: m,
        loanDate,
        loanAmount,
        remainingPrincipal,
        repaymentDate,
        repaymentAmount,
        farmerRepaidAmount: farmerPrincipalPaid,
        waiverAmount: waivedBeforeCutoff,
        days,
        product: productValue,
        interest3,
        interest2_5,
        isRepaid,
        isIncentiveEligible,
        daysUpToCutoff,
        interest6
      };
    })
    .filter((item): item is FYLoanStatusItem => Boolean(item));
};

export const computeBankIncentiveSummary = (
  allIncentiveLoans: FYLoanStatusItem[],
  activeEnd: string
) => {
  const limits = [
    { title: '50,000 /- पावेतो', threshold: 50000, above: false },
    { title: '50,000 /- चे वरील', threshold: 50000, above: true }
  ];

  const rows = limits.map((l, idx) => {
    const filtered = allIncentiveLoans.filter(item =>
      l.above ? item.loanAmount > l.threshold : item.loanAmount <= l.threshold
    );

    const disbursement = filtered.reduce((sum, item) => sum + item.loanAmount, 0);
    const repayment = filtered.reduce((sum, item) => sum + item.repaymentAmount, 0);
    const product = filtered.reduce((sum, item) => sum + item.product, 0);
    const int3 = filtered.reduce((sum, item) => sum + (item.interest3 || 0), 0);
    const int2_5 = filtered.reduce((sum, item) => sum + (item.interest2_5 || 0), 0);
    const repaidCount = filtered.filter(item => item.isRepaid).length;
    const balance = filtered.reduce((sum, item) => sum + item.remainingPrincipal, 0);

    return {
      id: idx + 1,
      memberCount: filtered.length,
      limit: l.title,
      disbDate: '-',
      disbAmount: disbursement,
      repaidDate: activeEnd.split('-').reverse().join('.'),
      repaidMemberCount: repaidCount,
      repaymentAmount: repayment,
      product,
      interest3: int3,
      interest2_5: int2_5,
      balance,
      total: repayment + balance
    };
  });

  if (rows.length > 0) {
    const totals = rows.reduce((acc, curr) => ({
      id: 0,
      memberCount: acc.memberCount + curr.memberCount,
      limit: 'एकूण',
      disbDate: '',
      disbAmount: acc.disbAmount + curr.disbAmount,
      repaidDate: '',
      repaidMemberCount: acc.repaidMemberCount + curr.repaidMemberCount,
      repaymentAmount: acc.repaymentAmount + curr.repaymentAmount,
      product: acc.product + curr.product,
      interest3: acc.interest3 + curr.interest3,
      interest2_5: acc.interest2_5 + curr.interest2_5,
      balance: acc.balance + curr.balance,
      total: acc.total + curr.total
    }), {
      memberCount: 0, disbAmount: 0, repaidMemberCount: 0, repaymentAmount: 0,
      product: 0, interest3: 0, interest2_5: 0, balance: 0, total: 0
    } as any);
    rows.push(totals);
  }

  return rows;
};

// --- NPA List & Summaries Computation & Excel Builders ---

export const NPA_SUMMARY_CATEGORIES = [
  { id: 1, label: 'मोठे कृषक आदिवासी', farmerType: 'Large Farmer', isTribal: true },
  { id: 2, label: 'मोठे कृषक गैर आदिवासी', farmerType: 'Large Farmer', isTribal: false },
  { id: 3, label: 'लघु कृषक आदिवासी', farmerType: 'Small Farmer', isTribal: true },
  { id: 4, label: 'लघु कृषक गैर आदिवासी', farmerType: 'Small Farmer', isTribal: false }
];

export const NPA_TIME_PERIODS = [
  { key: 'total', label: 'एकूण कर्ज बाकी', minDays: 0, maxDays: Infinity },
  { key: '1yr', label: '१ वर्ष वरीत', minDays: -1, maxDays: 365 },
  { key: '2yr', label: '२ वर्ष वरीत', minDays: 365, maxDays: 730 },
  { key: '3yr', label: '३ वर्ष वरीत', minDays: 730, maxDays: 1095 },
  { key: '4yr', label: '४ वर्ष वरीत', minDays: 1095, maxDays: 1460 },
  { key: '5yr', label: '५ वर्ष वरीत', minDays: 1460, maxDays: 1825 },
  { key: 'above5yr', label: '५ वर्ष वरील वरीत', minDays: 1825, maxDays: Infinity }
];

export const computeNPAReportData = (
  unpaidLoans: any[],
  activeEnd: string,
  npaCategoryFilter = 'ALL'
) => {
  const filteredUnpaidLoans = npaCategoryFilter === 'ALL'
    ? unpaidLoans
    : unpaidLoans.filter(item => {
        const m = item.member;
        const isTribal = m.category === 'ST';
        if (npaCategoryFilter === 'LARGE_TRIBAL') return m.farmerType === 'Large Farmer' && isTribal;
        if (npaCategoryFilter === 'LARGE_NON_TRIBAL') return m.farmerType === 'Large Farmer' && !isTribal;
        if (npaCategoryFilter === 'SMALL_TRIBAL') return m.farmerType === 'Small Farmer' && isTribal;
        if (npaCategoryFilter === 'SMALL_NON_TRIBAL') return m.farmerType === 'Small Farmer' && !isTribal;
        return true;
      });

  const groupedMap = new Map<string, any[]>();
  filteredUnpaidLoans.forEach(item => {
    const key = `${item.member.name.trim()}_${item.member.village.trim()}`;
    if (!groupedMap.has(key)) groupedMap.set(key, []);
    groupedMap.get(key)!.push(item);
  });

  const activeEndFY = getFinancialYearStart(parseLocalYmdDate(activeEnd));

  const npaData = Array.from(groupedMap.values()).map((groupItems) => {
    const first = groupItems[0];
    const memberNo = groupItems.map(item => item.member.memberNo).filter((v, idx, arr) => arr.indexOf(v) === idx).join(', ');
    const row: any = {
      id: first.member.id,
      memberNo,
      name: first.member.name,
      village: first.member.village,
      ledgerPage: first.member.ledgerPageNo || memberNo || '-',
      stTotal: 0, mtTotal: 0,
      st1: 0, mt1: 0, st2: 0, mt2: 0, st3: 0, mt3: 0, st4: 0, mt4: 0, st5: 0, mt5: 0, stAbove5: 0, mtAbove5: 0,
      stOverdueAmt: 0, mtOverdueAmt: 0, stOverdueInt: 0, mtOverdueInt: 0
    };

    groupItems.forEach(item => {
      const loanFY = getFinancialYearStart(parseLocalYmdDate(item.loanDate));
      const ageYears = activeEndFY - loanFY + 1;
      const principal = item.remainingPrincipal;
      const interest = item.interest6 || 0;

      if (item.member.loanType === 'Medium Term') {
        row.mtTotal += principal;
        row.mtOverdueAmt += principal;
        row.mtOverdueInt += interest;
        if (ageYears <= 1) row.mt1 += principal;
        else if (ageYears === 2) row.mt2 += principal;
        else if (ageYears === 3) row.mt3 += principal;
        else if (ageYears === 4) row.mt4 += principal;
        else if (ageYears === 5) row.mt5 += principal;
        else row.mtAbove5 += principal;
      } else {
        row.stTotal += principal;
        row.stOverdueAmt += principal;
        row.stOverdueInt += interest;
        if (ageYears <= 1) row.st1 += principal;
        else if (ageYears === 2) row.st2 += principal;
        else if (ageYears === 3) row.st3 += principal;
        else if (ageYears === 4) row.st4 += principal;
        else if (ageYears === 5) row.st5 += principal;
        else row.stAbove5 += principal;
      }
    });

    return row;
  }).sort((a, b) => compareLedgerPageAsc(a.ledgerPage, b.ledgerPage, a.name, b.name));

  // Category-wise summary calculations (over full activeUnpaid)
  const summaryData = NPA_SUMMARY_CATEGORIES.map(category => {
    const row: any = { id: category.id, category: category.label };
    const categoryUnpaid = unpaidLoans.filter(item => {
      const m = item.member;
      return m.farmerType === category.farmerType && (m.category === 'ST') === category.isTribal;
    });

    row.overdueInterest_amount = categoryUnpaid.reduce((sum, item) => sum + (item.interest6 || 0), 0);
    row.overdueInterest_count = categoryUnpaid.filter(item => (item.interest6 || 0) > 0).length;

    const categoryAlpUnpaid = categoryUnpaid.filter(item => item.member.loanType === 'Short Term');
    row.overdueInterest_alp_amount = categoryAlpUnpaid.reduce((sum, item) => sum + (item.interest6 || 0), 0);
    row.overdueInterest_alp_count = categoryAlpUnpaid.filter(item => (item.interest6 || 0) > 0).length;

    const categoryMadhyamUnpaid = categoryUnpaid.filter(item => item.member.loanType === 'Medium Term');
    row.overdueInterest_madhyam_amount = categoryMadhyamUnpaid.reduce((sum, item) => sum + (item.interest6 || 0), 0);
    row.overdueInterest_madhyam_count = categoryMadhyamUnpaid.filter(item => (item.interest6 || 0) > 0).length;

    NPA_TIME_PERIODS.forEach(period => {
      const filteredItems = categoryUnpaid.filter(item => {
        const days = item.daysUpToCutoff;
        if (period.key === 'total') return days >= 0;
        return days > period.minDays && days <= period.maxDays;
      });

      const alpItems = filteredItems.filter(item => item.member.loanType === 'Short Term');
      const madhyamItems = filteredItems.filter(item => item.member.loanType === 'Medium Term');

      row[`${period.key}_alp_count`] = alpItems.length;
      row[`${period.key}_alp_amount`] = alpItems.reduce((sum, item) => sum + item.remainingPrincipal, 0);
      row[`${period.key}_madhyam_count`] = madhyamItems.length;
      row[`${period.key}_madhyam_amount`] = madhyamItems.reduce((sum, item) => sum + item.remainingPrincipal, 0);
    });

    return row;
  });

  const largeFarmerTotal: any = { id: 0, category: 'एकूण मोठे कृषक', isSubtotal: true };
  const smallFarmerTotal: any = { id: 0, category: 'एकूण लघु कृषक', isSubtotal: true };
  const tribalTotal: any = { id: 0, category: 'आदिवासी घटक' };
  const generalTotal: any = { id: 0, category: 'सर्व साधारण घटक' };
  const grandTotal: any = { id: 0, category: 'एकूण योगिदा' };

  const sumProps = (target: any, source1: any, source2: any, key: string) => {
    target[key] = (source1[key] || 0) + (source2[key] || 0);
  };

  const statKeys = [
    'overdueInterest_amount', 'overdueInterest_count',
    'overdueInterest_alp_amount', 'overdueInterest_alp_count',
    'overdueInterest_madhyam_amount', 'overdueInterest_madhyam_count'
  ];
  NPA_TIME_PERIODS.forEach(p => {
    statKeys.push(`${p.key}_alp_count`, `${p.key}_alp_amount`, `${p.key}_madhyam_count`, `${p.key}_madhyam_amount`);
  });

  statKeys.forEach(k => {
    sumProps(largeFarmerTotal, summaryData[0], summaryData[1], k);
    sumProps(smallFarmerTotal, summaryData[2], summaryData[3], k);
    sumProps(tribalTotal, summaryData[0], summaryData[2], k);
    sumProps(generalTotal, summaryData[1], summaryData[3], k);
    sumProps(grandTotal, tribalTotal, generalTotal, k);
  });

  // Yearwise Summary calculations
  const getYearwiseRow = (loanType: 'Short Term' | 'Medium Term', label: string, id: number) => {
    const typeLoans = unpaidLoans.filter(item =>
      loanType === 'Medium Term' ? item.member.loanType === 'Medium Term' : item.member.loanType !== 'Medium Term'
    );
    const row: any = {
      id,
      loanType: label,
      total_count: typeLoans.length,
      total_amount: typeLoans.reduce((sum, item) => sum + item.remainingPrincipal, 0),
      interest_amount: typeLoans.reduce((sum, item) => sum + (item.interest6 || 0), 0)
    };
    const buckets = [
      { key: '1yr', min: -1, max: 365 },
      { key: '2yr', min: 365, max: 730 },
      { key: '3yr', min: 730, max: 1095 },
      { key: '4yr', min: 1095, max: 1460 },
      { key: '5yr', min: 1460, max: 1825 },
      { key: 'above5yr', min: 1825, max: Infinity }
    ];
    buckets.forEach(b => {
      const inBucket = typeLoans.filter(item => item.daysUpToCutoff > b.min && item.daysUpToCutoff <= b.max);
      row[`${b.key}_count`] = inBucket.length;
      row[`${b.key}_amount`] = inBucket.reduce((sum, item) => sum + item.remainingPrincipal, 0);
    });
    return row;
  };

  const alpRow = getYearwiseRow('Short Term', 'अल्प मुदती', 1);
  const mtRow = getYearwiseRow('Medium Term', 'मध्यम मुदती', 2);
  const totalRow: any = {
    id: 0,
    loanType: 'एकूण',
    total_count: alpRow.total_count + mtRow.total_count,
    total_amount: alpRow.total_amount + mtRow.total_amount,
    interest_amount: alpRow.interest_amount + mtRow.interest_amount
  };
  ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'].forEach(k => {
    totalRow[`${k}_count`] = alpRow[`${k}_count`] + mtRow[`${k}_count`];
    totalRow[`${k}_amount`] = alpRow[`${k}_amount`] + mtRow[`${k}_amount`];
  });

  return {
    npaData,
    summaryData,
    largeFarmerTotal,
    smallFarmerTotal,
    tribalTotal,
    generalTotal,
    grandTotal,
    yearwiseData: [alpRow, mtRow, totalRow]
  };
};

export const buildNPADetailedSheet = (npaData: any[], activeEnd: string, npaCategoryFilter = 'ALL') => {
  const sorted = [...npaData].sort((a, b) => compareLedgerPageAsc(a.ledgerPage, b.ledgerPage, a.name, b.name));
  const formattedDate = activeEnd.split('-').reverse().join('/');
  const catLabelMap: Record<string, string> = {
    ALL: 'सर्व प्रवर्ग',
    LARGE_TRIBAL: 'मोठे कृषक आदिवासी',
    LARGE_NON_TRIBAL: 'मोठे कृषक गैर आदिवासी',
    SMALL_TRIBAL: 'लघु कृषक आदिवासी',
    SMALL_NON_TRIBAL: 'लघु कृषक गैर आदिवासी'
  };

  const numKeys = [
    'stTotal', 'mtTotal',
    'st1', 'mt1', 'st2', 'mt2', 'st3', 'mt3', 'st4', 'mt4', 'st5', 'mt5', 'stAbove5', 'mtAbove5',
    'stOverdueAmt', 'mtOverdueAmt', 'stOverdueInt', 'mtOverdueInt'
  ];

  const rows = sorted.map((d, idx) => [
    idx + 1,
    d.memberNo,
    d.name,
    d.village,
    d.ledgerPage,
    ...numKeys.map(k => (d[k] > 0 ? d[k] : ''))
  ]);

  const totalsRow: Array<string | number> = [
    '', '', `एकूण (${sorted.length} सभासद)`, '', '',
    ...numKeys.map(k => sorted.reduce((s, d) => s + (d[k] || 0), 0))
  ];

  return buildGenericStyledSheet({
    title: 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं. १४२५',
    subtitle: `दिनांक ${formattedDate} ची थकीत कर्जदार व वर्ष निहाय NPA यादी (${catLabelMap[npaCategoryFilter] || npaCategoryFilter})`,
    headers: [
      'अ. क्र.', 'सभासद क्र.', 'कर्जदार सभासदाचे नाव', 'गाव', 'खाते पान क्र.',
      'एकूण अमु बाकी', 'एकूण ममु बाकी',
      '१ वर्ष (अमु)', '१ वर्ष (ममु)',
      '२ वर्ष (अमु)', '२ वर्ष (ममु)',
      '३ वर्ष (अमु)', '३ वर्ष (ममु)',
      '४ वर्ष (अमु)', '४ वर्ष (ममु)',
      '५ वर्ष (अमु)', '५ वर्ष (ममु)',
      '५ वर्षांवरील (अमु)', '५ वर्षांवरील (ममु)',
      'एकूण थकीत (अमु)', 'एकूण थकीत (ममु)',
      'थकीत व्याज (अमु)', 'थकीत व्याज (ममु)'
    ],
    rows,
    totalsRow,
    alignments: [
      'center', 'center', 'left', 'center', 'center',
      ...Array(18).fill('right' as const)
    ],
    colWidths: [
      8, 12, 26, 14, 12,
      14, 14, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 14, 14, 15, 15, 15, 15
    ]
  });
};

export const buildNPAYearwiseSummarySheet = (yearwiseData: any[], activeEnd: string) => {
  const formattedDate = activeEnd.split('-').reverse().join('/');
  const ws: any = {};
  const merges: any[] = [];

  const titleStyle = { font: { name: 'Calibri', sz: 14, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const subtitleStyle = { font: { name: 'Calibri', sz: 11, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const headerStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    fill: { fgColor: { rgb: 'E2E8F0' } },
    border: { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } }
  };
  const cellStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } }
  };
  const amtStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'right', vertical: 'center' },
    border: { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } },
    numFmt: '#,##0'
  };
  const totalStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'center', vertical: 'center' },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    border: { top: { style: 'thin' }, bottom: { style: 'double' }, left: { style: 'thin' }, right: { style: 'thin' } }
  };
  const totalAmtStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'right', vertical: 'center' },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    border: { top: { style: 'thin' }, bottom: { style: 'double' }, left: { style: 'thin' }, right: { style: 'thin' } },
    numFmt: '#,##0'
  };

  const setCell = (r: number, c: number, val: any, style: any = {}) => {
    const cellRef = XLSXStyle.utils.encode_cell({ r, c });
    ws[cellRef] = { v: val, t: typeof val === 'number' ? 'n' : 's', s: style };
  };

  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 16 } });
  setCell(0, 0, 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं. १४२५', titleStyle);
  for (let c = 1; c <= 16; c++) setCell(0, c, '');

  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 16 } });
  setCell(1, 0, `दिनांक ${formattedDate} च्या स्तरावरील थकीत सभासदांची वर्षवार माहिती`, subtitleStyle);
  for (let c = 1; c <= 16; c++) setCell(1, c, '');

  merges.push({ s: { r: 2, c: 0 }, e: { r: 3, c: 0 } });
  setCell(2, 0, 'अ. क्र.', headerStyle);
  setCell(3, 0, '', headerStyle);

  merges.push({ s: { r: 2, c: 1 }, e: { r: 3, c: 1 } });
  setCell(2, 1, 'कर्ज प्रकार', headerStyle);
  setCell(3, 1, '', headerStyle);

  const yearHeaders = [
    '१ वर्षा पर्यंत', '२ वर्षा पर्यंत', '३ वर्षा पर्यंत',
    '४ वर्षा पर्यंत', '५ वर्षा पर्यंत', '५ वर्षा वरील',
    'एकूण थकीत रक्कम'
  ];

  let colIdx = 2;
  yearHeaders.forEach(label => {
    merges.push({ s: { r: 2, c: colIdx }, e: { r: 2, c: colIdx + 1 } });
    setCell(2, colIdx, label, headerStyle);
    setCell(2, colIdx + 1, '', headerStyle);
    setCell(3, colIdx, 'स. संख्या', headerStyle);
    setCell(3, colIdx + 1, 'रक्कम', headerStyle);
    colIdx += 2;
  });

  merges.push({ s: { r: 2, c: 16 }, e: { r: 3, c: 16 } });
  setCell(2, 16, 'एकूण थकीत व्याज', headerStyle);
  setCell(3, 16, '', headerStyle);

  let rowIdx = 4;
  yearwiseData.forEach(row => {
    const isTotal = row.id === 0;
    const st = isTotal ? totalStyle : cellStyle;
    const stA = isTotal ? totalAmtStyle : amtStyle;

    setCell(rowIdx, 0, isTotal ? '' : row.id, st);
    setCell(rowIdx, 1, row.loanType, st);

    const keys = ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr', 'total'];
    let cIdx = 2;
    keys.forEach(k => {
      const countKey = k === 'total' ? 'total_count' : `${k}_count`;
      const amtKey = k === 'total' ? 'total_amount' : `${k}_amount`;
      setCell(rowIdx, cIdx, row[countKey] || 0, st);
      setCell(rowIdx, cIdx + 1, row[amtKey] || 0, stA);
      cIdx += 2;
    });
    setCell(rowIdx, 16, row.interest_amount || 0, stA);
    rowIdx++;
  });

  ws['!merges'] = merges;
  ws['!ref'] = `A1:Q${rowIdx}`;
  ws['!cols'] = [
    { wch: 8 }, { wch: 20 },
    { wch: 10 }, { wch: 15 },
    { wch: 10 }, { wch: 15 },
    { wch: 10 }, { wch: 15 },
    { wch: 10 }, { wch: 15 },
    { wch: 10 }, { wch: 15 },
    { wch: 10 }, { wch: 15 },
    { wch: 12 }, { wch: 18 }, { wch: 20 }
  ];
  return ws;
};

export const buildNPACategorySummarySheet = (params: {
  summaryData: any[];
  largeFarmerTotal: any;
  smallFarmerTotal: any;
  tribalTotal: any;
  generalTotal: any;
  grandTotal: any;
  activeEnd: string;
}) => {
  const { summaryData, largeFarmerTotal, smallFarmerTotal, tribalTotal, generalTotal, grandTotal, activeEnd } = params;
  const formattedDate = activeEnd.split('-').reverse().join('/');
  const ws: any = {};
  const merges: any[] = [];

  const titleStyle = { font: { name: 'Calibri', sz: 14, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const subtitleStyle = { font: { name: 'Calibri', sz: 11, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const headerStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    fill: { fgColor: { rgb: 'E2E8F0' } },
    border: { top: { style: 'thin', color: { rgb: '94A3B8' } }, bottom: { style: 'thin', color: { rgb: '94A3B8' } }, left: { style: 'thin', color: { rgb: '94A3B8' } }, right: { style: 'thin', color: { rgb: '94A3B8' } } }
  };
  const subHeaderStyle = {
    font: { name: 'Calibri', sz: 9, bold: true },
    alignment: { horizontal: 'center', vertical: 'center' },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    border: { top: { style: 'thin', color: { rgb: 'CBD5E1' } }, bottom: { style: 'thin', color: { rgb: 'CBD5E1' } }, left: { style: 'thin', color: { rgb: 'CBD5E1' } }, right: { style: 'thin', color: { rgb: 'CBD5E1' } } }
  };
  const countStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: { top: { style: 'thin', color: { rgb: 'E2E8F0' } }, bottom: { style: 'thin', color: { rgb: 'E2E8F0' } }, left: { style: 'thin', color: { rgb: 'E2E8F0' } }, right: { style: 'thin', color: { rgb: 'E2E8F0' } } }
  };
  const amountStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'right', vertical: 'center' },
    border: { top: { style: 'thin', color: { rgb: 'E2E8F0' } }, bottom: { style: 'thin', color: { rgb: 'E2E8F0' } }, left: { style: 'thin', color: { rgb: 'E2E8F0' } }, right: { style: 'thin', color: { rgb: 'E2E8F0' } } }
  };
  const serialStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: { top: { style: 'thin', color: { rgb: '94A3B8' } }, bottom: { style: 'thin', color: { rgb: '94A3B8' } }, left: { style: 'thin', color: { rgb: '94A3B8' } }, right: { style: 'thin', color: { rgb: '94A3B8' } } }
  };
  const categoryStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
    border: { top: { style: 'thin', color: { rgb: '94A3B8' } }, bottom: { style: 'thin', color: { rgb: '94A3B8' } }, left: { style: 'thin', color: { rgb: '94A3B8' } }, right: { style: 'thin', color: { rgb: '94A3B8' } } }
  };
  const categoryStyleTotal = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
    fill: { fgColor: { rgb: 'F8FAFC' } },
    border: { top: { style: 'thin', color: { rgb: '94A3B8' } }, bottom: { style: 'double', color: { rgb: '475569' } }, left: { style: 'thin', color: { rgb: '94A3B8' } }, right: { style: 'thin', color: { rgb: '94A3B8' } } }
  };
  const totalCountStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'center', vertical: 'center' },
    fill: { fgColor: { rgb: 'F8FAFC' } },
    border: { top: { style: 'thin', color: { rgb: '94A3B8' } }, bottom: { style: 'double', color: { rgb: '475569' } }, left: { style: 'thin', color: { rgb: '94A3B8' } }, right: { style: 'thin', color: { rgb: '94A3B8' } } }
  };
  const totalAmountStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'right', vertical: 'center' },
    fill: { fgColor: { rgb: 'F8FAFC' } },
    border: { top: { style: 'thin', color: { rgb: '94A3B8' } }, bottom: { style: 'double', color: { rgb: '475569' } }, left: { style: 'thin', color: { rgb: '94A3B8' } }, right: { style: 'thin', color: { rgb: '94A3B8' } } }
  };

  const setCell = (r: number, c: number, val: any, style: any = {}, z: string | null = null) => {
    const cellRef = XLSXStyle.utils.encode_cell({ r, c });
    ws[cellRef] = { v: val, t: typeof val === 'number' ? 'n' : 's', s: style };
    if (z) ws[cellRef].z = z;
  };

  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 19 } });
  setCell(0, 0, 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं. १४२५', titleStyle);
  for (let c = 1; c < 20; c++) setCell(0, c, '', titleStyle);

  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 19 } });
  setCell(1, 0, `दिनांक ${formattedDate} ची थकीत कर्जदार व चालू कर्ज बाकी यादीचे एकत्रीकरण`, subtitleStyle);
  for (let c = 1; c < 20; c++) setCell(1, c, '', subtitleStyle);

  merges.push({ s: { r: 2, c: 0 }, e: { r: 3, c: 0 } });
  setCell(2, 0, 'अ. क्र.', headerStyle);
  setCell(3, 0, '', headerStyle);

  merges.push({ s: { r: 2, c: 1 }, e: { r: 3, c: 1 } });
  setCell(2, 1, 'कृषकाचे प्रकार', headerStyle);
  setCell(3, 1, '', headerStyle);

  const headerTitles = [
    'एकुण कर्ज बाकी', '१ वर्ष थकीत', '२ वर्ष थकीत', '३ वर्ष थकीत',
    '४ वर्ष थकीत', '५ वर्ष थकीत', '५ वर्षा वरील थकीत', 'एकुण थकीत रक्कम', 'एकुण थकीत व्याज'
  ];

  let colHIdx = 2;
  headerTitles.forEach(title => {
    merges.push({ s: { r: 2, c: colHIdx }, e: { r: 2, c: colHIdx + 1 } });
    setCell(2, colHIdx, title, headerStyle);
    setCell(2, colHIdx + 1, '', headerStyle);
    setCell(3, colHIdx, 'अमु', subHeaderStyle);
    setCell(3, colHIdx + 1, 'ममु', subHeaderStyle);
    colHIdx += 2;
  });

  let currentExcelRow = 4;
  const writeDataBlock = (sNo: string | null, label: string, dataObj: any, isTotal = false) => {
    merges.push({ s: { r: currentExcelRow, c: 0 }, e: { r: currentExcelRow + 1, c: 0 } });
    setCell(currentExcelRow, 0, sNo || '', isTotal ? totalCountStyle : serialStyle);
    setCell(currentExcelRow + 1, 0, '', isTotal ? totalCountStyle : serialStyle);

    merges.push({ s: { r: currentExcelRow, c: 1 }, e: { r: currentExcelRow + 1, c: 1 } });
    setCell(currentExcelRow, 1, label, isTotal ? categoryStyleTotal : categoryStyle);
    setCell(currentExcelRow + 1, 1, '', isTotal ? categoryStyleTotal : categoryStyle);

    const periods = ['total', '1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'];
    let colIdx = 2;
    periods.forEach(p => {
      setCell(currentExcelRow, colIdx, dataObj[`${p}_alp_count`] || 0, isTotal ? totalCountStyle : countStyle);
      setCell(currentExcelRow + 1, colIdx, dataObj[`${p}_alp_amount`] || 0, isTotal ? totalAmountStyle : amountStyle, '#,##,##0');
      setCell(currentExcelRow, colIdx + 1, dataObj[`${p}_madhyam_count`] || 0, isTotal ? totalCountStyle : countStyle);
      setCell(currentExcelRow + 1, colIdx + 1, dataObj[`${p}_madhyam_amount`] || 0, isTotal ? totalAmountStyle : amountStyle, '#,##,##0');
      colIdx += 2;
    });

    const overdue_alp_count = ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'].reduce((s, p) => s + (dataObj[`${p}_alp_count`] || 0), 0);
    const overdue_alp_amount = ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'].reduce((s, p) => s + (dataObj[`${p}_alp_amount`] || 0), 0);
    const overdue_madhyam_count = ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'].reduce((s, p) => s + (dataObj[`${p}_madhyam_count`] || 0), 0);
    const overdue_madhyam_amount = ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'].reduce((s, p) => s + (dataObj[`${p}_madhyam_amount`] || 0), 0);

    setCell(currentExcelRow, colIdx, overdue_alp_count, isTotal ? totalCountStyle : countStyle);
    setCell(currentExcelRow + 1, colIdx, overdue_alp_amount, isTotal ? totalAmountStyle : amountStyle, '#,##,##0');
    setCell(currentExcelRow, colIdx + 1, overdue_madhyam_count, isTotal ? totalCountStyle : countStyle);
    setCell(currentExcelRow + 1, colIdx + 1, overdue_madhyam_amount, isTotal ? totalAmountStyle : amountStyle, '#,##,##0');
    colIdx += 2;

    setCell(currentExcelRow, colIdx, dataObj['overdueInterest_alp_count'] || 0, isTotal ? totalCountStyle : countStyle);
    setCell(currentExcelRow + 1, colIdx, dataObj['overdueInterest_alp_amount'] || 0, isTotal ? totalAmountStyle : amountStyle, '#,##,##0');
    setCell(currentExcelRow, colIdx + 1, dataObj['overdueInterest_madhyam_count'] || 0, isTotal ? totalCountStyle : countStyle);
    setCell(currentExcelRow + 1, colIdx + 1, dataObj['overdueInterest_madhyam_amount'] || 0, isTotal ? totalAmountStyle : amountStyle, '#,##,##0');

    currentExcelRow += 2;
  };

  writeDataBlock('१', 'मोठे कृषक आदिवासी', summaryData[0]);
  writeDataBlock('२', 'मोठे कृषक गैर आदिवासी', summaryData[1]);
  writeDataBlock(null, 'एकूण मोठे कृषक बेरीज', largeFarmerTotal, true);
  writeDataBlock('१', 'लघु कृषक आदिवासी', summaryData[2]);
  writeDataBlock('२', 'लघु कृषक गैर आदिवासी', summaryData[3]);
  writeDataBlock(null, 'एकूण लघु कृषक बेरीज', smallFarmerTotal, true);
  writeDataBlock('१', 'एकूण मोठे कृषक बेरीज', largeFarmerTotal, true);
  writeDataBlock('२', 'एकूण लघु कृषक बेरीज', smallFarmerTotal, true);
  writeDataBlock(null, 'एकूण', grandTotal, true);
  writeDataBlock('१', 'आदिवासी कृषक', tribalTotal, true);
  writeDataBlock('२', 'गैर आदिवासी कृषक', generalTotal, true);
  writeDataBlock(null, 'एकूण', grandTotal, true);

  currentExcelRow += 3;
  merges.push({ s: { r: currentExcelRow, c: 0 }, e: { r: currentExcelRow, c: 6 } });
  setCell(currentExcelRow, 0, 'एकूण कर्ज बाकी व थकीतचा गोषवारा', subtitleStyle);
  for (let c = 1; c < 7; c++) setCell(currentExcelRow, c, '', subtitleStyle);
  currentExcelRow += 1;

  merges.push({ s: { r: currentExcelRow, c: 0 }, e: { r: currentExcelRow + 1, c: 0 } });
  setCell(currentExcelRow, 0, 'अ. क्र.', headerStyle);
  setCell(currentExcelRow + 1, 0, '', headerStyle);

  merges.push({ s: { r: currentExcelRow, c: 1 }, e: { r: currentExcelRow + 1, c: 1 } });
  setCell(currentExcelRow, 1, 'प्रकार', headerStyle);
  setCell(currentExcelRow + 1, 1, '', headerStyle);

  merges.push({ s: { r: currentExcelRow, c: 2 }, e: { r: currentExcelRow, c: 3 } });
  setCell(currentExcelRow, 2, 'एकूण कर्ज बाकी रक्कम', headerStyle);
  setCell(currentExcelRow, 3, '', headerStyle);

  merges.push({ s: { r: currentExcelRow, c: 4 }, e: { r: currentExcelRow, c: 6 } });
  setCell(currentExcelRow, 4, 'एकूण थकीत रक्कम', headerStyle);
  setCell(currentExcelRow, 5, '', headerStyle);
  setCell(currentExcelRow, 6, '', headerStyle);
  currentExcelRow += 1;

  setCell(currentExcelRow, 2, 'सभासद', subHeaderStyle);
  setCell(currentExcelRow, 3, 'रक्कम', subHeaderStyle);
  setCell(currentExcelRow, 4, 'सभासद', subHeaderStyle);
  setCell(currentExcelRow, 5, 'रक्कम', subHeaderStyle);
  setCell(currentExcelRow, 6, 'एकूण प्रलंबित होणारे व्याज', subHeaderStyle);
  currentExcelRow += 1;

  const overdue_alp_count = ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'].reduce((s, p) => s + (grandTotal[`${p}_alp_count`] || 0), 0);
  const overdue_alp_amount = ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'].reduce((s, p) => s + (grandTotal[`${p}_alp_amount`] || 0), 0);
  const overdue_madhyam_count = ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'].reduce((s, p) => s + (grandTotal[`${p}_madhyam_count`] || 0), 0);
  const overdue_madhyam_amount = ['1yr', '2yr', '3yr', '4yr', '5yr', 'above5yr'].reduce((s, p) => s + (grandTotal[`${p}_madhyam_amount`] || 0), 0);

  setCell(currentExcelRow, 0, '१)', countStyle);
  setCell(currentExcelRow, 1, 'अल्पमुदती कर्ज', categoryStyle);
  setCell(currentExcelRow, 2, grandTotal.total_alp_count || 0, countStyle);
  setCell(currentExcelRow, 3, grandTotal.total_alp_amount || 0, amountStyle, '#,##,##0');
  setCell(currentExcelRow, 4, overdue_alp_count || 0, countStyle);
  setCell(currentExcelRow, 5, overdue_alp_amount || 0, amountStyle, '#,##,##0');
  setCell(currentExcelRow, 6, grandTotal.overdueInterest_alp_amount || 0, amountStyle, '#,##,##0');
  currentExcelRow += 1;

  setCell(currentExcelRow, 0, '२)', countStyle);
  setCell(currentExcelRow, 1, 'मध्यम मुदती कर्ज', categoryStyle);
  setCell(currentExcelRow, 2, grandTotal.total_madhyam_count || 0, countStyle);
  setCell(currentExcelRow, 3, grandTotal.total_madhyam_amount || 0, amountStyle, '#,##,##0');
  setCell(currentExcelRow, 4, overdue_madhyam_count || 0, countStyle);
  setCell(currentExcelRow, 5, overdue_madhyam_amount || 0, amountStyle, '#,##,##0');
  setCell(currentExcelRow, 6, grandTotal.overdueInterest_madhyam_amount || 0, amountStyle, '#,##,##0');
  currentExcelRow += 1;

  setCell(currentExcelRow, 0, '', totalCountStyle);
  setCell(currentExcelRow, 1, 'एकूण बेरीज :-', categoryStyleTotal);
  setCell(currentExcelRow, 2, (grandTotal.total_alp_count || 0) + (grandTotal.total_madhyam_count || 0), totalCountStyle);
  setCell(currentExcelRow, 3, (grandTotal.total_alp_amount || 0) + (grandTotal.total_madhyam_amount || 0), totalAmountStyle, '#,##,##0');
  setCell(currentExcelRow, 4, overdue_alp_count + overdue_madhyam_count, totalCountStyle);
  setCell(currentExcelRow, 5, overdue_alp_amount + overdue_madhyam_amount, totalAmountStyle, '#,##,##0');
  setCell(currentExcelRow, 6, (grandTotal.overdueInterest_alp_amount || 0) + (grandTotal.overdueInterest_madhyam_amount || 0), totalAmountStyle, '#,##,##0');

  ws['!merges'] = merges;
  ws['!cols'] = [{ wch: 8 }, { wch: 26 }, ...Array(18).fill({ wch: 14 })];
  ws['!ref'] = `A1:${XLSXStyle.utils.encode_cell({ r: currentExcelRow + 1, c: 19 })}`;
  return ws;
};
