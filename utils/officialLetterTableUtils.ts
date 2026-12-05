import type { OfficialLetterTable, OfficialLetterTableRow } from '../types';

export const normalizeLetterDigits = (value: string): string => {
  return String(value || '').replace(/[०-९]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x0966 + 48));
};

export const escapeLetterHtml = (str: string): string =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/**
 * DVOT SurekhMR swaps ASCII 0-9 glyphs to Devanagari (०-९) and Unicode ०-९ glyphs to Latin (0-9).
 * Convert all digits to ASCII so DVOT renders true Marathi digits in general prose.
 */
export const toDvotMarathiHtml = (str: string): string =>
  escapeLetterHtml(normalizeLetterDigits(String(str || '')));

const SERIF_SPAN_START = `<span style="font-family: Georgia, 'Times New Roman', serif;">`;

/**
 * Preserve emails (e.g. secretaryilada1425@gmail.com) and mixed Latin+digit ID codes
 * (e.g. EELA24K10136, MH35A1234) in English serif numerals while keeping standalone
 * numbers & dates (१४२५, २०२४-२५, २९/०१/२०२५) in Marathi DVOT numerals.
 */
export const renderDvotHtmlPreservingEmailsAndCodes = (str: string): string => {
  const raw = String(str || '');
  const emailOrCodeRx =
    /([A-Za-z0-9._%+\-०-९]+@[A-Za-z0-9.\-०-९]+\.[A-Za-z]{2,})|((?=[A-Za-z0-9०-९]*[A-Za-z])(?=[A-Za-z0-9०-९]*[0-9०-९])[A-Za-z0-9०-९]+)/g;

  let out = '';
  let lastIndex = 0;
  for (const match of raw.matchAll(emailOrCodeRx)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      out += toDvotMarathiHtml(raw.slice(lastIndex, idx));
    }
    const normalizedToken = normalizeLetterDigits(match[0]);
    out += `${SERIF_SPAN_START}${escapeLetterHtml(normalizedToken)}</span>`;
    lastIndex = idx + match[0].length;
  }
  if (lastIndex < raw.length) {
    out += toDvotMarathiHtml(raw.slice(lastIndex));
  }
  return out;
};

/**
 * For table cells when numeralStyle === 'en' (matching sample PDF tables where headers are Marathi
 * and alphanumeric codes / numbers like 1, EELA24K10136, 16, 526.00 are rendered cleanly in English).
 */
export const renderEnglishTableCellHtml = (str: string): string => {
  const raw = String(str || '');
  const englishTokenRx =
    /[A-Za-z0-9._%+\-०-९]+@[A-Za-z0-9.\-०-९]+\.[A-Za-z]{2,}|-?[A-Za-z0-9०-९]+(?:[.,/:\-][A-Za-z0-9०-९]+)*/g;

  let out = '';
  let lastIndex = 0;
  for (const match of raw.matchAll(englishTokenRx)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      out += toDvotMarathiHtml(raw.slice(lastIndex, idx));
    }
    const normalizedToken = normalizeLetterDigits(match[0]);
    out += `${SERIF_SPAN_START}${escapeLetterHtml(normalizedToken)}</span>`;
    lastIndex = idx + match[0].length;
  }
  if (lastIndex < raw.length) {
    out += toDvotMarathiHtml(raw.slice(lastIndex));
  }
  return out;
};

const makeRowId = (seed = 0) => `lrow_${Date.now()}_${seed}_${Math.random().toString(36).slice(2, 6)}`;

export const createEmptyLetterTable = (enabled = false): OfficialLetterTable => ({
  enabled,
  caption: '',
  columns: ['अ.क्र.', 'तपशील', 'संख्या / वजन', 'रक्कम (₹)'],
  rows: [
    { id: makeRowId(1), cells: ['1', '', '', ''] },
    { id: makeRowId(2), cells: ['2', '', '', ''] }
  ],
  showTotalRow: true,
  totalLabel: 'एकूण -',
  totalMergeCols: 2,
  totalOverrides: {},
  numeralStyle: 'en',
  position: 'after_first_para'
});

