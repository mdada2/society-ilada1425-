import XLSXStyle from 'xlsx-js-style';
import type { SalaryStatementSettings, StaffMemberProfile, StaffSalary } from '../types';
import { saveWorkbookBlob } from './reportExcelBuilders';

export type SalaryStatementFormat = 'regular' | 'daily_wage';
export type SalaryNumeralStyle = 'mr' | 'en';
export type SalaryPeriodScope = 'single_month' | 'yearly' | 'all_months';

export const doesSalaryMatchYearFilter = (monthStr: string, yearFilter: string): boolean => {
  if (!monthStr || !yearFilter) return true;
  if (yearFilter.startsWith('FY:')) {
    const startYr = Number(yearFilter.slice(3, 7));
    if (!Number.isFinite(startYr)) return true;
    const fromMonth = `${startYr}-04`;
    const toMonth = `${startYr + 1}-03`;
    return monthStr >= fromMonth && monthStr <= toMonth;
  }
  return monthStr.startsWith(`${yearFilter}-`);
};

export const buildAvailableYearFilterOptions = (
  records: StaffSalary[],
  numeralStyle: SalaryNumeralStyle
): Array<{ value: string; label: string }> => {
  const calendarYears = new Set<number>();
  const fyStartYears = new Set<number>();
  const now = new Date();
  const curYr = now.getFullYear();
  calendarYears.add(curYr);
  fyStartYears.add(now.getMonth() < 3 ? curYr - 1 : curYr);

  records.forEach(r => {
    const [yStr, mStr] = (r.month || '').split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    if (Number.isFinite(y) && y > 1990) {
      calendarYears.add(y);
      if (Number.isFinite(m) && m >= 1 && m <= 12) {
        fyStartYears.add(m <= 3 ? y - 1 : y);
      }
    }
  });

  const fyOptions = Array.from(fyStartYears)
    .sort((a, b) => b - a)
    .map(y => {
      const nextShort = String(y + 1).slice(-2);
      const disp = formatSalaryTextByNumeralStyle(`${y}-${nextShort}`, numeralStyle);
      return { value: `FY:${y}-${nextShort}`, label: `आर्थिक वर्ष ${disp} (एप्रिल-मार्च)` };
    });

  const calOptions = Array.from(calendarYears)
    .sort((a, b) => b - a)
    .map(y => ({
      value: String(y),
      label: `सन ${formatSalaryTextByNumeralStyle(y, numeralStyle)} (जाने-डिसें)`
    }));

  return [...fyOptions, ...calOptions];
};

export const SALARY_MARATHI_MONTHS: Record<string, string> = {
  '01': 'जानेवारी',
  '02': 'फेब्रुवारी',
  '03': 'मार्च',
  '04': 'एप्रिल',
  '05': 'मे',
  '06': 'जून',
  '07': 'जुलै',
  '08': 'ऑगस्ट',
  '09': 'सप्टेंबर',
  '10': 'ऑक्टोबर',
  '11': 'नोव्हेंबर',
  '12': 'डिसेंबर'
};

export const SALARY_DESIGNATION_PRESETS = [
  'प्रभारी सचिव',
  'केंद्र प्रमुख',
  'ऑपरेटर',
  'रोजनदार',
  'व्यवस्थापक',
  'लेखापाल',
  'लिपिक',
  'शिपाई'
];

export const DEFAULT_SALARY_STATEMENT_SETTINGS: Required<SalaryStatementSettings> = {
  societyTitle: 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्या. ईळदा र.नं.१४२५',
  bankBranch: 'केशोरी',
  defaultChequeNo: '',
  pfAccountNo: 'भविष्य निधी खाते क्र. 18',
  defaultNumeralStyle: 'mr'
};

const MARATHI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export const toMarathiDigits = (value: string | number): string => {
  return String(value ?? '').replace(/\d/g, d => MARATHI_DIGITS[Number(d)] ?? d);
};

