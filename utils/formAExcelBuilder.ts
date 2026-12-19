import * as XLSX from 'xlsx-js-style';
import {
  DEFAULT_FORM_A_ORG_HEADER,
  fmtDotDate,
  FormADataSummary,
  round2,
} from './formAReportUtils';

export interface FormAExcelOptions {
  orgHeader?: string;
  centerFullName: string; // e.g., आदि. वि. का. सह. संस्था मर्या. ईळदा र. नं.1425
  centerShortName: string; // e.g., ईळदा
  seasonDisplayLabel: string; // e.g., खरीप 2026-27
  schemeYearLabel: string; // e.g., 2026-27
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  bagWeightQtl?: number;
  mspRate?: number;
}

const THIN_BORDER = {
  top: { style: 'thin', color: { rgb: '333333' } },
  bottom: { style: 'thin', color: { rgb: '333333' } },
  left: { style: 'thin', color: { rgb: '333333' } },
  right: { style: 'thin', color: { rgb: '333333' } },
};

const BASE_FONT = { name: 'Calibri', size: 10 };

function makeCell(
  value: string | number | null | undefined,
  opts?: {
    formula?: string;
    numFmt?: string;
    bold?: boolean;
    size?: number;
    align?: 'left' | 'center' | 'right';
    fill?: string;
    border?: boolean;
    wrap?: boolean;
  }
) {
  const isFormula = Boolean(opts?.formula);
  const cell: any = isFormula
    ? { t: 'n', f: opts!.formula, v: typeof value === 'number' ? value : 0 }
    : value === null || value === undefined || value === ''
    ? { t: 's', v: '' }
    : typeof value === 'number'
    ? { t: 'n', v: value }
    : { t: 's', v: String(value) };

  if (opts?.numFmt) {
    cell.z = opts.numFmt;
  }

  cell.s = {
    font: {
      ...BASE_FONT,
      bold: Boolean(opts?.bold),
      size: opts?.size ?? 10,
    },
    alignment: {
      horizontal: opts?.align ?? 'center',
      vertical: 'center',
      wrapText: opts?.wrap !== false,
    },
    ...(opts?.fill ? { fill: { fgColor: { rgb: opts.fill } } } : {}),
    ...(opts?.border ? { border: THIN_BORDER } : {}),
  };
  return cell;
}

function setCell(ws: any, r0: number, c0: number, cell: any) {
  const ref = XLSX.utils.encode_cell({ r: r0, c: c0 });
  ws[ref] = cell;
}

function fillMergedBorder(
  ws: any,
  rStart: number,
  cStart: number,
  rEnd: number,
  cEnd: number,
  fill?: string
) {
  for (let r = rStart; r <= rEnd; r++) {
    for (let c = cStart; c <= cEnd; c++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (!ws[ref]) {
        ws[ref] = makeCell('', { border: true, fill });
      } else {
        ws[ref].s = {
          ...(ws[ref].s || {}),
          border: THIN_BORDER,
          ...(fill ? { fill: { fgColor: { rgb: fill } } } : {}),
        };
      }
    }
  }
}

function buildTopFormABanner(
  ws: any,
  merges: any[],
  rowHeights: any[],
  lastCol: number,
  opts: FormAExcelOptions,
  sheet3Style = false
) {
  const org = (opts.orgHeader || DEFAULT_FORM_A_ORG_HEADER).trim();
  const startDot = fmtDotDate(opts.startDate) || '1.4.2026';
  const endDot = fmtDotDate(opts.endDate) || '31.3.2027';

  const row1 = org;
  const row2 = sheet3Style
    ? `खरेदी केंद्राचे नाव:- ${opts.centerShortName}     "अ" नमुना`
    : `खरेदी केंद्राचे नाव - ${opts.centerFullName}`;
  const row3 = sheet3Style
    ? `योजनेचे नाव:- आधारभुत धान खरेदी योजना ${opts.schemeYearLabel}`
    : `योजनेचे नाव:- आधारभुत खरेदी योजना हंगाम ${opts.schemeYearLabel}     "अ" नमुना`;
  const row4 = sheet3Style
    ? `एकत्रित वस्तुनिहाय आदिवासी कास्तकार / बिगर आदिवासी कास्तकार यांच्याकडून दिनांक ${startDot} ते ${endDot} अखेर खरेदी दर्शक तक्ता`
    : `${opts.seasonDisplayLabel}     खरेदी केंद्र पातळीवर आलेली दिनांक ${startDot} ते ${endDot} अखेर घट दर्शक तक्ता`;

  const lines = [
    { text: row1, size: 12, hpt: 24 },
    { text: row2, size: 11, hpt: 22 },
    { text: row3, size: 11, hpt: 22 },
    { text: row4, size: 10, hpt: 22 },
  ];

  lines.forEach((line, r) => {
    setCell(ws, r, 0, makeCell(line.text, { bold: true, size: line.size, align: 'center' }));
    merges.push({ s: { r, c: 0 }, e: { r, c: lastCol } });
    rowHeights[r] = { hpt: line.hpt };
  });
}

