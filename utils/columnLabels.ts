import { CustomRegisterColumn } from '../types';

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
  if (
    /(रक्कम|पैसे|रुपये|पोती|पोते|वजन|क्विंटल|दर|संख्या|नग|किंमत|एकर|हेक्टर|आराजी|एकूण|जमा|बाकी|amount|qty|quantity|bags|weight|qtl|price|rate|total|count|area|rs|₹)/i.test(
      s
    )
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