export const normalizeSalaryDigits = (value: string | number): string => {
  return String(value ?? '').replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966));
};

export const formatSalaryTextByNumeralStyle = (
  value: string | number,
  numeralStyle: SalaryNumeralStyle
): string => {
  const clean = normalizeSalaryDigits(value);
  return numeralStyle === 'mr' ? toMarathiDigits(clean) : clean;
};

export const formatSalaryAmount = (
  amount: number,
  numeralStyle: SalaryNumeralStyle,
  options?: { zeroAsPlainZero?: boolean; decimals?: number }
): string => {
  const decimals = options?.decimals ?? 2;
  const safeAmt = Number.isFinite(amount) ? amount : 0;
  if (options?.zeroAsPlainZero && Math.abs(safeAmt) < 0.005) {
    return numeralStyle === 'mr' ? '०' : '0';
  }
  const formatted = safeAmt.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
  return numeralStyle === 'mr' ? toMarathiDigits(formatted) : formatted;
};

export const formatSalaryMonthLabel = (
  monthStr: string,
  numeralStyle: SalaryNumeralStyle,
  includeYear = true
): string => {
  if (!monthStr) return '-';
  const parts = monthStr.split('-');
  if (parts.length !== 2) return formatSalaryTextByNumeralStyle(monthStr, numeralStyle);
  const [yr, m] = parts;
  const monthMr = SALARY_MARATHI_MONTHS[m] || m;
  if (!includeYear) return monthMr;
  const yrDisp = numeralStyle === 'mr' ? toMarathiDigits(yr) : yr;
  return `${monthMr} ${yrDisp}`;
};

export const formatAccountNumberForDisplay = (
  accountNo: string,
  numeralStyle: SalaryNumeralStyle
): string => {
  const raw = String(accountNo || '').trim();
  if (!raw || raw === '-') return '-';
  return numeralStyle === 'mr' ? toMarathiDigits(normalizeSalaryDigits(raw)) : normalizeSalaryDigits(raw);
};

export const cleanDesignationLabel = (designation: string): string => {
  const raw = String(designation || '').trim();
  if (!raw) return '-';
  const marathiInside = raw.match(/\(([^)]+)\)/)?.[1]?.trim();
  if (marathiInside && /[\u0900-\u097F]/.test(marathiInside)) {
    return marathiInside;
  }
  return raw;
};

/**
 * Society staff designation order:
 * 1. व्यवस्थापक / प्रभारी सचिव / सचिव
 * 2. लिपिक / लेखापाल
 * 3. केंद्र प्रमुख
 * 4. ऑपरेटर
 * 5. रोजनदार / शिपाई / सुरक्षा रक्षक
 * 6. इतर
 */
export const getDesignationSortRank = (designation: string): number => {
  const cleaned = cleanDesignationLabel(designation).toLowerCase().trim();
  const raw = String(designation || '').toLowerCase().trim();
  const combined = `${cleaned} ${raw}`;
  if (/(प्रभारी\s*सचिव|सचिव|व्यवस्थापक|secretary|manager)/.test(combined)) return 1;
  if (/(लिपिक|लेखापाल|clerk|accountant)/.test(combined)) return 2;
  if (/(केंद्र\s*प्रमुख|center|kendra)/.test(combined)) return 3;
  if (/(ऑपरेटर|सुपरवायझर|संगणक|operator)/.test(combined)) return 4;
  if (/(रोजनदार|शिपाई|सुरक्षा|मजूर|daily|worker|peon|guard)/.test(combined)) return 5;
  return 6;
};

