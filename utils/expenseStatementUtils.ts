import XLSXStyle from 'xlsx-js-style';
import { format } from 'date-fns';
import { TransactionType, type SocietyBank, type StaffSalary, type Transaction } from '../types';
import { saveWorkbookBlob } from './reportExcelBuilders';
import {
  DEFAULT_SALARY_STATEMENT_SETTINGS,
  doesSalaryMatchYearFilter,
  formatSalaryAmount,
  formatSalaryMonthLabel,
  formatSalaryTextByNumeralStyle,
  toMarathiDigits,
  type SalaryNumeralStyle,
  type SalaryPeriodScope
} from './salaryStatementUtils';

export interface ExpenseFilterParams {
  periodScope: SalaryPeriodScope;
  filterMonth: string;
  filterYear?: string;
  categoryFilter: string;
  paymentModeFilter: 'All' | 'Cash' | 'Bank';
  searchQuery: string;
}

export const SOCIETY_EXPENSE_CATEGORIES = [
  'Office Expenses (कार्यालयीन खर्च)',
  'Salary (पगार)',
  'Tea/Refreshment (चहा-पाणी)',
  'Stationery (स्टेशनरी)',
  'Travel (प्रवास खर्च)',
  'Maintenance (देखभाल)',
  'Electricity (वीज बिल)',
  'Audit Fees (ऑडिट फी)',
  'Other (इतर)',
];

export const isExpenseTransaction = (t: Transaction): boolean =>
  t.type === TransactionType.DEBIT &&
  (t.accountType === 'Expense' ||
    (t.accountType === 'BankTransfer' &&
      (Boolean(t.expenseCategory) || Boolean(t.details?.includes('Expense')))));

export const formatExpenseCategoryShort = (cat?: string): string => {
  const raw = String(cat || 'Other').trim();
  const marathiInside = raw.match(/\(([^)]+)\)/)?.[1]?.trim();
  if (marathiInside && /[\u0900-\u097F]/.test(marathiInside)) {
    return `${marathiInside} (${raw.split('(')[0].trim()})`;
  }
  return raw;
};

export const formatExpenseDateDisplay = (dateStr: string, numeralStyle: SalaryNumeralStyle): string => {
  if (!dateStr) return '-';
  try {
    const formatted = format(new Date(dateStr), 'dd/MM/yyyy');
    return formatSalaryTextByNumeralStyle(formatted, numeralStyle);
  } catch {
    return formatSalaryTextByNumeralStyle(dateStr, numeralStyle);
  }
};

export const doesExpenseMatchPeriod = (
  dateStr: string,
  periodScope: SalaryPeriodScope,
  filterMonth: string,
  filterYear?: string
): boolean => {
  if (!dateStr) return false;
  if (periodScope === 'all_months') return true;
  if (periodScope === 'yearly') {
    return doesSalaryMatchYearFilter(dateStr.slice(0, 7), filterYear || '');
  }
  return dateStr.startsWith(filterMonth);
};