export const createHundiSampleLetterTable = (): OfficialLetterTable => ({
  enabled: true,
  caption: '',
  columns: ['अ.क्र.', 'हुंडी क्रमांक', 'सभासद', 'वजन क्विंटल', 'किंमत'],
  rows: [
    { id: makeRowId(1), cells: ['1', 'EELA24K10136', '16', '526.00', '1209800'] },
    { id: makeRowId(2), cells: ['2', 'EELA24K10138', '03', '49.60', '114080'] }
  ],
  showTotalRow: true,
  totalLabel: 'एकूण -',
  totalMergeCols: 2,
  totalOverrides: {},
  numeralStyle: 'en',
  position: 'after_first_para'
});

export const LETTER_TABLE_PRESETS: Array<{
  key: 'hundi' | 'billing' | 'simple';
  label: string;
  build: () => OfficialLetterTable;
}> = [
  {
    key: 'hundi',
    label: 'हुंडी यादी (५ स्तंभ)',
    build: createHundiSampleLetterTable
  },
  {
    key: 'billing',
    label: 'देयक / बिल (४ स्तंभ)',
    build: () => ({
      enabled: true,
      caption: '',
      columns: ['अ.क्र.', 'तपशील', 'परिमाण / क्विंटल', 'रक्कम (₹)'],
      rows: [
        { id: makeRowId(11), cells: ['1', 'आधारभूत धान खरेदी कमिशन / हमाली', '0.00', '0'] },
        { id: makeRowId(12), cells: ['2', 'वाहतूक / गोदाम भाडे देयक', '0.00', '0'] }
      ],
      showTotalRow: true,
      totalLabel: 'एकूण -',
      totalMergeCols: 2,
      totalOverrides: {},
      numeralStyle: 'en',
      position: 'after_first_para'
    })
  },
  {
    key: 'simple',
    label: 'साधा तपशील (३ स्तंभ)',
    build: () => ({
      enabled: true,
      caption: '',
      columns: ['अ.क्र.', 'तपशील / नाव', 'शेरा / रक्कम'],
      rows: [
        { id: makeRowId(21), cells: ['1', '', ''] },
        { id: makeRowId(22), cells: ['2', '', ''] }
      ],
      showTotalRow: false,
      totalLabel: 'एकूण -',
      totalMergeCols: 1,
      totalOverrides: {},
      numeralStyle: 'en',
      position: 'after_first_para'
    })
  }
];

/**
 * Normalizes any raw/AI/stored table payload into Firestore-safe non-nested-array OfficialLetterTable.
 */
export const normalizeOfficialLetterTable = (raw: any): OfficialLetterTable | undefined => {
  if (!raw || typeof raw !== 'object') return undefined;
  const colsRaw = Array.isArray(raw.columns)
    ? raw.columns.map((c: any) => String(c ?? ''))
    : [];
  const columns = colsRaw.length > 0 ? colsRaw : ['अ.क्र.', 'तपशील', 'रक्कम'];

  const rowsRaw = Array.isArray(raw.rows) ? raw.rows : [];
  const rows: OfficialLetterTableRow[] = rowsRaw.map((r: any, idx: number) => {
    const rawCells = Array.isArray(r) ? r : Array.isArray(r?.cells) ? r.cells : [];
    const cells = columns.map((_, cIdx) => String(rawCells[cIdx] ?? ''));
    return {
      id: typeof r?.id === 'string' && r.id.trim() ? r.id.trim() : makeRowId(idx + 1),
      cells
    };
  });

  if (rows.length === 0) {
    rows.push({ id: makeRowId(1), cells: columns.map((_, cIdx) => (cIdx === 0 ? '1' : '')) });
  }

  const maxMerge = Math.max(1, columns.length - 1);
  const defaultMerge = columns.length >= 3 ? 2 : 1;
  const parsedMerge = Number(raw.totalMergeCols);
  const totalMergeCols = Number.isFinite(parsedMerge)
    ? Math.max(1, Math.min(maxMerge, Math.round(parsedMerge)))
    : defaultMerge;

  const cleanOverrides: Record<string, string> = {};
  if (raw.totalOverrides && typeof raw.totalOverrides === 'object') {
    Object.entries(raw.totalOverrides).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        cleanOverrides[String(k)] = String(v);
      }
    });
  }

  const position =
    raw.position === 'after_body' || raw.position === 'before_body' || raw.position === 'after_first_para'
      ? raw.position
      : 'after_first_para';

  return {
    enabled: Boolean(raw.enabled),
    caption: typeof raw.caption === 'string' ? raw.caption : '',
    columns,
    rows,
    showTotalRow: raw.showTotalRow !== undefined ? Boolean(raw.showTotalRow) : true,
    totalLabel: typeof raw.totalLabel === 'string' && raw.totalLabel.trim() ? raw.totalLabel : 'एकूण -',
    totalMergeCols,
    totalOverrides: cleanOverrides,
    numeralStyle: raw.numeralStyle === 'mr' ? 'mr' : 'en',
    position
  };
};