export const compareSalariesByDesignation = (
  a: StaffSalary,
  b: StaffSalary,
  monthOrder: 'asc' | 'desc' = 'asc'
): number => {
  const rankDiff = getDesignationSortRank(a.designation) - getDesignationSortRank(b.designation);
  if (rankDiff !== 0) return rankDiff;
  const monthCmp =
    monthOrder === 'desc' ? b.month.localeCompare(a.month) : a.month.localeCompare(b.month);
  if (monthCmp !== 0) return monthCmp;
  const tsDiff = (a.timestamp || 0) - (b.timestamp || 0);
  if (tsDiff !== 0) return tsDiff;
  return a.employeeName.trim().localeCompare(b.employeeName.trim(), ['mr', 'en']);
};

export interface SalaryStatementTotals {
  totalPresentDays: number;
  totalGross: number;
  totalDeductions: number;
  totalNetPayable: number;
}

export const computeSalaryStatementTotals = (records: StaffSalary[]): SalaryStatementTotals => {
  return records.reduce(
    (acc, r) => {
      const gross = Number(r.grossSalary) || 0;
      const ded = Number(r.deductions) || 0;
      const net = Number.isFinite(Number(r.netPayable)) ? Number(r.netPayable) : Math.max(0, gross - ded);
      const days = Number(r.presentDays) || 0;
      return {
        totalPresentDays: acc.totalPresentDays + days,
        totalGross: acc.totalGross + gross,
        totalDeductions: acc.totalDeductions + ded,
        totalNetPayable: acc.totalNetPayable + net
      };
    },
    { totalPresentDays: 0, totalGross: 0, totalDeductions: 0, totalNetPayable: 0 }
  );
};

export interface BuildSalaryExcelParams {
  records: StaffSalary[];
  statementFormat: SalaryStatementFormat;
  numeralStyle: SalaryNumeralStyle;
  periodScope: SalaryPeriodScope;
  filterMonth: string;
  filterYear?: string;
  employeeFilter: string;
  statementSettings: SalaryStatementSettings;
  chequeNoOverride?: string;
}

export const buildSalaryStatementPeriodText = (
  periodScope: SalaryPeriodScope,
  filterMonth: string,
  employeeFilter: string,
  numeralStyle: SalaryNumeralStyle,
  filterYear?: string
): string => {
  let basePeriod = '';
  if (periodScope === 'all_months') {
    basePeriod = 'सर्व महिने एकत्रित पगार स्टेटमेंट';
  } else if (periodScope === 'yearly') {
    const yr = filterYear || String(new Date().getFullYear());
    if (yr.startsWith('FY:')) {
      basePeriod = `आर्थिक वर्ष ${formatSalaryTextByNumeralStyle(yr.slice(3), numeralStyle)} पगार स्टेटमेंट`;
    } else {
      basePeriod = `सन ${formatSalaryTextByNumeralStyle(yr, numeralStyle)} पगार स्टेटमेंट`;
    }
  } else {
    basePeriod = `माहे ${formatSalaryMonthLabel(filterMonth, numeralStyle, true)}`;
  }

  if (employeeFilter && employeeFilter !== 'All') {
    return `${basePeriod} (${employeeFilter})`;
  }
  return basePeriod;
};