export const filterExpenseTransactions = (
  transactions: Transaction[],
  params: ExpenseFilterParams
): Transaction[] => {
  const q = params.searchQuery.trim().toLowerCase();
  return transactions
    .filter(t => {
      if (!isExpenseTransaction(t)) return false;
      if (!doesExpenseMatchPeriod(t.date, params.periodScope, params.filterMonth, params.filterYear)) {
        return false;
      }
      if (params.categoryFilter !== 'All' && (t.expenseCategory || '') !== params.categoryFilter) {
        return false;
      }
      if (params.paymentModeFilter === 'Cash' && t.bankId) return false;
      if (params.paymentModeFilter === 'Bank' && !t.bankId) return false;
      if (q) {
        const haystack = [
          t.details || '',
          t.voucherNo || '',
          t.payeeName || '',
          t.expenseCategory || '',
          t.date || ''
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.timestamp - a.timestamp);
};

export const buildExpensePeriodText = (
  periodScope: SalaryPeriodScope,
  filterMonth: string,
  numeralStyle: SalaryNumeralStyle,
  filterYear?: string
): string => {
  if (periodScope === 'all_months') {
    return 'सर्व खर्च एकत्रित नोंदवही';
  }
  if (periodScope === 'yearly') {
    const yr = filterYear || String(new Date().getFullYear());
    if (yr.startsWith('FY:')) {
      return `आर्थिक वर्ष ${formatSalaryTextByNumeralStyle(yr.slice(3), numeralStyle)} खर्च पत्रक`;
    }
    return `सन ${formatSalaryTextByNumeralStyle(yr, numeralStyle)} खर्च पत्रक`;
  }
  return `माहे ${formatSalaryMonthLabel(filterMonth, numeralStyle, true)}`;
};

export interface ExpenseInsightsSummary {
  totalAmount: number;
  cashAmount: number;
  bankAmount: number;
  count: number;
  topCategoryName: string;
  topCategoryAmount: number;
  topCategoryShare: number;
  prevMonthAmount: number;
  changePercent: number | null;
  matchingSalariesNet: number;
  combinedOutflow: number;
}

export const computeExpenseInsights = (params: {
  allTransactions: Transaction[];
  filteredExpenses: Transaction[];
  staffSalaries: StaffSalary[];
  periodScope: SalaryPeriodScope;
  filterMonth: string;
  filterYear?: string;
}): ExpenseInsightsSummary => {
  const { allTransactions, filteredExpenses, staffSalaries, periodScope, filterMonth, filterYear } = params;

  let totalAmount = 0;
  let cashAmount = 0;
  let bankAmount = 0;
  const catMap = new Map<string, number>();

  filteredExpenses.forEach(t => {
    const amt = Number(t.amount) || 0;
    totalAmount += amt;
    if (t.bankId) bankAmount += amt;
    else cashAmount += amt;
    const label = (t.expenseCategory || 'Other').split('(')[0].trim();
    catMap.set(label, (catMap.get(label) || 0) + amt);
  });

  let topCategoryName = '-';
  let topCategoryAmount = 0;
  catMap.forEach((amt, name) => {
    if (amt > topCategoryAmount) {
      topCategoryAmount = amt;
      topCategoryName = name;
    }
  });
  const topCategoryShare = totalAmount > 0 ? Math.round((topCategoryAmount / totalAmount) * 100) : 0;

  let prevMonthAmount = 0;
  let changePercent: number | null = null;
  if (periodScope === 'single_month' && /^\d{4}-\d{2}$/.test(filterMonth)) {
    const [y, m] = filterMonth.split('-').map(Number);
    const prevDate = new Date(y, m - 2, 1);
    const prevKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    prevMonthAmount = allTransactions
      .filter(t => isExpenseTransaction(t) && t.date.startsWith(prevKey))
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    if (prevMonthAmount > 0) {
      changePercent = Math.round(((totalAmount - prevMonthAmount) / prevMonthAmount) * 100);
    }
  }

  const matchingSalariesNet = staffSalaries
    .filter(s => {
      if (periodScope === 'all_months') return true;
      if (periodScope === 'yearly') return doesSalaryMatchYearFilter(s.month, filterYear || '');
      return s.month === filterMonth;
    })
    .reduce((sum, s) => sum + (Number(s.netPayable) || 0), 0);

  return {
    totalAmount,
    cashAmount,
    bankAmount,
    count: filteredExpenses.length,
    topCategoryName,
    topCategoryAmount,
    topCategoryShare,
    prevMonthAmount,
    changePercent,
    matchingSalariesNet,
    combinedOutflow: totalAmount + matchingSalariesNet
  };
};

export interface BuildExpenseExcelParams {
  records: Transaction[];
  societyBanks: SocietyBank[];
  societyTitle?: string;
  numeralStyle: SalaryNumeralStyle;
  periodScope: SalaryPeriodScope;
  filterMonth: string;
  filterYear?: string;
}

export const resolveExpenseModeLabel = (txn: Transaction, societyBanks: SocietyBank[]): string => {
  if (!txn.bankId) return 'रोख (Cash)';
  const bank = societyBanks.find(b => b.id === txn.bankId);
  return bank ? `${bank.bankName} (${bank.accountNo})` : 'बँक खाते';
};

export const buildExpenseStatementWorkbook = ({
  records,
  societyBanks,
  societyTitle,
  numeralStyle,
  periodScope,
  filterMonth,
  filterYear
}: BuildExpenseExcelParams) => {
  const orderedRecords = [...records].sort(
    (a, b) => a.date.localeCompare(b.date) || a.timestamp - b.timestamp
  );
  const rawTitle = (societyTitle || DEFAULT_SALARY_STATEMENT_SETTINGS.societyTitle).trim();
  const titleLine = rawTitle.startsWith('संस्थेचे नाव')
    ? formatSalaryTextByNumeralStyle(rawTitle, numeralStyle)
    : `संस्थेचे नाव :- ${formatSalaryTextByNumeralStyle(rawTitle, numeralStyle)}`;
  const periodText = buildExpensePeriodText(periodScope, filterMonth, numeralStyle, filterYear);

  const headers = [
    'अ. क्र.',
    'दिनांक',
    'व्हाउचर क्र.',
    'खर्चाचा प्रकार',
    'तपशील / कोणास दिले',
    'माध्यम (रोख/बँक)',
    'रक्कम (₹)'
  ];
  const colCount = headers.length;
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

  const titleStyle = {
    font: { name: 'Nirmala UI', sz: 14, bold: true, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center' }
  };
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } });
  setCell(0, 0, titleLine, titleStyle, 's');
  for (let c = 1; c < colCount; c++) setCell(0, c, '', titleStyle, 's');
  rowHeights.push({ hpt: 28 });

  const subLeft = { font: { name: 'Nirmala UI', sz: 11, bold: true }, alignment: { horizontal: 'left', vertical: 'center' } };
  const subMid = { font: { name: 'Nirmala UI', sz: 11, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
  const subRight = { font: { name: 'Nirmala UI', sz: 11, bold: false }, alignment: { horizontal: 'right', vertical: 'center' } };
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 1 } });
  merges.push({ s: { r: 1, c: 2 }, e: { r: 1, c: 4 } });
  merges.push({ s: { r: 1, c: 5 }, e: { r: 1, c: 6 } });
  setCell(1, 0, 'कार्यालयीन खर्च रजिस्टर', subLeft, 's');
  setCell(1, 1, '', subLeft, 's');
  setCell(1, 2, periodText, subMid, 's');
  setCell(1, 3, '', subMid, 's');
  setCell(1, 4, '', subMid, 's');
  setCell(1, 5, `एकूण नोंदी: ${formatSalaryTextByNumeralStyle(orderedRecords.length, numeralStyle)}`, subRight, 's');
  setCell(1, 6, '', subRight, 's');
  rowHeights.push({ hpt: 22 });

  const headerStyle = {
    font: { name: 'Nirmala UI', sz: 11, bold: true, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    fill: { fgColor: { rgb: 'F8FAFC' } },
    border: thinBorder
  };
  headers.forEach((h, c) => setCell(2, c, h, headerStyle, 's'));
  rowHeights.push({ hpt: 28 });

  let curRow = 3;
  let totalAmount = 0;

  orderedRecords.forEach((rec, idx) => {
    const amt = Number(rec.amount) || 0;
    totalAmount += amt;

    const serialStr = numeralStyle === 'mr' ? toMarathiDigits(idx + 1) : String(idx + 1);
    const dateDisp = formatExpenseDateDisplay(rec.date, numeralStyle);
    const voucherDisp = rec.voucherNo?.trim()
      ? formatSalaryTextByNumeralStyle(rec.voucherNo.trim(), numeralStyle)
      : '-';
    const catDisp = formatExpenseCategoryShort(rec.expenseCategory);
    const cleanDetails = String(rec.details || '').replace(/\s*\(Paid via Bank\)\s*$/i, '').trim();
    const descDisp = rec.payeeName?.trim()
      ? `${rec.payeeName.trim()}${cleanDetails ? ` — ${cleanDetails}` : ''}`
      : cleanDetails || '-';
    const modeDisp = formatSalaryTextByNumeralStyle(resolveExpenseModeLabel(rec, societyBanks), numeralStyle);

    const centerStyle = {
      font: { name: 'Nirmala UI', sz: 10.5 },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: thinBorder
    };
    const leftStyle = {
      font: { name: 'Nirmala UI', sz: 10.5 },
      alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
      border: thinBorder
    };
    const amtStyle = (fmt?: string) => ({
      font: { name: 'Nirmala UI', sz: 10.5, bold: true },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: thinBorder,
      ...(fmt ? { numFmt: fmt } : {})
    });

    setCell(curRow, 0, serialStr, centerStyle, 's');
    setCell(curRow, 1, dateDisp, centerStyle, 's');
    setCell(curRow, 2, voucherDisp, centerStyle, 's');
    setCell(curRow, 3, catDisp, leftStyle, 's');
    setCell(curRow, 4, descDisp, leftStyle, 's');
    setCell(curRow, 5, modeDisp, centerStyle, 's');
    if (numeralStyle === 'en') {
      setCell(curRow, 6, amt, amtStyle('#,##0.00'), 'n');
    } else {
      setCell(curRow, 6, formatSalaryAmount(amt, 'mr'), amtStyle(), 's');
    }

    rowHeights.push({ hpt: 22 });
    curRow++;
  });

  const totalLabelStyle = {
    font: { name: 'Nirmala UI', sz: 11, bold: true },
    alignment: { horizontal: 'right', vertical: 'center' },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    border: thinBorder
  };
  const totalAmtStyle = (fmt?: string) => ({
    font: { name: 'Nirmala UI', sz: 11, bold: true },
    alignment: { horizontal: 'right', vertical: 'center' },
    fill: { fgColor: { rgb: 'F1F5F9' } },
    border: thinBorder,
    ...(fmt ? { numFmt: fmt } : {})
  });

  merges.push({ s: { r: curRow, c: 0 }, e: { r: curRow, c: 5 } });
  setCell(curRow, 0, 'एकूण खर्च :-', totalLabelStyle, 's');
  for (let c = 1; c <= 5; c++) setCell(curRow, c, '', totalLabelStyle, 's');
  if (numeralStyle === 'en') {
    setCell(curRow, 6, totalAmount, totalAmtStyle('#,##0.00'), 'n');
  } else {
    setCell(curRow, 6, formatSalaryAmount(totalAmount, 'mr'), totalAmtStyle(), 's');
  }
  rowHeights.push({ hpt: 24 });
  curRow++;

  ws['!merges'] = merges;
  ws['!rows'] = rowHeights;
  ws['!ref'] = `A1:${XLSXStyle.utils.encode_col(colCount - 1)}${curRow}`;
  ws['!cols'] = [
    { wch: 7 },  // अ. क्र.
    { wch: 13 }, // दिनांक
    { wch: 12 }, // व्हाउचर क्र.
    { wch: 24 }, // खर्चाचा प्रकार
    { wch: 32 }, // तपशील / कोणास दिले
    { wch: 22 }, // माध्यम
    { wch: 15 }  // रक्कम
  ];
  ws['!pageSetup'] = { orientation: 'landscape', fitToWidth: 1, fitToHeight: 1 };

  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, ws, 'खर्च रजिस्टर');
  const safePeriod =
    periodScope === 'all_months'
      ? 'All_Months'
      : periodScope === 'yearly'
      ? (filterYear || 'Year').replace(/[^A-Za-z0-9-]/g, '_')
      : filterMonth.replace(/[^0-9-]/g, '_');

  return { wb, filename: `Expense_Register_${safePeriod}.xlsx`, totalAmount };
};

export const exportExpenseStatementExcel = async (params: BuildExpenseExcelParams) => {
  const { wb, filename } = buildExpenseStatementWorkbook(params);
  await saveWorkbookBlob(wb, filename);
  return filename;
};

export const compressReceiptImage = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!file.type.startsWith('image/')) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxW = 1000;
        const maxH = 1200;
        let { width, height } = img;
        if (width > maxW || height > maxH) {
          const ratio = Math.min(maxW / width, maxH / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.68));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
};