const SERIAL_HEADER_RX = /^(अ\.?\s*क्र\.?|क्र\.?|sr\.?\s*no\.?|s\.?\s*no\.?)$/i;
const PLAIN_NUMBER_RX = /^-?\d+(?:\.\d+)?$/;

export const computeOfficialLetterTableTotals = (table: OfficialLetterTable): string[] => {
  return table.columns.map((colHeader, colIdx) => {
    const manual = table.totalOverrides?.[String(colIdx)];
    if (manual !== undefined && manual.trim() !== '') {
      return manual;
    }
    if (colIdx === 0 && SERIAL_HEADER_RX.test(colHeader.trim())) {
      return '';
    }
    const nonEmpty = table.rows
      .map(r => normalizeLetterDigits((r.cells[colIdx] || '').trim()).replace(/,/g, ''))
      .filter(Boolean);

    if (nonEmpty.length === 0) return '';
    if (!nonEmpty.every(v => PLAIN_NUMBER_RX.test(v))) return '';

    let maxDecimals = 0;
    let sum = 0;
    for (const val of nonEmpty) {
      const dotIdx = val.indexOf('.');
      if (dotIdx >= 0) {
        maxDecimals = Math.max(maxDecimals, val.length - dotIdx - 1);
      }
      const n = Number(val);
      if (!Number.isFinite(n)) return '';
      sum += n;
    }

    if (maxDecimals > 0) {
      return sum.toFixed(Math.min(maxDecimals, 4));
    }
    return String(Math.round(sum));
  });
};

export const sanitizeTableForSave = (table: OfficialLetterTable): OfficialLetterTable | undefined => {
  if (!table.enabled) return undefined;
  return normalizeOfficialLetterTable(table);
};

export const renderOfficialLetterTableHtml = (
  table: OfficialLetterTable | undefined,
  fontSize: number
): string => {
  if (!table || !table.enabled || !table.columns || table.columns.length === 0) return '';

  const formatCell =
    table.numeralStyle === 'mr' ? renderDvotHtmlPreservingEmailsAndCodes : renderEnglishTableCellHtml;
  const colCount = table.columns.length;
  const mergeCols =
    colCount <= 1
      ? 0
      : Math.max(1, Math.min(table.totalMergeCols ?? (colCount >= 3 ? 2 : 1), colCount - 1));
  const totals = table.showTotalRow ? computeOfficialLetterTableTotals(table) : [];
  const tableFontSize = Math.max(11.5, fontSize - 0.5);

  const cellStyle =
    `border: 1px solid #334155; padding: 5px 8px; text-align: center; vertical-align: middle; line-height: 1.4;`;
  const headerCellStyle =
    `${cellStyle} font-weight: bold; background-color: #f8fafc; color: #0f172a;`;
  const totalCellStyle =
    `${cellStyle} font-weight: bold; background-color: #f8fafc; color: #0f172a;`;

  const captionHtml = table.caption?.trim()
    ? `<div style="text-align: center; font-weight: bold; font-size: ${tableFontSize}px; margin-bottom: 5px; color: #1e293b;">${renderDvotHtmlPreservingEmailsAndCodes(table.caption.trim())}</div>`
    : '';

  const theadHtml = `
    <thead>
      <tr>
        ${table.columns.map(col => `<th style="${headerCellStyle}">${formatCell(col)}</th>`).join('')}
      </tr>
    </thead>
  `;

  const tbodyHtml = `
    <tbody>
      ${table.rows
        .map(
          row => `
        <tr>
          ${table.columns
            .map((_, cIdx) => {
              const rawVal = row.cells[cIdx] ?? '';
              const formatted = rawVal.trim() ? formatCell(rawVal) : '&nbsp;';
              return `<td style="${cellStyle}">${formatted.replace(/\n/g, '<br/>')}</td>`;
            })
            .join('')}
        </tr>`
        )
        .join('')}
      ${
        table.showTotalRow && colCount > 1
          ? `
        <tr>
          <td colspan="${mergeCols}" style="${totalCellStyle}">
            ${renderDvotHtmlPreservingEmailsAndCodes(table.totalLabel?.trim() || 'एकूण -')}
          </td>
          ${table.columns
            .slice(mergeCols)
            .map((_, offset) => {
              const colIdx = mergeCols + offset;
              const val = totals[colIdx] || '';
              const formatted = val.trim() ? formatCell(val) : '&nbsp;';
              return `<td style="${totalCellStyle}">${formatted}</td>`;
            })
            .join('')}
        </tr>`
          : ''
      }
    </tbody>
  `;

  return `
    <div style="margin: 12px 0 14px 0;">
      ${captionHtml}
      <table style="width: 90%; margin: 0 auto; border-collapse: collapse; font-size: ${tableFontSize}px; color: #000000;">
        ${theadHtml}
        ${tbodyHtml}
      </table>
    </div>
  `;
};

