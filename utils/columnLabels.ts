import { CustomRegisterColumn, CustomRegisterRow } from '../types';

/**
 * Resolves a table column's display header using Settings.columnLabelOverrides.
 */
export const resolveColumnLabel = (
  defaultLabel: string,
  overrides?: Record<string, string>
): string => {
  if (!overrides) return defaultLabel;
  const exact = overrides[defaultLabel];
  if (exact && exact.trim()) return exact.trim();
  const targetNorm = defaultLabel.trim().toLowerCase();
  for (const [k, v] of Object.entries(overrides)) {
    if (k.trim().toLowerCase() === targetNorm && v.trim()) {
      return v.trim();
    }
  }
  return defaultLabel;
};

/**
 * Infers input data type ('date' | 'number' | 'text') from Marathi or English column label.
 */
export const inferCustomColumnType = (label: string): CustomRegisterColumn['type'] => {
  const s = label.trim().toLowerCase();
  if (/(दिनांक|तारीख|मुदत|date|dob)/i.test(s)) return 'date';
  if (/(शेतकऱ्याचे\s*नाव|शेतकरी\s*नाव|farmer\s*name)/i.test(s)) {
    return 'farmer';
  }
  if (/(सभासदाचे\s*नाव|सभासद\s*नाव|खातेदार|कर्जदार|member\s*name)/i.test(s)) {
    return 'member';
  }
  if (
    /(रक्कम|पैसे|रुपये|पोती|पोते|वजन|क्विंटल|दर|संख्या|नग|किंमत|एकर|हेक्टर|आराजी|एकूण|जमा|बाकी|थकबाकी|कर्ज|मुद्दल|व्याज|शेअर्स|शेअर|भागभांडवल|बचत|ठेव|टक्के|टक्केवारी|कमिशन|सरासरी|%|amount|qty|quantity|bags|weight|qtl|price|rate|total|count|area|hector|hectare|acre|acres|loan|principal|interest|share|shares|saving|savings|fd|due|balance|percent|pct|avg|rs|₹)/i.test(
      s
    ) &&
    !/(खाते\s*क्र|account\s*no|खाते\s*नंबर|दिनांक|तारीख|date)/i.test(s)
  ) {
    return 'number';
  }
  return 'text';
};

