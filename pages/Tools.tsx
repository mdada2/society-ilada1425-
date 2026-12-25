import React, { useCallback, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import StickyPageHeader from '../components/StickyPageHeader';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  GitMerge,
  Info,
  Landmark,
  Layers,
  Loader2,
  MessageSquare,
  RotateCcw,
  Scissors,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { downloadBlob } from '../utils/downloadUtils';
import SearchInput from '../components/SearchInput';
import {
  analyzeDataHealth,
  buildNoticeRecipients,
  BulkCleanupPreview,
  CleanupAction,
  consolidateExcelRows,
  ConsolidatedOutputRow,
  ConsolidatorRawRow,
  HealthCategory,
  mergeTwoExcelSheets,
  MergeExcelResult,
  NoticeAudience,
  previewBulkCleanup,
  previewLoanBankLinks,
  simulateAnnualLoanAndDividend,
  splitActiveAndArchived,
  splitExcelRowsByColumn,
} from '../utils/toolsUtils';

type ToolsTabId = 'health' | 'simulator' | 'excel' | 'cleanup' | 'notices';
type ExcelModeId = 'consolidate' | 'merge' | 'split';

const toNum = (val: unknown): number => {
  if (val === null || val === undefined || val === '') return 0;
  const n = Number(String(val).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
};

const exportXlsxWorkbook = async (wb: XLSX.WorkBook, filename: string) => {
  const wbOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbOut], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  await downloadBlob(blob, filename);
};

const DEFAULT_TEMPLATES: Record<NoticeAudience, string> = {
  loan_defaulters:
    'सप्रेम नमस्कार {name} (सभासद क्र. {memberNo}, गाव: {village}), {societyName} मार्फत कळविण्यात येते की आपले पीक कर्ज मुद्दल ₹{principal} व व्याज ₹{interest} (एकूण ₹{totalDue}) बाकी आहे. कृपया लवकरात लवकर रक्कम भरून सहकार्य करावे.',
  paddy_farmers:
    'नमस्कार {name} (गाव: {village}), {societyName} धान खरेदी केंद्रावर आपले {tokens} टोकन ({bags} पोती / {weightQtl} Qtl) नोंदवले आहेत. देय प्रलंबित रक्कम ₹{totalDue} आहे. अधिक माहितीसाठी केंद्राशी संपर्क साधा.',
  all_active_members:
    'सप्रेम नमस्कार {name} (सभासद क्र. {memberNo}, गाव: {village}), {societyName} कडून आपणास सर्वसाधारण सूचना / बैठकीस उपस्थित राहण्याचे निमंत्रण देत आहोत. धन्यवाद!',
};

const PLACEHOLDER_CHIPS = [
  '{name}',
  '{memberNo}',
  '{village}',
  '{principal}',
  '{interest}',
  '{totalDue}',
  '{tokens}',
  '{bags}',
  '{weightQtl}',
  '{societyName}',
];

export const Tools: React.FC = () => {
  const {
    members,
    transactions,
    archivedTransactions,
    paddyFarmerProfiles,
    paddyTokens,
    getActiveSeason,
    societyBanks,
    settings,
    setTransactions,
    setSocietyBanks,
  } = useApp();
  const { showConfirm, showToast } = useDialog();

  const [activeTab, setActiveTab] = useState<ToolsTabId>('health');
  const activeSeason = getActiveSeason();

  const { activeTransactions } = useMemo(
    () => splitActiveAndArchived(transactions, archivedTransactions),
    [transactions, archivedTransactions]
  );

  // ── Tab 1: Data Health ────────────────────────────────────────────────────
  const healthReport = useMemo(
    () =>
      analyzeDataHealth({
        members,
        transactions,
        archivedTransactions,
        paddyFarmerProfiles,
        paddyTokens,
      }),
    [members, transactions, archivedTransactions, paddyFarmerProfiles, paddyTokens]
  );

  const [healthFilter, setHealthFilter] = useState<'ALL' | HealthCategory>('ALL');
  const [healthShowAll, setHealthShowAll] = useState(false);

  const filteredHealthFindings = useMemo(() => {
    if (healthFilter === 'ALL') return healthReport.findings;
    return healthReport.findings.filter((f) => f.category === healthFilter);
  }, [healthReport.findings, healthFilter]);

  const visibleHealthFindings = healthShowAll
    ? filteredHealthFindings
    : filteredHealthFindings.slice(0, 40);

  const handleExportHealthReport = async () => {
    if (healthReport.findings.length === 0) {
      showToast('कोणतीही त्रुटी नाही — सर्व डेटा निरोगी आहे!', 'info');
      return;
    }
    const wb = XLSX.utils.book_new();
    const rows = healthReport.findings.map((f, idx) => [
      idx + 1,
      f.severity === 'critical' ? 'गंभीर (Critical)' : f.severity === 'warning' ? 'लक्ष द्या (Warning)' : 'माहिती (Info)',
      f.category,
      f.title,
      f.memberNo || '',
      f.village || '',
      f.amount ?? '',
      f.details,
    ]);
    const ws = XLSX.utils.aoa_to_sheet([
      ['अ.क्र.', 'पातळी', 'वर्ग', 'शीर्षक', 'सभासद क्र.', 'गाव', 'रक्कम (₹)', 'सविस्तर माहिती'],
      ...rows,
    ]);
    ws['!cols'] = [
      { wch: 8 },
      { wch: 18 },
      { wch: 22 },
      { wch: 36 },
      { wch: 14 },
      { wch: 16 },
      { wch: 14 },
      { wch: 60 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Data Health Report');
    await exportXlsxWorkbook(wb, `Data_Health_Report_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  // ── Tab 2: Annual Loan Interest & Dividend Simulator ─────────────────────
  const savedFirstYearRate = settings.firstYearInterestRate ?? 6;
  const savedSubsequentRate = settings.subsequentYearInterestRate ?? 12;
  const fyStartStr = settings.financialYearStart || '2026-04-01';
  const fyEndStr = settings.financialYearEnd || '2027-03-31';

  const [simAsOfDate, setSimAsOfDate] = useState<string>(fyEndStr);
  const [simFirstRateInput, setSimFirstRateInput] = useState<number>(savedFirstYearRate);
  const [simSubRateInput, setSimSubRateInput] = useState<number>(savedSubsequentRate);
  const [simDividendPctInput, setSimDividendPctInput] = useState<number>(8);
  const [simTableMode, setSimTableMode] = useState<'loan' | 'dividend'>('loan');
  const [simSearch, setSimSearch] = useState('');

  const simResult = useMemo(
    () =>
      simulateAnnualLoanAndDividend({
        members,
        asOfDate: simAsOfDate || fyEndStr,
        fyStartStr,
        fyEndStr,
        currentFirstYearRate: savedFirstYearRate,
        currentSubsequentRate: savedSubsequentRate,
        simFirstYearRate: Number.isFinite(simFirstRateInput) ? simFirstRateInput : savedFirstYearRate,
        simSubsequentRate: Number.isFinite(simSubRateInput) ? simSubRateInput : savedSubsequentRate,
        dividendRatePct: Number.isFinite(simDividendPctInput) ? simDividendPctInput : 0,
        hideFirstYearInterest: true,
      }),
    [
      members,
      simAsOfDate,
      fyStartStr,
      fyEndStr,
      savedFirstYearRate,
      savedSubsequentRate,
      simFirstRateInput,
      simSubRateInput,
      simDividendPctInput,
    ]
  );

  const filteredSimRows = useMemo(() => {
    const q = simSearch.trim().toLowerCase();
    if (simTableMode === 'loan') {
      return !q
        ? simResult.borrowerRows
        : simResult.borrowerRows.filter(
            (r) =>
              r.name.toLowerCase().includes(q) ||
              r.memberNo.toLowerCase().includes(q) ||
              r.village.toLowerCase().includes(q)
          );
    }
    return !q
      ? simResult.dividendRows
      : simResult.dividendRows.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.memberNo.toLowerCase().includes(q) ||
            r.village.toLowerCase().includes(q)
        );
  }, [simResult, simTableMode, simSearch]);

  const handleExportSimulation = async () => {
    const wb = XLSX.utils.book_new();
    const loanSheet = XLSX.utils.aoa_to_sheet([
      [
        'सभासद क्र.',
        'नाव',
        'गाव',
        'कर्ज मुद्दल (₹)',
        'आधीचे बुक केलेले व्याज (₹)',
        'मूळ कर्ज दिनांक',
        'शेवटची गणना दिनांक',
        `चालू दर (${savedFirstYearRate}%/${savedSubsequentRate}%) व्याज (₹)`,
        `नवीन दर (${simFirstRateInput}%/${simSubRateInput}%) व्याज (₹)`,
        'फरक (₹)',
      ],
      ...simResult.borrowerRows.map((r) => [
        r.memberNo,
        r.name,
        r.village,
        r.principal,
        r.bookedInterest,
        r.originalLoanDate || '-',
        r.lastCalcDate,
        r.currentInterest,
        r.simulatedInterest,
        r.interestDiff,
      ]),
    ]);
    loanSheet['!cols'] = [
      { wch: 12 },
      { wch: 28 },
      { wch: 16 },
      { wch: 15 },
      { wch: 18 },
      { wch: 14 },
      { wch: 16 },
      { wch: 22 },
      { wch: 22 },
      { wch: 14 },
    ];
    XLSX.utils.book_append_sheet(wb, loanSheet, 'Loan Interest Sim');

    const divSheet = XLSX.utils.aoa_to_sheet([
      ['सभासद क्र.', 'नाव', 'गाव', 'शेअर भांडवल (₹)', `लाभांश @ ${simDividendPctInput}% (₹)`],
      ...simResult.dividendRows.map((d) => [d.memberNo, d.name, d.village, d.shareBalance, d.dividendAmount]),
    ]);
    divSheet['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, divSheet, 'Dividend Sim');

    await exportXlsxWorkbook(wb, `Annual_Closing_DryRun_${simAsOfDate || 'sim'}.xlsx`);
  };

  // ── Tab 3: Excel Tools (Consolidator + Merger + Column Splitter) ─────────
  const [excelMode, setExcelMode] = useState<ExcelModeId>('consolidate');

  // 3A: Consolidator
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [consFile, setConsFile] = useState<File | null>(null);
  const [consWorkbook, setConsWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [consHeaders, setConsHeaders] = useState<string[]>([]);
  const [consRawRows, setConsRawRows] = useState<ConsolidatorRawRow[]>([]);
  const [consRows, setConsRows] = useState<ConsolidatedOutputRow[]>([]);
  const [consUnitMode, setConsUnitMode] = useState<'currency' | 'number'>('currency');
  const [consError, setConsError] = useState('');
  const [consBusy, setConsBusy] = useState(false);

  const handleConsolidatorUpload = useCallback((f: File | null) => {
    if (!f) return;
    if (!f.name.match(/\.(xlsx|xls|csv)$/i)) {
      setConsError('कृपया फक्त .xlsx, .xls किंवा .csv फाईल निवडा.');
      return;
    }
    setConsError('');
    setConsFile(f);
    setConsRows([]);
    setConsBusy(true);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const wb = XLSX.read(data, { type: 'array' });
        const sheetName = wb.SheetNames[0];
        const ws = wb.Sheets[sheetName];
        const json: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (json.length < 2) {
          setConsError('फाईलमध्ये किमान 1 हेडर ओळ व 1 डेटा ओळ असणे आवश्यक आहे.');
          setConsBusy(false);
          return;
        }
        const hdr = (json[0] as any[]).map((h) => String(h ?? ''));
        setConsHeaders(hdr);
        const rows: ConsolidatorRawRow[] = json
          .slice(1)
          .filter((r) => r.some((c) => String(c ?? '').trim() !== ''))
          .map((row) => ({
            colA: String(row[0] ?? '').trim(),
            colB: String(row[1] ?? '').trim(),
            colC: String(row[2] ?? '').trim(),
            colD: String(row[3] ?? '').trim(),
            colE: String(row[4] ?? '').trim(),
            colF: String(row[5] ?? '').trim(),
            colK: toNum(row[10]),
            colL: toNum(row[11]),
          }));
        setConsRawRows(rows);
        setConsWorkbook(wb);
        setConsRows(consolidateExcelRows(rows));
      } catch (err: any) {
        setConsError('फाईल वाचताना त्रुटी: ' + (err?.message || String(err)));
      } finally {
        setConsBusy(false);
      }
    };
    reader.readAsArrayBuffer(f);
  }, []);

  const formatConsVal = (n: number) => {
    const formatted = n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    return consUnitMode === 'currency' ? `₹${formatted}` : formatted;
  };

  const handleDownloadConsolidated = async () => {
    if (!consWorkbook || !consRows.length) return;
    setConsBusy(true);
    try {
      const colC = consHeaders[2] || 'Col C';
      const colD = consHeaders[3] || 'Col D';
      const colE = consHeaders[4] || 'Col E';
      const colF = consHeaders[5] || 'Col F';
      const colK = consHeaders[10] || 'Col K';
      const colL = consHeaders[11] || 'Col L';

      const sheetData: any[][] = [
        [
          consHeaders[0] || 'Col A',
          consHeaders[1] || 'Col B',
          colC,
          colD,
          colE,
          colF,
          `${colK} (एकूण)`,
          `${colL} (एकूण)`,
          'एकूण (K+L)',
          'Records',
        ],
        ...consRows.map((r) => [
          r.colA,
          r.colB,
          r.colC,
          r.colD,
          r.colE,
          r.colF,
          r.totalK,
          r.totalL,
          r.totalK + r.totalL,
          r.count,
        ]),
      ];

      const newWS = XLSX.utils.aoa_to_sheet(sheetData);
      newWS['!cols'] = [
        { wch: 24 },
        { wch: 24 },
        { wch: 18 },
        { wch: 18 },
        { wch: 18 },
        { wch: 18 },
        { wch: 16 },
        { wch: 16 },
        { wch: 16 },
        { wch: 10 },
      ];

      const existingIdx = consWorkbook.SheetNames.indexOf('Consolidated');
      if (existingIdx !== -1) {
        consWorkbook.SheetNames.splice(existingIdx, 1);
        delete consWorkbook.Sheets['Consolidated'];
      }
      XLSX.utils.book_append_sheet(consWorkbook, newWS, 'Consolidated');
      const outName = consFile
        ? consFile.name.replace(/\.(xlsx|xls|csv)$/i, '') + '_Consolidated.xlsx'
        : 'Consolidated.xlsx';
      await exportXlsxWorkbook(consWorkbook, outName);
      showToast('Consolidated Excel फाईल तयार झाली!', 'success');
    } catch (err: any) {
      setConsError('Download त्रुटी: ' + (err?.message || String(err)));
    } finally {
      setConsBusy(false);
    }
  };

  // 3B: Two-File Merger
  const mergeInput1Ref = useRef<HTMLInputElement>(null);
  const mergeInput2Ref = useRef<HTMLInputElement>(null);
  const [mFile1Name, setMFile1Name] = useState('');
  const [mFile2Name, setMFile2Name] = useState('');
  const [mHeaders1, setMHeaders1] = useState<string[]>([]);
  const [mHeaders2, setMHeaders2] = useState<string[]>([]);
  const [mRows1, setMRows1] = useState<any[][]>([]);
  const [mRows2, setMRows2] = useState<any[][]>([]);
  const [keyColCount, setKeyColCount] = useState<number>(2);
  const [mergeResult, setMergeResult] = useState<MergeExcelResult | null>(null);
  const [mergeError, setMergeError] = useState('');

  const handleMergeUpload = (f: File | null, num: 1 | 2) => {
    if (!f) return;
    if (!f.name.match(/\.(xlsx|xls|csv)$/i)) {
      setMergeError('कृपया फक्त .xlsx, .xls किंवा .csv फाईल अपलोड करा.');
      return;
    }
    setMergeError('');
    setMergeResult(null);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target?.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (json.length < 2) {
          setMergeError(`File ${num} मध्ये डेटा रिकामा आहे.`);
          return;
        }
        const hdrs = json[0].map((h) => String(h ?? ''));
        const rows = json.slice(1).filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
        if (num === 1) {
          setMFile1Name(f.name);
          setMHeaders1(hdrs);
          setMRows1(rows);
        } else {
          setMFile2Name(f.name);
          setMHeaders2(hdrs);
          setMRows2(rows);
        }
      } catch (err: any) {
        setMergeError(`File ${num} वाचताना त्रुटी: ` + (err?.message || String(err)));
      }
    };
    reader.readAsArrayBuffer(f);
  };

  const handleRunMerge = () => {
    if (!mRows1.length || !mRows2.length) {
      setMergeError('कृपया दोन्ही Excel फाईल्स अपलोड करा.');
      return;
    }
    setMergeError('');
    const res = mergeTwoExcelSheets({
      headers1: mHeaders1,
      rows1: mRows1,
      headers2: mHeaders2,
      rows2: mRows2,
      keyColCount,
    });
    setMergeResult(res);
    showToast(`मर्ज पूर्ण! एकूण ${res.rows.length} ओळी तयार झाल्या.`, 'success');
  };

  const handleDownloadMerged = async () => {
    if (!mergeResult || !mergeResult.rows.length) return;
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([mergeResult.headers, ...mergeResult.rows]);
    ws['!cols'] = mergeResult.headers.map(() => ({ wch: 20 }));
    XLSX.utils.book_append_sheet(wb, ws, 'Merged');
    const outName = (mFile1Name.replace(/\.(xlsx|xls|csv)$/i, '') || 'File1') + '_Merged.xlsx';
    await exportXlsxWorkbook(wb, outName);
  };

  // 3C: Column / Village Splitter (New!)
  const splitInputRef = useRef<HTMLInputElement>(null);
  const [splitFileName, setSplitFileName] = useState('');
  const [splitHeaders, setSplitHeaders] = useState<string[]>([]);
  const [splitRows, setSplitRows] = useState<any[][]>([]);
  const [splitColIdx, setSplitColIdx] = useState<number>(0);
  const [splitError, setSplitError] = useState('');

  const handleSplitUpload = (f: File | null) => {
    if (!f) return;
    if (!f.name.match(/\.(xlsx|xls|csv)$/i)) {
      setSplitError('कृपया फक्त .xlsx, .xls किंवा .csv फाईल निवडा.');
      return;
    }
    setSplitError('');
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target?.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (json.length < 2) {
          setSplitError('फाईलमध्ये हेडर व डेटा ओळी आवश्यक आहेत.');
          return;
        }
        const hdrs = json[0].map((h, i) => String(h ?? '').trim() || `Col ${i + 1}`);
        const rows = json.slice(1).filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
        setSplitFileName(f.name);
        setSplitHeaders(hdrs);
        setSplitRows(rows);
        const villageIdx = hdrs.findIndex((h) => /village|गाव|hangam|हंगाम|season|center/i.test(h));
        setSplitColIdx(villageIdx >= 0 ? villageIdx : 0);
      } catch (err: any) {
        setSplitError('फाईल वाचताना त्रुटी: ' + (err?.message || String(err)));
      }
    };
    reader.readAsArrayBuffer(f);
  };

  const splitPreview = useMemo(() => {
    if (!splitHeaders.length || !splitRows.length) return null;
    return splitExcelRowsByColumn(splitHeaders, splitRows, splitColIdx);
  }, [splitHeaders, splitRows, splitColIdx]);

  const handleDownloadSplitWorkbook = async () => {
    if (!splitPreview || !splitPreview.groups.length) return;
    const wb = XLSX.utils.book_new();
    const summaryRows = splitPreview.groups.map((g, i) => [
      i + 1,
      g.groupValue,
      g.sheetName,
      g.rowCount,
    ]);
    const summaryWs = XLSX.utils.aoa_to_sheet([
      ['अ.क्र.', `${splitHeaders[splitColIdx] || 'Group'} नाव`, 'शीट नाव', 'एकूण नोंदी'],
      ...summaryRows,
      ['', 'एकूण', '', splitPreview.totalRows],
    ]);
    summaryWs['!cols'] = [{ wch: 8 }, { wch: 28 }, { wch: 26 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary');

    for (const grp of splitPreview.groups) {
      const ws = XLSX.utils.aoa_to_sheet([splitHeaders, ...grp.rows]);
      ws['!cols'] = splitHeaders.map(() => ({ wch: 20 }));
      XLSX.utils.book_append_sheet(wb, ws, grp.sheetName);
    }

    const outName = (splitFileName.replace(/\.(xlsx|xls|csv)$/i, '') || 'Split') + '_ByGroup.xlsx';
    await exportXlsxWorkbook(wb, outName);
    showToast(`${splitPreview.groups.length} शीट्ससह Excel फाईल तयार झाली!`, 'success');
  };

  // ── Tab 4: Safe Data Cleanup & Loan Linker ────────────────────────────────
  const [selectedTargetBankId, setSelectedTargetBankId] = useState<string>(societyBanks[0]?.id || '');
  const [linkStartDate, setLinkStartDate] = useState<string>('');
  const [linkEndDate, setLinkEndDate] = useState<string>('');
  const [isLinking, setIsLinking] = useState(false);

  const effectiveBankId = useMemo(() => {
    if (selectedTargetBankId && societyBanks.some((b) => b.id === selectedTargetBankId)) {
      return selectedTargetBankId;
    }
    return societyBanks[0]?.id || '';
  }, [selectedTargetBankId, societyBanks]);

  const loanLinkPreview = useMemo(
    () =>
      previewLoanBankLinks({
        transactions,
        archivedTransactions,
        societyBanks,
        targetBankId: effectiveBankId,
        startDate: linkStartDate,
        endDate: linkEndDate,
      }),
    [transactions, archivedTransactions, societyBanks, effectiveBankId, linkStartDate, linkEndDate]
  );

  const handleExecuteLoanLink = async () => {
    if (!effectiveBankId || !loanLinkPreview.targetBank) {
      showToast('कृपया लक्ष्य बँक खाते निवडा!', 'warning');
      return;
    }
    if (loanLinkPreview.matchedCount === 0) {
      showToast('निवडलेल्या कालावधीत बँक खात्याशी न जोडलेले कोणतेही सक्रिय कर्ज वाटप व्यवहार नाहीत.', 'info');
      return;
    }

    const bank = loanLinkPreview.targetBank;
    const confirmed = await showConfirm({
      title: 'Link Unlinked Loans to Bank',
      titleMr: 'कर्ज वाटप व्यवहार बँक खात्याशी जोडायचे?',
      message: `Link ${loanLinkPreview.matchedCount} loan disbursements (₹${loanLinkPreview.totalAmount.toLocaleString()}) to ${bank.bankName}?`,
      messageMr: `फक्त सक्रिय ${loanLinkPreview.matchedCount} कर्ज वाटप व्यवहार (एकूण ₹${loanLinkPreview.totalAmount.toLocaleString()}) "${bank.bankName} - A/c ${bank.accountNo}" या खात्याशी जोडले जातील. मागील वर्षाचे ${archivedTransactions.length} आर्काइव्ह व्यवहार जसेच्या तसे सुरक्षित राहतील.`,
      icon: '🏦',
      confirmText: 'Link Now',
      confirmTextMr: 'होय, लिंक करा',
      confirmColor: 'blue',
    });
    if (!confirmed) return;

    setIsLinking(true);
    try {
      setTransactions(loanLinkPreview.nextActiveTransactions);
      setSocietyBanks(loanLinkPreview.nextBanks);
      showToast(
        `${loanLinkPreview.matchedCount} कर्ज वाटप व्यवहार (₹${loanLinkPreview.totalAmount.toLocaleString()}) ${bank.bankName} शी जोडले!`,
        'success',
        'लिंक पूर्ण'
      );
    } finally {
      setIsLinking(false);
    }
  };

  const [cleanupAction, setCleanupAction] = useState<CleanupAction>('duplicates');
  const [cutoffDate, setCutoffDate] = useState<string>('');
  const [activeCleanupPreview, setActiveCleanupPreview] = useState<BulkCleanupPreview | null>(null);
  const [cleanupResultMsg, setCleanupResultMsg] = useState<string[]>([]);
  const [isCleaning, setIsCleaning] = useState(false);

  const handleRunCleanupPreview = () => {
    if (cleanupAction === 'old' && !cutoffDate) {
      showToast('कृपया जुने व्यवहार तपासण्यासाठी दिनांक निवडा.', 'warning');
      return;
    }
    const preview = previewBulkCleanup({
      transactions,
      archivedTransactions,
      societyBanks,
      action: cleanupAction,
      cutoffDate,
    });
    setActiveCleanupPreview(preview);
    if (preview.removedCount === 0) {
      showToast('निवडलेल्या प्रकारात कोणताही खराब / दुबार सक्रिय व्यवहार सापडला नाही.', 'info', 'डेटा स्वच्छ आहे');
    }
  };

  const handleExecuteCleanup = async () => {
    if (!activeCleanupPreview || activeCleanupPreview.removedCount === 0) return;

    const freshPreview = previewBulkCleanup({
      transactions,
      archivedTransactions,
      societyBanks,
      action: activeCleanupPreview.action,
      cutoffDate,
    });

    if (freshPreview.removedCount === 0) {
      setActiveCleanupPreview(freshPreview);
      showToast('कोणतेही व्यवहार बाकी नाहीत.', 'info');
      return;
    }

    const confirmed = await showConfirm({
      title: 'Confirm Safe Cleanup',
      titleMr: `${freshPreview.removedCount} व्यवहार कायमचे हटवायचे?`,
      message: `Remove ${freshPreview.removedCount} active transactions? Archived data stays untouched.`,
      messageMr: `प्रिव्ह्यूमधील ${freshPreview.removedCount} सक्रिय व्यवहार हटवले जातील व संबंधित ${freshPreview.bankDeltas.length} बँक खात्यांची शिल्लक अचूकपणे अद्ययावत होईल. (${archivedTransactions.length} आर्काइव्ह व्यवहार सुरक्षित राहतील)`,
      icon: '⚠️',
      confirmText: 'Delete Selected',
      confirmTextMr: 'होय, स्वच्छ करा',
      confirmColor: 'red',
    });
    if (!confirmed) return;

    setIsCleaning(true);
    try {
      setTransactions(freshPreview.nextActiveTransactions);
      if (freshPreview.bankDeltas.length > 0) {
        setSocietyBanks(freshPreview.nextBanks);
      }

      const logLines = [
        `${freshPreview.removedCount} सक्रिय व्यवहार यशस्वीरित्या हटवले (${freshPreview.action}).`,
        ...freshPreview.bankDeltas.map(
          (bd) =>
            `बँक "${bd.bankName}" (A/c ${bd.accountNo}) फरक: ${bd.delta >= 0 ? '+' : ''}₹${bd.delta.toLocaleString()} -> नवीन शिल्लक ₹${bd.newBalance.toLocaleString()}`
        ),
        `संरक्षित आर्काइव्ह नोंदी: ${freshPreview.archivedProtectedCount} (कोणताही बदल नाही).`,
      ];
      setCleanupResultMsg(logLines);
      setActiveCleanupPreview(null);
      showToast('डेटा स्वच्छता सुरक्षितपणे पूर्ण झाली!', 'success', 'स्वच्छता पूर्ण');
    } finally {
      setIsCleaning(false);
    }
  };

  // ── Tab 5: Bulk Notice & WhatsApp Generator ───────────────────────────────
  const [noticeAudience, setNoticeAudience] = useState<NoticeAudience>('loan_defaulters');
  const [noticeVillage, setNoticeVillage] = useState<string>('ALL');
  const [noticeMinAmount, setNoticeMinAmount] = useState<number>(0);
  const [noticeSearch, setNoticeSearch] = useState<string>('');
  const [noticeTemplate, setNoticeTemplate] = useState<string>(DEFAULT_TEMPLATES.loan_defaulters);
  const [noticeShowAll, setNoticeShowAll] = useState(false);

  const handleAudienceChange = (aud: NoticeAudience) => {
    setNoticeAudience(aud);
    setNoticeTemplate(DEFAULT_TEMPLATES[aud]);
    setNoticeVillage('ALL');
    setNoticeShowAll(false);
  };

  const availableNoticeVillages = useMemo(() => {
    const vSet = new Set<string>();
    if (noticeAudience === 'paddy_farmers') {
      paddyFarmerProfiles.forEach((p) => {
        if (!activeSeason || p.season === activeSeason.code) {
          if (p.village) vSet.add(p.village);
        }
      });
    } else {
      members.forEach((m) => {
        if (m.isActive !== false && m.village) vSet.add(m.village);
      });
    }
    return Array.from(vSet).sort();
  }, [noticeAudience, members, paddyFarmerProfiles, activeSeason]);

  const allNoticeRecipients = useMemo(
    () =>
      buildNoticeRecipients({
        members,
        paddyFarmerProfiles,
        paddyTokens,
        activeSeason: activeSeason?.code || '',
        audience: noticeAudience,
        villageFilter: noticeVillage,
        minAmount: noticeMinAmount,
        societyName: settings.societyName || 'आदिवासी विविध कार्यकारी सहकारी संस्था',
        template: noticeTemplate,
      }),
    [
      members,
      paddyFarmerProfiles,
      paddyTokens,
      activeSeason,
      noticeAudience,
      noticeVillage,
      noticeMinAmount,
      settings.societyName,
      noticeTemplate,
    ]
  );

  const filteredRecipients = useMemo(() => {
    const q = noticeSearch.trim().toLowerCase();
    if (!q) return allNoticeRecipients;
    return allNoticeRecipients.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.memberNo.toLowerCase().includes(q) ||
        r.village.toLowerCase().includes(q) ||
        r.mobile.includes(q)
    );
  }, [allNoticeRecipients, noticeSearch]);

  const visibleRecipients = noticeShowAll ? filteredRecipients : filteredRecipients.slice(0, 40);

  const handleCopyNotice = async (msg: string, name: string) => {
    try {
      await navigator.clipboard.writeText(msg);
      showToast(`${name} यांचा संदेश कॉपी केला!`, 'success');
    } catch {
      showToast('संदेश कॉपी करताना अडचण आली.', 'warning');
    }
  };

  const handleExportNoticesExcel = async () => {
    if (!filteredRecipients.length) {
      showToast('एक्सपोर्ट करण्यासाठी कोणतेही सभासद निवडलेले नाहीत.', 'info');
      return;
    }
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['अ.क्र.', 'सभासद/शेतकरी क्र.', 'नाव', 'गाव', 'मोबाईल क्र.', 'रक्कम (₹)', 'तयार संदेश'],
      ...filteredRecipients.map((r, i) => [
        i + 1,
        r.memberNo,
        r.name,
        r.village,
        r.mobile,
        r.totalDue,
        r.message,
      ]),
    ]);
    ws['!cols'] = [
      { wch: 8 },
      { wch: 16 },
      { wch: 26 },
      { wch: 16 },
      { wch: 15 },
      { wch: 14 },
      { wch: 70 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Notices & Messages');
    await exportXlsxWorkbook(wb, `Society_Notices_${noticeAudience}.xlsx`);
  };

  // ── Navigation Tabs Config (Matches Settings.tsx UX) ─────────────────────
  const navTabs: {
    id: ToolsTabId;
    label: string;
    sublabel: string;
    icon: React.ReactNode;
    badge?: string;
    badgeColor?: string;
  }[] = [
    {
      id: 'health',
      label: 'डेटा आरोग्य व ताळमेळ',
      sublabel: 'गहाळ तारखा, निगेटिव्ह व दुबार',
      icon: <ShieldCheck size={17} />,
      badge:
        healthReport.countsBySeverity.critical > 0
          ? `${healthReport.countsBySeverity.critical}`
          : healthReport.findings.length > 0
          ? `${healthReport.findings.length}`
          : 'OK',
      badgeColor:
        healthReport.countsBySeverity.critical > 0
          ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
          : healthReport.findings.length > 0
          ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    },
    {
      id: 'simulator',
      label: 'वार्षिक व्याज Dry-Run',
      sublabel: 'खरे व्याज व लाभांश अंदाज',
      icon: <Calculator size={17} />,
    },
    {
      id: 'excel',
      label: 'Excel टूल्स (3-in-1)',
      sublabel: 'बेरीज, मर्ज व गावनिहाय विभाजन',
      icon: <FileSpreadsheet size={17} />,
    },
    {
      id: 'cleanup',
      label: 'डेटा दुरुस्ती व लिंक',
      sublabel: 'प्रिव्ह्यूसह सुरक्षित स्वच्छता',
      icon: <Database size={17} />,
      badge:
        healthReport.unlinkedLoanDebitCount > 0
          ? `${healthReport.unlinkedLoanDebitCount}`
          : undefined,
      badgeColor: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
    },
    {
      id: 'notices',
      label: 'सूचना व WhatsApp',
      sublabel: 'थकबाकीदार व शेतकरी संदेश',
      icon: <MessageSquare size={17} />,
    },
  ];

  const grandK = consRows.reduce((s, r) => s + r.totalK, 0);
  const grandL = consRows.reduce((s, r) => s + r.totalL, 0);
  const totalMergedDupRows = consRawRows.length - consRows.length;

  return (
    <div className="w-full min-w-0 max-w-5xl mx-auto px-3 py-4 sm:p-5 md:p-6 relative pb-24 space-y-4 overflow-x-clip">
      {/* Header Banner (Sticky + auto frosted blur on scroll) */}
      <StickyPageHeader
        className="-mx-3 sm:-mx-5 md:-mx-6 px-3 sm:px-5 md:px-6 -mt-4 sm:-mt-5 md:-mt-6 pt-3 sm:pt-4 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        defaultClassName="bg-white dark:bg-slate-800 border-b border-slate-200/80 dark:border-slate-700 shadow-sm sm:rounded-b-2xl"
        scrolledClassName="bg-white/75 dark:bg-slate-800/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md sm:rounded-b-2xl"
      >
        <div className="min-w-0">
          <h2 className="text-xl md:text-2xl font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
            <Wrench className="text-blue-600 dark:text-blue-400 shrink-0" size={22} />
            <span className="truncate">स्मार्ट टूल्स (Tools &amp; Utilities)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            डेटा आरोग्य तपासणी, वार्षिक व्याज व लाभांश Dry-Run, Excel 3-in-1 टूल्स, सुरक्षित दुरुस्ती व WhatsApp सूचना
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold shrink-0">
          <span className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            सक्रिय नोंदी: {activeTransactions.length}
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600">
            आर्काइव्ह: {archivedTransactions.length}
          </span>
          {healthReport.countsBySeverity.critical > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('health')}
              className="px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 hover:bg-red-100 transition"
            >
              ⚠️ {healthReport.countsBySeverity.critical} गंभीर त्रुटी
            </button>
          )}
        </div>
      </StickyPageHeader>

      {/* Mobile Wrapped Pill Tabs (All 5 visible, zero horizontal clipping) */}
      <div className="lg:hidden w-full flex flex-wrap gap-1.5">
        {navTabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold border transition-all ${
                isActive
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600 shadow-md'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[9px] font-black ${
                    isActive ? 'bg-white/20 text-white' : tab.badgeColor
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main Responsive 2-Column Shell */}
      <div className="w-full min-w-0 grid grid-cols-1 lg:grid-cols-[250px_1fr] gap-5 items-start">
        {/* Desktop Sticky Navigation Rail */}
        <aside className="hidden lg:flex flex-col gap-1.5 bg-white dark:bg-slate-800 p-2.5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 sticky top-28">
          {navTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between gap-2 ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-md'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`p-1.5 rounded-lg shrink-0 ${
                      isActive
                        ? 'bg-white/15 text-white'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                    }`}
                  >
                    {tab.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">{tab.label}</div>
                    <div
                      className={`text-[10px] truncate ${
                        isActive ? 'text-slate-300 dark:text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      {tab.sublabel}
                    </div>
                  </div>
                </div>
                {tab.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                      isActive ? 'bg-white/20 text-white' : tab.badgeColor
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Active Tab Content Panel */}
        <div className="w-full min-w-0 space-y-4">
          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 1: DATA HEALTH & AUDIT SCAN                                */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === 'health' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-extrabold text-base text-slate-800 dark:text-white flex items-center gap-2">
                      <Activity size={18} className="text-emerald-600" />
                      संपूर्ण डेटा आरोग्य व ताळमेळ तपासणी (Read-Only Audit)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      सभासद, सक्रिय/आर्काइव्ह व्यवहार व धान प्रोफाईलमधील गहाळ तारखा, दुबार नोंदी आणि चुकीच्या शिल्लकी स्वयंचलित शोधते.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportHealthReport}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
                  >
                    <FileSpreadsheet size={15} />
                    Excel अहवाल
                  </button>
                </div>

                {/* Health Summary Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">सभासद व धान</div>
                    <div className="text-lg font-black text-slate-800 dark:text-white mt-0.5">
                      {healthReport.activeMembersCount}{' '}
                      <span className="text-xs font-normal text-slate-400">/ {healthReport.totalMembers}</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      धान प्रोफाईल: {healthReport.paddyProfilesCount} • टोकन: {healthReport.paddyTokensCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200/70 dark:border-blue-800">
                    <div className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase">सक्रिय vs आर्काइव्ह</div>
                    <div className="text-lg font-black text-blue-800 dark:text-blue-200 mt-0.5">
                      {healthReport.activeTransactionsCount}
                    </div>
                    <div className="text-[10px] text-blue-600/80 dark:text-blue-300">
                      आर्काइव्ह सुरक्षित: {healthReport.archivedTransactionsCount}
                    </div>
                  </div>
                  <div
                    className={`p-3 rounded-xl border ${
                      healthReport.countsBySeverity.critical > 0
                        ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800'
                        : 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800'
                    }`}
                  >
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-300 uppercase">गंभीर / सावधगिरी</div>
                    <div
                      className={`text-lg font-black mt-0.5 ${
                        healthReport.countsBySeverity.critical > 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {healthReport.countsBySeverity.critical} गंभीर • {healthReport.countsBySeverity.warning} सावध
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      माहिती नोंदी: {healthReport.countsBySeverity.info}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                    <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">बँक न जोडलेले कर्ज</div>
                    <div className="text-lg font-black text-amber-800 dark:text-amber-200 mt-0.5">
                      {healthReport.unlinkedLoanDebitCount} व्यवहार
                    </div>
                    <div className="text-[10px] text-amber-700 dark:text-amber-300 flex items-center justify-between gap-1">
                      <span>₹{healthReport.unlinkedLoanDebitAmount.toLocaleString()}</span>
                      {healthReport.unlinkedLoanDebitCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('cleanup')}
                          className="underline font-bold"
                        >
                          लिंक करा →
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Category Filter Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'ALL' as const, label: `सर्व (${healthReport.findings.length})` },
                    {
                      id: 'missing_loan_date' as const,
                      label: `गहाळ कर्ज तारीख (${healthReport.countsByCategory.missing_loan_date})`,
                    },
                    {
                      id: 'negative_balance' as const,
                      label: `निगेटिव्ह शिल्लक (${healthReport.countsByCategory.negative_balance})`,
                    },
                    {
                      id: 'duplicate_member_no' as const,
                      label: `दुबार सभासद क्र. (${healthReport.countsByCategory.duplicate_member_no})`,
                    },
                    {
                      id: 'duplicate_aadhaar' as const,
                      label: `दुबार आधार (${healthReport.countsByCategory.duplicate_aadhaar})`,
                    },
                    {
                      id: 'duplicate_bank_account' as const,
                      label: `दुबार बँक खाते (${healthReport.countsByCategory.duplicate_bank_account})`,
                    },
                    {
                      id: 'duplicate_mobile' as const,
                      label: `समान मोबाईल (${healthReport.countsByCategory.duplicate_mobile})`,
                    },
                    {
                      id: 'invalid_transaction' as const,
                      label: `अवैध व्यवहार (${healthReport.countsByCategory.invalid_transaction})`,
                    },
                    {
                      id: 'paddy_missing_bank' as const,
                      label: `धान बँक अपूर्ण (${healthReport.countsByCategory.paddy_missing_bank})`,
                    },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => {
                        setHealthFilter(pill.id);
                        setHealthShowAll(false);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                        healthFilter === pill.id
                          ? 'bg-slate-800 text-white border-slate-800 dark:bg-blue-600 dark:border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                {/* Findings List */}
                {filteredHealthFindings.length === 0 ? (
                  <div className="p-8 text-center rounded-xl bg-emerald-50/70 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle2 className="mx-auto text-emerald-600 mb-2" size={32} />
                    <div className="font-bold text-sm text-emerald-800 dark:text-emerald-300">
                      या विभागात कोणतीही त्रुटी आढळली नाही!
                    </div>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">
                      संस्थेचा डेटा सर्व तपासण्यांमध्ये अचूक व स्वच्छ आहे.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                    {visibleHealthFindings.map((f) => {
                      const style =
                        f.severity === 'critical'
                          ? 'bg-red-50/80 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
                          : f.severity === 'warning'
                          ? 'bg-amber-50/80 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                          : 'bg-blue-50/70 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200';
                      const Icon =
                        f.severity === 'critical'
                          ? ShieldAlert
                          : f.severity === 'warning'
                          ? AlertTriangle
                          : Info;
                      return (
                        <div key={f.id} className={`p-3 rounded-xl border flex items-start gap-2.5 ${style}`}>
                          <Icon size={17} className="shrink-0 mt-0.5" />
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-xs sm:text-sm break-words">{f.title}</div>
                            <div className="text-[11px] opacity-85 mt-0.5 break-words">{f.details}</div>
                          </div>
                        </div>
                      );
                    })}
                    {filteredHealthFindings.length > 40 && !healthShowAll && (
                      <button
                        type="button"
                        onClick={() => setHealthShowAll(true)}
                        className="w-full py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-700/40"
                      >
                        उर्वरित {filteredHealthFindings.length - 40} नोंदी पहा (Show All)
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 2: ANNUAL INTEREST & DIVIDEND DRY-RUN SIMULATOR            */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === 'simulator' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-extrabold text-base text-slate-800 dark:text-white flex items-center gap-2">
                      <Calculator size={18} className="text-purple-600" />
                      वार्षिक कर्ज व्याज व लाभांश Dry-Run सिम्युलेटर
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      प्रत्यक्ष <code className="text-[11px]">calculateLoanInterest</code> (दामदुप्पट + आर्थिक वर्ष नियम) वापरून १ल्या/पुढील वर्षाचे व्याज व शेअर लाभांश अंदाज.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportSimulation}
                    className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
                  >
                    <FileSpreadsheet size={15} />
                    Excel Dry-Run Export
                  </button>
                </div>

                {/* Read-only info strip */}
                <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 text-xs text-purple-800 dark:text-purple-200 font-semibold flex items-center gap-2">
                  <Info size={16} className="shrink-0" />
                  <span>
                    हा फक्त Read-Only अंदाज आहे — या सिम्युलेशनमुळे कोणत्याही सभासदाच्या वास्तविक खात्यात बदल होत नाही. (चालू सेटिंग दर: {savedFirstYearRate}% / {savedSubsequentRate}%)
                  </span>
                </div>

                {/* Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-900/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      सिम्युलेशन दिनांक (As-Of Date)
                    </label>
                    <input
                      type="date"
                      value={simAsOfDate}
                      onChange={(e) => setSimAsOfDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      १ल्या वर्षाचा सिम्युलेटेड दर (%)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="36"
                      value={simFirstRateInput}
                      onChange={(e) => setSimFirstRateInput(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      पुढील वर्षांचा सिम्युलेटेड दर (%)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="36"
                      value={simSubRateInput}
                      onChange={(e) => setSimSubRateInput(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      प्रस्तावित शेअर लाभांश दर (%)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="30"
                      value={simDividendPctInput}
                      onChange={(e) => setSimDividendPctInput(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                {/* KPI Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700">
                    <div className="text-[11px] font-bold text-slate-500">थकीत कर्ज मुद्दल ({simResult.borrowerCount} कर्जदार)</div>
                    <div className="text-lg font-black text-slate-800 dark:text-white mt-0.5">
                      ₹{simResult.totalPrincipal.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      आधीचे बुक व्याज: ₹{simResult.totalBookedInterest.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
                    <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                      चालू दराने एकूण व्याज ({savedFirstYearRate}%/{savedSubsequentRate}%)
                    </div>
                    <div className="text-lg font-black text-blue-900 dark:text-blue-100 mt-0.5">
                      ₹{simResult.totalCurrentInterest.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] text-blue-600 dark:text-blue-300">
                      नवीन जमा: ₹{simResult.totalCurrentNewAccrued.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800">
                    <div className="text-[11px] font-bold text-purple-700 dark:text-purple-300">
                      नवीन सिम्युलेटेड व्याज ({simFirstRateInput}%/{simSubRateInput}%)
                    </div>
                    <div className="text-lg font-black text-purple-900 dark:text-purple-100 mt-0.5">
                      ₹{simResult.totalSimulatedInterest.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] font-bold text-purple-700 dark:text-purple-300">
                      फरक: {simResult.interestDifference >= 0 ? '+' : ''}₹
                      {simResult.interestDifference.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                    <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      प्रस्तावित लाभांश @ {simDividendPctInput}% ({simResult.shareHoldersCount} सभासद)
                    </div>
                    <div className="text-lg font-black text-emerald-900 dark:text-emerald-100 mt-0.5">
                      ₹{simResult.totalDividend.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                      शेअर्स: ₹{simResult.totalShares.toLocaleString('en-IN')} • व्याज-लाभांश: ₹
                      {simResult.projectedNetInterestAfterDividend.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                {/* Sub-view Switcher + Search */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900/50 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setSimTableMode('loan')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        simTableMode === 'loan'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      कर्ज व्याज प्रिव्ह्यू ({simResult.borrowerCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSimTableMode('dividend')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        simTableMode === 'dividend'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      शेअर लाभांश प्रिव्ह्यू ({simResult.shareHoldersCount})
                    </button>
                  </div>
                  <SearchInput
                    value={simSearch}
                    onChangeValue={setSimSearch}
                    placeholder="नाव, सभासद क्र. किंवा गाव शोधा..."
                    containerClassName="flex-1 min-w-[200px] max-w-xs"
                    inputClassName="w-full pl-8 pr-8 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500"
                    leftIconSize={14}
                  />
                </div>

                {/* Responsive Table */}
                <div className="w-full max-w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  {simTableMode === 'loan' ? (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                        <tr>
                          <th className="px-3 py-2 text-left">क्र.</th>
                          <th className="px-3 py-2 text-left">सभासद नाव</th>
                          <th className="px-3 py-2 text-right">मुद्दल (₹)</th>
                          <th className="px-3 py-2 text-right">चालू व्याज</th>
                          <th className="px-3 py-2 text-right">नवीन व्याज</th>
                          <th className="px-3 py-2 text-right">फरक</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                        {filteredSimRows.slice(0, 60).map((row: any) => (
                          <tr key={row.memberId} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                            <td className="px-3 py-2 font-mono text-slate-500">#{row.memberNo}</td>
                            <td className="px-3 py-2 font-semibold text-slate-800 dark:text-white">
                              <div>{row.name}</div>
                              <div className="text-[10px] text-slate-400">{row.village}</div>
                            </td>
                            <td className="px-3 py-2 text-right font-semibold">
                              ₹{row.principal.toLocaleString('en-IN')}
                            </td>
                            <td className="px-3 py-2 text-right text-blue-700 dark:text-blue-300">
                              ₹{row.currentInterest.toLocaleString('en-IN')}
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-purple-700 dark:text-purple-300">
                              ₹{row.simulatedInterest.toLocaleString('en-IN')}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-bold ${
                                row.interestDiff >= 0 ? 'text-emerald-600' : 'text-red-600'
                              }`}
                            >
                              {row.interestDiff >= 0 ? '+' : ''}₹{row.interestDiff.toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                        {filteredSimRows.length === 0 && (
                          <tr>
                            <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                              कोणतीही कर्जदार नोंद आढळली नाही.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                        <tr>
                          <th className="px-3 py-2 text-left">क्र.</th>
                          <th className="px-3 py-2 text-left">सभासद नाव</th>
                          <th className="px-3 py-2 text-left">गाव</th>
                          <th className="px-3 py-2 text-right">शेअर भांडवल (₹)</th>
                          <th className="px-3 py-2 text-right">लाभांश @ {simDividendPctInput}% (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                        {filteredSimRows.slice(0, 60).map((row: any) => (
                          <tr key={row.memberId} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                            <td className="px-3 py-2 font-mono text-slate-500">#{row.memberNo}</td>
                            <td className="px-3 py-2 font-semibold text-slate-800 dark:text-white">{row.name}</td>
                            <td className="px-3 py-2 text-slate-500">{row.village}</td>
                            <td className="px-3 py-2 text-right">₹{row.shareBalance.toLocaleString('en-IN')}</td>
                            <td className="px-3 py-2 text-right font-bold text-emerald-700 dark:text-emerald-300">
                              ₹{row.dividendAmount.toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                        {filteredSimRows.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                              शेअर भांडवल असलेली नोंद आढळली नाही.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
                {filteredSimRows.length > 60 && (
                  <p className="text-[11px] text-slate-400 text-center">
                    प्रदर्शनात पहिले ६० सभासद दाखवले आहेत — संपूर्ण यादीसाठी वरच्या "Excel Dry-Run Export" बटणावर क्लिक करा.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 3: EXCEL 3-IN-1 TOOLS (CONSOLIDATOR / MERGER / SPLITTER)   */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === 'excel' && (
            <div className="space-y-4">
              {/* Sub-mode Switcher */}
              <div className="bg-white dark:bg-slate-800 p-2 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 flex flex-wrap gap-1.5">
                {[
                  { id: 'consolidate' as const, label: 'ड्युप्लिकेट बेरीज (K+L)', icon: <Layers size={15} /> },
                  { id: 'merge' as const, label: 'दोन Excel मर्ज (Merger)', icon: <GitMerge size={15} /> },
                  { id: 'split' as const, label: 'गाव / कॉलम Splitter (नवीन)', icon: <Scissors size={15} /> },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setExcelMode(m.id)}
                    className={`flex-1 min-w-[140px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition ${
                      excelMode === m.id
                        ? 'bg-emerald-600 text-white shadow'
                        : 'bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {m.icon}
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>

              {/* 3A: Excel Duplicate Consolidator */}
              {excelMode === 'consolidate' && (
                <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-extrabold text-base text-slate-800 dark:text-white flex items-center gap-2">
                        <FileSpreadsheet size={18} className="text-emerald-600" />
                        Excel Duplicate Consolidator (Col A+B गट, K+L बेरीज)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        समान Col A व Col B (कॅपिटल/स्पेस फरक वगळून) एकत्र करून K व L कॉलमची बेरीज करते व मूळ फाईलमध्ये "Consolidated" शीट जोडते.
                      </p>
                    </div>
                    {consFile && (
                      <button
                        type="button"
                        onClick={() => {
                          setConsFile(null);
                          setConsRows([]);
                          setConsRawRows([]);
                          setConsWorkbook(null);
                          setConsError('');
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-200 flex items-center gap-1"
                      >
                        <RotateCcw size={13} /> रिसेट
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-slate-600 dark:text-slate-300">एकक स्वरूप:</span>
                      <button
                        type="button"
                        onClick={() => setConsUnitMode('currency')}
                        className={`px-2.5 py-1 rounded-lg font-bold border ${
                          consUnitMode === 'currency'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        ₹ (रुपये)
                      </button>
                      <button
                        type="button"
                        onClick={() => setConsUnitMode('number')}
                        className={`px-2.5 py-1 rounded-lg font-bold border ${
                          consUnitMode === 'number'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        संख्या (पोती / Qtl)
                      </button>
                    </div>
                  </div>

                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-emerald-500 rounded-xl p-6 text-center cursor-pointer transition bg-slate-50/70 dark:bg-slate-900/30"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      onChange={(e) => handleConsolidatorUpload(e.target.files?.[0] ?? null)}
                    />
                    {consBusy ? (
                      <Loader2 className="mx-auto animate-spin text-emerald-600" size={28} />
                    ) : consFile ? (
                      <div className="space-y-1">
                        <FileCheck2 className="mx-auto text-emerald-600" size={28} />
                        <div className="font-bold text-sm text-slate-800 dark:text-white">{consFile.name}</div>
                        <div className="text-xs text-emerald-600 font-semibold">
                          {consRawRows.length} मूळ ओळी → {consRows.length} एकत्रित गट
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <Upload className="mx-auto text-slate-400" size={28} />
                        <div className="font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                          Excel किंवा CSV फाईल निवडण्यासाठी क्लिक करा
                        </div>
                        <div className="text-[11px] text-slate-400">.xlsx, .xls, .csv समर्थित</div>
                      </div>
                    )}
                  </div>

                  {consError && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 text-xs font-bold text-red-700 dark:text-red-300">
                      {consError}
                    </div>
                  )}

                  {consRows.length > 0 && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700">
                          <div className="text-[10px] font-bold text-slate-500">मूळ ओळी</div>
                          <div className="text-base font-black text-slate-800 dark:text-white">{consRawRows.length}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                          <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">अद्वितीय गट</div>
                          <div className="text-base font-black text-emerald-800 dark:text-emerald-100">{consRows.length}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                          <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300">एकत्र केलेल्या दुबार</div>
                          <div className="text-base font-black text-amber-800 dark:text-amber-100">{totalMergedDupRows}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
                          <div className="text-[10px] font-bold text-blue-700 dark:text-blue-300">एकूण (K + L)</div>
                          <div className="text-base font-black text-blue-800 dark:text-blue-100">
                            {formatConsVal(grandK + grandL)}
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleDownloadConsolidated}
                          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md"
                        >
                          <FileSpreadsheet size={15} />
                          Consolidated Excel डाउनलोड करा
                        </button>
                      </div>

                      <div className="w-full max-w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                            <tr>
                              <th className="px-2.5 py-2 text-left">Col A</th>
                              <th className="px-2.5 py-2 text-left">Col B</th>
                              <th className="px-2.5 py-2 text-right">{consHeaders[10] || 'Col K'}</th>
                              <th className="px-2.5 py-2 text-right">{consHeaders[11] || 'Col L'}</th>
                              <th className="px-2.5 py-2 text-right">एकूण</th>
                              <th className="px-2.5 py-2 text-center">नोंदी</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                            {consRows.slice(0, 50).map((r, i) => (
                              <tr key={i}>
                                <td className="px-2.5 py-1.5 font-medium">{r.colA}</td>
                                <td className="px-2.5 py-1.5">{r.colB}</td>
                                <td className="px-2.5 py-1.5 text-right">{formatConsVal(r.totalK)}</td>
                                <td className="px-2.5 py-1.5 text-right">{formatConsVal(r.totalL)}</td>
                                <td className="px-2.5 py-1.5 text-right font-bold">{formatConsVal(r.totalK + r.totalL)}</td>
                                <td className="px-2.5 py-1.5 text-center">{r.count}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 3B: Two-File Merger */}
              {excelMode === 'merge' && (
                <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-extrabold text-base text-slate-800 dark:text-white flex items-center gap-2">
                        <GitMerge size={18} className="text-indigo-600" />
                        Two-File Merger (दोन Excel फाईल्स जोडा)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        समान की-कॉलम (Key Columns) नुसार दोन फाईल्स Outer-Join करून एकत्रित Excel तयार करते.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMFile1Name('');
                        setMFile2Name('');
                        setMHeaders1([]);
                        setMHeaders2([]);
                        setMRows1([]);
                        setMRows2([]);
                        setMergeResult(null);
                        setMergeError('');
                        if (mergeInput1Ref.current) mergeInput1Ref.current.value = '';
                        if (mergeInput2Ref.current) mergeInput2Ref.current.value = '';
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-200 flex items-center gap-1"
                    >
                      <RotateCcw size={13} /> रिसेट
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div
                      onClick={() => mergeInput1Ref.current?.click()}
                      className="border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-indigo-500 rounded-xl p-4 text-center cursor-pointer bg-slate-50/70 dark:bg-slate-900/30"
                    >
                      <input
                        ref={mergeInput1Ref}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        className="hidden"
                        onChange={(e) => handleMergeUpload(e.target.files?.[0] ?? null, 1)}
                      />
                      <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        {mFile1Name ? `✓ ${mFile1Name} (${mRows1.length} ओळी)` : '+ पहिली फाईल (File 1) निवडा'}
                      </div>
                    </div>
                    <div
                      onClick={() => mergeInput2Ref.current?.click()}
                      className="border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-indigo-500 rounded-xl p-4 text-center cursor-pointer bg-slate-50/70 dark:bg-slate-900/30"
                    >
                      <input
                        ref={mergeInput2Ref}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        className="hidden"
                        onChange={(e) => handleMergeUpload(e.target.files?.[0] ?? null, 2)}
                      />
                      <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        {mFile2Name ? `✓ ${mFile2Name} (${mRows2.length} ओळी)` : '+ दुसरी फाईल (File 2) निवडा'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-slate-600 dark:text-slate-300">समान Key कॉलम्स संख्या:</span>
                      {[1, 2, 3, 4].map((kc) => (
                        <button
                          key={kc}
                          type="button"
                          onClick={() => setKeyColCount(kc)}
                          className={`px-2.5 py-1 rounded-lg font-bold border ${
                            keyColCount === kc
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          पहिले {kc}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={!mRows1.length || !mRows2.length}
                      onClick={handleRunMerge}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                    >
                      <GitMerge size={15} /> मर्ज करा
                    </button>
                  </div>

                  {mergeError && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 text-xs font-bold text-red-700">
                      {mergeError}
                    </div>
                  )}

                  {mergeResult && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 text-xs">
                        <div className="space-x-3 font-bold text-indigo-900 dark:text-indigo-200">
                          <span>जुळलेल्या: {mergeResult.matchedCount}</span>
                          <span>फक्त File 1: {mergeResult.onlyFile1Count}</span>
                          <span>फक्त File 2: {mergeResult.onlyFile2Count}</span>
                          {mergeResult.duplicateKeysInFile2Count > 0 && (
                            <span className="text-amber-700 dark:text-amber-300">
                              (File 2 दुबार की: {mergeResult.duplicateKeysInFile2Count})
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadMerged}
                          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1"
                        >
                          <FileSpreadsheet size={14} /> Merged Excel डाउनलोड
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 3C: Village / Column Splitter */}
              {excelMode === 'split' && (
                <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                  <div>
                    <h3 className="font-extrabold text-base text-slate-800 dark:text-white flex items-center gap-2">
                      <Scissors size={18} className="text-amber-600" />
                      गाव / कॉलमनिहाय Excel शीट विभाजक (Splitter)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      मोठ्या यादीतील "गाव", "हंगाम" किंवा कोणताही कॉलम निवडून प्रत्येक गावासाठी स्वतंत्र शीट असलेली Excel फाईल एका क्लिकमध्ये तयार करा.
                    </p>
                  </div>

                  <div
                    onClick={() => splitInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-amber-500 rounded-xl p-5 text-center cursor-pointer bg-slate-50/70 dark:bg-slate-900/30"
                  >
                    <input
                      ref={splitInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      onChange={(e) => handleSplitUpload(e.target.files?.[0] ?? null)}
                    />
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      {splitFileName
                        ? `✓ ${splitFileName} (${splitRows.length} ओळी)`
                        : '+ Excel किंवा CSV फाईल निवडण्यासाठी क्लिक करा'}
                    </div>
                  </div>

                  {splitError && (
                    <div className="p-3 rounded-xl bg-red-50 text-xs font-bold text-red-700 border border-red-200">
                      {splitError}
                    </div>
                  )}

                  {splitPreview && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                            गट (Group) कॉलम निवडा:
                          </label>
                          <select
                            value={splitColIdx}
                            onChange={(e) => setSplitColIdx(Number(e.target.value))}
                            className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                          >
                            {splitHeaders.map((h, i) => (
                              <option key={i} value={i}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadSplitWorkbook}
                          className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                        >
                          <FileSpreadsheet size={15} />
                          {splitPreview.groups.length} शीट्सची Excel डाउनलोड करा
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-60 overflow-y-auto">
                        {splitPreview.groups.map((g, i) => (
                          <div
                            key={i}
                            className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="font-bold text-slate-800 dark:text-white truncate">{g.groupValue}</span>
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-black shrink-0">
                              {g.rowCount}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 4: SAFE DATA CLEANUP & LOAN BANK LINKER                    */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === 'cleanup' && (
            <div className="space-y-4">
              {/* Archive Protection Banner */}
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                <ShieldCheck size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">मागील वर्षांचा Cloud आर्काइव्ह पूर्णपणे संरक्षित आहे</div>
                  <div className="opacity-85 mt-0.5">
                    येथील सर्व कृती फक्त चालू सक्रिय ({activeTransactions.length}) व्यवहारांवरच चालतात — {archivedTransactions.length} आर्काइव्ह नोंदी कधीही डुप्लिकेट किंवा बदलल्या जात नाहीत.
                  </div>
                </div>
              </div>

              {/* Section 1: Safe Loan Bank Linker */}
              <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                <div>
                  <h3 className="font-extrabold text-base text-slate-800 dark:text-white flex items-center gap-2">
                    <Landmark size={18} className="text-blue-600" />
                    कर्ज वाटप व्यवहार बँक खात्याशी जोडा (Safe Loan Bank Linker)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    बँक खात्याशिवाय (Cash म्हणून) नोंदवलेले सक्रिय कर्ज वाटप व्यवहार अचूक बँक खात्याशी जोडून Cash in Hand ताळमेळ दुरुस्त करा.
                  </p>
                </div>

                {societyBanks.length === 0 ? (
                  <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 text-xs font-bold text-amber-800 dark:text-amber-300">
                    प्रथम "Bank Management" मध्ये किमान एक बँक खाते जोडा.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-1">
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          लक्ष्य बँक खाते निवडा
                        </label>
                        <select
                          value={effectiveBankId}
                          onChange={(e) => setSelectedTargetBankId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                        >
                          {societyBanks.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.bankName} - A/c {b.accountNo} (₹{b.balance.toLocaleString('en-IN')})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          पासून दिनांक (ऐच्छिक)
                        </label>
                        <input
                          type="date"
                          value={linkStartDate}
                          onChange={(e) => setLinkStartDate(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          पर्यंत दिनांक (ऐच्छिक)
                        </label>
                        <input
                          type="date"
                          value={linkEndDate}
                          onChange={(e) => setLinkEndDate(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-xs">
                      <div>
                        <span className="font-bold text-blue-900 dark:text-blue-200">
                          प्रिव्ह्यू: {loanLinkPreview.matchedCount} न जोडलेले कर्ज वाटप व्यवहार
                        </span>
                        <span className="ml-2 font-black text-blue-700 dark:text-blue-300">
                          (एकूण ₹{loanLinkPreview.totalAmount.toLocaleString('en-IN')})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setLinkStartDate(fyStartStr);
                            setLinkEndDate(fyEndStr);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-blue-200 dark:border-slate-600 font-bold text-[11px] text-blue-700 dark:text-blue-300"
                        >
                          चालू FY वापरा
                        </button>
                        <button
                          type="button"
                          disabled={isLinking || loanLinkPreview.matchedCount === 0}
                          onClick={handleExecuteLoanLink}
                          className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-bold flex items-center gap-1 shadow-sm"
                        >
                          <ArrowRight size={14} /> बँक खात्याशी जोडा
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Section 2: Preview-First Bulk Data Cleanup */}
              <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                <div>
                  <h3 className="font-extrabold text-base text-slate-800 dark:text-white flex items-center gap-2">
                    <Trash2 size={18} className="text-rose-600" />
                    Preview-First सुरक्षित डेटा स्वच्छता (Bulk Cleanup)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    कोणताही डेटा हटवण्यापूर्वी थेट Dry-Run यादी व बँक शिल्लक फरक तपासा. संस्थेचा खर्च (Expense) व BankTransfer सुरक्षित राहतात.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    {
                      id: 'duplicates' as const,
                      title: 'दुबार व्यवहार (Exact Duplicates)',
                      desc: 'दिनांक, सभासद, प्रकार, रक्कम, बँक ID, व्हाउचर व तपशील समान असलेल्या जादा नोंदी',
                    },
                    {
                      id: 'empty' as const,
                      title: 'अवैध / ₹0 रकमेच्या नोंदी',
                      desc: 'फक्त ₹0/नकारात्मक रक्कम किंवा दिनांक/प्रकार नसलेले व्यवहार (खर्च सुरक्षित!)',
                    },
                    {
                      id: 'old' as const,
                      title: 'ठराविक तारखेपूर्वीचे जुने व्यवहार',
                      desc: 'Cut-off दिनांकापूर्वीचे सक्रिय व्यवहार (आर्काइव्ह वापरणे अधिक चांगले)',
                    },
                    {
                      id: 'suspicious' as const,
                      title: 'संशयित मोठ्या नोंदी (> ₹50 लाख)',
                      desc: 'चुकून जास्त शून्य टाइप झाल्यामुळे तयार झालेल्या मोठ्या नोंदी तपासण्यासाठी',
                    },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setCleanupAction(opt.id);
                        setActiveCleanupPreview(null);
                      }}
                      className={`p-3 rounded-xl border text-left transition ${
                        cleanupAction === opt.id
                          ? 'bg-rose-50 dark:bg-rose-900/20 border-rose-500 shadow-sm'
                          : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div className="font-bold text-xs text-slate-800 dark:text-white">{opt.title}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>

                {cleanupAction === 'old' && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Cut-off दिनांक (या पूर्वीचे सक्रिय व्यवहार तपासण्यासाठी)
                    </label>
                    <input
                      type="date"
                      value={cutoffDate}
                      onChange={(e) => {
                        setCutoffDate(e.target.value);
                        setActiveCleanupPreview(null);
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleRunCleanupPreview}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 hover:opacity-90 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Search size={14} /> १. प्रिव्ह्यू तपासा (Dry-Run Preview)
                  </button>
                  {activeCleanupPreview && activeCleanupPreview.removedCount > 0 && (
                    <button
                      type="button"
                      disabled={isCleaning}
                      onClick={handleExecuteCleanup}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md"
                    >
                      <Trash2 size={14} /> २. {activeCleanupPreview.removedCount} नोंदी खात्रीपूर्वक हटवा
                    </button>
                  )}
                </div>

                {activeCleanupPreview && (
                  <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 space-y-2.5 text-xs">
                    <div className="font-extrabold text-amber-900 dark:text-amber-200">
                      Dry-Run प्रिव्ह्यू: {activeCleanupPreview.removedCount} सक्रिय व्यवहार हटवले जातील
                    </div>
                    {activeCleanupPreview.warnings.map((w, i) => (
                      <div key={i} className="text-amber-800 dark:text-amber-300 font-semibold">
                        ⚠️ {w}
                      </div>
                    ))}
                    {activeCleanupPreview.bankDeltas.length > 0 && (
                      <div className="space-y-1 bg-white/80 dark:bg-slate-900/60 p-2.5 rounded-lg border border-amber-200 dark:border-slate-700">
                        <div className="font-bold text-slate-700 dark:text-slate-200">संबंधित बँक शिल्लक बदल (फक्त जोडलेल्या बँका):</div>
                        {activeCleanupPreview.bankDeltas.map((bd) => (
                          <div key={bd.bankId} className="text-[11px] flex justify-between gap-2">
                            <span>
                              {bd.bankName} (A/c {bd.accountNo})
                            </span>
                            <span className="font-bold">
                              {bd.delta >= 0 ? '+' : ''}₹{bd.delta.toLocaleString('en-IN')} → ₹
                              {bd.newBalance.toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {activeCleanupPreview.matchedTransactions.length > 0 && (
                      <div className="w-full max-w-full overflow-x-auto rounded-lg border border-amber-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                        <table className="w-full text-[11px]">
                          <thead className="bg-slate-100 dark:bg-slate-800">
                            <tr>
                              <th className="px-2.5 py-1.5 text-left">दिनांक</th>
                              <th className="px-2.5 py-1.5 text-left">सभासद</th>
                              <th className="px-2.5 py-1.5 text-left">प्रकार</th>
                              <th className="px-2.5 py-1.5 text-right">रक्कम</th>
                              <th className="px-2.5 py-1.5 text-left">तपशील</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {activeCleanupPreview.matchedTransactions.slice(0, 20).map((t) => (
                              <tr key={t.id}>
                                <td className="px-2.5 py-1.5">{t.date || '-'}</td>
                                <td className="px-2.5 py-1.5">{t.memberName || 'संस्था'}</td>
                                <td className="px-2.5 py-1.5">
                                  {t.accountType} ({t.type})
                                </td>
                                <td className="px-2.5 py-1.5 text-right font-bold">
                                  ₹{(Number(t.amount) || 0).toLocaleString('en-IN')}
                                </td>
                                <td className="px-2.5 py-1.5 truncate max-w-[180px]">{t.details || '-'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {cleanupResultMsg.length > 0 && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-200 space-y-1">
                    {cleanupResultMsg.map((line, idx) => (
                      <div key={idx}>✓ {line}</div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 5: MEMBER NOTICE & WHATSAPP REMINDER GENERATOR             */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === 'notices' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-extrabold text-base text-slate-800 dark:text-white flex items-center gap-2">
                      <MessageSquare size={18} className="text-green-600" />
                      सूचना व WhatsApp संदेश जनरेटर
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      थकबाकीदार कर्जदार, धान टोकन शेतकरी किंवा सर्व सभासदांसाठी वैयक्तिक मराठी संदेश व थेट WhatsApp लिंक तयार करा.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportNoticesExcel}
                    className="px-3.5 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                  >
                    <FileSpreadsheet size={15} /> संदेश यादी Excel
                  </button>
                </div>

                {/* Audience Picker */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'loan_defaulters' as const, label: 'थकबाकीदार कर्जदार' },
                    {
                      id: 'paddy_farmers' as const,
                      label: `धान टोकन शेतकरी (${activeSeason?.code || 'सर्व'})`,
                    },
                    { id: 'all_active_members' as const, label: 'सर्व सक्रिय सभासद' },
                  ].map((aud) => (
                    <button
                      key={aud.id}
                      type="button"
                      onClick={() => handleAudienceChange(aud.id)}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition ${
                        noticeAudience === aud.id
                          ? 'bg-green-600 text-white border-green-600 shadow'
                          : 'bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {aud.label}
                    </button>
                  ))}
                </div>

                {/* Filters */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      गाव निवडा
                    </label>
                    <select
                      value={noticeVillage}
                      onChange={(e) => setNoticeVillage(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                    >
                      <option value="ALL">सर्व गावे</option>
                      {availableNoticeVillages.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  {noticeAudience === 'loan_defaulters' && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        किमान थकीत रक्कम (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={noticeMinAmount}
                        onChange={(e) => setNoticeMinAmount(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                      />
                    </div>
                  )}
                  <div className={noticeAudience === 'loan_defaulters' ? '' : 'sm:col-span-2'}>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      सभासद शोधा
                    </label>
                    <SearchInput
                      value={noticeSearch}
                      onChangeValue={setNoticeSearch}
                      placeholder="नाव, क्रमांक किंवा मोबाईल..."
                      inputClassName="w-full pl-8 pr-8 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-green-500"
                      leftIconSize={14}
                    />
                  </div>
                </div>

                {/* Editable Template + Placeholders */}
                <div className="space-y-2 bg-slate-50 dark:bg-slate-900/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      मराठी संदेश नमुना (Template):
                    </span>
                    <button
                      type="button"
                      onClick={() => setNoticeTemplate(DEFAULT_TEMPLATES[noticeAudience])}
                      className="text-[11px] font-bold text-blue-600 dark:text-blue-400 underline"
                    >
                      मूळ नमुना आणा
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={noticeTemplate}
                    onChange={(e) => setNoticeTemplate(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-white"
                  />
                  <div className="flex flex-wrap gap-1">
                    {PLACEHOLDER_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setNoticeTemplate((prev) => `${prev} ${chip}`)}
                        className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-[10px] font-mono text-slate-600 dark:text-slate-300 hover:bg-green-50"
                      >
                        +{chip}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Recipients Preview Cards */}
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  एकूण जुळलेले प्राप्तकर्ते: {filteredRecipients.length}
                </div>

                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {visibleRecipients.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-xs text-slate-800 dark:text-white">
                            {r.name} (#{r.memberNo})
                          </span>
                          <span className="ml-2 text-[11px] text-slate-500">
                            {r.village} • {r.mobile || 'मोबाईल नाही'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyNotice(r.message, r.name)}
                            className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1"
                          >
                            <Copy size={12} /> कॉपी
                          </button>
                          {r.whatsappUrl ? (
                            <a
                              href={r.whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-green-600 hover:bg-green-700 text-white text-[11px] font-bold flex items-center gap-1"
                            >
                              <ExternalLink size={12} /> WhatsApp
                            </a>
                          ) : (
                            <span className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-[10px] text-slate-500">
                              मोबाईल अपूर्ण
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 p-2 rounded-lg border border-slate-200/60 dark:border-slate-700 break-words">
                        {r.message}
                      </p>
                    </div>
                  ))}
                  {filteredRecipients.length > 40 && !noticeShowAll && (
                    <button
                      type="button"
                      onClick={() => setNoticeShowAll(true)}
                      className="w-full py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-green-600 dark:text-green-400"
                    >
                      उर्वरित {filteredRecipients.length - 40} नावे पहा
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Tools;