const TABLE_MARKER_RX = /^(?:\[\[\s*TABLE\s*\]\]|\[\s*TABLE\s*\]|\{\{\s*TABLE\s*\}\})$/i;

export const renderLetterBodyWithOptionalTableHtml = (
  bodyText: string,
  table: OfficialLetterTable | undefined,
  fontSize: number
): string => {
  const tableHtml = renderOfficialLetterTableHtml(table, fontSize);
  const rawBody = String(bodyText || '');
  const hasExplicitMarker = /\[\[\s*TABLE\s*\]\]|\[\s*TABLE\s*\]|\{\{\s*TABLE\s*\}\}/i.test(rawBody);

  const paraTag = (para: string) =>
    `<p style="margin: 0 0 10px 0; text-indent: 38px;">${renderDvotHtmlPreservingEmailsAndCodes(para).replace(/\n/g, '<br/>')}</p>`;

  if (hasExplicitMarker) {
    const normalizedMarker = rawBody.replace(
      /\n*(?:\[\[\s*TABLE\s*\]\]|\[\s*TABLE\s*\]|\{\{\s*TABLE\s*\}\})\n*/gi,
      '\n\n[[TABLE]]\n\n'
    );
    const segments = normalizedMarker
      .split(/\n{2,}/)
      .map(s => s.trim())
      .filter(Boolean);

    const renderedParts = segments.map(seg =>
      TABLE_MARKER_RX.test(seg) ? tableHtml : paraTag(seg)
    );
    return `<div style="font-size: ${fontSize}px; line-height: 1.8; text-align: justify; margin-bottom: 18px;">${renderedParts.join('')}</div>`;
  }

  const bodyParas = rawBody
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean);

  if (!tableHtml) {
    return `<div style="font-size: ${fontSize}px; line-height: 1.8; text-align: justify; margin-bottom: 18px;">${bodyParas.map(paraTag).join('')}</div>`;
  }

  const pos = table?.position || 'after_first_para';
  if (pos === 'before_body') {
    return `<div style="font-size: ${fontSize}px; line-height: 1.8; text-align: justify; margin-bottom: 18px;">${tableHtml}${bodyParas.map(paraTag).join('')}</div>`;
  }
  if (pos === 'after_first_para' && bodyParas.length >= 2) {
    const firstParaHtml = paraTag(bodyParas[0]);
    const restParasHtml = bodyParas.slice(1).map(paraTag).join('');
    return `<div style="font-size: ${fontSize}px; line-height: 1.8; text-align: justify; margin-bottom: 18px;">${firstParaHtml}${tableHtml}${restParasHtml}</div>`;
  }

  return `<div style="font-size: ${fontSize}px; line-height: 1.8; text-align: justify; margin-bottom: 18px;">${bodyParas.map(paraTag).join('')}${tableHtml}</div>`;
};