export const buildCustomColumnsFromLabels = (labels: string[]): CustomRegisterColumn[] => {
  const seenKeys = new Set<string>();
  return labels
    .map(l => l.trim())
    .filter(Boolean)
    .map((label, idx) => {
      const baseSlug =
        label
          .toLowerCase()
          .replace(/[^a-z0-9\u0900-\u097f]+/g, '_')
          .replace(/^_+|_+$/g, '') || `col_${idx + 1}`;
      let key = `c_${idx + 1}_${baseSlug.slice(0, 18)}`;
      while (seenKeys.has(key)) {
        key = `${key}_${idx + 1}`;
      }
      seenKeys.add(key);
      return {
        id: `col_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        key,
        label,
        type: inferCustomColumnType(label)
      };
    });
};

export const isCalculableColumn = (col: CustomRegisterColumn): boolean =>
  col.type === 'number' || col.type === 'formula';

export const isPercentFormulaCol = (col: CustomRegisterColumn): boolean =>
  col.type === 'formula' &&
  (col.formula?.op === 'percent_share' || col.formula?.op === 'share_of_total' || col.suffix === '%');

const roundSmart = (val: number, decimals = 2): number => {
  if (!Number.isFinite(val)) return 0;
  const factor = Math.pow(10, Math.max(0, Math.min(4, decimals)));
  return Math.round(val * factor) / factor;
};

/**
 * Computes all formula columns for a single row (supports chained formulas safely).
 */
export const evaluateCustomRowValues = (
  columns: CustomRegisterColumn[],
  rawValues: Record<string, string | number>,
  columnSumsForShare?: Record<string, number>
): Record<string, string | number> => {
  const out: Record<string, string | number> = { ...rawValues };
  columns.forEach(c => {
    if (c.type === 'number') {
      const n = Number(rawValues[c.key]);
      out[c.key] = Number.isFinite(n) ? n : 0;
    }
  });

  const formulaCols = columns.filter(c => c.type === 'formula' && c.formula?.colAKey);
  // Up to N passes resolves chained formulas without infinite recursion.
  for (let pass = 0; pass < Math.max(1, formulaCols.length); pass++) {
    formulaCols.forEach(c => {
      const f = c.formula!;
      const a = Number(out[f.colAKey]) || 0;
      const b = f.colBKey ? Number(out[f.colBKey]) || 0 : Number(f.constantB) || 0;
      let val = 0;
      switch (f.op) {
        case 'multiply':
          val = a * b;
          break;
        case 'divide':
          val = b !== 0 ? a / b : 0;
          break;
        case 'add':
          val = a + b;
          break;
        case 'subtract':
          val = a - b;
          break;
        case 'percent_of':
          val = (a * b) / 100;
          break;
        case 'percent_share':
          val = b !== 0 ? (a / b) * 100 : 0;
          break;
        case 'share_of_total': {
          const total = columnSumsForShare?.[f.colAKey] || 0;
          val = total !== 0 ? (a / total) * 100 : 0;
          break;
        }
      }
      out[c.key] = roundSmart(val, c.decimals ?? 2);
    });
  }
  return out;
};

/**
 * Evaluates all rows (two-pass for share_of_total) plus column totals and averages.
 */
export const computeCustomRegisterTable = (
  columns: CustomRegisterColumn[],
  rows: CustomRegisterRow[]
): {
  evaluatedRows: Array<{ row: CustomRegisterRow; values: Record<string, string | number> }>;
  totals: Record<string, number>;
  averages: Record<string, number>;
} => {
  const firstPass = rows.map(row => ({
    row,
    values: evaluateCustomRowValues(columns, row.values)
  }));

  const preSums: Record<string, number> = {};
  columns.forEach(c => {
    if (c.type === 'number' || (c.type === 'formula' && c.formula?.op !== 'share_of_total')) {
      preSums[c.key] = firstPass.reduce((s, item) => s + (Number(item.values[c.key]) || 0), 0);
    }
  });

  const needsSecondPass = columns.some(
    c => c.type === 'formula' && c.formula?.op === 'share_of_total'
  );
  const evaluatedRows = needsSecondPass
    ? rows.map(row => ({
        row,
        values: evaluateCustomRowValues(columns, row.values, preSums)
      }))
    : firstPass;

  const totals: Record<string, number> = {};
  const averages: Record<string, number> = {};
  const count = evaluatedRows.length;

  columns.forEach(c => {
    if (!isCalculableColumn(c)) return;
    const rawSum = evaluatedRows.reduce((s, item) => s + (Number(item.values[c.key]) || 0), 0);
    if (c.type === 'formula' && c.formula?.op === 'percent_share') {
      const f = c.formula;
      const sumA = preSums[f.colAKey] ?? 0;
      const sumB = f.colBKey ? preSums[f.colBKey] ?? 0 : (Number(f.constantB) || 0) * Math.max(1, count);
      totals[c.key] = sumB !== 0 ? roundSmart((sumA / sumB) * 100, c.decimals ?? 2) : 0;
      averages[c.key] = count > 0 ? roundSmart(rawSum / count, c.decimals ?? 2) : 0;
    } else if (c.type === 'formula' && c.formula?.op === 'share_of_total') {
      const baseSum = preSums[c.formula.colAKey] ?? 0;
      totals[c.key] = baseSum !== 0 ? 100 : 0;
      averages[c.key] = count > 0 && baseSum !== 0 ? roundSmart(100 / count, c.decimals ?? 2) : 0;
    } else {
      totals[c.key] = roundSmart(rawSum, c.decimals ?? 2);
      averages[c.key] = count > 0 ? roundSmart(rawSum / count, 2) : 0;
    }
  });

  return { evaluatedRows, totals, averages };
};

/**
 * Moves a custom register column from `fromIdx` to `toIdx` while returning a new array.
 * Returns the original array unchanged if either index is out of bounds or equal.
 */
export const reorderCustomColumns = (
  columns: CustomRegisterColumn[],
  fromIdx: number,
  toIdx: number
): CustomRegisterColumn[] => {
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= columns.length ||
    toIdx >= columns.length
  ) {
    return columns;
  }
  const next = [...columns];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
};

export const getColumnLetter = (index: number): string => {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
};

export const formatFormulaDescription = (
  col: CustomRegisterColumn,
  columns: CustomRegisterColumn[]
): string => {
  if (col.type !== 'formula' || !col.formula) return '';
  const f = col.formula;
  const idxA = columns.findIndex(c => c.key === f.colAKey);
  const colA = idxA >= 0 ? `[${getColumnLetter(idxA)}] ${columns[idxA].label}` : 'रकाना १';
  const idxB = f.colBKey ? columns.findIndex(c => c.key === f.colBKey) : -1;
  const colB = f.colBKey
    ? idxB >= 0
      ? `[${getColumnLetter(idxB)}] ${columns[idxB].label}`
      : 'रकाना २'
    : String(f.constantB ?? 0);
  switch (f.op) {
    case 'multiply':
      return `${colA} × ${colB}`;
    case 'divide':
      return `${colA} ÷ ${colB}`;
    case 'add':
      return `${colA} + ${colB}`;
    case 'subtract':
      return `${colA} - ${colB}`;
    case 'percent_of':
      return `${colA} चे ${colB}%`;
    case 'percent_share':
      return `(${colA} ÷ ${colB}) × 100%`;
    case 'share_of_total':
      return `(${colA} ÷ कॉलम एकूण) × 100%`;
    default:
      return '';
  }
};