export const buildSalaryStatementWorkbook = ({
  records,
  statementFormat,
  numeralStyle,
  periodScope,
  filterMonth,
  filterYear,
  employeeFilter,
  statementSettings,
  chequeNoOverride
}: BuildSalaryExcelParams) => {
  const societyTitle = (
    statementSettings.societyTitle || DEFAULT_SALARY_STATEMENT_SETTINGS.societyTitle
  ).trim();
  const bankBranch = (
    statementSettings.bankBranch || DEFAULT_SALARY_STATEMENT_SETTINGS.bankBranch
  ).trim();
  const pfAccountNo = (
    statementSettings.pfAccountNo ?? DEFAULT_SALARY_STATEMENT_SETTINGS.pfAccountNo
  ).trim();
  const chequeNo = (chequeNoOverride ?? statementSettings.defaultChequeNo ?? '').trim();

  const periodText = buildSalaryStatementPeriodText(
    periodScope,
    filterMonth,
    employeeFilter,
    numeralStyle,
    filterYear
  );
  const chequeDisplay = chequeNo
    ? `चेक क्र. ${formatSalaryTextByNumeralStyle(chequeNo, numeralStyle)}`
    : 'चेक क्र.';
  const titleLine = societyTitle.startsWith('संस्थेचे नाव')
    ? formatSalaryTextByNumeralStyle(societyTitle, numeralStyle)
    : `संस्थेचे नाव :- ${formatSalaryTextByNumeralStyle(societyTitle, numeralStyle)}`;

  const totals = computeSalaryStatementTotals(records);
  const includeYearInRowMonth = periodScope !== 'single_month';

  const headers =
    statementFormat === 'daily_wage'
      ? ['अ. क्र.', 'कर्मचाऱ्याचे नाव', 'पद', 'माहे', 'हजर दिवस', 'एकूण रोजनदारी', 'निव्वळ देय रोजनदारी', 'बचत खाते क्रमांक']
      : ['अ. क्र.', 'कर्मचाऱ्याचे नाव', 'पद', 'माहे', 'एकूण पगार', 'भविष्य निधी सेक्युरिटी', 'निव्वळ देय पगार', 'बचत खाते क्रमांक'];

  const colCount = headers.length; // 8 columns (A..H)
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: Array<{ hpt: number }> = [];

  const thinBorder = {
    top: { style: 'thin', color: { rgb: '000000' } },
    bottom: { style: 'thin', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } },
    right: { style: 'thin', color: { rgb: '000000' } }
  };

  const setCell = (r: number, c: number, v: any, s: any, t?: 's' | 'n') => {
    const ref = XLSXStyle.utils.encode_cell({ r, c });
    ws[ref] = {
      v: v ?? '',
      t: t || (typeof v === 'number' ? 'n' : 's'),
      s
    };
  };

  // Row 0: Society Title (Merged A1:H1)
  const titleStyle = {
    font: { name: 'Nirmala UI', sz: 14, bold: true, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center' }
  };
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } });
  setCell(0, 0, titleLine, titleStyle, 's');
  for (let c = 1; c < colCount; c++) setCell(0, c, '', titleStyle, 's');
  rowHeights.push({ hpt: 28 });

  // Row 1: Sub-header (Bank Branch | Month | Cheque No)
  const subLeftStyle = {
    font: { name: 'Nirmala UI', sz: 11, bold: false, color: { rgb: '000000' } },
    alignment: { horizontal: 'left', vertical: 'center' }
  };
  const subCenterStyle = {
    font: { name: 'Nirmala UI', sz: 11, bold: true, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center' }
  };
  const subRightStyle = {
    font: { name: 'Nirmala UI', sz: 11, bold: false, color: { rgb: '000000' } },
    alignment: { horizontal: 'left', vertical: 'center' }
  };
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 1 } });
  merges.push({ s: { r: 1, c: 2 }, e: { r: 1, c: 4 } });
  merges.push({ s: { r: 1, c: 5 }, e: { r: 1, c: 7 } });
  setCell(1, 0, `बँक शाखा :- ${bankBranch}`, subLeftStyle, 's');
  setCell(1, 1, '', subLeftStyle, 's');
  setCell(1, 2, periodText, subCenterStyle, 's');
  setCell(1, 3, '', subCenterStyle, 's');
  setCell(1, 4, '', subCenterStyle, 's');
  setCell(1, 5, chequeDisplay, subRightStyle, 's');
  setCell(1, 6, '', subRightStyle, 's');
  setCell(1, 7, '', subRightStyle, 's');
  rowHeights.push({ hpt: 22 });

  // Row 2: Column Headers
  const headerStyle = {
    font: { name: 'Nirmala UI', sz: 11, bold: true, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    fill: { fgColor: { rgb: 'F8FAFC' } },
    border: thinBorder
  };
  headers.forEach((h, c) => setCell(2, c, h, headerStyle, 's'));
  rowHeights.push({ hpt: 32 });

  // Rows 3+: Employee Data Rows
  let curRow = 3;
  records.forEach((rec, idx) => {
    const gross = Number(rec.grossSalary) || 0;
    const ded = Number(rec.deductions) || 0;
    const net = Number.isFinite(Number(rec.netPayable)) ? Number(rec.netPayable) : Math.max(0, gross - ded);
    const days = Number(rec.presentDays) || 0;
    const serialStr = numeralStyle === 'mr' ? toMarathiDigits(idx + 1) : String(idx + 1);
    const monthStr = formatSalaryMonthLabel(rec.month, numeralStyle, includeYearInRowMonth);
    const accDisplay = formatAccountNumberForDisplay(rec.accountNumber, numeralStyle);

    const centerCellStyle = {
      font: { name: 'Nirmala UI', sz: 10.5, color: { rgb: '000000' } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: thinBorder
    };
    const nameCellStyle = {
      font: { name: 'Nirmala UI', sz: 10.5, color: { rgb: '000000' } },
      alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
      border: thinBorder
    };
    const rightCellStyle = (numFmt?: string) => ({
      font: { name: 'Nirmala UI', sz: 10.5, color: { rgb: '000000' } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: thinBorder,
      ...(numFmt ? { numFmt } : {})
    });

    setCell(curRow, 0, serialStr, centerCellStyle, 's');
    setCell(curRow, 1, rec.employeeName, nameCellStyle, 's');
    setCell(curRow, 2, cleanDesignationLabel(rec.designation), centerCellStyle, 's');
    setCell(curRow, 3, monthStr, centerCellStyle, 's');

    if (statementFormat === 'daily_wage') {
      if (numeralStyle === 'en') {
        setCell(curRow, 4, days > 0 ? days : '', centerCellStyle, days > 0 ? 'n' : 's');
        setCell(curRow, 5, gross, rightCellStyle('#,##0.00'), 'n');
        setCell(curRow, 6, net, rightCellStyle('#,##0.00'), 'n');
      } else {
        setCell(
          curRow,
          4,
          days > 0 ? toMarathiDigits(days) : '-',
          centerCellStyle,
          's'
        );
        setCell(curRow, 5, formatSalaryAmount(gross, 'mr'), rightCellStyle(), 's');
        setCell(curRow, 6, formatSalaryAmount(net, 'mr'), rightCellStyle(), 's');
      }
      setCell(curRow, 7, accDisplay, centerCellStyle, 's');
    } else {
      if (numeralStyle === 'en') {
        setCell(curRow, 4, gross, rightCellStyle('#,##0.00'), 'n');
        setCell(
          curRow,
          5,
          ded === 0 ? 0 : ded,
          rightCellStyle(ded === 0 ? '0' : '#,##0.00'),
          'n'
        );
        setCell(curRow, 6, net, rightCellStyle('#,##0.00'), 'n');
      } else {
        setCell(curRow, 4, formatSalaryAmount(gross, 'mr'), rightCellStyle(), 's');
        setCell(
          curRow,
          5,
          formatSalaryAmount(ded, 'mr', { zeroAsPlainZero: true }),
          ded === 0 ? centerCellStyle : rightCellStyle(),
          's'
        );
        setCell(curRow, 6, formatSalaryAmount(net, 'mr'), rightCellStyle(), 's');
      }
      setCell(curRow, 7, accDisplay, centerCellStyle, 's');
    }

    rowHeights.push({ hpt: 22 });
    curRow++;
  });

  // Total Row (एकूण:-)
  const totalLabelStyle = {
    font: { name: 'Nirmala UI', sz: 11, bold: true, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center' },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    border: thinBorder
  };
  const totalNumStyle = (numFmt?: string) => ({
    font: { name: 'Nirmala UI', sz: 11, bold: true, color: { rgb: '000000' } },
    alignment: { horizontal: 'right', vertical: 'center' },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    border: thinBorder,
    ...(numFmt ? { numFmt } : {})
  });

  setCell(curRow, 0, '', totalLabelStyle, 's');
  setCell(curRow, 1, 'एकूण:-', totalLabelStyle, 's');
  setCell(curRow, 2, '', totalLabelStyle, 's');
  setCell(curRow, 3, '', totalLabelStyle, 's');

  if (statementFormat === 'daily_wage') {
    if (numeralStyle === 'en') {
      setCell(
        curRow,
        4,
        totals.totalPresentDays > 0 ? totals.totalPresentDays : '',
        totalLabelStyle,
        totals.totalPresentDays > 0 ? 'n' : 's'
      );
      setCell(curRow, 5, totals.totalGross, totalNumStyle('#,##0.00'), 'n');
      setCell(curRow, 6, totals.totalNetPayable, totalNumStyle('#,##0.00'), 'n');
    } else {
      setCell(
        curRow,
        4,
        totals.totalPresentDays > 0 ? toMarathiDigits(totals.totalPresentDays) : '',
        totalLabelStyle,
        's'
      );
      setCell(curRow, 5, formatSalaryAmount(totals.totalGross, 'mr'), totalNumStyle(), 's');
      setCell(curRow, 6, formatSalaryAmount(totals.totalNetPayable, 'mr'), totalNumStyle(), 's');
    }
    setCell(curRow, 7, '', totalLabelStyle, 's');
  } else {
    if (numeralStyle === 'en') {
      setCell(curRow, 4, totals.totalGross, totalNumStyle('#,##0.00'), 'n');
      setCell(curRow, 5, totals.totalDeductions, totalNumStyle('#,##0.00'), 'n');
      setCell(curRow, 6, totals.totalNetPayable, totalNumStyle('#,##0.00'), 'n');
    } else {
      setCell(curRow, 4, formatSalaryAmount(totals.totalGross, 'mr'), totalNumStyle(), 's');
      setCell(curRow, 5, formatSalaryAmount(totals.totalDeductions, 'mr'), totalNumStyle(), 's');
      setCell(curRow, 6, formatSalaryAmount(totals.totalNetPayable, 'mr'), totalNumStyle(), 's');
    }
    setCell(curRow, 7, '', totalLabelStyle, 's');
  }
  rowHeights.push({ hpt: 24 });
  curRow++;

  // Footer PF Row when regular statement has PF account / deductions > 0
  if (statementFormat === 'regular' && (totals.totalDeductions > 0 || pfAccountNo)) {
    const pfLabelStyle = {
      font: { name: 'Nirmala UI', sz: 11, bold: true, underline: true, color: { rgb: '000000' } },
      alignment: { horizontal: 'left', vertical: 'center' }
    };
    const pfAmountTitleStyle = {
      font: { name: 'Nirmala UI', sz: 11, bold: true, color: { rgb: '000000' } },
      alignment: { horizontal: 'right', vertical: 'center' }
    };
    const pfAmountStyle = (numFmt?: string) => ({
      font: { name: 'Nirmala UI', sz: 11, bold: true, color: { rgb: '000000' } },
      alignment: { horizontal: 'right', vertical: 'center' },
      ...(numFmt ? { numFmt } : {})
    });

    rowHeights.push({ hpt: 12 });
    curRow++; // 1 spacer row just like Excel screenshot

    merges.push({ s: { r: curRow, c: 0 }, e: { r: curRow, c: 2 } });
    setCell(curRow, 0, formatSalaryTextByNumeralStyle(pfAccountNo || 'भविष्य निधी खाते क्र. 18', numeralStyle), pfLabelStyle, 's');
    setCell(curRow, 3, 'रक्कम-', pfAmountTitleStyle, 's');
    if (numeralStyle === 'en') {
      setCell(curRow, 4, totals.totalDeductions, pfAmountStyle('#,##0.00'), 'n');
    } else {
      setCell(curRow, 4, formatSalaryAmount(totals.totalDeductions, 'mr'), pfAmountStyle(), 's');
    }
    rowHeights.push({ hpt: 22 });
    curRow++;
  }

  ws['!merges'] = merges;
  ws['!rows'] = rowHeights;
  ws['!ref'] = `A1:${XLSXStyle.utils.encode_col(colCount - 1)}${curRow}`;
  ws['!cols'] = [
    { wch: 7 },   // अ. क्र.
    { wch: 28 },  // कर्मचाऱ्याचे नाव
    { wch: 16 },  // पद
    { wch: includeYearInRowMonth ? 15 : 11 }, // माहे
    { wch: statementFormat === 'daily_wage' ? 11 : 15 }, // हजर दिवस / एकूण पगार
    { wch: statementFormat === 'daily_wage' ? 15 : 18 }, // एकूण रोजनदारी / भविष्य निधी सेक्युरिटी
    { wch: 16 },  // निव्वळ देय पगार / रोजनदारी
    { wch: 22 }   // बचत खाते क्रमांक
  ];

  // Page setup: A4 landscape clean fit
  ws['!pageSetup'] = { orientation: 'landscape', fitToWidth: 1, fitToHeight: 1 };

  const wb = XLSXStyle.utils.book_new();
  const sheetName =
    statementFormat === 'daily_wage' ? 'रोजनदार पत्रक' : 'पगार पत्रक';
  XLSXStyle.utils.book_append_sheet(wb, ws, sheetName);

  const safePeriod =
    periodScope === 'all_months'
      ? 'All_Months'
      : periodScope === 'yearly'
      ? (filterYear || 'Year').replace(/[^A-Za-z0-9-]/g, '_')
      : filterMonth.replace(/[^0-9-]/g, '_');
  const filePrefix = statementFormat === 'daily_wage' ? 'DailyWage_Statement' : 'Salary_Statement';
  const filename = `${filePrefix}_${safePeriod}.xlsx`;

  return { wb, filename, totals };
};

export const exportSalaryStatementExcel = async (params: BuildSalaryExcelParams) => {
  const { wb, filename } = buildSalaryStatementWorkbook(params);
  await saveWorkbookBlob(wb, filename);
  return filename;
};

/**
 * Normalizes leading zeros and strings when merging Staff Master -> Monthly StaffSalary records.
 */
export const buildDraftSalaryFromProfile = (
  profile: StaffMemberProfile,
  month: string,
  statementSettings?: SalaryStatementSettings
): StaffSalary => {
  const defaultDays = profile.employeeType === 'Daily Wage' ? 26 : 0;
  const rate = Number(profile.dailyRate) || 0;
  const gross =
    profile.employeeType === 'Daily Wage' && rate > 0 && defaultDays > 0
      ? rate * defaultDays
      : Number(profile.defaultGrossSalary) || 0;
  const ded = Number(profile.defaultDeductions) || 0;
  const net = Math.max(0, gross - ded);
  const now = Date.now();
  return {
    id: `sal_${now}_${Math.random().toString(36).slice(2, 6)}`,
    employeeName: profile.employeeName.trim(),
    designation: profile.designation.trim(),
    employeeType: profile.employeeType,
    month,
    ...(defaultDays > 0 ? { presentDays: defaultDays } : {}),
    ...(rate > 0 ? { dailyRate: rate } : {}),
    grossSalary: gross,
    deductions: ded,
    netPayable: net,
    accountNumber: normalizeSalaryDigits(profile.accountNumber).trim(),
    paymentDate: `${month}-01`,
    paymentStatus: 'Pending',
    paymentMode: 'Bank Transfer',
    bankBranch: statementSettings?.bankBranch || DEFAULT_SALARY_STATEMENT_SETTINGS.bankBranch,
    chequeNo: statementSettings?.defaultChequeNo || '',
    remarks: '',
    timestamp: now
  };
};
