import * as XLSX from 'xlsx-js-style';
import {
  DEFAULT_FORM_A_ORG_HEADER,
  fmtDotDate,
  FormADataSummary,
  round2,
} from './formAReportUtils';
import { FormFSeasonSummaryRow } from './formFReportUtils';

export interface FormFExcelOptions {
  orgHeader?: string;
  centerFullName: string;
  centerShortName: string;
  seasonDisplayLabel: string;
  schemeYearLabel: string;
  startDate: string;
  endDate: string;
  bagWeightQtl?: number;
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

  if (opts?.numFmt) cell.z = opts.numFmt;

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
  ws[XLSX.utils.encode_cell({ r: r0, c: c0 })] = cell;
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

export function buildFormFTpSheet(data: FormADataSummary, opts: FormFExcelOptions) {
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: any[] = [];
  const org = (opts.orgHeader || DEFAULT_FORM_A_ORG_HEADER).trim();
  const startDot = fmtDotDate(opts.startDate) || '01.04.2026';
  const endDot = fmtDotDate(opts.endDate) || '31.03.2027';

  // Top 4 banner rows (A1:S4)
  const banners = [
    { text: org, size: 12, hpt: 24 },
    { text: `खरेदी केंद्राचे नाव - ${opts.centerFullName}`, size: 11, hpt: 22 },
    { text: `योजनेचे नाव:- आधारभुत खरेदी योजना हंगाम ${opts.schemeYearLabel}     फ नमुना`, size: 11, hpt: 22 },
    { text: `दिनांक ${startDot} ते ${endDot} अखेर गोदामनिहाय विक्री/ भरडाईसाठी/ अन्य गोदाम जावक/ शिल्लक साठा तपशिल`, size: 10, hpt: 22 },
  ];
  banners.forEach((b, r) => {
    setCell(ws, r, 0, makeCell(b.text, { bold: true, size: b.size }));
    merges.push({ s: { r, c: 0 }, e: { r, c: 18 } });
    rowHeights[r] = { hpt: b.hpt };
  });

  // Headers row 5 & 6 (r=4,5)
  const fill = 'EAEAEA';
  const topHeaders = [
    { c0: 0, c1: 0, label: 'अ. क्र.', mergeRows: true },
    { c0: 1, c1: 1, label: 'दिनांक', mergeRows: true },
    { c0: 2, c1: 2, label: 'वाहतुक पास\nक्रमांक', mergeRows: true },
    { c0: 3, c1: 3, label: 'डि. ओ.\nक्रमांक', mergeRows: true },
    { c0: 4, c1: 4, label: 'मालाचे नाव', mergeRows: true },
    { c0: 5, c1: 5, label: 'पार्टीचे नाव', mergeRows: true },
    { c0: 6, c1: 7, label: 'भरडाईस जावक' },
    { c0: 8, c1: 9, label: 'एकूण जावक' },
    { c0: 10, c1: 11, label: 'शिल्लक साठा' },
    { c0: 12, c1: 13, label: 'आलेली तुट' },
    { c0: 14, c1: 15, label: 'वाजवी घट' },
    { c0: 16, c1: 18, label: 'अवाजवी घट' },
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
  const subLabels: Array<[number, string]> = [
    [6, 'वजन'], [7, 'पोते'],
    [8, 'वजन'], [9, 'पोते'],
    [10, 'वजन'], [11, 'पोते'],
    [12, 'वजन'], [13, 'टक्के %'],
    [14, 'वजन'], [15, 'टक्के %'],
    [16, 'वजन'], [17, 'किंमत'], [18, 'टक्के %'],
  ];
  for (const [c, lbl] of subLabels) {
    setCell(ws, 5, c, makeCell(lbl, { bold: true, size: 9, fill, border: true }));
  }
  rowHeights[4] = { hpt: 28 };
  rowHeights[5] = { hpt: 22 };

  // Row 7 (r=6): Column numbering 1..19
  for (let c = 0; c <= 18; c++) {
    setCell(ws, 6, c, makeCell(c + 1, { bold: true, size: 8, fill: 'F8FAFC', border: true }));
  }
  rowHeights[6] = { hpt: 18 };

  let curR = 7; // Excel row 8
  const subtotalExcelRows: number[] = [];

  for (const grp of data.doGroups) {
    const gStart = curR;
    const rows = grp.passRows.length > 0 ? grp.passRows : [{ tpNumber: '-', date: '', rawDate: '', weight: 0, bags: 0 }];
    const gEnd = gStart + rows.length - 1;

    setCell(ws, gStart, 0, makeCell(grp.srNo, { bold: true, size: 9, border: true }));
    setCell(ws, gStart, 3, makeCell(grp.doNumber, { bold: true, size: 9, border: true }));
    setCell(ws, gStart, 4, makeCell('धान साधारण', { size: 9, border: true }));
    setCell(ws, gStart, 5, makeCell(grp.millName, { bold: true, size: 9, align: 'left', border: true }));
    if (gEnd > gStart) {
      merges.push({ s: { r: gStart, c: 5 }, e: { r: gEnd, c: 5 } });
    }

    for (const pass of rows) {
      const exR = curR + 1;
      setCell(ws, curR, 1, makeCell(pass.date, { size: 9, border: true }));
      setCell(ws, curR, 2, makeCell(pass.tpNumber, { size: 9, border: true }));
      setCell(ws, curR, 6, makeCell(pass.weight, { numFmt: '0.00', size: 9, border: true }));
      setCell(ws, curR, 7, makeCell(pass.bags, { numFmt: '0', size: 9, border: true }));
      setCell(ws, curR, 8, makeCell(pass.weight, { formula: `G${exR}+0`, numFmt: '0.00', size: 9, border: true }));
      setCell(ws, curR, 9, makeCell(pass.bags, { formula: `H${exR}+0`, numFmt: '0', size: 9, border: true }));
      fillMergedBorder(ws, curR, 0, curR, 18);
      rowHeights[curR] = { hpt: 19 };
      curR++;
    }

    // Mill subtotal row
    const exS = gStart + 1;
    const exE = gEnd + 1;
    const subFill = 'F3F4F6';
    setCell(ws, curR, 5, makeCell('एकूण', { bold: true, size: 9, align: 'right', fill: subFill, border: true }));
    setCell(ws, curR, 6, makeCell(grp.weight, { formula: `SUM(G${exS}:G${exE})`, numFmt: '0.00', bold: true, fill: subFill, border: true }));
    setCell(ws, curR, 7, makeCell(grp.bags, { formula: `SUM(H${exS}:H${exE})`, numFmt: '0', bold: true, fill: subFill, border: true }));
    setCell(ws, curR, 8, makeCell(grp.weight, { formula: `SUM(I${exS}:I${exE})`, numFmt: '0.00', bold: true, fill: subFill, border: true }));
    setCell(ws, curR, 9, makeCell(grp.bags, { formula: `SUM(J${exS}:J${exE})`, numFmt: '0', bold: true, fill: subFill, border: true }));
    fillMergedBorder(ws, curR, 0, curR, 18, subFill);
    rowHeights[curR] = { hpt: 21 };
    subtotalExcelRows.push(curR + 1);
    curR++;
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
  setCell(ws, rTot, 8, makeCell(data.totalDispatchWeight, { formula: sumFormula('I'), numFmt: '0.00', bold: true, fill: 'EAEAEA', border: true }));
  setCell(ws, rTot, 9, makeCell(data.totalDispatchBags, { formula: sumFormula('J'), numFmt: '0', bold: true, fill: 'EAEAEA', border: true }));
  fillMergedBorder(ws, rTot, 0, rTot, 18, 'EAEAEA');
  rowHeights[rTot] = { hpt: 24 };

  // Signature rows
  const rSig1 = rTot + 4;
  const rSig2 = rTot + 5;
  setCell(ws, rSig1, 1, makeCell('केंद्रप्रमुख', { bold: true, size: 10 }));
  merges.push({ s: { r: rSig1, c: 1 }, e: { r: rSig1, c: 3 } });
  setCell(ws, rSig1, 6, makeCell('सचिव', { bold: true, size: 10 }));
  merges.push({ s: { r: rSig1, c: 6 }, e: { r: rSig1, c: 9 } });
  setCell(ws, rSig2, 1, makeCell(opts.centerShortName ? `आ.वि.का.सह.संस्था मर्या.${opts.centerShortName}` : '', { size: 9 }));
  merges.push({ s: { r: rSig2, c: 1 }, e: { r: rSig2, c: 3 } });
  setCell(ws, rSig2, 6, makeCell(opts.centerShortName ? `आ.वि.का.सह.संस्था मर्या.${opts.centerShortName}` : '', { size: 9 }));
  merges.push({ s: { r: rSig2, c: 6 }, e: { r: rSig2, c: 9 } });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rSig2, c: 18 } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 6 }, { wch: 11 }, { wch: 11 }, { wch: 10 }, { wch: 12 }, { wch: 24 },
    { wch: 11 }, { wch: 9 }, { wch: 11 }, { wch: 9 }, { wch: 10 }, { wch: 8 },
    { wch: 9 }, { wch: 8 }, { wch: 9 }, { wch: 8 }, { wch: 9 }, { wch: 10 }, { wch: 8 },
  ];
  ws['!rows'] = rowHeights;
  return ws;
}