function buildLossTableHeaders(ws: any, merges: any[], rowHeights: any[]) {
  const rTop = 4; // Excel row 5
  const rSub = 5; // Excel row 6
  const fill = 'EAEAEA';

  const topHeaders: Array<{ c0: number; c1: number; label: string; mergeRows?: boolean }> = [
    { c0: 0, c1: 0, label: 'अ. क्र.', mergeRows: true },
    { c0: 1, c1: 1, label: 'मालाचा प्रकार', mergeRows: true },
    { c0: 2, c1: 3, label: 'एकूण खरेदी' },
    { c0: 4, c1: 4, label: 'पास नंबर\n(D.O.no.)', mergeRows: true },
    { c0: 5, c1: 5, label: 'दिनांक', mergeRows: true },
    { c0: 6, c1: 7, label: 'भरडाईस जावक' },
    { c0: 8, c1: 9, label: 'विक्री' },
    { c0: 10, c1: 11, label: 'एकूण जावक' },
    { c0: 12, c1: 14, label: 'आलेली एकूण घट' },
    { c0: 15, c1: 17, label: 'वाजवी' },
    { c0: 18, c1: 20, label: 'अवाजवी' },
  ];

  for (const h of topHeaders) {
    setCell(ws, rTop, h.c0, makeCell(h.label, { bold: true, size: 9, fill, border: true }));
    if (h.mergeRows) {
      merges.push({ s: { r: rTop, c: h.c0 }, e: { r: rSub, c: h.c1 } });
      fillMergedBorder(ws, rTop, h.c0, rSub, h.c1, fill);
    } else {
      merges.push({ s: { r: rTop, c: h.c0 }, e: { r: rTop, c: h.c1 } });
      fillMergedBorder(ws, rTop, h.c0, rTop, h.c1, fill);
    }
  }

  const subLabels: Array<[number, string]> = [
    [2, 'वजन'], [3, 'पोते'],
    [6, 'वजन'], [7, 'पोते'],
    [8, 'वजन'], [9, 'पोते'],
    [10, 'वजन'], [11, 'पोते'],
    [12, 'वजन'], [13, 'पोते'], [14, 'टक्केवारी'],
    [15, 'वजन'], [16, 'पोते'], [17, 'टक्केवारी'],
    [18, 'वजन'], [19, 'पोते'], [20, 'टक्केवारी'],
  ];
  for (const [c, lbl] of subLabels) {
    setCell(ws, rSub, c, makeCell(lbl, { bold: true, size: 9, fill, border: true }));
  }

  rowHeights[rTop] = { hpt: 28 };
  rowHeights[rSub] = { hpt: 22 };
}

function buildLossTableColumns() {
  return [
    { wch: 6 },  // A Sr
    { wch: 15 }, // B Commodity / Mill
    { wch: 13 }, // C Purchase wt / Mill
    { wch: 10 }, // D Purchase bags / DO
    { wch: 11 }, // E DO / TP
    { wch: 12 }, // F Date
    { wch: 11 }, // G Dispatch wt
    { wch: 9 },  // H Dispatch bags
    { wch: 9 },  // I Sale wt
    { wch: 8 },  // J Sale bags
    { wch: 11 }, // K Total out wt
    { wch: 9 },  // L Total out bags
    { wch: 9 },  // M Loss wt
    { wch: 8 },  // N Loss bags
    { wch: 9 },  // O Loss %
    { wch: 9 },  // P Normal wt
    { wch: 8 },  // Q Normal bags
    { wch: 9 },  // R Normal %
    { wch: 9 },  // S Abnormal wt
    { wch: 8 },  // T Abnormal bags
    { wch: 9 },  // U Abnormal %
  ];
}

