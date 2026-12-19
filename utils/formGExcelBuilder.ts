import * as XLSX from 'xlsx-js-style';
import { fmtDotDate } from './formAReportUtils';
import { FormGDataSummary } from './formGReportUtils';

export interface FormGExcelOptions {
  orgHeader?: string;
  subRegionalOffice?: string; // e.g., नवेगाव बांध
  centerShortName: string;    // e.g., ईळदा
  seasonDisplayLabel: string; // e.g., खरीप 2024-25
  schemeYearLabel: string;    // e.g., 2024-25
  startDate: string;          // YYYY-MM-DD
  endDate: string;            // YYYY-MM-DD
}

const THIN_BORDER = {
  top: { style: 'thin', color: { rgb: '333333' } },
  bottom: { style: 'thin', color: { rgb: '333333' } },
  left: { style: 'thin', color: { rgb: '333333' } },
  right: { style: 'thin', color: { rgb: '333333' } },
};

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
    font: { name: 'Calibri', size: opts?.size ?? 9, bold: Boolean(opts?.bold) },
    alignment: { horizontal: opts?.align ?? 'center', vertical: 'center', wrapText: true },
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

export function buildFormGInwardSheet(data: FormGDataSummary, opts: FormGExcelOptions) {
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: any[] = [];
  const startDot = fmtDotDate(opts.startDate) || '1.4.2026';
  const endDot = fmtDotDate(opts.endDate) || '31.3.2027';
  const subReg = (opts.subRegionalOffice || 'नवेगाव बांध').trim();

  setCell(ws, 0, 0, makeCell('महाराष्ट्र राज्य सहकारी आदिवासी विकास महामंडळ मर्यादित, नाशिक', { bold: true, size: 12 }));
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } });
  rowHeights[0] = { hpt: 24 };

  setCell(ws, 1, 0, makeCell(`उपप्रादेशिक कार्यालयाचे नांव - ${subReg}`, { bold: true, size: 11 }));
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 8 } });
  rowHeights[1] = { hpt: 22 };

  setCell(ws, 2, 0, makeCell('"ग" नमुना सपोर्टिंग - आवक बारदाना', { bold: true, size: 11 }));
  merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: 8 } });
  rowHeights[2] = { hpt: 22 };

  setCell(
    ws,
    3,
    0,
    makeCell(`खरेदी केंद्र/गोदाम/निविदाधारक कडून आवक बारदाना सपोर्टिंग दिनांक ${startDot} ते ${endDot} अखेर.`, { bold: true, size: 10 })
  );
  merges.push({ s: { r: 3, c: 0 }, e: { r: 3, c: 8 } });
  rowHeights[3] = { hpt: 22 };

  setCell(ws, 4, 0, makeCell(`गोदामाचे नांव - ${opts.centerShortName}`, { bold: true, size: 10, align: 'left' }));
  merges.push({ s: { r: 4, c: 0 }, e: { r: 4, c: 2 } });
  setCell(ws, 4, 3, makeCell(`हंगाम ${opts.schemeYearLabel}`, { bold: true, size: 10 }));
  merges.push({ s: { r: 4, c: 3 }, e: { r: 4, c: 5 } });
  rowHeights[4] = { hpt: 20 };

  setCell(ws, 5, 0, makeCell(opts.seasonDisplayLabel, { bold: true, size: 10, align: 'left' }));
  merges.push({ s: { r: 5, c: 0 }, e: { r: 5, c: 2 } });
  setCell(ws, 5, 3, makeCell('परीशिष्ट - ४ (१)', { bold: true, size: 10 }));
  merges.push({ s: { r: 5, c: 3 }, e: { r: 5, c: 5 } });
  rowHeights[5] = { hpt: 20 };

  // Double headers row 7 & 8 (r=6,7)
  const fill = 'EAEAEA';
  const hdrs = [
    { c0: 0, c1: 0, label: 'अ. क्र.', mergeRows: true },
    { c0: 1, c1: 1, label: 'दिनांक', mergeRows: true },
    { c0: 2, c1: 2, label: 'ट्रक नंबर', mergeRows: true },
    { c0: 3, c1: 3, label: 'बारदाना पोहच खरेदी केंद्र/\nगोदामाचे नांव', mergeRows: true },
    { c0: 4, c1: 4, label: 'बारदाना प्रकार', mergeRows: true },
    { c0: 5, c1: 7, label: 'बारदाना नग' },
    { c0: 8, c1: 8, label: 'एकूण', mergeRows: true },
  ];
  for (const h of hdrs) {
    setCell(ws, 6, h.c0, makeCell(h.label, { bold: true, size: 9, fill, border: true }));
    if (h.mergeRows) {
      merges.push({ s: { r: 6, c: h.c0 }, e: { r: 7, c: h.c1 } });
      fillMergedBorder(ws, 6, h.c0, 7, h.c1, fill);
    } else {
      merges.push({ s: { r: 6, c: h.c0 }, e: { r: 6, c: h.c1 } });
      fillMergedBorder(ws, 6, h.c0, 6, h.c1, fill);
    }
  }
  setCell(ws, 7, 5, makeCell('नविन', { bold: true, size: 9, fill, border: true }));
  setCell(ws, 7, 6, makeCell('एकदा', { bold: true, size: 9, fill, border: true }));
  setCell(ws, 7, 7, makeCell('उपयोगी / जुना', { bold: true, size: 9, fill, border: true }));
  rowHeights[6] = { hpt: 28 };
  rowHeights[7] = { hpt: 20 };

  const startDataR = 8; // Excel row 9
  let curR = startDataR;
  let sumN = 0;
  let sumU = 0;
  let sumO = 0;
  let sumT = 0;

  for (const r of data.inwardRows) {
    const exR = curR + 1;
    setCell(ws, curR, 0, makeCell(r.srNo, { numFmt: '0', border: true }));
    setCell(ws, curR, 1, makeCell(r.date, { border: true }));
    setCell(ws, curR, 2, makeCell(r.truckNumber, { border: true }));
    setCell(ws, curR, 3, makeCell(r.sourceName, { align: 'left', border: true }));
    setCell(ws, curR, 4, makeCell(r.bagLabel, { border: true }));
    setCell(ws, curR, 5, makeCell(r.newQty || '', { numFmt: '0', border: true }));
    setCell(ws, curR, 6, makeCell(r.usedOnceQty || '', { numFmt: '0', border: true }));
    setCell(ws, curR, 7, makeCell(r.oldOrUsableQty || '', { numFmt: '0', border: true }));
    setCell(ws, curR, 8, makeCell(r.totalQty, { formula: `F${exR}+G${exR}+H${exR}`, numFmt: '0', bold: true, border: true }));
    sumN += r.newQty;
    sumU += r.usedOnceQty;
    sumO += r.oldOrUsableQty;
    sumT += r.totalQty;
    rowHeights[curR] = { hpt: 20 };
    curR++;
  }

  const lastDataR = curR > startDataR ? curR - 1 : startDataR;
  if (curR === startDataR) {
    fillMergedBorder(ws, curR, 0, curR, 8);
    rowHeights[curR] = { hpt: 20 };
    curR++;
  }

  const rTot = curR;
  const exS = startDataR + 1;
  const exE = lastDataR + 1;
  setCell(ws, rTot, 0, makeCell('एकूण', { bold: true, align: 'right', fill: 'F3F3F3', border: true }));
  merges.push({ s: { r: rTot, c: 0 }, e: { r: rTot, c: 4 } });
  setCell(ws, rTot, 5, makeCell(sumN, { formula: `SUM(F${exS}:F${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 6, makeCell(sumU, { formula: `SUM(G${exS}:G${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 7, makeCell(sumO, { formula: `SUM(H${exS}:H${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 8, makeCell(sumT, { formula: `SUM(I${exS}:I${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  fillMergedBorder(ws, rTot, 0, rTot, 8, 'F3F3F3');
  rowHeights[rTot] = { hpt: 24 };

  const rSig = rTot + 3;
  setCell(ws, rSig, 4, makeCell('तपासणी अमलदारांचे नांव व हुद्दा व स्वाक्षरी', { bold: true, size: 10 }));
  merges.push({ s: { r: rSig, c: 4 }, e: { r: rSig, c: 8 } });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rSig, c: 8 } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 7 }, { wch: 12 }, { wch: 16 }, { wch: 28 }, { wch: 14 },
    { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 11 },
  ];
  ws['!rows'] = rowHeights;
  return ws;
}

export function buildFormGOutwardSheet(data: FormGDataSummary, opts: FormGExcelOptions) {
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: any[] = [];
  const startDot = fmtDotDate(opts.startDate) || '1.4.2026';
  const endDot = fmtDotDate(opts.endDate) || '31.3.2027';
  const subReg = (opts.subRegionalOffice || 'नवेगाव बांध').trim();

  setCell(ws, 0, 0, makeCell('महाराष्ट्र राज्य सहकारी आदिवासी विकास महामंडळ मर्यादित, नाशिक', { bold: true, size: 12 }));
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } });
  rowHeights[0] = { hpt: 24 };

  setCell(ws, 1, 0, makeCell(`उपप्रादेशिक कार्यालयाचे नांव - ${subReg}`, { bold: true, size: 11 }));
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 8 } });
  rowHeights[1] = { hpt: 22 };

  setCell(ws, 2, 0, makeCell('"ग" नमुना सपोर्टिंग - जावक बारदाना', { bold: true, size: 11 }));
  merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: 8 } });
  rowHeights[2] = { hpt: 22 };

  setCell(
    ws,
    3,
    0,
    makeCell(`खरेदी केंद्र/गोदाम/निविदाधारक ${opts.centerShortName} कडून जावक बारदाना सपोर्टिंग दिनांक ${startDot} ते ${endDot} अखेर.`, { bold: true, size: 10 })
  );
  merges.push({ s: { r: 3, c: 0 }, e: { r: 3, c: 8 } });
  rowHeights[3] = { hpt: 22 };

  setCell(ws, 4, 0, makeCell(`गोदामाचे नांव - ${opts.centerShortName}`, { bold: true, size: 10, align: 'left' }));
  merges.push({ s: { r: 4, c: 0 }, e: { r: 4, c: 2 } });
  setCell(ws, 4, 3, makeCell(`हंगाम ${opts.schemeYearLabel}`, { bold: true, size: 10 }));
  merges.push({ s: { r: 4, c: 3 }, e: { r: 4, c: 5 } });
  rowHeights[4] = { hpt: 20 };

  setCell(ws, 5, 0, makeCell(opts.seasonDisplayLabel, { bold: true, size: 10, align: 'left' }));
  merges.push({ s: { r: 5, c: 0 }, e: { r: 5, c: 2 } });
  setCell(ws, 5, 3, makeCell('परीशिष्ट - ४ (१)', { bold: true, size: 10 }));
  merges.push({ s: { r: 5, c: 3 }, e: { r: 5, c: 5 } });
  rowHeights[5] = { hpt: 20 };

  const fill = 'EAEAEA';
  const hdrs = [
    { c0: 0, c1: 0, label: 'अ. क्र.', mergeRows: true },
    { c0: 1, c1: 1, label: 'दिनांक', mergeRows: true },
    { c0: 2, c1: 2, label: 'ट्रक नंबर', mergeRows: true },
    { c0: 3, c1: 3, label: 'बारदाना पोहच खरेदी केंद्र/\nगोदामाचे नांव', mergeRows: true },
    { c0: 4, c1: 4, label: 'बारदाना प्रकार', mergeRows: true },
    { c0: 5, c1: 7, label: 'बारदाना नग' },
    { c0: 8, c1: 8, label: 'एकूण', mergeRows: true },
  ];
  for (const h of hdrs) {
    setCell(ws, 6, h.c0, makeCell(h.label, { bold: true, size: 9, fill, border: true }));
    if (h.mergeRows) {
      merges.push({ s: { r: 6, c: h.c0 }, e: { r: 7, c: h.c1 } });
      fillMergedBorder(ws, 6, h.c0, 7, h.c1, fill);
    } else {
      merges.push({ s: { r: 6, c: h.c0 }, e: { r: 6, c: h.c1 } });
      fillMergedBorder(ws, 6, h.c0, 6, h.c1, fill);
    }
  }
  setCell(ws, 7, 5, makeCell('नविन', { bold: true, size: 9, fill, border: true }));
  setCell(ws, 7, 6, makeCell('जुना', { bold: true, size: 9, fill, border: true }));
  setCell(ws, 7, 7, makeCell('एकदा', { bold: true, size: 9, fill, border: true }));
  rowHeights[6] = { hpt: 28 };
  rowHeights[7] = { hpt: 20 };

  const startDataR = 8;
  let curR = startDataR;
  let sumN = 0;
  let sumO = 0;
  let sumU = 0;
  let sumT = 0;

  for (const r of data.outwardRows) {
    const exR = curR + 1;
    setCell(ws, curR, 0, makeCell(r.srNo, { numFmt: '0', border: true }));
    setCell(ws, curR, 1, makeCell(r.date, { border: true }));
    setCell(ws, curR, 2, makeCell(r.truckNumber, { border: true }));
    setCell(ws, curR, 3, makeCell(r.destinationName, { align: 'left', border: true }));
    setCell(ws, curR, 4, makeCell(r.bagLabel, { border: true }));
    setCell(ws, curR, 5, makeCell(r.newQty || '', { numFmt: '0', border: true }));
    setCell(ws, curR, 6, makeCell(r.oldQty || '', { numFmt: '0', border: true }));
    setCell(ws, curR, 7, makeCell(r.usedOnceQty || '', { numFmt: '0', border: true }));
    setCell(ws, curR, 8, makeCell(r.totalQty, { formula: `F${exR}+G${exR}+H${exR}`, numFmt: '0', bold: true, border: true }));
    sumN += r.newQty;
    sumO += r.oldQty;
    sumU += r.usedOnceQty;
    sumT += r.totalQty;
    rowHeights[curR] = { hpt: 20 };
    curR++;
  }

  const lastDataR = curR > startDataR ? curR - 1 : startDataR;
  if (curR === startDataR) {
    fillMergedBorder(ws, curR, 0, curR, 8);
    rowHeights[curR] = { hpt: 20 };
    curR++;
  }

  const rTot = curR;
  const exS = startDataR + 1;
  const exE = lastDataR + 1;
  setCell(ws, rTot, 0, makeCell('एकूण बेरीज', { bold: true, align: 'right', fill: 'F3F3F3', border: true }));
  merges.push({ s: { r: rTot, c: 0 }, e: { r: rTot, c: 4 } });
  setCell(ws, rTot, 5, makeCell(sumN, { formula: `SUM(F${exS}:F${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 6, makeCell(sumO, { formula: `SUM(G${exS}:G${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 7, makeCell(sumU, { formula: `SUM(H${exS}:H${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  setCell(ws, rTot, 8, makeCell(sumT, { formula: `SUM(I${exS}:I${exE})`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  fillMergedBorder(ws, rTot, 0, rTot, 8, 'F3F3F3');
  rowHeights[rTot] = { hpt: 24 };

  const rSig = rTot + 3;
  setCell(ws, rSig, 5, makeCell('तपासणी अमलदारांचे नांव व हुद्दा व स्वाक्षरी', { bold: true, size: 10 }));
  merges.push({ s: { r: rSig, c: 5 }, e: { r: rSig, c: 8 } });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rSig, c: 8 } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 7 }, { wch: 12 }, { wch: 16 }, { wch: 28 }, { wch: 14 },
    { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 11 },
  ];
  ws['!rows'] = rowHeights;
  return ws;
}

export function buildFormGMainSheet(data: FormGDataSummary, opts: FormGExcelOptions) {
  const ws: any = {};
  const merges: any[] = [];
  const rowHeights: any[] = [];
  const startDot = fmtDotDate(opts.startDate) || '01.04.2026';
  const endDot = fmtDotDate(opts.endDate) || '31.03.2027';
  const subReg = (opts.subRegionalOffice || 'नवेगांवबांध').trim();
  const fill = 'EAEAEA';

  // Top banners spanning 22 cols (A..V)
  const banners = [
    { text: 'महाराष्ट्र राज्य सहकारी आदिवासी विकास महामंडळ मर्यादित, नाशिक.', size: 13, hpt: 24 },
    { text: `नमुना 'ग' बारदाना अहवाल`, size: 11, hpt: 20 },
    { text: `(हंगाम ${opts.schemeYearLabel}) दिनांक ${endDot} अखेर आरंभीची शिल्लक / खरेदी, विक्री व शिल्लक दर्शविणारे तक्ता (उप-प्रादेशिक कार्यालय, ${subReg})`, size: 10, hpt: 20 },
    { text: `खरेदी केंद्र नांव :- ${opts.centerShortName}`, size: 10, hpt: 20 },
  ];
  banners.forEach((b, r) => {
    setCell(ws, r, 0, makeCell(b.text, { bold: true, size: b.size }));
    merges.push({ s: { r, c: 0 }, e: { r, c: 21 } });
    rowHeights[r] = { hpt: b.hpt };
  });

  // PART 1 (Columns 1..22, A..V)
  const top1: Array<{ c0: number; c1: number; label: string; mergeRows?: boolean }> = [
    { c0: 0, c1: 0, label: 'अ.\nक्र.', mergeRows: true },
    { c0: 1, c1: 1, label: 'बारदाना प्रकार', mergeRows: true },
    { c0: 2, c1: 4, label: `आरंभी शिल्लक साठा दिनांक\n${startDot}` },
    { c0: 5, c1: 6, label: `शासनाकडील\nपुरविलेला बारदाना` },
    { c0: 7, c1: 8, label: `प्रधान कार्यालयाने खरेदी केलेला\nएकदा वापरलेला (ई-टेंडर)` },
    { c0: 9, c1: 10, label: `भरडाई केंद्राकडून\nअंतर्गत आवक` },
    { c0: 11, c1: 12, label: `राईसमिल कडून आवक\nअंतर्गत` },
    { c0: 13, c1: 14, label: `खरेदी केंद्र स्तरावर` },
    { c0: 15, c1: 17, label: `एकूण आवक बारदाना` },
    { c0: 18, c1: 19, label: `तांदुळासोबत जावक\nनविन SBT बारदाना` },
    { c0: 20, c1: 21, label: `लिलावात मालासोबत विकलेला\nमाल रिकामा / भरलेला एकूण` },
  ];
  for (const h of top1) {
    setCell(ws, 4, h.c0, makeCell(h.label, { bold: true, size: 8, fill, border: true }));
    if (h.mergeRows) {
      merges.push({ s: { r: 4, c: h.c0 }, e: { r: 5, c: h.c1 } });
      fillMergedBorder(ws, 4, h.c0, 5, h.c1, fill);
    } else {
      merges.push({ s: { r: 4, c: h.c0 }, e: { r: 4, c: h.c1 } });
      fillMergedBorder(ws, 4, h.c0, 4, h.c1, fill);
    }
  }
  const sub1: Array<[number, string]> = [
    [2, 'मालासह'], [3, 'मोकळा'], [4, 'एकूण'],
    [5, 'मोकळा'], [6, 'मालासह'],
    [7, 'मोकळा'], [8, 'शेतकरी बारदाना मोकळा'],
    [9, 'धान मोकळा'], [10, 'तांदूळ मालासह'],
    [11, 'मोकळा'], [12, 'मोकळा'],
    [13, 'मोकळा'], [14, 'मालासह'],
    [15, 'मालासह'], [16, 'मोकळा'], [17, 'एकूण'],
    [18, 'मालासह तांदूळ'], [19, 'मालासह मका'],
    [20, 'मालासह'], [21, 'रिकामा'],
  ];
  for (const [c, lbl] of sub1) setCell(ws, 5, c, makeCell(lbl, { bold: true, size: 7, fill, border: true }));
  for (let c = 0; c <= 21; c++) setCell(ws, 6, c, makeCell(c + 1, { bold: true, size: 8, fill: 'F8FAFC', border: true }));
  rowHeights[4] = { hpt: 32 };
  rowHeights[5] = { hpt: 26 };
  rowHeights[6] = { hpt: 16 };

  // 5 data rows of Part 1 (r=7..11, Excel rows 8..12)
  data.mainRows.forEach((row, i) => {
    const r = 7 + i;
    const exR = r + 1;
    setCell(ws, r, 0, makeCell(row.srNo, { numFmt: '0', border: true }));
    setCell(ws, r, 1, makeCell(row.label, { align: 'left', bold: true, size: 8, border: true }));
    setCell(ws, r, 2, makeCell(row.openingFilled, { numFmt: '0', border: true }));
    setCell(ws, r, 3, makeCell(row.openingEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 4, makeCell(row.openingTotal, { formula: `C${exR}+D${exR}`, numFmt: '0', bold: true, border: true }));
    setCell(ws, r, 5, makeCell(row.govtEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 6, makeCell(row.govtFilled, { numFmt: '0', border: true }));
    setCell(ws, r, 7, makeCell(row.hoEtenderEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 8, makeCell(row.hoEtenderFarmerEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 9, makeCell(row.millingPaddyEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 10, makeCell(row.millingRiceFilled, { numFmt: '0', border: true }));
    setCell(ws, r, 11, makeCell(row.riceMillEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 12, makeCell(row.riceMillExtraEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 13, makeCell(row.centerEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 14, makeCell(row.centerFilled, { numFmt: '0', border: true }));
    setCell(ws, r, 15, makeCell(row.totalInFilled, { formula: `C${exR}+G${exR}+K${exR}+O${exR}`, numFmt: '0', bold: true, border: true }));
    setCell(ws, r, 16, makeCell(row.totalInEmpty, { formula: `D${exR}+F${exR}+H${exR}+I${exR}+J${exR}+L${exR}+M${exR}+N${exR}`, numFmt: '0', bold: true, border: true }));
    setCell(ws, r, 17, makeCell(row.totalInTotal, { formula: `P${exR}+Q${exR}`, numFmt: '0', bold: true, border: true }));
    setCell(ws, r, 18, makeCell(row.sbtRiceOut, { numFmt: '0', border: true }));
    setCell(ws, r, 19, makeCell(row.sbtMaizeOut, { numFmt: '0', border: true }));
    setCell(ws, r, 20, makeCell(row.auctionFilled, { numFmt: '0', border: true }));
    setCell(ws, r, 21, makeCell(row.auctionEmpty, { numFmt: '0', border: true }));
    rowHeights[r] = { hpt: 20 };
  });

  // Part 1 Total row (r=12, Excel row 13)
  const rTot1 = 12;
  setCell(ws, rTot1, 0, makeCell('एकूण', { bold: true, fill: 'F3F3F3', border: true }));
  merges.push({ s: { r: rTot1, c: 0 }, e: { r: rTot1, c: 1 } });
  for (let c = 2; c <= 21; c++) {
    const colL = XLSX.utils.encode_col(c);
    const val = data.mainRows.reduce((s, row) => {
      const vals = [
        0, 0,
        row.openingFilled, row.openingEmpty, row.openingTotal,
        row.govtEmpty, row.govtFilled, row.hoEtenderEmpty, row.hoEtenderFarmerEmpty,
        row.millingPaddyEmpty, row.millingRiceFilled, row.riceMillEmpty, row.riceMillExtraEmpty,
        row.centerEmpty, row.centerFilled, row.totalInFilled, row.totalInEmpty, row.totalInTotal,
        row.sbtRiceOut, row.sbtMaizeOut, row.auctionFilled, row.auctionEmpty,
      ];
      return s + vals[c];
    }, 0);
    setCell(ws, rTot1, c, makeCell(val, { formula: `SUM(${colL}8:${colL}12)`, numFmt: '0', bold: true, fill: 'F3F3F3', border: true }));
  }
  fillMergedBorder(ws, rTot1, 0, rTot1, 1, 'F3F3F3');
  rowHeights[rTot1] = { hpt: 22 };
  rowHeights[13] = { hpt: 12 };

  // PART 2 (Columns 1..2 + 23..39 -> 19 columns A..S)
  const p2TopR = 14; // Excel row 15
  const p2SubR = 15; // Excel row 16
  const p2NumR = 16; // Excel row 17
  const top2: Array<{ c0: number; c1: number; label: string; mergeRows?: boolean }> = [
    { c0: 0, c1: 0, label: 'अ.क्र.', mergeRows: true },
    { c0: 1, c1: 1, label: 'बारदाना प्रकार', mergeRows: true },
    { c0: 2, c1: 3, label: 'खरेदी केंद्रांना जावक\nअंतर्गत' },
    { c0: 4, c1: 5, label: 'भरडाई केंद्रास जावक' },
    { c0: 6, c1: 7, label: 'शेतकरी बारदाना वाटप' },
    { c0: 8, c1: 9, label: 'एकूण जावक बारदाना' },
    { c0: 10, c1: 12, label: `दिनांक ${endDot} ला साठा\nरजिस्टर प्रमाणे शिल्लक बारदाना` },
    { c0: 13, c1: 15, label: `दिनांक ${endDot} चे प्रत्यक्ष\nतपासणी प्रमाणे शिल्लक बारदाना` },
    { c0: 16, c1: 17, label: `दिनांक ${endDot} ला तपासणी\nमध्ये कमी आलेला बारदाना` },
    { c0: 18, c1: 18, label: 'शेरा', mergeRows: true },
  ];
  for (const h of top2) {
    setCell(ws, p2TopR, h.c0, makeCell(h.label, { bold: true, size: 8, fill, border: true }));
    if (h.mergeRows) {
      merges.push({ s: { r: p2TopR, c: h.c0 }, e: { r: p2SubR, c: h.c1 } });
      fillMergedBorder(ws, p2TopR, h.c0, p2SubR, h.c1, fill);
    } else {
      merges.push({ s: { r: p2TopR, c: h.c0 }, e: { r: p2TopR, c: h.c1 } });
      fillMergedBorder(ws, p2TopR, h.c0, p2TopR, h.c1, fill);
    }
  }
  const sub2: Array<[number, string]> = [
    [2, 'मोकळा'], [3, 'मोकळा'],
    [4, 'मालासह'], [5, 'मोकळा'],
    [6, 'मोकळा'], [7, 'मालासह'],
    [8, 'मालासह'], [9, 'मोकळा'],
    [10, 'मालासह'], [11, 'मोकळा'], [12, 'एकूण'],
    [13, 'मालासह'], [14, 'मोकळा'], [15, 'एकूण'],
    [16, 'नग'], [17, 'किंमत'],
  ];
  for (const [c, lbl] of sub2) setCell(ws, p2SubR, c, makeCell(lbl, { bold: true, size: 7, fill, border: true }));
  setCell(ws, p2NumR, 0, makeCell(1, { bold: true, size: 8, fill: 'F8FAFC', border: true }));
  setCell(ws, p2NumR, 1, makeCell(2, { bold: true, size: 8, fill: 'F8FAFC', border: true }));
  for (let c = 2; c <= 18; c++) setCell(ws, p2NumR, c, makeCell(21 + c, { bold: true, size: 8, fill: 'F8FAFC', border: true }));
  rowHeights[p2TopR] = { hpt: 32 };
  rowHeights[p2SubR] = { hpt: 24 };
  rowHeights[p2NumR] = { hpt: 16 };

  // 5 data rows of Part 2 (r=17..21, Excel rows 18..22 -> linked directly to Part 1 rows 8..12!)
  data.mainRows.forEach((row, i) => {
    const p1Ex = 8 + i;
    const r = 17 + i;
    const exR = r + 1;
    setCell(ws, r, 0, makeCell(row.srNo, { numFmt: '0', border: true }));
    setCell(ws, r, 1, makeCell(row.label, { align: 'left', bold: true, size: 8, border: true }));
    setCell(ws, r, 2, makeCell(row.otherCenterEmptyA, { numFmt: '0', border: true }));
    setCell(ws, r, 3, makeCell(row.otherCenterEmptyB, { numFmt: '0', border: true }));
    setCell(ws, r, 4, makeCell(row.millingFilled, { numFmt: '0', border: true }));
    setCell(ws, r, 5, makeCell(row.millingEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 6, makeCell(row.farmerDistEmpty, { numFmt: '0', border: true }));
    setCell(ws, r, 7, makeCell(row.farmerDistFilled, { numFmt: '0', border: true }));
    setCell(ws, r, 8, makeCell(row.totalOutFilled, { formula: `E${exR}+G${exR}`, numFmt: '0', bold: true, border: true }));
    setCell(ws, r, 9, makeCell(row.totalOutEmpty, { formula: `C${exR}+D${exR}+F${exR}+H${exR}`, numFmt: '0', bold: true, border: true }));
    setCell(ws, r, 10, makeCell(row.bookFilled, { formula: `P${p1Ex}-E${exR}`, numFmt: '0', bold: true, border: true }));
    setCell(ws, r, 11, makeCell(row.bookEmpty, { formula: `Q${p1Ex}-G${exR}-C${exR}-D${exR}-F${exR}`, numFmt: '0', bold: true, border: true }));
    setCell(ws, r, 12, makeCell(row.bookTotal, { formula: `K${exR}+L${exR}`, numFmt: '0', bold: true, border: true }));
    setCell(ws, r, 13, makeCell(row.actualFilled ?? '', { numFmt: '0', border: true }));
    setCell(ws, r, 14, makeCell(row.actualEmpty ?? '', { numFmt: '0', border: true }));
    setCell(
      ws,
      r,
      15,
      makeCell(row.actualTotal ?? 0, {
        formula: `IF(AND(N${exR}="",O${exR}=""),"",N(N${exR})+N(O${exR}))`,
        numFmt: '0',
        bold: true,
        border: true,
      })
    );
    setCell(
      ws,
      r,
      16,
      makeCell(row.diffQty ?? 0, {
        formula: `IF(P${exR}="","",P${exR}-M${exR})`,
        numFmt: '0',
        bold: true,
        border: true,
      })
    );
    setCell(ws, r, 17, makeCell(row.shortageValue ?? '', { numFmt: '#,##0', border: true }));
    setCell(ws, r, 18, makeCell(row.remark || '', { align: 'left', size: 8, border: true }));
    rowHeights[r] = { hpt: 20 };
  });

  // Part 2 Total row (r=22, Excel row 23)
  const rTot2 = 22;
  setCell(ws, rTot2, 0, makeCell('एकूण', { bold: true, fill: 'F3F3F3', border: true }));
  merges.push({ s: { r: rTot2, c: 0 }, e: { r: rTot2, c: 1 } });
  for (let c = 2; c <= 17; c++) {
    const colL = XLSX.utils.encode_col(c);
    const val = data.mainRows.reduce((s, row) => {
      const vals = [
        0, 0,
        row.otherCenterEmptyA, row.otherCenterEmptyB,
        row.millingFilled, row.millingEmpty,
        row.farmerDistEmpty, row.farmerDistFilled,
        row.totalOutFilled, row.totalOutEmpty,
        row.bookFilled, row.bookEmpty, row.bookTotal,
        row.actualFilled ?? 0, row.actualEmpty ?? 0, row.actualTotal ?? 0,
        row.diffQty ?? 0, row.shortageValue ?? 0,
      ];
      return s + (vals[c] || 0);
    }, 0);
    setCell(ws, rTot2, c, makeCell(val, { formula: `SUM(${colL}18:${colL}22)`, numFmt: c === 17 ? '#,##0' : '0', bold: true, fill: 'F3F3F3', border: true }));
  }
  setCell(ws, rTot2, 18, makeCell('', { fill: 'F3F3F3', border: true }));
  fillMergedBorder(ws, rTot2, 0, rTot2, 1, 'F3F3F3');
  rowHeights[rTot2] = { hpt: 22 };

  // Bottom 4 official PDF signature blocks
  const rSig1 = 26;
  const rSig2 = 27;
  setCell(ws, rSig1, 0, makeCell('नांव स्वाक्षरी', { bold: true, size: 9 }));
  merges.push({ s: { r: rSig1, c: 0 }, e: { r: rSig1, c: 3 } });
  setCell(ws, rSig2, 0, makeCell('गोदाम रक्षक / प्रक्रिया केंद्र प्रमुख', { bold: true, size: 9 }));
  merges.push({ s: { r: rSig2, c: 0 }, e: { r: rSig2, c: 3 } });

  setCell(ws, rSig1, 4, makeCell('तपासणीस अमलदाराचे नांव व हुद्दा स्वाक्षरी', { bold: true, size: 9 }));
  merges.push({ s: { r: rSig1, c: 4 }, e: { r: rSig1, c: 9 } });
  setCell(ws, rSig2, 4, makeCell('नांव हुद्दा व मुख्यालय', { bold: true, size: 9 }));
  merges.push({ s: { r: rSig2, c: 4 }, e: { r: rSig2, c: 9 } });

  setCell(ws, rSig1, 10, makeCell('उप-प्रादेशिक व्यवस्थापक', { bold: true, size: 9 }));
  merges.push({ s: { r: rSig1, c: 10 }, e: { r: rSig1, c: 15 } });
  setCell(ws, rSig2, 10, makeCell(subReg, { bold: true, size: 9 }));
  merges.push({ s: { r: rSig2, c: 10 }, e: { r: rSig2, c: 15 } });

  setCell(ws, rSig1, 16, makeCell('प्रादेशिक व्यवस्थापक', { bold: true, size: 9 }));
  merges.push({ s: { r: rSig1, c: 16 }, e: { r: rSig1, c: 21 } });
  setCell(ws, rSig2, 16, makeCell(subReg, { bold: true, size: 9 }));
  merges.push({ s: { r: rSig2, c: 16 }, e: { r: rSig2, c: 21 } });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rSig2, c: 21 } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 5 }, { wch: 18 },
    { wch: 8 }, { wch: 8 }, { wch: 9 },
    { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 9 },
    { wch: 8 }, { wch: 9 }, { wch: 8 }, { wch: 8 },
    { wch: 8 }, { wch: 8 }, { wch: 9 }, { wch: 9 }, { wch: 9 },
    { wch: 9 }, { wch: 9 }, { wch: 8 }, { wch: 8 },
  ];
  ws['!rows'] = rowHeights;
  return ws;
}

export function buildFormGWorkbook(data: FormGDataSummary, opts: FormGExcelOptions) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildFormGInwardSheet(data, opts), 'आवक सपोर्टिंग');
  XLSX.utils.book_append_sheet(wb, buildFormGOutwardSheet(data, opts), 'जावक सपोर्टिंग');
  XLSX.utils.book_append_sheet(wb, buildFormGMainSheet(data, opts), 'नमुना ग मुख्य अहवाल');
  return wb;
}