export function buildFormFSeasonSummarySheet(
  rows: FormFSeasonSummaryRow[],
  opts: FormFExcelOptions
) {
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: any[] = [];
  const startDot = fmtDotDate(opts.startDate) || '1.4.2026';

  // Top 2 banner rows matching official Sheet 2
  setCell(ws, 0, 0, makeCell(opts.centerFullName, { bold: true, size: 12 }));
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 18 } });
  rowHeights[0] = { hpt: 24 };

  setCell(
    ws,
    1,
    0,
    makeCell(
      `खरेदी केंद्र- ${opts.centerShortName}     हंगाम ${opts.schemeYearLabel} मधील एकूण खरेदी, शिल्लक साठा व जावक घट/तूट अहवाल     फ नमुना`,
      { bold: true, size: 11 }
    )
  );
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 18 } });
  rowHeights[1] = { hpt: 24 };

  // Double headers row 3 & 4 (r=2,3)
  const fill = 'EAEAEA';
  const topHeaders = [
    { c0: 0, c1: 0, label: 'अ. क्र.', mergeRows: true },
    { c0: 1, c1: 1, label: 'हंगाम', mergeRows: true },
    { c0: 2, c1: 3, label: `आरंभी शिल्लक\nदि. ${startDot} अखेर` },
    { c0: 4, c1: 5, label: `दि. ${startDot} नंतर\nभरडाईस केंद्रास जावक` },
    { c0: 6, c1: 7, label: 'ई लिलावाद्वारे\nविक्री' },
    { c0: 8, c1: 9, label: 'इतर गोदामास\nजावक' },
    { c0: 10, c1: 11, label: 'एकूण जावक' },
    { c0: 12, c1: 13, label: 'साठापुस्तका\nप्रमाणे शिल्लक' },
    { c0: 14, c1: 15, label: 'प्रत्यक्ष शिल्लक' },
    { c0: 16, c1: 17, label: 'घट-तूट' },
    { c0: 18, c1: 18, label: 'टक्केवारी', mergeRows: true },
  ];
  for (const h of topHeaders) {
    setCell(ws, 2, h.c0, makeCell(h.label, { bold: true, size: 9, fill, border: true }));
    if (h.mergeRows) {
      merges.push({ s: { r: 2, c: h.c0 }, e: { r: 3, c: h.c1 } });
      fillMergedBorder(ws, 2, h.c0, 3, h.c1, fill);
    } else {
      merges.push({ s: { r: 2, c: h.c0 }, e: { r: 2, c: h.c1 } });
      fillMergedBorder(ws, 2, h.c0, 2, h.c1, fill);
    }
  }
  for (const c of [2, 4, 6, 8, 10, 12, 14, 16]) {
    setCell(ws, 3, c, makeCell('पोते', { bold: true, size: 9, fill, border: true }));
    setCell(ws, 3, c + 1, makeCell('वजन', { bold: true, size: 9, fill, border: true }));
  }
  rowHeights[2] = { hpt: 32 };
  rowHeights[3] = { hpt: 22 };

  const startDataR = 4; // Excel row 5
  let curR = startDataR;
  let sumOpenB = 0;
  let sumOpenW = 0;
  let sumDispB = 0;
  let sumDispW = 0;
  let sumBookB = 0;
  let sumBookW = 0;
  let sumActB = 0;
  let sumActW = 0;
  let sumLossB = 0;
  let sumLossW = 0;

  for (const row of rows) {
    const exR = curR + 1;
    setCell(ws, curR, 0, makeCell(row.srNo, { numFmt: '0', border: true }));
    setCell(ws, curR, 1, makeCell(row.seasonLabel, { bold: true, border: true }));
    setCell(ws, curR, 2, makeCell(row.openingBags, { numFmt: '0', border: true }));
    setCell(ws, curR, 3, makeCell(row.openingWeight, { numFmt: '0.00', border: true }));
    setCell(ws, curR, 4, makeCell(row.dispatchBags, { numFmt: '0', border: true }));
    setCell(ws, curR, 5, makeCell(row.dispatchWeight, { numFmt: '0.00', border: true }));
    setCell(ws, curR, 6, makeCell('', { numFmt: '0', border: true }));
    setCell(ws, curR, 7, makeCell('', { numFmt: '0.00', border: true }));
    setCell(ws, curR, 8, makeCell('', { numFmt: '0', border: true }));
    setCell(ws, curR, 9, makeCell('', { numFmt: '0.00', border: true }));
    setCell(ws, curR, 10, makeCell(row.totalOutBags, { formula: `E${exR}+G${exR}+I${exR}`, numFmt: '0', border: true }));
    setCell(ws, curR, 11, makeCell(row.totalOutWeight, { formula: `F${exR}+H${exR}+J${exR}`, numFmt: '0.00', border: true }));
    setCell(ws, curR, 12, makeCell(row.bookBalanceBags, { formula: `C${exR}-K${exR}`, numFmt: '0', border: true }));
    setCell(ws, curR, 13, makeCell(row.bookBalanceWeight, { formula: `D${exR}-L${exR}`, numFmt: '0.00', border: true }));

    if (row.actualBalanceBags !== null) {
      setCell(ws, curR, 14, makeCell(row.actualBalanceBags, { numFmt: '0', border: true }));
    } else {
      setCell(ws, curR, 14, makeCell('', { numFmt: '0', border: true }));
    }
    if (row.actualBalanceWeight !== null) {
      setCell(ws, curR, 15, makeCell(row.actualBalanceWeight, { numFmt: '0.00', border: true }));
    } else {
      setCell(ws, curR, 15, makeCell('', { numFmt: '0.00', border: true }));
    }

    if (row.lossBags !== null) {
      setCell(ws, curR, 16, makeCell(row.lossBags, { formula: `IF(O${exR}="",0,M${exR}-O${exR})`, numFmt: '0', border: true }));
    } else {
      setCell(ws, curR, 16, makeCell('', { numFmt: '0', border: true }));
    }
    if (row.lossWeight !== null) {
      setCell(ws, curR, 17, makeCell(row.lossWeight, { formula: `IF(P${exR}="",0,N${exR}-P${exR})`, numFmt: '0.00', border: true }));
      setCell(ws, curR, 18, makeCell(row.lossPercent ?? 0, { formula: `IF(D${exR}>0,R${exR}/D${exR},0)`, numFmt: '0.00%', border: true }));
    } else {
      setCell(ws, curR, 17, makeCell('', { numFmt: '0.00', border: true }));
      setCell(ws, curR, 18, makeCell('', { numFmt: '0.00%', border: true }));
    }

    sumOpenB += row.openingBags;
    sumOpenW = round2(sumOpenW + row.openingWeight);
    sumDispB += row.dispatchBags;
    sumDispW = round2(sumDispW + row.dispatchWeight);
    sumBookB += row.bookBalanceBags;
    sumBookW = round2(sumBookW + row.bookBalanceWeight);
    sumActB += row.actualBalanceBags ?? 0;
    sumActW = round2(sumActW + (row.actualBalanceWeight ?? 0));
    sumLossB += row.lossBags ?? 0;
    sumLossW = round2(sumLossW + (row.lossWeight ?? 0));

    rowHeights[curR] = { hpt: 22 };
    curR++;
  }

  const lastDataR = curR > startDataR ? curR - 1 : startDataR;
  if (curR === startDataR) {
    fillMergedBorder(ws, curR, 0, curR, 18);
    rowHeights[curR] = { hpt: 22 };
    curR++;
  }

  const rTot = curR;
  const exS = startDataR + 1;
  const exE = lastDataR + 1;
  const totFill = 'F3F3F3';
  setCell(ws, rTot, 0, makeCell('एकूण -', { bold: true, fill: totFill, border: true }));
  merges.push({ s: { r: rTot, c: 0 }, e: { r: rTot, c: 1 } });
  setCell(ws, rTot, 2, makeCell(sumOpenB, { formula: `SUM(C${exS}:C${exE})`, numFmt: '0', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 3, makeCell(sumOpenW, { formula: `SUM(D${exS}:D${exE})`, numFmt: '0.00', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 4, makeCell(sumDispB, { formula: `SUM(E${exS}:E${exE})`, numFmt: '0', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 5, makeCell(sumDispW, { formula: `SUM(F${exS}:F${exE})`, numFmt: '0.00', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 6, makeCell(0, { formula: `SUM(G${exS}:G${exE})`, numFmt: '0', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 7, makeCell(0, { formula: `SUM(H${exS}:H${exE})`, numFmt: '0.00', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 8, makeCell(0, { formula: `SUM(I${exS}:I${exE})`, numFmt: '0', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 9, makeCell(0, { formula: `SUM(J${exS}:J${exE})`, numFmt: '0.00', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 10, makeCell(sumDispB, { formula: `SUM(K${exS}:K${exE})`, numFmt: '0', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 11, makeCell(sumDispW, { formula: `SUM(L${exS}:L${exE})`, numFmt: '0.00', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 12, makeCell(sumBookB, { formula: `SUM(M${exS}:M${exE})`, numFmt: '0', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 13, makeCell(sumBookW, { formula: `SUM(N${exS}:N${exE})`, numFmt: '0.00', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 14, makeCell(sumActB, { formula: `SUM(O${exS}:O${exE})`, numFmt: '0', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 15, makeCell(sumActW, { formula: `SUM(P${exS}:P${exE})`, numFmt: '0.00', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 16, makeCell(sumLossB, { formula: `SUM(Q${exS}:Q${exE})`, numFmt: '0', bold: true, fill: totFill, border: true }));
  setCell(ws, rTot, 17, makeCell(sumLossW, { formula: `SUM(R${exS}:R${exE})`, numFmt: '0.00', bold: true, fill: totFill, border: true }));
  setCell(
    ws,
    rTot,
    18,
    makeCell(sumOpenW > 0 ? sumLossW / sumOpenW : 0, {
      formula: `IF(D${rTot + 1}>0,R${rTot + 1}/D${rTot + 1},0)`,
      numFmt: '0.00%',
      bold: true,
      fill: totFill,
      border: true,
    })
  );
  fillMergedBorder(ws, rTot, 0, rTot, 18, totFill);
  rowHeights[rTot] = { hpt: 24 };

  const rSig = rTot + 4;
  setCell(ws, rSig, 2, makeCell('केंद्रप्रमुख', { bold: true, size: 10 }));
  merges.push({ s: { r: rSig, c: 2 }, e: { r: rSig, c: 5 } });
  setCell(ws, rSig, 10, makeCell('सचिव', { bold: true, size: 10 }));
  merges.push({ s: { r: rSig, c: 10 }, e: { r: rSig, c: 13 } });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rSig, c: 18 } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 6 }, { wch: 15 },
    { wch: 10 }, { wch: 12 },
    { wch: 10 }, { wch: 12 },
    { wch: 9 }, { wch: 11 },
    { wch: 9 }, { wch: 11 },
    { wch: 10 }, { wch: 12 },
    { wch: 11 }, { wch: 12 },
    { wch: 10 }, { wch: 12 },
    { wch: 9 }, { wch: 11 },
    { wch: 10 },
  ];
  ws['!rows'] = rowHeights;
  return ws;
}

export function buildFormFDoSummarySheet(data: FormADataSummary, opts: FormFExcelOptions) {
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: any[] = [];
  const bagW = opts.bagWeightQtl && opts.bagWeightQtl > 0 ? opts.bagWeightQtl : 0.4;
  const org = (opts.orgHeader || DEFAULT_FORM_A_ORG_HEADER).trim();
  const startDot = fmtDotDate(opts.startDate) || '1.4.2026';
  const endDot = fmtDotDate(opts.endDate) || '31.3.2027';

  const banners = [
    { text: org, size: 12, hpt: 24 },
    { text: `खरेदी केंद्राचे नाव - ${opts.centerFullName}`, size: 11, hpt: 22 },
    { text: `योजनेचे नाव:- आधारभुत खरेदी योजना हंगाम ${opts.schemeYearLabel}     फ नमुना`, size: 11, hpt: 22 },
    { text: `${opts.seasonDisplayLabel}     खरेदी केंद्र पातळीवर आलेली दिनांक ${startDot} ते ${endDot} अखेर घट दर्शक तक्ता`, size: 10, hpt: 22 },
  ];
  banners.forEach((b, r) => {
    setCell(ws, r, 0, makeCell(b.text, { bold: true, size: b.size }));
    merges.push({ s: { r, c: 0 }, e: { r, c: 20 } });
    rowHeights[r] = { hpt: b.hpt };
  });

  const fill = 'EAEAEA';
  const topHeaders = [
    { c0: 0, c1: 0, label: 'अ. क्र.', mergeRows: true },
    { c0: 1, c1: 1, label: 'मालाचा प्रकार', mergeRows: true },
    { c0: 2, c1: 3, label: 'एकूण खरेदी' },
    { c0: 4, c1: 4, label: 'पास नंबर (D.O.no.)', mergeRows: true },
    { c0: 5, c1: 5, label: 'दिनांक', mergeRows: true },
    { c0: 6, c1: 7, label: 'भरडाईस जावक' },
    { c0: 8, c1: 9, label: 'विक्री' },
    { c0: 10, c1: 11, label: 'एकूण जावक' },
    { c0: 12, c1: 14, label: 'आलेली एकूण घट' },
    { c0: 15, c1: 17, label: 'वाजवी' },
    { c0: 18, c1: 20, label: 'अवाजवी' },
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
    setCell(ws, 5, c, makeCell(lbl, { bold: true, size: 9, fill, border: true }));
  }
  rowHeights[4] = { hpt: 28 };
  rowHeights[5] = { hpt: 22 };

  // Row 7 (Purchase summary)
  const rPur = 6;
  const derivedBags = Math.round(data.totalPurchaseWeight / bagW);
  const useFormula = data.totalPurchaseWeight > 0 && Math.abs(derivedBags - data.totalPurchaseBags) === 0;
  setCell(ws, rPur, 1, makeCell('धान साधा.', { bold: true, size: 10, border: true }));
  setCell(ws, rPur, 2, makeCell(data.totalPurchaseWeight, { numFmt: '0.00', bold: true, border: true }));
  setCell(
    ws,
    rPur,
    3,
    makeCell(data.totalPurchaseBags, {
      formula: useFormula ? `C7/${bagW}` : undefined,
      numFmt: '0',
      bold: true,
      border: true,
    })
  );
  fillMergedBorder(ws, rPur, 0, rPur, 20);
  rowHeights[rPur] = { hpt: 22 };

  const startDataR = 7;
  let curR = startDataR;
  for (const grp of data.doGroups) {
    const exR = curR + 1;
    setCell(ws, curR, 0, makeCell(grp.srNo, { size: 9, border: true }));
    setCell(ws, curR, 2, makeCell(grp.millName, { size: 9, align: 'left', border: true }));
    merges.push({ s: { r: curR, c: 2 }, e: { r: curR, c: 3 } });
    setCell(ws, curR, 4, makeCell(grp.doNumber, { size: 9, border: true }));
    setCell(ws, curR, 5, makeCell(grp.doDate, { size: 9, border: true }));
    setCell(ws, curR, 6, makeCell(grp.weight, { numFmt: '0.00', size: 9, border: true }));
    setCell(ws, curR, 7, makeCell(grp.bags, { numFmt: '0', size: 9, border: true }));
    setCell(ws, curR, 10, makeCell(grp.weight, { formula: `G${exR}+I${exR}`, numFmt: '0.00', size: 9, border: true }));
    setCell(ws, curR, 11, makeCell(grp.bags, { formula: `H${exR}+J${exR}`, numFmt: '0', size: 9, border: true }));
    fillMergedBorder(ws, curR, 0, curR, 20);
    rowHeights[curR] = { hpt: 22 };
    curR++;
  }

  const lastDataR = curR > startDataR ? curR - 1 : startDataR;
  if (curR === startDataR) {
    merges.push({ s: { r: curR, c: 2 }, e: { r: curR, c: 3 } });
    fillMergedBorder(ws, curR, 0, curR, 20);
    rowHeights[curR] = { hpt: 20 };
    curR++;
  }

  const rTot = curR;
  const exS = startDataR + 1;
  const exE = lastDataR + 1;
  setCell(ws, rTot, 0, makeCell('एकूण बेरीज', { bold: true, align: 'right', fill: 'F3F3F3', border: true }));
  merges.push({ s: { r: rTot, c: 0 }, e: { r: rTot, c: 5 } });
  setCell(ws, rTot, 6, makeCell(data.totalDispatchWeight, { formula: `SUM(G${exS}:G${exE})`, numFmt: '0.00', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 7, makeCell(data.totalDispatchBags, { formula: `SUM(H${exS}:H${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 8, makeCell(0, { formula: `SUM(I${exS}:I${exE})`, numFmt: '0.00', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 9, makeCell(0, { formula: `SUM(J${exS}:J${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 10, makeCell(data.totalDispatchWeight, { formula: `SUM(K${exS}:K${exE})`, numFmt: '0.00', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 11, makeCell(data.totalDispatchBags, { formula: `SUM(L${exS}:L${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  fillMergedBorder(ws, rTot, 0, rTot, 20, 'F3F3F3');
  rowHeights[rTot] = { hpt: 24 };

  const rSig1 = rTot + 4;
  const rSig2 = rTot + 5;
  setCell(ws, rSig1, 1, makeCell('केंद्रप्रमुख', { bold: true, size: 10 }));
  merges.push({ s: { r: rSig1, c: 1 }, e: { r: rSig1, c: 3 } });
  setCell(ws, rSig1, 5, makeCell('सचिव', { bold: true, size: 10 }));
  merges.push({ s: { r: rSig1, c: 5 }, e: { r: rSig1, c: 8 } });
  setCell(ws, rSig2, 1, makeCell(opts.centerShortName ? `आ.वि.का.सह.संस्था मर्या.${opts.centerShortName}` : '', { size: 9 }));
  merges.push({ s: { r: rSig2, c: 1 }, e: { r: rSig2, c: 3 } });
  setCell(ws, rSig2, 5, makeCell(opts.centerShortName ? `आ.वि.का.सह.संस्था मर्या.${opts.centerShortName}` : '', { size: 9 }));
  merges.push({ s: { r: rSig2, c: 5 }, e: { r: rSig2, c: 8 } });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rSig2, c: 20 } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 6 }, { wch: 15 }, { wch: 13 }, { wch: 10 }, { wch: 11 }, { wch: 12 },
    { wch: 11 }, { wch: 9 }, { wch: 9 }, { wch: 8 }, { wch: 11 }, { wch: 9 },
    { wch: 9 }, { wch: 8 }, { wch: 9 }, { wch: 9 }, { wch: 8 }, { wch: 9 },
    { wch: 9 }, { wch: 8 }, { wch: 9 },
  ];
  ws['!rows'] = rowHeights;
  return ws;
}

export function buildFormFWorkbook(
  data: FormADataSummary,
  seasonRows: FormFSeasonSummaryRow[],
  opts: FormFExcelOptions
) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildFormFTpSheet(data, opts), 'TP निहाय (फ नमुना)');
  XLSX.utils.book_append_sheet(wb, buildFormFSeasonSummarySheet(seasonRows, opts), 'गोदाम जावक व घट');
  XLSX.utils.book_append_sheet(wb, buildFormFDoSummarySheet(data, opts), 'DO निहाय गोषवारा');
  return wb;
}
