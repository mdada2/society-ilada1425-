import * as XLSX from 'xlsx-js-style';
import type { PaddyNoticeRecord } from '../types';
import {
  buildSavedNoticeExportData,
  formatIsoDateToDMY,
  SavedNoticeExportData,
  SavedNoticeExportFilters,
  SavedNoticeFarmerDetailRow,
  SavedNoticeTokenSummary
} from './savedNoticeExcelUtils';

export interface SavedNoticeWorkbookMeta {
  societyName?: string;
  seasonLabel?: string;
  filters?: SavedNoticeExportFilters;
}

const THIN_BORDER = {
  top: { style: 'thin', color: { rgb: 'CBD5E1' } },
  bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
  left: { style: 'thin', color: { rgb: 'CBD5E1' } },
  right: { style: 'thin', color: { rgb: 'CBD5E1' } }
};

const TITLE_STYLE = {
  font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: 'FFFFFF' } },
  fill: { fgColor: { rgb: '065F46' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
};

const SUBTITLE_STYLE = {
  font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '064E3B' } },
  fill: { fgColor: { rgb: 'D1FAE5' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
};

const HEADER_STYLE = {
  font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
  fill: { fgColor: { rgb: '1E293B' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border: THIN_BORDER
};

const TOTAL_STYLE_BASE = {
  font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F172A' } },
  fill: { fgColor: { rgb: 'FEF3C7' } },
  border: THIN_BORDER
};

const STATUS_STYLES: Record<string, { fg: string; font: string }> = {
  completed: { fg: 'DCFCE7', font: '166534' },
  partial: { fg: 'DBEAFE', font: '1E40AF' },
  pending: { fg: 'FEF3C7', font: '92400E' }
};

const makeCellStyle = (
  align: 'left' | 'center' | 'right',
  numFmt?: string,
  bold = false,
  bgHex?: string,
  fontColor?: string
) => ({
  font: { name: 'Calibri', sz: 10, bold, color: { rgb: fontColor || '0F172A' } },
  alignment: { horizontal: align, vertical: 'center', wrapText: align === 'left' },
  border: THIN_BORDER,
  ...(bgHex ? { fill: { fgColor: { rgb: bgHex } } } : {}),
  ...(numFmt ? { numFmt } : {})
});

const styleBannerAndHeader = (
  ws: XLSX.WorkSheet,
  colCount: number,
  headerRowIdx: number,
  title: string,
  subtitle: string
) => {
  ws['!merges'] = ws['!merges'] || [];
  ws['!merges'].push(
    { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: colCount - 1 } }
  );

  ws[XLSX.utils.encode_cell({ r: 0, c: 0 })] = { t: 's', v: title, s: TITLE_STYLE };
  ws[XLSX.utils.encode_cell({ r: 1, c: 0 })] = { t: 's', v: subtitle, s: SUBTITLE_STYLE };

  for (let c = 0; c < colCount; c += 1) {
    if (c > 0) {
      ws[XLSX.utils.encode_cell({ r: 0, c })] = { t: 's', v: '', s: TITLE_STYLE };
      ws[XLSX.utils.encode_cell({ r: 1, c })] = { t: 's', v: '', s: SUBTITLE_STYLE };
    }
    const hAddr = XLSX.utils.encode_cell({ r: headerRowIdx, c });
    if (ws[hAddr]) ws[hAddr].s = HEADER_STYLE;
  }

  ws['!rows'] = ws['!rows'] || [];
  ws['!rows'][0] = { hpt: 28 };
  ws['!rows'][1] = { hpt: 20 };
  ws['!rows'][headerRowIdx] = { hpt: 28 };
};

const applyAutoColWidths = (ws: XLSX.WorkSheet, widths: number[]) => {
  ws['!cols'] = widths.map(wch => ({ wch }));
};

const buildFilterSubtitle = (meta: SavedNoticeWorkbookMeta, data: SavedNoticeExportData): string => {
  const parts: string[] = [];
  if (meta.seasonLabel) parts.push(`हंगाम: ${meta.seasonLabel}`);
  const f = meta.filters;
  if (f?.startDate || f?.endDate) {
    const s = f.startDate ? formatIsoDateToDMY(f.startDate) : 'सुरुवात';
    const e = f.endDate ? formatIsoDateToDMY(f.endDate) : 'आज';
    parts.push(`दिनांक: ${s} ते ${e}`);
  }
  if (f?.village && f.village !== 'ALL') {
    parts.push(`गाव: ${f.village}`);
  }
  if (f?.pendingOnly) {
    parts.push('फिल्टर: फक्त टोकन बाकी');
  }
  parts.push(
    `नोटीस: ${data.stats.totalNotices} | एकूण नोंदी: ${data.stats.totalEntries} | अद्वितीय शेतकरी: ${data.stats.uniqueFarmers}`
  );
  return parts.join('  •  ');
};

const createFarmerDetailSheet = (
  rows: SavedNoticeFarmerDetailRow[],
  title: string,
  subtitle: string
): XLSX.WorkSheet => {
  const headers = [
    'अ.क्र.',
    'नोटीस दिनांक',
    'गाव',
    'महामंडळ Farmer ID',
    'शेतकऱ्याचे नाव',
    'हेक्टर (Ha)',
    'नोटीस पोती',
    'टोकन संख्या',
    'प्रत्यक्ष टोकन पोती',
    'प्रत्यक्ष वजन (Qtl)',
    'फरक (पोती)',
    'स्थिती'
  ];

  const aoa: (string | number)[][] = [[title], [subtitle], [], headers];
  rows.forEach(r => {
    aoa.push([
      r.srNo,
      r.noticeDateDisplay,
      r.village,
      r.paddyFarmerId,
      r.farmerName,
      r.hector,
      r.noticedBags,
      r.tokenCount,
      r.actualBags,
      r.actualQtl,
      r.bagsDiff,
      r.statusLabel
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const headerRowIdx = 3;
  const firstDataRow = 5; // 1-indexed Excel row
  const lastDataRow = 4 + rows.length;

  styleBannerAndHeader(ws, headers.length, headerRowIdx, title, subtitle);

  rows.forEach((r, idx) => {
    const rowIdx = headerRowIdx + 1 + idx;
    const zebra = idx % 2 === 1 ? 'F8FAFC' : undefined;
    const aligns: ('left' | 'center' | 'right')[] = [
      'center', 'center', 'left', 'center', 'left',
      'right', 'right', 'center', 'right', 'right', 'right', 'center'
    ];
    const fmts: (string | undefined)[] = [
      undefined, undefined, undefined, undefined, undefined,
      '0.00', '#,##0', '#,##0', '#,##0', '0.00', '+#,##0;-#,##0;0', undefined
    ];
    for (let c = 0; c < headers.length; c += 1) {
      const addr = XLSX.utils.encode_cell({ r: rowIdx, c });
      if (!ws[addr]) continue;
      if (c === 11) {
        const st = STATUS_STYLES[r.statusKey] || STATUS_STYLES.pending;
        ws[addr].s = makeCellStyle('center', undefined, true, st.fg, st.font);
      } else {
        ws[addr].s = makeCellStyle(aligns[c], fmts[c], c === 6 || c === 8, zebra);
      }
    }
  });

  // Total row with live Excel formulas
  const totalRowIdx = headerRowIdx + 1 + rows.length;
  const hasRows = rows.length > 0;
  const setTotalCell = (
    c: number,
    cell: XLSX.CellObject,
    align: 'left' | 'center' | 'right',
    numFmt?: string
  ) => {
    ws[XLSX.utils.encode_cell({ r: totalRowIdx, c })] = {
      ...cell,
      s: {
        ...TOTAL_STYLE_BASE,
        alignment: { horizontal: align, vertical: 'center' },
        ...(numFmt ? { numFmt } : {})
      }
    };
  };

  setTotalCell(0, { t: 's', v: '' }, 'center');
  setTotalCell(1, { t: 's', v: '' }, 'center');
  setTotalCell(2, { t: 's', v: '' }, 'center');
  setTotalCell(3, { t: 's', v: '' }, 'center');
  setTotalCell(4, { t: 's', v: `एकूण (${rows.length} नोंदी)` }, 'left');
  setTotalCell(5, hasRows ? { t: 'n', f: `SUM(F${firstDataRow}:F${lastDataRow})` } : { t: 'n', v: 0 }, 'right', '0.00');
  setTotalCell(6, hasRows ? { t: 'n', f: `SUM(G${firstDataRow}:G${lastDataRow})` } : { t: 'n', v: 0 }, 'right', '#,##0');
  setTotalCell(7, hasRows ? { t: 'n', f: `SUM(H${firstDataRow}:H${lastDataRow})` } : { t: 'n', v: 0 }, 'center', '#,##0');
  setTotalCell(8, hasRows ? { t: 'n', f: `SUM(I${firstDataRow}:I${lastDataRow})` } : { t: 'n', v: 0 }, 'right', '#,##0');
  setTotalCell(9, hasRows ? { t: 'n', f: `SUM(J${firstDataRow}:J${lastDataRow})` } : { t: 'n', v: 0 }, 'right', '0.00');
  setTotalCell(10, hasRows ? { t: 'n', f: `SUM(K${firstDataRow}:K${lastDataRow})` } : { t: 'n', v: 0 }, 'right', '+#,##0;-#,##0;0');
  setTotalCell(11, { t: 's', v: '' }, 'center');

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: totalRowIdx, c: headers.length - 1 } });
  applyAutoColWidths(ws, [7, 13, 18, 22, 30, 12, 13, 12, 15, 15, 12, 12]);
  ws['!autofilter'] = { ref: `A4:L${Math.max(4, totalRowIdx)}` };
  return ws;
};

export const buildSavedNoticesWorkbook = (
  data: SavedNoticeExportData,
  meta: SavedNoticeWorkbookMeta = {}
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();
  const society = meta.societyName ? `${meta.societyName} — ` : '';
  const subtitle = buildFilterSubtitle(meta, data);

  // --- Sheet 1: नोटीस सारांश ---
  const s1Headers = [
    'अ.क्र.',
    'नोटीस दिनांक',
    'गाव',
    'एकूण शेतकरी',
    'एकूण हेक्टर (Ha)',
    'नोटीस पोती',
    'अंदाजित वजन (Qtl)',
    'टोकन पूर्ण',
    'टोकन बाकी',
    'प्रत्यक्ष खरेदी पोती',
    'प्रत्यक्ष वजन (Qtl)'
  ];
  const s1Title = `${society}दैनिक शेतकरी नोटीस सारांश`;
  const s1Aoa: (string | number)[][] = [[s1Title], [subtitle], [], s1Headers];
  data.noticeSummaryRows.forEach(r => {
    s1Aoa.push([
      r.srNo,
      r.noticeDateDisplay,
      r.village,
      r.totalFarmers,
      r.totalHector,
      r.noticedBags,
      r.estimatedQtl,
      r.tokenizedCount,
      r.pendingCount,
      r.actualBags,
      r.actualQtl
    ]);
  });

  const ws1 = XLSX.utils.aoa_to_sheet(s1Aoa);
  const s1HeaderIdx = 3;
  const s1First = 5;
  const s1Last = 4 + data.noticeSummaryRows.length;
  styleBannerAndHeader(ws1, s1Headers.length, s1HeaderIdx, s1Title, subtitle);

  data.noticeSummaryRows.forEach((_, idx) => {
    const rowIdx = s1HeaderIdx + 1 + idx;
    const zebra = idx % 2 === 1 ? 'F8FAFC' : undefined;
    const aligns: ('left' | 'center' | 'right')[] = [
      'center', 'center', 'left', 'right', 'right', 'right', 'right', 'center', 'center', 'right', 'right'
    ];
    const fmts: (string | undefined)[] = [
      undefined, undefined, undefined, '#,##0', '0.00', '#,##0', '0.00', '#,##0', '#,##0', '#,##0', '0.00'
    ];
    for (let c = 0; c < s1Headers.length; c += 1) {
      const addr = XLSX.utils.encode_cell({ r: rowIdx, c });
      if (ws1[addr]) ws1[addr].s = makeCellStyle(aligns[c], fmts[c], c === 3 || c === 5, zebra);
    }
  });

  const s1TotalIdx = s1HeaderIdx + 1 + data.noticeSummaryRows.length;
  const s1Has = data.noticeSummaryRows.length > 0;
  const setS1Total = (c: number, cell: XLSX.CellObject, align: 'left' | 'center' | 'right', numFmt?: string) => {
    ws1[XLSX.utils.encode_cell({ r: s1TotalIdx, c })] = {
      ...cell,
      s: {
        ...TOTAL_STYLE_BASE,
        alignment: { horizontal: align, vertical: 'center' },
        ...(numFmt ? { numFmt } : {})
      }
    };
  };
  setS1Total(0, { t: 's', v: '' }, 'center');
  setS1Total(1, { t: 's', v: '' }, 'center');
  setS1Total(2, { t: 's', v: `एकूण (${data.noticeSummaryRows.length} नोटीस)` }, 'left');
  setS1Total(3, s1Has ? { t: 'n', f: `SUM(D${s1First}:D${s1Last})` } : { t: 'n', v: 0 }, 'right', '#,##0');
  setS1Total(4, s1Has ? { t: 'n', f: `SUM(E${s1First}:E${s1Last})` } : { t: 'n', v: 0 }, 'right', '0.00');
  setS1Total(5, s1Has ? { t: 'n', f: `SUM(F${s1First}:F${s1Last})` } : { t: 'n', v: 0 }, 'right', '#,##0');
  setS1Total(6, s1Has ? { t: 'n', f: `SUM(G${s1First}:G${s1Last})` } : { t: 'n', v: 0 }, 'right', '0.00');
  setS1Total(7, s1Has ? { t: 'n', f: `SUM(H${s1First}:H${s1Last})` } : { t: 'n', v: 0 }, 'center', '#,##0');
  setS1Total(8, s1Has ? { t: 'n', f: `SUM(I${s1First}:I${s1Last})` } : { t: 'n', v: 0 }, 'center', '#,##0');
  setS1Total(9, s1Has ? { t: 'n', f: `SUM(J${s1First}:J${s1Last})` } : { t: 'n', v: 0 }, 'right', '#,##0');
  setS1Total(10, s1Has ? { t: 'n', f: `SUM(K${s1First}:K${s1Last})` } : { t: 'n', v: 0 }, 'right', '0.00');

  ws1['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: s1TotalIdx, c: s1Headers.length - 1 } });
  applyAutoColWidths(ws1, [7, 13, 22, 13, 14, 13, 15, 12, 12, 16, 15]);
  ws1['!autofilter'] = { ref: `A4:K${Math.max(4, s1TotalIdx)}` };
  XLSX.utils.book_append_sheet(wb, ws1, 'नोटीस सारांश');

  // --- Sheet 2: सर्व शेतकरी यादी ---
  const ws2 = createFarmerDetailSheet(
    data.farmerDetailRows,
    `${society}सर्व नोटीस शेतकरी यादी`,
    subtitle
  );
  XLSX.utils.book_append_sheet(wb, ws2, 'सर्व शेतकरी यादी');

  // --- Sheet 3: गावनिहाय गोषवारा ---
  const s3Headers = [
    'अ.क्र.',
    'गाव',
    'एकूण नोटीस',
    'एकूण नोंदी',
    'अद्वितीय शेतकरी',
    'टोकन पूर्ण',
    'टोकन बाकी',
    'नोटीस पोती',
    'प्रत्यक्ष खरेदी पोती',
    'प्रत्यक्ष वजन (Qtl)'
  ];
  const s3Title = `${society}गावनिहाय नोटीस गोषवारा`;
  const s3Aoa: (string | number)[][] = [[s3Title], [subtitle], [], s3Headers];
  data.villageSummaryRows.forEach(r => {
    s3Aoa.push([
      r.srNo,
      r.village,
      r.noticesCount,
      r.totalEntries,
      r.uniqueFarmers,
      r.tokenizedEntries,
      r.pendingEntries,
      r.noticedBags,
      r.actualBags,
      r.actualQtl
    ]);
  });

  const ws3 = XLSX.utils.aoa_to_sheet(s3Aoa);
  const s3HeaderIdx = 3;
  const s3First = 5;
  const s3Last = 4 + data.villageSummaryRows.length;
  styleBannerAndHeader(ws3, s3Headers.length, s3HeaderIdx, s3Title, subtitle);

  data.villageSummaryRows.forEach((_, idx) => {
    const rowIdx = s3HeaderIdx + 1 + idx;
    const zebra = idx % 2 === 1 ? 'F8FAFC' : undefined;
    const aligns: ('left' | 'center' | 'right')[] = [
      'center', 'left', 'center', 'right', 'right', 'center', 'center', 'right', 'right', 'right'
    ];
    const fmts: (string | undefined)[] = [
      undefined, undefined, '#,##0', '#,##0', '#,##0', '#,##0', '#,##0', '#,##0', '#,##0', '0.00'
    ];
    for (let c = 0; c < s3Headers.length; c += 1) {
      const addr = XLSX.utils.encode_cell({ r: rowIdx, c });
      if (ws3[addr]) ws3[addr].s = makeCellStyle(aligns[c], fmts[c], c === 3 || c === 4, zebra);
    }
  });

  const s3TotalIdx = s3HeaderIdx + 1 + data.villageSummaryRows.length;
  const s3Has = data.villageSummaryRows.length > 0;
  const setS3Total = (c: number, cell: XLSX.CellObject, align: 'left' | 'center' | 'right', numFmt?: string) => {
    ws3[XLSX.utils.encode_cell({ r: s3TotalIdx, c })] = {
      ...cell,
      s: {
        ...TOTAL_STYLE_BASE,
        alignment: { horizontal: align, vertical: 'center' },
        ...(numFmt ? { numFmt } : {})
      }
    };
  };
  setS3Total(0, { t: 's', v: '' }, 'center');
  setS3Total(1, { t: 's', v: `एकूण (${data.villageSummaryRows.length} गावे)` }, 'left');
  setS3Total(2, s3Has ? { t: 'n', f: `SUM(C${s3First}:C${s3Last})` } : { t: 'n', v: 0 }, 'center', '#,##0');
  setS3Total(3, s3Has ? { t: 'n', f: `SUM(D${s3First}:D${s3Last})` } : { t: 'n', v: 0 }, 'right', '#,##0');
  setS3Total(4, { t: 'n', v: data.stats.uniqueFarmers }, 'right', '#,##0');
  setS3Total(5, s3Has ? { t: 'n', f: `SUM(F${s3First}:F${s3Last})` } : { t: 'n', v: 0 }, 'center', '#,##0');
  setS3Total(6, s3Has ? { t: 'n', f: `SUM(G${s3First}:G${s3Last})` } : { t: 'n', v: 0 }, 'center', '#,##0');
  setS3Total(7, s3Has ? { t: 'n', f: `SUM(H${s3First}:H${s3Last})` } : { t: 'n', v: 0 }, 'right', '#,##0');
  setS3Total(8, { t: 'n', v: data.stats.totalActualBags }, 'right', '#,##0');
  setS3Total(9, { t: 'n', v: data.stats.totalActualQtl }, 'right', '0.00');

  ws3['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: s3TotalIdx, c: s3Headers.length - 1 } });
  applyAutoColWidths(ws3, [7, 24, 13, 13, 16, 12, 12, 13, 16, 15]);
  ws3['!autofilter'] = { ref: `A4:J${Math.max(4, s3TotalIdx)}` };
  XLSX.utils.book_append_sheet(wb, ws3, 'गावनिहाय गोषवारा');

  // --- Sheet 4 (Optional follow-up): टोकन बाकी यादी ---
  if (!meta.filters?.pendingOnly && data.pendingFarmerRows.length > 0) {
    const ws4 = createFarmerDetailSheet(
      data.pendingFarmerRows,
      `${society}टोकन बाकी शेतकरी यादी (Follow-up)`,
      `नोटीस दिलेले पण अद्याप टोकन न झालेले शेतकरी: ${data.pendingFarmerRows.length}`
    );
    XLSX.utils.book_append_sheet(wb, ws4, 'टोकन बाकी यादी');
  }

  return wb;
};

export const buildSingleNoticeWorkbook = (
  notice: PaddyNoticeRecord,
  farmerTokenSummaryMap: Map<string, SavedNoticeTokenSummary>,
  bagWeightQtl: number,
  meta: { societyName?: string; seasonLabel?: string } = {}
): XLSX.WorkBook => {
  const data = buildSavedNoticeExportData({
    notices: [notice],
    farmerTokenSummaryMap,
    bagWeightQtl,
    selectedSeason: 'ALL'
  });

  const wb = XLSX.utils.book_new();
  const society = meta.societyName ? `${meta.societyName} — ` : '';
  const village = notice.village || notice.title || 'गाव यादी';
  const dateDisplay = formatIsoDateToDMY(notice.noticeDate);
  const subtitle = [
    meta.seasonLabel ? `हंगाम: ${meta.seasonLabel}` : '',
    `गाव: ${village}`,
    `दिनांक: ${dateDisplay}`,
    `एकूण शेतकरी: ${data.stats.totalEntries}`,
    `टोकन पूर्ण: ${data.stats.tokenizedEntries}`,
    `बाकी: ${data.stats.pendingEntries}`
  ]
    .filter(Boolean)
    .join('  •  ');

  const ws = createFarmerDetailSheet(
    data.farmerDetailRows,
    `${society}दैनिक शेतकरी नोटीस — ${village} (${dateDisplay})`,
    subtitle
  );
  XLSX.utils.book_append_sheet(wb, ws, 'शेतकरी यादी');
  return wb;
};

export const workbookToXlsxBlob = (wb: XLSX.WorkBook): Blob => {
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
};

export const sanitizeExcelFilePart = (value: string): string =>
  String(value || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 40) || 'Notice';