export function buildFormADoSummarySheet(data: FormADataSummary, opts: FormAExcelOptions) {
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: any[] = [];
  const bagW = opts.bagWeightQtl && opts.bagWeightQtl > 0 ? opts.bagWeightQtl : 0.4;

  buildTopFormABanner(ws, merges, rowHeights, 20, opts, false);
  buildLossTableHeaders(ws, merges, rowHeights);

  // Row 7 (r=6): Purchase summary
  const rPur = 6;
  const derivedBags = Math.round(data.totalPurchaseWeight / bagW);
  const useFormulaForBags = data.totalPurchaseWeight > 0 && Math.abs(derivedBags - data.totalPurchaseBags) === 0;
  setCell(ws, rPur, 1, makeCell('धान साधा.', { bold: true, size: 10, border: true }));
  setCell(ws, rPur, 2, makeCell(data.totalPurchaseWeight, { numFmt: '0.00', bold: true, border: true }));
  setCell(
    ws,
    rPur,
    3,
    makeCell(data.totalPurchaseBags, {
      formula: useFormulaForBags ? `C7/${bagW}` : undefined,
      numFmt: '0',
      bold: true,
      border: true,
    })
  );
  fillMergedBorder(ws, rPur, 0, rPur, 20);
  rowHeights[rPur] = { hpt: 22 };

  const startDataR = 7; // Excel row 8
  let curR = startDataR;
  for (const grp of data.doGroups) {
    const excelR = curR + 1;
    setCell(ws, curR, 0, makeCell(grp.srNo, { size: 9, border: true }));
    setCell(ws, curR, 2, makeCell(grp.millName, { size: 9, align: 'left', border: true }));
    merges.push({ s: { r: curR, c: 2 }, e: { r: curR, c: 3 } });
    setCell(ws, curR, 4, makeCell(grp.doNumber, { size: 9, border: true }));
    setCell(ws, curR, 5, makeCell(grp.doDate, { size: 9, border: true }));
    setCell(ws, curR, 6, makeCell(grp.weight, { numFmt: '0.00', size: 9, border: true }));
    setCell(ws, curR, 7, makeCell(grp.bags, { numFmt: '0', size: 9, border: true }));
    setCell(ws, curR, 10, makeCell(grp.weight, { formula: `G${excelR}+I${excelR}`, numFmt: '0.00', size: 9, border: true }));
    setCell(ws, curR, 11, makeCell(grp.bags, { formula: `H${excelR}+J${excelR}`, numFmt: '0', size: 9, border: true }));
    fillMergedBorder(ws, curR, 0, curR, 20);
    rowHeights[curR] = { hpt: 22 };
    curR++;
  }

  // Ensure at least 1 empty data row if no dispatches yet
  const lastDataR = curR > startDataR ? curR - 1 : startDataR;
  if (curR === startDataR) {
    merges.push({ s: { r: curR, c: 2 }, e: { r: curR, c: 3 } });
    fillMergedBorder(ws, curR, 0, curR, 20);
    rowHeights[curR] = { hpt: 20 };
    curR++;
  }

  // Total row
  const rTot = curR;
  const excelStart = startDataR + 1;
  const excelEnd = lastDataR + 1;
  setCell(ws, rTot, 0, makeCell('एकूण बेरीज -', { bold: true, align: 'right', fill: 'F3F3F3', border: true }));
  merges.push({ s: { r: rTot, c: 0 }, e: { r: rTot, c: 5 } });
  setCell(ws, rTot, 6, makeCell(data.totalDispatchWeight, { formula: `SUM(G${excelStart}:G${excelEnd})`, numFmt: '0.00', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 7, makeCell(data.totalDispatchBags, { formula: `SUM(H${excelStart}:H${excelEnd})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 8, makeCell(0, { formula: `SUM(I${excelStart}:I${excelEnd})`, numFmt: '0.00', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 9, makeCell(0, { formula: `SUM(J${excelStart}:J${excelEnd})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 10, makeCell(data.totalDispatchWeight, { formula: `SUM(K${excelStart}:K${excelEnd})`, numFmt: '0.00', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 11, makeCell(data.totalDispatchBags, { formula: `SUM(L${excelStart}:L${excelEnd})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  fillMergedBorder(ws, rTot, 0, rTot, 20, 'F3F3F3');
  rowHeights[rTot] = { hpt: 24 };

  // Signature row
  const rSig = rTot + 4;
  setCell(ws, rSig, 13, makeCell('तपासणी अमलदाराचे नाव व हुद्दा व स्वाक्षरी', { bold: true, size: 10, align: 'center' }));
  merges.push({ s: { r: rSig, c: 13 }, e: { r: rSig, c: 20 } });
  rowHeights[rSig] = { hpt: 22 };

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rSig, c: 20 } });
  ws['!merges'] = merges;
  ws['!cols'] = buildLossTableColumns();
  ws['!rows'] = rowHeights;
  return ws;
}

export function buildFormATpDetailSheet(data: FormADataSummary, opts: FormAExcelOptions) {
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: any[] = [];
  const bagW = opts.bagWeightQtl && opts.bagWeightQtl > 0 ? opts.bagWeightQtl : 0.4;

  buildTopFormABanner(ws, merges, rowHeights, 20, opts, false);
  buildLossTableHeaders(ws, merges, rowHeights);
  // Adjust E5:E6 label slightly for TP sheet
  setCell(ws, 4, 4, makeCell('पास नंबर', { bold: true, size: 9, fill: 'EAEAEA', border: true }));

  // Row 7 (r=6): Purchase summary
  const rPur = 6;
  const derivedBags = Math.round(data.totalPurchaseWeight / bagW);
  const useFormulaForBags = data.totalPurchaseWeight > 0 && Math.abs(derivedBags - data.totalPurchaseBags) === 0;
  setCell(ws, rPur, 1, makeCell('धान साधा.', { bold: true, size: 10, border: true }));
  setCell(ws, rPur, 2, makeCell(data.totalPurchaseWeight, { numFmt: '0.00', bold: true, border: true }));
  setCell(
    ws,
    rPur,
    3,
    makeCell(data.totalPurchaseBags, {
      formula: useFormulaForBags ? `C7/${bagW}` : undefined,
      numFmt: '0',
      bold: true,
      border: true,
    })
  );
  fillMergedBorder(ws, rPur, 0, rPur, 20);
  rowHeights[rPur] = { hpt: 22 };

  let curR = 7; // Excel row 8
  const subtotalExcelRows: number[] = [];

  for (const grp of data.doGroups) {
    const gStartR = curR;
    const rows = grp.passRows.length > 0 ? grp.passRows : [{ tpNumber: '-', date: '', rawDate: '', weight: 0, bags: 0 }];
    const gEndR = gStartR + rows.length - 1;

    setCell(ws, gStartR, 0, makeCell(grp.srNo, { size: 9, bold: true, border: true }));
    setCell(ws, gStartR, 1, makeCell(grp.millName, { size: 9, bold: true, border: true }));
    setCell(ws, gStartR, 3, makeCell(grp.doNumber, { size: 9, bold: true, border: true }));
    if (gEndR > gStartR) {
      merges.push({ s: { r: gStartR, c: 0 }, e: { r: gEndR, c: 0 } });
      merges.push({ s: { r: gStartR, c: 1 }, e: { r: gEndR, c: 2 } });
      merges.push({ s: { r: gStartR, c: 3 }, e: { r: gEndR, c: 3 } });
    } else {
      merges.push({ s: { r: gStartR, c: 1 }, e: { r: gStartR, c: 2 } });
    }

    for (const pass of rows) {
      const excelR = curR + 1;
      setCell(ws, curR, 4, makeCell(pass.tpNumber, { size: 9, border: true }));
      setCell(ws, curR, 5, makeCell(pass.date, { size: 9, border: true }));
      setCell(ws, curR, 6, makeCell(pass.weight, { numFmt: '0.00', size: 9, border: true }));
      setCell(ws, curR, 7, makeCell(pass.bags, { numFmt: '0', size: 9, border: true }));
      setCell(ws, curR, 10, makeCell(pass.weight, { formula: `G${excelR}+I${excelR}`, numFmt: '0.00', size: 9, border: true }));
      setCell(ws, curR, 11, makeCell(pass.bags, { formula: `H${excelR}+J${excelR}`, numFmt: '0', size: 9, border: true }));
      fillMergedBorder(ws, curR, 0, curR, 20);
      rowHeights[curR] = { hpt: 19 };
      curR++;
    }

    // Mill subtotal row (accurate full-range SUM!)
    const exStart = gStartR + 1;
    const exEnd = gEndR + 1;
    const subFill = 'F8FAFC';
    setCell(ws, curR, 0, makeCell(`${grp.millName} उप-बेरीज`, { bold: true, size: 9, align: 'right', fill: subFill, border: true }));
    merges.push({ s: { r: curR, c: 0 }, e: { r: curR, c: 5 } });
    setCell(ws, curR, 6, makeCell(grp.weight, { formula: `SUM(G${exStart}:G${exEnd})`, numFmt: '0.00', bold: true, fill: subFill, border: true }));
    setCell(ws, curR, 7, makeCell(grp.bags, { formula: `SUM(H${exStart}:H${exEnd})`, numFmt: '0', bold: true, fill: subFill, border: true }));
    setCell(ws, curR, 10, makeCell(grp.weight, { formula: `SUM(K${exStart}:K${exEnd})`, numFmt: '0.00', bold: true, fill: subFill, border: true }));
    setCell(ws, curR, 11, makeCell(grp.bags, { formula: `SUM(L${exStart}:L${exEnd})`, numFmt: '0', bold: true, fill: subFill, border: true }));
    fillMergedBorder(ws, curR, 0, curR, 20, subFill);
    rowHeights[curR] = { hpt: 21 };
    subtotalExcelRows.push(curR + 1);
    curR++;
    // Blank separator row like official sheet
    rowHeights[curR] = { hpt: 8 };
    curR++;
  }

  // Grand total row
  const rTot = curR;
  const sumFormula = (col: string) =>
    subtotalExcelRows.length > 0 ? subtotalExcelRows.map((rn) => `${col}${rn}`).join('+') : '0';

  setCell(ws, rTot, 0, makeCell('एकूण बेरीज', { bold: true, align: 'right', fill: 'EAEAEA', border: true }));
  merges.push({ s: { r: rTot, c: 0 }, e: { r: rTot, c: 5 } });
  setCell(ws, rTot, 6, makeCell(data.totalDispatchWeight, { formula: sumFormula('G'), numFmt: '0.00', bold: true, fill: 'EAEAEA', border: true }));
  setCell(ws, rTot, 7, makeCell(data.totalDispatchBags, { formula: sumFormula('H'), numFmt: '0', bold: true, fill: 'EAEAEA', border: true }));
  setCell(ws, rTot, 10, makeCell(data.totalDispatchWeight, { formula: sumFormula('K'), numFmt: '0.00', bold: true, fill: 'EAEAEA', border: true }));
  setCell(ws, rTot, 11, makeCell(data.totalDispatchBags, { formula: sumFormula('L'), numFmt: '0', bold: true, fill: 'EAEAEA', border: true }));
  fillMergedBorder(ws, rTot, 0, rTot, 20, 'EAEAEA');
  rowHeights[rTot] = { hpt: 24 };

  const rSig = rTot + 4;
  setCell(ws, rSig, 10, makeCell('तपासणी अमलदाराचे नाव व हुद्दा व स्वाक्षरी', { bold: true, size: 10, align: 'center' }));
  merges.push({ s: { r: rSig, c: 10 }, e: { r: rSig, c: 20 } });
  rowHeights[rSig] = { hpt: 22 };

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rSig, c: 20 } });
  ws['!merges'] = merges;
  ws['!cols'] = buildLossTableColumns();
  ws['!rows'] = rowHeights;
  return ws;
}

export function buildFormACategorySummarySheet(data: FormADataSummary, opts: FormAExcelOptions) {
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: any[] = [];
  const msp = Number(opts.mspRate) > 0 ? Number(opts.mspRate) : 2300;

  buildTopFormABanner(ws, merges, rowHeights, 11, opts, true);

  // Headers row 5 & 6 (r=4,5)
  const fill = 'EAEAEA';
  const topHeaders = [
    { c0: 0, c1: 0, label: 'अ. क्र.', mergeRows: true },
    { c0: 1, c1: 1, label: 'हंगाम', mergeRows: true },
    { c0: 2, c1: 2, label: 'मालाचे प्रकार', mergeRows: true },
    { c0: 3, c1: 5, label: 'आदिवासी कास्तकाराकडून झालेली खरेदी' },
    { c0: 6, c1: 8, label: 'बिगर आदिवासी कास्तकाराकडून झालेली खरेदी' },
    { c0: 9, c1: 11, label: 'एकूण झालेली खरेदी' },
  ];
  for (const h of topHeaders) {
    setCell(ws, 4, h.c0, makeCell(h.label, { bold: true, size: 9, fill, border: true }));
    if (h.mergeRows) {
      merges.push({ s: { r: 4, c: h.c0 }, e: { r: 5, c: h.c1 } });
      fillMergedBorder(ws, 4, h.c0, 5, h.c1, fill);
    } else {
      merges.push({ s: { r: 4, c: h.c0 }, e: { r: 4, c: h.c1 } });
      fillMergedBorder(ws, 4, h.c0, 4, h.c1, fill);
    }
  }

  for (const startC of [3, 6, 9]) {
    setCell(ws, 5, startC, makeCell('कास्तकार संख्या', { bold: true, size: 9, fill, border: true }));
    setCell(ws, 5, startC + 1, makeCell('वजन क्विंटल', { bold: true, size: 9, fill, border: true }));
    setCell(ws, 5, startC + 2, makeCell('किंमत रुपये', { bold: true, size: 9, fill, border: true }));
  }
  rowHeights[4] = { hpt: 28 };
  rowHeights[5] = { hpt: 24 };

  const startDataR = 6; // Excel row 7
  let curR = startDataR;
  let sumTF = 0;
  let sumTW = 0;
  let sumTA = 0;
  let sumNF = 0;
  let sumNW = 0;
  let sumNA = 0;
  let sumTotF = 0;
  let sumTotW = 0;
  let sumTotA = 0;

  for (const row of data.categoryRows) {
    const excelR = curR + 1;
    setCell(ws, curR, 0, makeCell(row.srNo, { numFmt: '0', size: 10, border: true }));
    setCell(ws, curR, 1, makeCell(row.seasonLabel, { size: 10, bold: true, border: true }));
    setCell(ws, curR, 2, makeCell(row.commodityLabel, { size: 10, border: true }));

    setCell(ws, curR, 3, makeCell(row.tribalFarmers, { numFmt: '0', size: 10, border: true }));
    if (row.source === 'tokens') {
      setCell(ws, curR, 4, makeCell(row.tribalWeight ?? 0, { numFmt: '0.00', size: 10, border: true }));
      setCell(ws, curR, 5, makeCell(row.tribalAmount ?? 0, { numFmt: '#,##0', size: 10, border: true }));
    } else {
      setCell(ws, curR, 4, makeCell('', { numFmt: '0.00', size: 10, border: true }));
      setCell(ws, curR, 5, makeCell('', { numFmt: '#,##0', size: 10, border: true }));
    }

    setCell(ws, curR, 6, makeCell(row.nonTribalFarmers, { numFmt: '0', size: 10, border: true }));
    if (row.source === 'tokens') {
      setCell(ws, curR, 7, makeCell(row.nonTribalWeight ?? 0, { numFmt: '0.00', size: 10, border: true }));
      setCell(ws, curR, 8, makeCell(row.nonTribalAmount ?? 0, { numFmt: '#,##0', size: 10, border: true }));
    } else {
      setCell(ws, curR, 7, makeCell('', { numFmt: '0.00', size: 10, border: true }));
      setCell(ws, curR, 8, makeCell('', { numFmt: '#,##0', size: 10, border: true }));
    }

    setCell(ws, curR, 9, makeCell(row.totalFarmers, { formula: `D${excelR}+G${excelR}`, numFmt: '0', bold: true, border: true }));
    if (row.source === 'tokens') {
      setCell(ws, curR, 10, makeCell(row.totalWeight, { formula: `E${excelR}+H${excelR}`, numFmt: '0.00', bold: true, border: true }));
      setCell(ws, curR, 11, makeCell(row.totalAmount, { formula: `F${excelR}+I${excelR}`, numFmt: '#,##0', bold: true, border: true }));
    } else {
      setCell(ws, curR, 10, makeCell(row.totalWeight, { numFmt: '0.00', bold: true, border: true }));
      setCell(ws, curR, 11, makeCell(row.totalAmount, { formula: `K${excelR}*${msp}`, numFmt: '#,##0', bold: true, border: true }));
    }

    sumTF += row.tribalFarmers;
    sumTW = round2(sumTW + (row.tribalWeight ?? 0));
    sumTA += row.tribalAmount ?? 0;
    sumNF += row.nonTribalFarmers;
    sumNW = round2(sumNW + (row.nonTribalWeight ?? 0));
    sumNA += row.nonTribalAmount ?? 0;
    sumTotF += row.totalFarmers;
    sumTotW = round2(sumTotW + row.totalWeight);
    sumTotA += row.totalAmount;

    rowHeights[curR] = { hpt: 22 };
    curR++;
  }

  const lastDataR = curR > startDataR ? curR - 1 : startDataR;
  if (curR === startDataR) {
    fillMergedBorder(ws, curR, 0, curR, 11);
    rowHeights[curR] = { hpt: 22 };
    curR++;
  }

  const rTot = curR;
  const exS = startDataR + 1;
  const exE = lastDataR + 1;
  setCell(ws, rTot, 0, makeCell('', { fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 1, makeCell('एकूण -', { bold: true, fill: 'F3F3F3', border: true }));
  merges.push({ s: { r: rTot, c: 1 }, e: { r: rTot, c: 2 } });
  setCell(ws, rTot, 3, makeCell(sumTF, { formula: `SUM(D${exS}:D${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 4, makeCell(sumTW, { formula: `SUM(E${exS}:E${exE})`, numFmt: '0.00', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 5, makeCell(sumTA, { formula: `SUM(F${exS}:F${exE})`, numFmt: '#,##0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 6, makeCell(sumNF, { formula: `SUM(G${exS}:G${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 7, makeCell(sumNW, { formula: `SUM(H${exS}:H${exE})`, numFmt: '0.00', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 8, makeCell(sumNA, { formula: `SUM(I${exS}:I${exE})`, numFmt: '#,##0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 9, makeCell(sumTotF, { formula: `SUM(J${exS}:J${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 10, makeCell(sumTotW, { formula: `SUM(K${exS}:K${exE})`, numFmt: '0.00', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 11, makeCell(sumTotA, { formula: `SUM(L${exS}:L${exE})`, numFmt: '#,##0', bold: true, fill: 'F3F3F3', border: true }));
  fillMergedBorder(ws, rTot, 0, rTot, 11, 'F3F3F3');
  rowHeights[rTot] = { hpt: 24 };

  const hasFallbackNote = data.categoryRows.some((r) => r.source === 'purchases_only');
  let rSig = rTot + 3;
  if (hasFallbackNote) {
    setCell(
      ws,
      rTot + 1,
      0,
      makeCell(
        `* टीप: काही हंगामात टोकन ट्रॅकर नोंदी उपलब्ध नसल्यामुळे आदिवासी/गैर-आदिवासी वजन व रक्कम रकाने रिकामे ठेवले आहेत (MSP ₹${msp}/Qtl प्रमाणे एकूण किंमत मोजली आहे).`,
        { size: 9, align: 'left' }
      )
    );
    merges.push({ s: { r: rTot + 1, c: 0 }, e: { r: rTot + 1, c: 11 } });
    rowHeights[rTot + 1] = { hpt: 18 };
    rSig = rTot + 4;
  }

  setCell(ws, rSig, 7, makeCell('तपासणी अमलदाराचे नाव व हुद्दा व स्वाक्षरी', { bold: true, size: 10, align: 'center' }));
  merges.push({ s: { r: rSig, c: 7 }, e: { r: rSig, c: 11 } });
  rowHeights[rSig] = { hpt: 22 };

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rSig, c: 11 } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 7 },  // A
    { wch: 16 }, // B
    { wch: 12 }, // C
    { wch: 13 }, // D
    { wch: 13 }, // E
    { wch: 15 }, // F
    { wch: 13 }, // G
    { wch: 13 }, // H
    { wch: 15 }, // I
    { wch: 13 }, // J
    { wch: 13 }, // K
    { wch: 16 }, // L
  ];
  ws['!rows'] = rowHeights;
  return ws;
}

export function buildFormAWorkbook(data: FormADataSummary, opts: FormAExcelOptions) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildFormADoSummarySheet(data, opts), 'DO निहाय घट दर्शक');
  XLSX.utils.book_append_sheet(wb, buildFormATpDetailSheet(data, opts), 'पास निहाय (TP) जावक');
  XLSX.utils.book_append_sheet(wb, buildFormACategorySummarySheet(data, opts), 'आदि-गैर आदि खरेदी दर्शक');
  return wb;
}
