import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import XLSXStyle from 'xlsx-js-style';
import {
  BarChart3,
  Wallet,
  Users,
  Sprout,
  Landmark,
  ChevronRight,
  ArrowLeft,
  FileText,
  BadgeIndianRupee,
  Share2,
  Download,
  Info,
  MessageSquare,
  Upload,
  FileSpreadsheet,
  Check,
  RotateCcw,
  Calendar,
  Edit,
  Save,
  Lock,
  X,
  MoreVertical
} from 'lucide-react';
import ReportTable, { Column } from '../components/ReportTable';
import StickyPageHeader from '../components/StickyPageHeader';
import {
  PADDY_LOCATION_LABELS_MR,
  applyPaddyStockShifts
} from '../utils/paddyStockShiftUtils';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { differenceInDays, parseISO, format } from 'date-fns';
import { useNavigate, useParams } from 'react-router-dom';
import SecurityPinModal from '../components/SecurityPinModal';
import { downloadBlob } from '../utils/downloadUtils';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { calculateLoanInterest } from '../utils/loanCalculator';
import { computePaddyStockSummary } from '../utils/paddyStockUtils';
import {
  buildFormAData,
  DEFAULT_FORM_A_ORG_HEADER,
  fmtDotDate,
} from '../utils/formAReportUtils';
import { buildFormAWorkbook } from '../utils/formAExcelBuilder';
import { buildFormFSeasonSummaryRows } from '../utils/formFReportUtils';
import { buildFormFWorkbook } from '../utils/formFExcelBuilder';
import { buildFormGData, FORM_G_ROW_DEFS } from '../utils/formGReportUtils';
import { buildFormGWorkbook } from '../utils/formGExcelBuilder';
import {
  FY_ALL_END,
  FY_ALL_START,
  buildDaybookRows,
  computeFinancialBalanceSheet,
  computeFinancialProfitAndLoss,
  computeGeneralLedgerData,
  computeReceiptAndPaymentSummary,
  getFinancialPeriodBounds,
  type DaybookRow,
  type GeneralLedgerRow
} from '../utils/financialReportUtils';
import {
  saveWorkbookBlob,
  buildGenericStyledSheet,
  computeDemandRegisterData,
  buildDemandDetailedSheet,
  buildDemandSummarySheet,
  computeDeshmukhIncentiveData,
  buildDeshmukhDetailedSheet,
  buildDeshmukhSummarySheet,
  resolveDeshmukhSchemeConfig,
  formatPercentMarathi,
  formatLimitLabelMarathi,
  computeFYLoanStatuses,
  computeBankIncentiveSummary,
  NPA_SUMMARY_CATEGORIES,
  NPA_TIME_PERIODS,
  computeNPAReportData,
  buildNPADetailedSheet,
  buildNPAYearwiseSummarySheet,
  buildNPACategorySummarySheet
} from '../utils/reportExcelBuilders';

// --- Real Data Integration helpers ---
// Mock schemes data (as schemes are not yet in AppContext)
const mockSchemeData = Array(8).fill(0).map((_, i) => ({
  id: i + 1,
  name: `Beneficiary ${i + 1}`,
  village: 'Rampur',
  loanDate: '2023-06-15',
  repaymentDate: '2024-03-15',
  days: 270,
  principal: 80000,
  product: 'Paddy',
  interestSubsidy: 2400
}));

// --- Report Configuration ---

type CategoryId = 'financial' | 'loan' | 'membership' | 'schemes' | 'bank_incentive' | 'inventory';

interface ReportCategory {
  id: CategoryId;
  title: string;
  icon: React.ReactNode;
  color: string;
  subTabs: string[];
}

const REPORT_CATEGORIES: ReportCategory[] = [
  {
    id: 'financial',
    title: 'Financial Management',
    icon: <BarChart3 size={24} />,
    color: 'bg-blue-500',
    subTabs: ['Daybook', 'Receipt & Payment', 'Profit & Loss', 'General Ledger', 'Balance Sheet']
  },
  {
    id: 'inventory',
    title: 'Inventory Reports',
    icon: <Sprout size={24} />,
    color: 'bg-emerald-600',
    subTabs: ['Paddy Stock', 'Gunny Bags', 'Paddy Season Report', 'Purchase Storage Report', 'Form A Report', 'Form F Report', 'Form G Report']
  },
  {
    id: 'loan',
    title: 'Loan Reports',
    icon: <Wallet size={24} />,
    color: 'bg-amber-500',
    subTabs: ['All Outstanding', 'Regular (FY)', 'Recovery Report', 'Repaid (FY)', 'Overdue Recoveries', 'NPA List', 'Loan Recovery Analysis', 'Demand Register', 'Crop-wise 7/12']
  },
  {
    id: 'membership',
    title: 'Membership Reports',
    icon: <Users size={24} />,
    color: 'bg-emerald-500',
    subTabs: ['Shares Capital', 'Shares Summary', 'Caste Summary', 'Gender Summary', 'Gender + Category', 'Gender + Village', 'Gender Financial', 'Land Holding', 'KYC & Documents', 'Voter List', 'Dividend Distribution']
  },
  {
    id: 'schemes',
    title: 'Govt Schemes',
    icon: <Sprout size={24} />,
    color: 'bg-green-600',
    subTabs: ['Dr. P. Deshmukh Incentive', 'Summary']
  },
  {
    id: 'bank_incentive',
    title: 'Bank Incentive',
    icon: <Landmark size={24} />,
    color: 'bg-purple-600',
    subTabs: ['Within ₹50,000', 'Above ₹50,000', 'Summary']
  }
];

const MOBILE_SUBTAB_MENU_CATEGORIES = new Set<CategoryId>([
  'financial',
  'inventory',
  'loan',
  'membership',
]);

const Reports = () => {
  const {
    members, transactions, deleteTransaction, settings, updateSettings, updateMembers, setTransactions,
    societyBanks, setSocietyBanks, staffSalaries, paddySocietyBills, paddyPurchases, dispatches, inventoryAdjustments,
    paddySeasons, updatePaddySeason, paddyDOs, paddyTokens, paddyFarmerProfiles, paddyCommissionConfigs
  } = useApp();
  const { showConfirm, showToast } = useDialog();
  const navigate = useNavigate();
  const { categoryId, subTab, '*': splatSubTab } = useParams<{ categoryId: CategoryId; subTab?: string; '*': string }>();

  const selectedCategory = categoryId || null;
  const rawSubTab = subTab || splatSubTab || '';
  const activeSubTab = (() => {
    try {
      return decodeURIComponent(rawSubTab);
    } catch {
      return rawSubTab;
    }
  })();

  // Mobile compact sub-tab dropdown menu (matches Members page Excel menu)
  const [showMobileSubTabMenu, setShowMobileSubTabMenu] = useState(false);
  const [mobileSubTabMenuPos, setMobileSubTabMenuPos] = useState({ top: 118, right: 12 });
  const mobileSubTabMenuRef = useRef<HTMLDivElement>(null);
  const mobileSubTabButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setShowMobileSubTabMenu(false);
  }, [categoryId, activeSubTab]);

  useEffect(() => {
    if (!showMobileSubTabMenu) return;

    const updatePosition = () => {
      const btn = mobileSubTabButtonRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      setMobileSubTabMenuPos({
        top: Math.max(68, Math.min(rect.bottom + 6, window.innerHeight - 160)),
        right: Math.max(12, window.innerWidth - rect.right),
      });
    };

    updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMobileSubTabMenu(false);
    };

    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, { passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition);
    };
  }, [showMobileSubTabMenu]);

  // Shares Import Mode States
  const [showImportModeModal, setShowImportModeModal] = useState(false);
  const [importPendingFile, setImportPendingFile] = useState<File | null>(null);
  const [importPaymentMode, setImportPaymentMode] = useState<'Cash' | 'Bank'>('Cash');
  const [importSelectedBankId, setImportSelectedBankId] = useState('');
  const [importCallback, setImportCallback] = useState<((mode: 'Cash' | 'Bank', bankId: string) => void) | null>(null);

  const [activeBucket, setActiveBucket] = useState<string>('1 Year');
  const [showPinModal, setShowPinModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<any>(null);
  const [filterLedgerAccount, setFilterLedgerAccount] = useState<string>('All');
  const [selectedFYRange, setSelectedFYRange] = useState<{ start: string; end: string } | null>(null);
  const [demandDate, setDemandDate] = useState(() => {
    const fyYear = new Date(settings.financialYearStart || '2026-04-01').getFullYear();
    return `${fyYear}-10-31`;
  });
  const [showDemandSummary, setShowDemandSummary] = useState(false);
  const [showNPASummary, setShowNPASummary] = useState(false);
  const [demandFilter, setDemandFilter] = useState<'all' | 'current' | 'overdue'>('all');
  const [paddyReportSeasonFilter, setPaddyReportSeasonFilter] = useState<string>('All');
  const [formAOrgHeader, setFormAOrgHeader] = useState<string>(
    () => settings.paddySettings?.formAOrgHeader || DEFAULT_FORM_A_ORG_HEADER
  );
  const [formACenterFullName, setFormACenterFullName] = useState<string>(
    () => settings.paddySettings?.formACenterFullName || 'आदि. वि. का. सह. संस्था मर्या. ईळदा र. नं.1425'
  );
  const [formACenterShortName, setFormACenterShortName] = useState<string>(
    () => settings.paddySettings?.formACenterShortName || settings.paddySettings?.defaultCenterName || 'ईळदा'
  );
  const [isEditingFormAHeader, setIsEditingFormAHeader] = useState<boolean>(false);
  const [formAStartDate, setFormAStartDate] = useState<string>(
    () => settings.financialYearStart || '2026-04-01'
  );
  const [formAEndDate, setFormAEndDate] = useState<string>(
    () => settings.financialYearEnd || '2027-03-31'
  );
  const [formAMspRate, setFormAMspRate] = useState<string>(() => {
    const cfgRate = paddyCommissionConfigs?.[0]?.mspCommonPerQtl || settings.paddySettings?.mspCommonPerQtl || 2300;
    return String(cfgRate);
  });
  const [formAPreviewSheet, setFormAPreviewSheet] = useState<'do' | 'tp' | 'category'>('do');
  const [formFPreviewSheet, setFormFPreviewSheet] = useState<'tp' | 'summary' | 'do'>('tp');
  const [formGPreviewSheet, setFormGPreviewSheet] = useState<'inward' | 'outward' | 'main'>('main');
  const [isEditingFormGActuals, setIsEditingFormGActuals] = useState<boolean>(false);
  const [formGActualDrafts, setFormGActualDrafts] = useState<Record<string, { filled?: string; empty?: string; shortageValue?: string; remark?: string }>>({});
  const [actualStockDrafts, setActualStockDrafts] = useState<Record<string, { bags?: string; weight?: string }>>({});
  const [includeBalanceSheetInterest, setIncludeBalanceSheetInterest] = useState(false);
  const [dividendRate, setDividendRate] = useState<number>(10);

  const activeStart = selectedFYRange
    ? selectedFYRange.start
    : (categoryId === 'bank_incentive'
        ? `${new Date(settings.financialYearStart || '2026-04-01').getFullYear() - 1}-04-01`
        : (settings.financialYearStart || '2026-04-01'));

  const activeEnd = selectedFYRange
    ? selectedFYRange.end
    : (categoryId === 'bank_incentive'
        ? `${new Date(settings.financialYearStart || '2026-04-01').getFullYear()}-03-31`
        : (settings.financialYearEnd || '2027-03-31'));

  const [repaidFilter, setRepaidFilter] = useState<'repaid' | 'outstanding'>('repaid');
  const [deshmukhFY, setDeshmukhFY] = useState<string>(() => {
    const startYr = new Date(settings.financialYearStart || '2026-04-01').getFullYear() - 1;
    return `${startYr}-${String(startYr + 1).slice(-2)}`;
  });
  const hasUserSelectedDeshmukhFYRef = useRef(false);
  useEffect(() => {
    if (!hasUserSelectedDeshmukhFYRef.current) {
      const startYr = new Date(settings.financialYearStart || '2026-04-01').getFullYear() - 1;
      setDeshmukhFY(`${startYr}-${String(startYr + 1).slice(-2)}`);
    }
  }, [settings.financialYearStart]);

  const savedDeshmukhConfig = resolveDeshmukhSchemeConfig(deshmukhFY, settings);
  const [deshmukhRateDraft, setDeshmukhRateDraft] = useState<string>(String(savedDeshmukhConfig.subsidyRatePercent));
  useEffect(() => {
    setDeshmukhRateDraft(String(savedDeshmukhConfig.subsidyRatePercent));
  }, [deshmukhFY, savedDeshmukhConfig.subsidyRatePercent]);

  const parsedDeshmukhDraft = parseFloat(deshmukhRateDraft);
  const isDeshmukhDraftValid = Number.isFinite(parsedDeshmukhDraft) && parsedDeshmukhDraft >= 0 && parsedDeshmukhDraft <= 100;
  const activeDeshmukhOverride = isDeshmukhDraftValid ? { subsidyRatePercent: parsedDeshmukhDraft } : undefined;
  const isDeshmukhRateDirty = isDeshmukhDraftValid && parsedDeshmukhDraft !== savedDeshmukhConfig.subsidyRatePercent;
  const [deshmukhCategory, setDeshmukhCategory] = useState<string>('ALL');
  const [npaCategoryFilter, setNpaCategoryFilter] = useState<string>('ALL');
  const [summaryViewType, setSummaryViewType] = useState<'category' | 'yearwise'>('category');
  const [sharesMinAmount, setSharesMinAmount] = useState<number | ''>('');
  const [sharesMaxAmount, setSharesMaxAmount] = useState<number | ''>('');
  const [sharesQuickFilter, setSharesQuickFilter] = useState<string>('all');
  const [sharesPeriod, setSharesPeriod] = useState<'today' | 'current_fy' | 'previous_fy'>('today');

  // Reset selected FY only when switching major report category so chosen FY carries across sibling tabs
  useEffect(() => {
    setSelectedFYRange(null);
  }, [categoryId]);

  // Reset sub-tab local filters when category or sub-tab changes
  useEffect(() => {
    setRepaidFilter('repaid');
    setDeshmukhCategory('ALL');
    setNpaCategoryFilter('ALL');
    setSummaryViewType('category');
    setSharesMinAmount('');
    setSharesMaxAmount('');
    setSharesQuickFilter('all');
    setSharesPeriod('today');
    setActualStockDrafts({});
  }, [categoryId, activeSubTab]);

  const getFYLoans = (startDateStr: string, endDateStr: string, isNPAMode = false) =>
    computeFYLoanStatuses(members, transactions, settings, startDateStr, endDateStr, isNPAMode);

  // Set default subtab if category is selected but no subtab is specified
  useEffect(() => {
    if (categoryId && !rawSubTab) {
      const category = REPORT_CATEGORIES.find(c => c.id === categoryId);
      if (category && category.subTabs.length > 0) {
        navigate(`/reports/${categoryId}/${encodeURIComponent(category.subTabs[0])}`, { replace: true });
      }
    }
  }, [categoryId, rawSubTab, navigate]);

  // --- Derived Data ---

  // Financial period bounds (shared by Daybook, Receipt & Payment, P&L, General Ledger, Balance Sheet, and Combined Excel)
  const financialBounds = getFinancialPeriodBounds(settings, selectedFYRange);

  // Loans - Calculate LIVE interest for reports
  const loanData = members
    .filter(m => m.loanPrincipal > 0 || m.originalLoanDate)
    .map(m => {
      const loanDate = m.originalLoanDate || 'N/A';

      // मूळ कर्ज रक्कम: negative (waiver artifact) असल्यास 0 घ्या
      const safePrincipal = Math.max(0, Number(m.loanPrincipal));

      // Calculate current accrued interest (NOT hiding for reports)
      // फक्त outstanding (principal > 0) सभासदांसाठी व्याज मोजा
      let accruedInterest = 0;
      if (safePrincipal > 0 && m.lastLoanCalculationDate) {
        const today = format(new Date(), 'yyyy-MM-dd');
        const result = calculateLoanInterest(
          safePrincipal,
          m.lastLoanCalculationDate,
          today,
          settings.financialYearStart,
          settings.financialYearEnd,
          false,
          m.originalLoanDate,
          settings.firstYearInterestRate || 6,
          settings.subsequentYearInterestRate || 12,
          m.loanInterestDue || 0
        );
        accruedInterest = result.interest;
      }

      // Repaid members (principal = 0 किंवा negative waiver): व्याज 0 दाखवा + दामदुपट नियम (व्याज <= मुद्दल)
      const totalInterest = safePrincipal > 0
        ? Math.min(safePrincipal, Math.max(0, Number(m.loanInterestDue || 0)) + accruedInterest)
        : 0;
      const total = safePrincipal + totalInterest;

      return {
        id: m.id,
        memberNo: m.memberNo,
        name: m.name,
        village: m.village,
        mobile: m.mobile || '',
        loanDate: loanDate,
        principal: safePrincipal,
        interest: totalInterest,
        total: total,
        loanType: m.loanType || 'N/A',
        overdueDays: loanDate !== 'N/A' ? differenceInDays(new Date(), parseISO(loanDate)) : 0
      };
    });

  const filterDemandRows = (rows: any[]) => rows.filter(d => {
    if (demandFilter === 'current') return d.overdueYears === 'चालु' && d.isCurrentFY;
    if (demandFilter === 'overdue') return d.overdueYears !== 'चालु';
    return true;
  });


  // Membership
  const memberReportData = members.map(m => ({
    id: m.memberNo, // Use memberNo as display ID
    realId: m.id,
    name: m.name,
    shareBalance: m.shareBalance,
    dividend: 0, // Placeholder
    mobile: m.mobile,
    village: m.village,
    land: m.landArea,
    category: m.category
  }));

  // --- Helpers ---
  const handleCategoryClick = (catId: CategoryId) => {
    const category = REPORT_CATEGORIES.find(c => c.id === catId);
    if (category && category.subTabs.length > 0) {
      navigate(`/reports/${catId}/${encodeURIComponent(category.subTabs[0])}`);
    } else {
      navigate(`/reports/${catId}`);
    }
  };

  const handleBack = () => {
    if (rawSubTab) {
      navigate('/reports');
    } else if (categoryId) {
      navigate('/reports');
    } else {
      navigate('/');
    }
  };

  const verifyDelete = (item: any) => {
    setItemToDelete(item);
    setShowPinModal(true);
  };

  const confirmDelete = () => {
    if (itemToDelete) {
      if (selectedCategory === 'financial' && activeSubTab === 'Daybook') {
        deleteTransaction(itemToDelete.id);
      }
      setItemToDelete(null);
    }
  };

  const handleMemberClick = (memberId: string) => {
    navigate(`/members/${memberId}`);
  };

  // --- Renderers for Specific Reports ---

  const renderFinancial = () => {
    const formatRs = (val: number) => {
      const n = Number(val || 0);
      const absStr = Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
      return n < -0.004 ? `-₹${absStr}` : `₹${absStr}`;
    };

    if (activeSubTab === 'Daybook') {
      const daybookRows = buildDaybookRows({
        transactions,
        members,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
      });
      const totalReceipts = daybookRows.filter(r => r.type === 'Credit').reduce((s, r) => s + r.amount, 0);
      const totalPayments = daybookRows.filter(r => r.type === 'Debit').reduce((s, r) => s + r.amount, 0);

      const columns: Column<DaybookRow>[] = [
        { header: 'दिनांक (Date)', accessorKey: 'date' },
        {
          header: 'प्रकार (Type)', accessorKey: 'type',
          render: (item) => (
            <span className={`px-2 py-1 rounded text-xs font-bold ${item.type === 'Credit' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
              {item.type === 'Credit' ? 'जमा (Receipt)' : 'खर्च (Payment)'}
            </span>
          )
        },
        { header: 'खाते (Account)', accessorKey: 'categoryLabel' },
        { header: 'सभासद / संबंधित', accessorKey: 'memberDisplayName' },
        {
          header: 'माध्यम', accessorKey: 'modeLabel',
          render: (item) => (
            <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
              item.modeLabel === 'Bank'
                ? 'bg-indigo-100 text-indigo-700'
                : item.modeLabel === 'Waiver'
                ? 'bg-amber-100 text-amber-700'
                : 'bg-slate-100 text-slate-700'
            }`}>
              {item.modeLabel === 'Bank' ? 'बँक' : item.modeLabel === 'Waiver' ? 'कर्जमाफी' : 'रोख'}
            </span>
          )
        },
        { header: 'तपशील (Details)', accessorKey: 'details' },
        { header: 'रक्कम (₹)', accessorKey: 'amount', render: (item) => `₹${item.amount.toLocaleString('en-IN')}` },
      ];

      return (
        <div className="space-y-3 flex flex-col h-full">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {renderFYSelector(true)}
            <div className="flex flex-wrap gap-2 text-xs font-bold">
              <span className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border dark:border-slate-700">
                नोंदी: {daybookRows.length}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                एकूण जमा: {formatRs(totalReceipts)}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800">
                एकूण नावे: {formatRs(totalPayments)}
              </span>
            </div>
          </div>
          <ReportTable title={`रोजकीर्द (Daybook) - ${financialBounds.label}`} columns={columns} data={daybookRows} onDelete={verifyDelete} />
        </div>
      );
    }

    if (activeSubTab === 'Receipt & Payment') {
      const rp = computeReceiptAndPaymentSummary({
        transactions,
        societyBanks,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
      });
      const grandReceiptSide = rp.openingTotal + rp.totalReceipts;
      const grandPaymentSide = rp.totalPayments + rp.closingTotal;

      return (
        <div className="space-y-3 flex flex-col h-full">
          {renderFYSelector(true)}
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col flex-1">
            <div className="bg-slate-900 text-white p-4 flex flex-wrap justify-between items-center gap-2">
              <h2 className="text-xl font-bold">Receipt &amp; Payment Account (जमा-खर्च पत्रक)</h2>
              <div className="text-xs md:text-sm font-bold px-3 py-1 rounded-lg bg-slate-800 border border-slate-700">
                {financialBounds.label}
              </div>
            </div>

            <div className="flex-1 overflow-auto flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x dark:divide-slate-700">
              {/* Receipts Side */}
              <div className="flex-1 flex flex-col">
                <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3 border-b dark:border-slate-700 font-bold text-emerald-700 dark:text-emerald-400 flex justify-between">
                  <span>RECEIPTS (जमा)</span>
                  <span>Amount (₹)</span>
                </div>
                <div className="flex-1 p-4 space-y-3">
                  <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-900/15 border border-emerald-200/70 dark:border-emerald-800/40 text-xs space-y-1">
                    <div className="flex justify-between font-bold text-emerald-800 dark:text-emerald-300">
                      <span>आरंभीची शिल्लक (Opening Balance)</span>
                      <span className="font-mono">{formatRs(rp.openingTotal)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>रोख: {formatRs(rp.openingCash)}</span>
                      <span>बँक: {formatRs(rp.openingBank)}</span>
                    </div>
                  </div>
                  {rp.receiptGroups.length === 0 ? (
                    <div className="text-xs text-slate-400 italic py-4 text-center">या कालावधीत जमा नोंदी नाहीत.</div>
                  ) : (
                    rp.receiptGroups.map(([cat, amount]) => (
                      <div key={cat} className="flex justify-between text-slate-700 dark:text-slate-300 text-sm">
                        <span>{cat}</span>
                        <span className="font-mono">{formatRs(amount)}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="mt-auto bg-slate-50 dark:bg-slate-900/50 p-4 border-t dark:border-slate-700 space-y-1">
                  <div className="flex justify-between text-xs font-bold text-slate-500">
                    <span>कालावधी जमा (Period Receipts)</span>
                    <span>{formatRs(rp.totalReceipts)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-lg text-emerald-600">
                    <span>एकूण जमा बाजू (Total)</span>
                    <span>{formatRs(grandReceiptSide)}</span>
                  </div>
                </div>
              </div>

              {/* Payments Side */}
              <div className="flex-1 flex flex-col">
                <div className="bg-red-50 dark:bg-red-950/30 p-3 border-b dark:border-slate-700 font-bold text-red-700 dark:text-red-400 flex justify-between">
                  <span>PAYMENTS (खर्च)</span>
                  <span>Amount (₹)</span>
                </div>
                <div className="flex-1 p-4 space-y-3">
                  {rp.paymentGroups.length === 0 ? (
                    <div className="text-xs text-slate-400 italic py-4 text-center">या कालावधीत खर्च नोंदी नाहीत.</div>
                  ) : (
                    rp.paymentGroups.map(([cat, amount]) => (
                      <div key={cat} className="flex justify-between text-slate-700 dark:text-slate-300 text-sm">
                        <span>{cat}</span>
                        <span className="font-mono">{formatRs(amount)}</span>
                      </div>
                    ))
                  )}
                  <div className="p-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-900/15 border border-blue-200/70 dark:border-blue-800/40 text-xs space-y-1 mt-3">
                    <div className="flex justify-between font-bold text-blue-800 dark:text-blue-300">
                      <span>अखेरची शिल्लक (Closing Balance)</span>
                      <span className="font-mono">{formatRs(rp.closingTotal)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>रोख: {formatRs(rp.closingCash)}</span>
                      <span>बँक: {formatRs(rp.closingBank)}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-auto bg-slate-50 dark:bg-slate-900/50 p-4 border-t dark:border-slate-700 space-y-1">
                  <div className="flex justify-between text-xs font-bold text-slate-500">
                    <span>कालावधी खर्च (Period Payments)</span>
                    <span>{formatRs(rp.totalPayments)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-lg text-red-600">
                    <span>एकूण खर्च + अखेर शिल्लक</span>
                    <span>{formatRs(grandPaymentSide)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-blue-600 text-white p-3 text-center font-bold text-sm md:text-base flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
              <span>अखेर रोख + बँक शिल्लक (Closing Balance): {formatRs(rp.closingTotal)}</span>
              <span className="text-xs font-normal opacity-90">
                (रोख: {formatRs(rp.closingCash)} | बँक: {formatRs(rp.closingBank)})
              </span>
            </div>
            {(rp.contraTransfersTotal > 0 || rp.internalBankTransfersTotal > 0 || rp.govtWaiverTotal > 0) && (
              <div className="bg-slate-50 dark:bg-slate-900 p-2.5 border-t dark:border-slate-700 text-[11px] text-slate-500 text-center">
                समायोजन संदर्भ (निव्वळ शिलकेवर परिणाम नाही): रोख ⇄ बँक: {formatRs(rp.contraTransfersTotal)} | बँक अंतर्गत ट्रान्सफर: {formatRs(rp.internalBankTransfersTotal)} | सरकारी कर्जमाफी: {formatRs(rp.govtWaiverTotal)}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Profit & Loss') {
      const pl = computeFinancialProfitAndLoss({
        members,
        societyBanks,
        transactions,
        staffSalaries,
        paddySocietyBills,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
      });

      const barScale = Math.max(1, pl.totalIncome + pl.totalExpenditure);

      return (
        <div className="space-y-5">
          {renderFYSelector(true)}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-md border-l-4 border-green-500">
              <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">एकूण जमा उत्पन्न (Realized Income)</h4>
              <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{formatRs(pl.totalIncome)}</p>
              <div className="text-xs text-slate-500 mt-2">
                व्याज वसुली: {formatRs(pl.interestCollected)} | धान बिले: {formatRs(pl.paddyBillsReceived)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-md border-l-4 border-red-500">
              <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">एकूण खर्च (Expenses + Salaries)</h4>
              <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{formatRs(pl.totalExpenditure)}</p>
              <div className="text-xs text-slate-500 mt-2">
                रोख/बँक खर्च: {formatRs(pl.expensesPaid)} | पगार अदा: {formatRs(pl.salariesPaid)}
              </div>
            </div>
            <div className={`bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-md border-l-4 ${pl.netSurplus >= 0 ? 'border-blue-500' : 'border-amber-500'}`}>
              <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">
                {pl.netSurplus >= 0 ? 'निव्वळ नफा (Net Surplus)' : 'निव्वळ तोटा (Net Deficit)'}
              </h4>
              <p className={`text-2xl font-black mt-1 ${pl.netSurplus >= 0 ? 'text-blue-600' : 'text-amber-600'}`}>{formatRs(pl.netSurplus)}</p>
              <div className="text-[11px] text-slate-400 mt-2">{financialBounds.label}</div>
            </div>
          </div>

          {/* Two-Column P&L Statement (syncs 100% with Bank & Audit Trial Balance) */}
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-4 bg-slate-900 text-white font-bold flex flex-wrap justify-between items-center gap-2">
              <span>Profit &amp; Loss Account (नफा-तोटा पत्रक)</span>
              <span className="text-xs opacity-80">{financialBounds.label}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x dark:divide-slate-700 text-sm">
              <div className="p-4 space-y-2.5">
                <div className="font-bold text-red-600 dark:text-red-400 border-b pb-2 dark:border-slate-700 flex justify-between">
                  <span>EXPENDITURE (खर्च बाजू)</span>
                  <span>रक्कम (₹)</span>
                </div>
                {pl.expenseBreakdown.map(([cat, amt]) => (
                  <div key={cat} className="flex justify-between text-slate-700 dark:text-slate-300">
                    <span>{cat}</span>
                    <span className="font-mono">{formatRs(amt)}</span>
                  </div>
                ))}
                <div className="flex justify-between text-slate-700 dark:text-slate-300">
                  <span>कर्मचारी पगार अदा (Staff Salaries Paid)</span>
                  <span className="font-mono">{formatRs(pl.salariesPaid)}</span>
                </div>
                <div className="border-t pt-2 dark:border-slate-700 font-bold flex justify-between text-red-600">
                  <span>एकूण खर्च (Total Expenditure)</span>
                  <span className="font-mono">{formatRs(pl.totalExpenditure)}</span>
                </div>
              </div>

              <div className="p-4 space-y-2.5">
                <div className="font-bold text-emerald-600 dark:text-emerald-400 border-b pb-2 dark:border-slate-700 flex justify-between">
                  <span>INCOME (उत्पन्न बाजू)</span>
                  <span>रक्कम (₹)</span>
                </div>
                <div className="flex justify-between text-slate-700 dark:text-slate-300">
                  <span>कर्ज व्याज वसुली (Interest Collected)</span>
                  <span className="font-mono">{formatRs(pl.interestCollected)}</span>
                </div>
                <div className="flex justify-between text-slate-700 dark:text-slate-300">
                  <span>धान कमिशन व भाडे बिले जमा (Paddy Bills)</span>
                  <span className="font-mono">{formatRs(pl.paddyBillsReceived)}</span>
                </div>
                <div className="border-t pt-2 dark:border-slate-700 font-bold flex justify-between text-emerald-600">
                  <span>एकूण उत्पन्न (Total Income)</span>
                  <span className="font-mono">{formatRs(pl.totalIncome)}</span>
                </div>
              </div>
            </div>
            <div className="bg-slate-50 dark:bg-slate-900/60 p-3 border-t dark:border-slate-700 text-xs text-slate-500 flex flex-wrap justify-between gap-2">
              <span>सभासदांकडील येणे बाकी व्याज (Unrealized Booked Interest): <strong className="text-slate-700 dark:text-slate-300">{formatRs(pl.bookedInterestDue)}</strong></span>
              <span>प्रलंबित देणे पगार (Pending Salaries): <strong className="text-slate-700 dark:text-slate-300">{formatRs(pl.pendingSalaries)}</strong></span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700">
            <h3 className="text-base font-bold mb-4">उत्पन्न विरुद्ध खर्च तुलना (Income vs Expenditure)</h3>
            <div className="flex flex-col gap-4">
              <div className="space-y-1.5">
                <div className="flex justify-between items-end">
                  <span className="text-sm font-bold text-green-600">उत्पन्न (Realized Income)</span>
                  <span className="text-base font-mono font-bold">{formatRs(pl.totalIncome)}</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-700 h-6 rounded-full overflow-hidden flex">
                  <div className="bg-green-500 h-full" style={{ width: `${Math.min(100, (pl.interestCollected / barScale) * 100)}%` }} title="Interest Collected"></div>
                  <div className="bg-emerald-300 h-full" style={{ width: `${Math.min(100, (pl.paddyBillsReceived / barScale) * 100)}%` }} title="Paddy Commission Bills"></div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-end">
                  <span className="text-sm font-bold text-red-600">खर्च व पगार (Expenses + Salaries)</span>
                  <span className="text-base font-mono font-bold">{formatRs(pl.totalExpenditure)}</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-700 h-6 rounded-full overflow-hidden flex">
                  <div className="bg-red-500 h-full" style={{ width: `${Math.min(100, (pl.expensesPaid / barScale) * 100)}%` }} title="Society Expenses"></div>
                  <div className="bg-amber-400 h-full" style={{ width: `${Math.min(100, (pl.salariesPaid / barScale) * 100)}%` }} title="Staff Salaries"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (activeSubTab === 'General Ledger') {
      const ledger = computeGeneralLedgerData({
        transactions,
        members,
        selectedAccount: filterLedgerAccount,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
      });

      const columns: Column<GeneralLedgerRow>[] = [
        { header: 'दिनांक', accessorKey: 'date' },
        {
          header: 'प्रकार', accessorKey: 'type',
          render: (item) => <span className={`px-2 py-1 rounded text-xs font-bold ${item.type === 'Credit' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{item.type === 'Credit' ? 'जमा' : 'नावे'}</span>
        },
        { header: 'खाते', accessorKey: 'categoryLabel' },
        { header: 'सभासद / संबंधित', accessorKey: 'memberDisplayName' },
        { header: 'तपशील', accessorKey: 'details' },
        { header: 'जमा (₹)', accessorKey: 'creditAmount', render: (item) => item.creditAmount > 0 ? `₹${item.creditAmount.toLocaleString('en-IN')}` : '-' },
        { header: 'नावे (₹)', accessorKey: 'debitAmount', render: (item) => item.debitAmount > 0 ? `₹${item.debitAmount.toLocaleString('en-IN')}` : '-' },
        { header: 'शिल्लक (Balance)', accessorKey: 'runningBalance', render: (item) => <span className="font-bold font-mono">{formatRs(item.runningBalance)}</span> },
      ];

      return (
        <div className="flex flex-col gap-3 h-full">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-slate-100 dark:border-slate-700">
            {renderFYSelector(true)}
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">खाते निवडा (Account):</span>
              <select
                value={ledger.accounts.includes(filterLedgerAccount) ? filterLedgerAccount : 'All'}
                onChange={(e) => setFilterLedgerAccount(e.target.value)}
                className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
              >
                {ledger.accounts.map(acc => <option key={acc} value={acc}>{acc}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs font-bold">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border dark:border-slate-700">
              <span className="text-slate-400 block text-[10px]">आरंभीची शिल्लक (Opening)</span>
              <span className="text-slate-800 dark:text-white">{formatRs(ledger.openingBalance)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
              <span className="text-emerald-600 block text-[10px]">एकूण जमा (Credit)</span>
              <span className="text-emerald-700 dark:text-emerald-300">{formatRs(ledger.totalCredit)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
              <span className="text-red-600 block text-[10px]">एकूण नावे (Debit)</span>
              <span className="text-red-700 dark:text-red-300">{formatRs(ledger.totalDebit)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
              <span className="text-blue-600 block text-[10px]">अखेरची शिल्लक (Closing)</span>
              <span className="text-blue-700 dark:text-blue-300">{formatRs(ledger.closingBalance)}</span>
            </div>
          </div>
          <ReportTable title={`खातेवही (General Ledger) - ${filterLedgerAccount} (${financialBounds.label})`} columns={columns} data={ledger.rowsDesc} />
        </div>
      );
    }

    if (activeSubTab === 'Balance Sheet') {
      const trial = computeFinancialBalanceSheet({
        members,
        societyBanks,
        transactions,
        staffSalaries,
        paddySocietyBills,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
        includeBookedInterestInAssets: includeBalanceSheetInterest,
      });

      const asOfLabel = financialBounds.isAllTime
        ? new Date().toLocaleDateString()
        : fmtDateDMY(financialBounds.end);

      return (
        <div className="space-y-3 flex flex-col h-full">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {renderFYSelector(true)}
            <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 px-3 py-2 rounded-xl border dark:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBalanceSheetInterest}
                onChange={e => setIncludeBalanceSheetInterest(e.target.checked)}
                className="accent-blue-600"
              />
              येणे बाकी व्याज (Booked Interest) मालमत्तेत दाखवा
            </label>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col flex-1">
            <div className="bg-blue-900 text-white p-4 flex flex-wrap justify-between items-center gap-2">
              <h2 className="text-xl font-bold">Balance Sheet (ताळेबंद)</h2>
              <div className="text-sm opacity-90 font-semibold">As of {asOfLabel}</div>
            </div>

            <div className="flex-1 overflow-auto flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x dark:divide-slate-700">
              {/* Liabilities Side */}
              <div className="flex-1 flex flex-col">
                <div className="bg-slate-50 dark:bg-slate-900/50 p-3 border-b dark:border-slate-700 font-bold flex justify-between">
                  <span>LIABILITIES (देणी)</span>
                  <span>Amount (₹)</span>
                </div>
                <div className="flex-1 p-4 space-y-3">
                  {trial.liabilities.map(item => (
                    <div key={item.name} className="flex justify-between border-b pb-2 dark:border-slate-700 text-sm">
                      <span>{item.name}</span>
                      <span className="font-mono font-semibold">{formatRs(item.amount)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-auto bg-slate-50 dark:bg-slate-900/50 p-4 border-t dark:border-slate-700 font-bold flex justify-between text-base text-rose-600">
                  <span>एकूण देणी (Total Liabilities)</span>
                  <span className="font-mono">{formatRs(trial.totalLiab)}</span>
                </div>
              </div>

              {/* Assets Side */}
              <div className="flex-1 flex flex-col">
                <div className="bg-slate-50 dark:bg-slate-900/50 p-3 border-b dark:border-slate-700 font-bold flex justify-between">
                  <span>ASSETS (मालमत्ता)</span>
                  <span>Amount (₹)</span>
                </div>
                <div className="flex-1 p-4 space-y-3">
                  {trial.assets.map(item => (
                    <div key={item.name} className="flex justify-between border-b pb-2 dark:border-slate-700 text-sm">
                      <span>{item.name}</span>
                      <span className="font-mono font-semibold">{formatRs(item.amount)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-auto bg-slate-50 dark:bg-slate-900/50 p-4 border-t dark:border-slate-700 font-bold flex justify-between text-base text-emerald-600">
                  <span>एकूण मालमत्ता (Total Assets)</span>
                  <span className="font-mono">{formatRs(trial.totalAssets)}</span>
                </div>
              </div>
            </div>

            <div className={`p-3 border-t dark:border-slate-700 text-center text-xs md:text-sm font-bold ${
              trial.isBalanced
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300'
                : 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-300'
            }`}>
              {trial.isBalanced
                ? 'ताळेबंद जुळलेला आहे (Assets & Liabilities Balanced)'
                : `ताळेबंद फरक / संचय शिल्लक (Difference: Assets - Liabilities = ${formatRs(trial.totalAssets - trial.totalLiab)})`}
            </div>
          </div>
        </div>
      );
    }

    return <div className="p-8 text-center text-slate-500">Feature '{activeSubTab}' is under development.</div>;
  };

  const renderInventory = () => {
    const selectedSeasonCode = paddyReportSeasonFilter === 'All' ? 'all' : paddyReportSeasonFilter;
    const selectedSeasonMeta = paddyReportSeasonFilter === 'All'
      ? null
      : paddySeasons.find(s => s.code === paddyReportSeasonFilter) || null;

    const overallStock = computePaddyStockSummary({
      paddyPurchases,
      dispatches,
      inventoryAdjustments,
      paddySeasons,
      seasonCode: selectedSeasonCode,
    });

    const renderInventorySeasonSelector = () => {
      if (paddySeasons.length === 0) return null;
      return (
        <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border dark:border-slate-700 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
            सध्याचा साठा विभाग (Filter):{' '}
            <span className="text-emerald-600 dark:text-emerald-400">
              {selectedSeasonMeta ? `${selectedSeasonMeta.code} - ${selectedSeasonMeta.name}` : 'सर्व हंगाम (All Seasons)'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-500 dark:text-slate-400">हंगाम निवडा:</label>
            <select
              value={paddyReportSeasonFilter}
              onChange={e => setPaddyReportSeasonFilter(e.target.value)}
              className="px-3 py-1.5 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs outline-none"
            >
              <option value="All">सर्व हंगाम (All)</option>
              {paddySeasons.map(s => (
                <option key={s.id} value={s.code}>{s.code} - {s.name}</option>
              ))}
            </select>
          </div>
        </div>
      );
    };

    if (activeSubTab === 'Paddy Stock') {
      const totalPurchaseBags = overallStock.purchaseTotal.bags;
      const totalPurchaseWeight = overallStock.purchaseTotal.weight;
      const totalDispatchBags = overallStock.dispatchTotal.bags;
      const totalDispatchWeight = overallStock.dispatchTotal.weight;
      const totalAdjBags = overallStock.adjustmentTotal.bags;
      const totalAdjWeight = overallStock.adjustmentTotal.weight;
      const currentBags = overallStock.closingTotal.bags;
      const currentWeight = overallStock.closingTotal.weight;

      const godownBags = overallStock.godown.bags;
      const shedBags = overallStock.shed.bags;
      const openBags = overallStock.open.bags;

      return (
        <div className="space-y-6">
          {renderInventorySeasonSelector()}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-emerald-50 dark:bg-emerald-900/20 p-6 rounded-2xl border border-emerald-100 dark:border-emerald-800">
              <span className="text-sm font-bold text-emerald-600 uppercase">Total Purchased</span>
              <p className="text-3xl font-black text-emerald-800 dark:text-emerald-400 mt-1">{totalPurchaseBags.toLocaleString()} <span className="text-sm">Bags</span></p>
              <p className="text-xs text-emerald-500 font-bold">{totalPurchaseWeight.toFixed(2)} Qtl</p>
            </div>
            <div className="bg-blue-50 dark:bg-blue-900/20 p-6 rounded-2xl border border-blue-100 dark:border-blue-800">
              <span className="text-sm font-bold text-blue-600 uppercase">Total Dispatched</span>
              <p className="text-3xl font-black text-blue-800 dark:text-blue-400 mt-1">{totalDispatchBags.toLocaleString()} <span className="text-sm">Bags</span></p>
              <p className="text-xs text-blue-500 font-bold">{totalDispatchWeight.toFixed(2)} Qtl</p>
            </div>
            <div className="bg-amber-50 dark:bg-amber-900/20 p-6 rounded-2xl border border-amber-100 dark:border-amber-800">
              <span className="text-sm font-bold text-amber-600 uppercase">Current Stock</span>
              <p className="text-3xl font-black text-amber-800 dark:text-amber-400 mt-1">{currentBags.toLocaleString()} <span className="text-sm">Bags</span></p>
              <p className="text-xs text-amber-500 font-bold">{currentWeight.toFixed(2)} Qtl</p>
              {(totalAdjBags !== 0 || totalAdjWeight !== 0) && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold mt-1">
                  साठा समायोजन: {totalAdjBags >= 0 ? '+' : ''}{totalAdjBags.toLocaleString()} Bags ({totalAdjWeight >= 0 ? '+' : ''}{totalAdjWeight.toFixed(2)} Qtl)
                </p>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-4 bg-slate-900 text-white font-bold">Storage Breakdown (साठा विभागणी)</div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="text-center p-4 border dark:border-slate-700 rounded-xl">
                <div className="text-slate-500 text-xs font-bold uppercase mb-2">Godown Stock</div>
                <div className="text-2xl font-black text-slate-800 dark:text-white">{godownBags.toLocaleString()}</div>
                <div className="text-[10px] text-slate-400">Bags ({overallStock.godown.weight.toFixed(2)} Qtl)</div>
              </div>
              <div className="text-center p-4 border dark:border-slate-700 rounded-xl">
                <div className="text-slate-500 text-xs font-bold uppercase mb-2">Shed Stock</div>
                <div className="text-2xl font-black text-slate-800 dark:text-white">{shedBags.toLocaleString()}</div>
                <div className="text-[10px] text-slate-400">Bags ({overallStock.shed.weight.toFixed(2)} Qtl)</div>
              </div>
              <div className="text-center p-4 border dark:border-slate-700 rounded-xl">
                <div className="text-slate-500 text-xs font-bold uppercase mb-2">Open Stock</div>
                <div className="text-2xl font-black text-slate-800 dark:text-white">{openBags.toLocaleString()}</div>
                <div className="text-[10px] text-slate-400">Bags ({overallStock.open.weight.toFixed(2)} Qtl)</div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Gunny Bags') {
      const { newBags, oldBags, usedOnceBags } = overallStock.gunnyBags;
      const bagRows = [
        { label: 'New Bags (नवीन पोती)', data: newBags },
        { label: 'Old Bags (जुनी पोती)', data: oldBags },
        { label: 'Used Once (एकदा वापरलेली)', data: usedOnceBags },
      ];
      const totalReceived = bagRows.reduce((s, r) => s + r.data.receivedNet, 0);
      const totalUsed = bagRows.reduce((s, r) => s + r.data.usedInPurchase, 0);
      const totalRemaining = bagRows.reduce((s, r) => s + r.data.remainingEmpty, 0);
      const totalDispatched = bagRows.reduce((s, r) => s + r.data.dispatchedWithPaddy, 0);

      return (
        <div className="space-y-4">
          {renderInventorySeasonSelector()}
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-4 bg-emerald-600 text-white font-bold">Gunny Bags Inventory (रिकाम्या पोत्यांचा साठा)</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-300 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="p-4 text-left">पोत्यांचा प्रकार (Bag Type)</th>
                    <th className="p-4 text-center">प्रारंभिक / जमा आवक (Inward Net)</th>
                    <th className="p-4 text-center">खरेदीत वापरलेली (Used in Purchase)</th>
                    <th className="p-4 text-center">शिल्लक रिकामी पोती (Closing Empty)</th>
                    <th className="p-4 text-center">मिलकडे भरती पाठवलेली (Dispatched)</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-slate-700">
                  {bagRows.map(row => (
                    <tr key={row.label}>
                      <td className="p-4 font-bold">{row.label}</td>
                      <td className="p-4 text-center font-semibold">
                        {row.data.receivedNet.toLocaleString()}
                        {row.data.damageAndDeduct > 0 && (
                          <span className="block text-[10px] text-red-500">(-{row.data.damageAndDeduct} घट/दुरुस्ती)</span>
                        )}
                      </td>
                      <td className="p-4 text-center text-red-500 font-semibold">{row.data.usedInPurchase.toLocaleString()}</td>
                      <td className={`p-4 text-center font-black ${row.data.remainingEmpty < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        {row.data.remainingEmpty.toLocaleString()}
                      </td>
                      <td className="p-4 text-center text-blue-600 dark:text-blue-400 font-semibold">
                        {row.data.dispatchedWithPaddy.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-900/40 font-black">
                    <td className="p-4">एकूण (Total)</td>
                    <td className="p-4 text-center">{totalReceived.toLocaleString()}</td>
                    <td className="p-4 text-center text-red-500">{totalUsed.toLocaleString()}</td>
                    <td className={`p-4 text-center ${totalRemaining < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{totalRemaining.toLocaleString()}</td>
                    <td className="p-4 text-center text-blue-600 dark:text-blue-400">{totalDispatched.toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="p-4 text-center text-slate-400 italic text-xs border-t dark:border-slate-700">
              टीप: रिकामी पोती शिल्लक = (जमा आवक - खरेदीत वापरलेली पोती). भरती माल मिलकडे पाठवताना पुन्हा रिकाम्या पोत्यांमधून वजा होत नाही.
            </div>
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Paddy Season Report') {
      const filteredSeasons = paddyReportSeasonFilter === 'All'
        ? paddySeasons
        : paddySeasons.filter(s => s.code === paddyReportSeasonFilter);

      // Group purchases, dispatches, adjustments by season via shared calculator
      const seasonsData = filteredSeasons.map(season => {
        const seasonPurchases = paddyPurchases.filter(p => p.season === season.code);
        const bagTypePurchaseBags = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.newBags) || 0) + (Number(curr.oldBags) || 0) + (Number(curr.usedOnceBags) || 0), 0);
        const bagTypePurchaseWeight = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.newWeight) || 0) + (Number(curr.oldWeight) || 0) + (Number(curr.usedOnceWeight) || 0), 0);

        const seasonStock = computePaddyStockSummary({
          paddyPurchases,
          dispatches,
          inventoryAdjustments,
          paddySeasons,
          seasonCode: season.code,
        });

        // Prefer storage-wise total so Tab 1, Tab 3, and Tab 4 stay identical; fall back for unallocated records
        const purchaseBags = seasonStock.purchaseTotal.bags > 0 ? seasonStock.purchaseTotal.bags : bagTypePurchaseBags;
        const purchaseWeight = seasonStock.purchaseTotal.weight > 0 ? seasonStock.purchaseTotal.weight : bagTypePurchaseWeight;
        const dispatchBags = seasonStock.dispatchTotal.bags;
        const dispatchWeight = seasonStock.dispatchTotal.weight;

        // Stock Book Balance (includes Paddy Opening/NewStock/Correction/Damage for that season)
        const bookBags = Math.max(0, purchaseBags + seasonStock.adjustmentTotal.bags - dispatchBags);
        const bookWeight = Math.max(0, purchaseWeight + seasonStock.adjustmentTotal.weight - dispatchWeight);

        // Actual Stock (supports smooth local typing drafts before committing onBlur)
        const draft = actualStockDrafts[season.id];
        const actualBags = draft?.bags !== undefined
          ? (draft.bags.trim() === '' ? bookBags : Math.max(0, parseInt(draft.bags, 10) || 0))
          : (season.actualBags !== undefined ? season.actualBags : bookBags);
        const actualWeight = draft?.weight !== undefined
          ? (draft.weight.trim() === '' ? bookWeight : Math.max(0, parseFloat(draft.weight) || 0))
          : (season.actualWeight !== undefined ? season.actualWeight : bookWeight);

        // Shortage (Loss)
        const lossWeight = Math.max(0, bookWeight - actualWeight);
        const lossPercent = purchaseWeight > 0 ? (lossWeight / purchaseWeight) * 100 : 0;

        // Inward Bags (Empty bags received net: OpeningStock + NewStock + Correction - Damage)
        const inwardNew = seasonStock.gunnyBags.newBags.receivedNet;
        const inwardOld = seasonStock.gunnyBags.oldBags.receivedNet + seasonStock.gunnyBags.usedOnceBags.receivedNet;
        const inwardTotal = inwardNew + inwardOld;

        // Outward Bags (Empty bags used for dispatch)
        const outwardNew = seasonStock.gunnyBags.newBags.dispatchedWithPaddy;
        const outwardOld = seasonStock.gunnyBags.oldBags.dispatchedWithPaddy + seasonStock.gunnyBags.usedOnceBags.dispatchedWithPaddy;
        const outwardTotal = outwardNew + outwardOld;

        return {
          season,
          purchaseBags,
          purchaseWeight,
          dispatchBags,
          dispatchWeight,
          bookBags,
          bookWeight,
          actualBags,
          actualWeight,
          lossWeight,
          lossPercent,
          inwardNew,
          inwardOld,
          inwardTotal,
          outwardNew,
          outwardOld,
          outwardTotal
        };
      });

      // Totals
      const totalPurchaseBags = seasonsData.reduce((sum, s) => sum + s.purchaseBags, 0);
      const totalPurchaseWeight = seasonsData.reduce((sum, s) => sum + s.purchaseWeight, 0);
      const totalDispatchBags = seasonsData.reduce((sum, s) => sum + s.dispatchBags, 0);
      const totalDispatchWeight = seasonsData.reduce((sum, s) => sum + s.dispatchWeight, 0);
      const totalBookBags = seasonsData.reduce((sum, s) => sum + s.bookBags, 0);
      const totalBookWeight = seasonsData.reduce((sum, s) => sum + s.bookWeight, 0);
      const totalActualBags = seasonsData.reduce((sum, s) => sum + s.actualBags, 0);
      const totalActualWeight = seasonsData.reduce((sum, s) => sum + s.actualWeight, 0);
      const totalLossWeight = seasonsData.reduce((sum, s) => sum + s.lossWeight, 0);
      const totalLossPercent = totalPurchaseWeight > 0 ? (totalLossWeight / totalPurchaseWeight) * 100 : 0;
      
      const totalInwardNew = seasonsData.reduce((sum, s) => sum + s.inwardNew, 0);
      const totalInwardOld = seasonsData.reduce((sum, s) => sum + s.inwardOld, 0);
      const totalInwardTotal = totalInwardNew + totalInwardOld;
      
      const totalOutwardNew = seasonsData.reduce((sum, s) => sum + s.outwardNew, 0);
      const totalOutwardOld = seasonsData.reduce((sum, s) => sum + s.outwardOld, 0);
      const totalOutwardTotal = totalOutwardNew + totalOutwardOld;

      const commitActualStockField = (season: typeof paddySeasons[number], field: 'actualBags' | 'actualWeight', rawVal: string) => {
        const draftKey = field === 'actualBags' ? 'bags' : 'weight';
        setActualStockDrafts(prev => {
          const cur = prev[season.id];
          if (!cur) return prev;
          const nextEntry = { ...cur };
          delete nextEntry[draftKey];
          const nextAll = { ...prev };
          if (nextEntry.bags === undefined && nextEntry.weight === undefined) {
            delete nextAll[season.id];
          } else {
            nextAll[season.id] = nextEntry;
          }
          return nextAll;
        });

        const trimmed = rawVal.trim();
        let nextVal: number | undefined;
        if (trimmed !== '') {
          const parsed = field === 'actualBags' ? parseInt(trimmed, 10) : parseFloat(trimmed);
          nextVal = Number.isFinite(parsed) ? Math.max(0, parsed) : undefined;
        }
        if (nextVal !== season[field]) {
          updatePaddySeason({ ...season, [field]: nextVal });
        }
      };

      const exportPaddySeasonReport = async () => {
        // Double headers matching screen
        const headers = [
          [
            'अ. क्र.', 'हंगाम', 
            'एकूण खरेदी', '', 
            'एकूण भरडाईस जावक', '', 
            'साठापुस्तका प्रमाणे शिल्लक', '', 
            'प्रत्यक्ष शिल्लक', '', 
            'घट-तूट वजन क्विं.', 'घटीची टक्केवारी', 
            'आवक बारदाना प्रकार', '', '', 
            'जावक बारदाना प्रकार', '', ''
          ],
          [
            '', '', 
            'पोते', 'वजन क्विं.', 
            'पोते', 'वजन क्विं.', 
            'पोते', 'वजन क्विं.', 
            'पोते', 'वजन क्विं.', 
            '', '', 
            'नवीन SBT', 'जुने + एक. वाप.', 'एकूण बारदाना', 
            'नवीन SBT', 'जुने + एक. वाप.', 'एकूण बारदाना'
          ]
        ];

        const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
        const rows = seasonsData.map((d, index) => [
          index + 1,
          d.season.name,
          d.purchaseBags,
          round2(d.purchaseWeight),
          d.dispatchBags,
          round2(d.dispatchWeight),
          d.bookBags,
          round2(d.bookWeight),
          d.actualBags,
          round2(d.actualWeight),
          round2(d.lossWeight),
          `${d.lossPercent.toFixed(2)}%`,
          d.inwardNew,
          d.inwardOld,
          d.inwardTotal,
          d.outwardNew,
          d.outwardOld,
          d.outwardTotal
        ]);

        const totalRow = [
          'एकूण (Total)',
          '',
          totalPurchaseBags,
          round2(totalPurchaseWeight),
          totalDispatchBags,
          round2(totalDispatchWeight),
          totalBookBags,
          round2(totalBookWeight),
          totalActualBags,
          round2(totalActualWeight),
          round2(totalLossWeight),
          `${totalLossPercent.toFixed(2)}%`,
          totalInwardNew,
          totalInwardOld,
          totalInwardTotal,
          totalOutwardNew,
          totalOutwardOld,
          totalOutwardTotal
        ];

        rows.push(totalRow as any);

        const ws = XLSX.utils.aoa_to_sheet([...headers, ...rows]);
        ws['!cols'] = [
          { wch: 7 }, { wch: 22 },
          { wch: 10 }, { wch: 12 },
          { wch: 10 }, { wch: 12 },
          { wch: 11 }, { wch: 13 },
          { wch: 11 }, { wch: 13 },
          { wch: 14 }, { wch: 13 },
          { wch: 11 }, { wch: 15 }, { wch: 13 },
          { wch: 11 }, { wch: 15 }, { wch: 13 }
        ];
        ws['!rows'] = [{ hpt: 24 }, { hpt: 24 }];

        // Merging settings
        ws['!merges'] = [
          { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } }, // Sr No A1:A2
          { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } }, // Season B1:B2
          { s: { r: 0, c: 2 }, e: { r: 0, c: 3 } }, // Purchase C1:D1
          { s: { r: 0, c: 4 }, e: { r: 0, c: 5 } }, // Dispatch E1:F1
          { s: { r: 0, c: 6 }, e: { r: 0, c: 7 } }, // Book Balance G1:H1
          { s: { r: 0, c: 8 }, e: { r: 0, c: 9 } }, // Actual Stock I1:J1
          { s: { r: 0, c: 10 }, e: { r: 1, c: 10 } }, // Loss weight K1:K2
          { s: { r: 0, c: 11 }, e: { r: 1, c: 11 } }, // Loss percent L1:L2
          { s: { r: 0, c: 12 }, e: { r: 0, c: 14 } }, // Inward bags M1:O1
          { s: { r: 0, c: 15 }, e: { r: 0, c: 17 } }  // Outward bags P1:R1
        ];

        // Format and align styles (Center & Middle)
        const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:A1');
        for (let R = range.s.r; R <= range.e.r; ++R) {
          for (let C = range.s.c; C <= range.e.c; ++C) {
            const cell_address = { c: C, r: R };
            const cell_ref = XLSX.utils.encode_cell(cell_address);
            if (!ws[cell_ref]) continue;

            const isHeader = R < 2;
            const isTotal = R === range.e.r;

            ws[cell_ref].s = {
              alignment: {
                vertical: 'center',
                horizontal: 'center',
                wrapText: true
              },
              font: {
                bold: isHeader || isTotal,
                name: 'Calibri',
                size: isHeader ? 10 : 9
              },
              fill: isHeader 
                ? { fgColor: { rgb: "EAEAEA" } } 
                : isTotal 
                ? { fgColor: { rgb: "F3F3F3" } } 
                : undefined,
              border: {
                top: { style: 'thin', color: { rgb: "D3D3D3" } },
                bottom: { style: 'thin', color: { rgb: "D3D3D3" } },
                left: { style: 'thin', color: { rgb: "D3D3D3" } },
                right: { style: 'thin', color: { rgb: "D3D3D3" } }
              }
            };
          }
        }

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Paddy Season Report");
        await saveWorkbookBlob(wb, `Paddy_Season_Report_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);
      };

      const seasonHeading = selectedSeasonMeta
        ? `पणन हंगाम ${selectedSeasonMeta.name} मधील एकूण खरेदी, शिल्लक साठा व जावक घट / तूट अहवाल`
        : 'सर्व पणन हंगाम — एकूण खरेदी, शिल्लक साठा व जावक घट / तूट अहवाल';

      return (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-fade-in">
          <div className="p-4 md:p-6 border-b dark:border-slate-700 bg-slate-900 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg md:text-xl font-bold">{seasonHeading}</h2>
              <p className="text-xs text-slate-300 mt-1">आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं. १४२५ खरेदी केंद्र - ईळदा</p>
            </div>
            <div className="shrink-0 flex items-center gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-300">हंगाम निवडा (Season):</label>
                <select
                  value={paddyReportSeasonFilter}
                  onChange={e => setPaddyReportSeasonFilter(e.target.value)}
                  className="p-1.5 border dark:border-slate-700 rounded bg-slate-800 text-white font-bold text-xs outline-none"
                >
                  <option value="All">सर्व हंगाम (All)</option>
                  {paddySeasons.map(s => (
                    <option key={s.id} value={s.code}>{s.name}</option>
                  ))}
                </select>
              </div>
              <button
                onClick={exportPaddySeasonReport}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded font-bold text-xs transition"
              >
                <Download size={14} /> Excel
              </button>
            </div>
          </div>

          <div className="overflow-x-auto w-full">
            <table className="w-full text-xs border-collapse border dark:border-slate-700 min-w-[1250px] text-center">
              <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-200 font-bold">
                {/* Header Row 1 */}
                <tr className="border-b dark:border-slate-700">
                  <th rowSpan={2} className="p-2 border-r dark:border-slate-700">अ. क्र.</th>
                  <th rowSpan={2} className="p-2 border-r dark:border-slate-700">हंगाम</th>
                  <th colSpan={2} className="p-2 border-r dark:border-slate-700">एकूण खरेदी</th>
                  <th colSpan={2} className="p-2 border-r dark:border-slate-700">एकूण भरडाईस जावक</th>
                  <th colSpan={2} className="p-2 border-r dark:border-slate-700">साठापुस्तका प्रमाणे शिल्लक</th>
                  <th colSpan={2} className="p-2 border-r dark:border-slate-700">प्रत्यक्ष शिल्लक</th>
                  <th rowSpan={2} className="p-2 border-r dark:border-slate-700">घट-तूट वजन क्विं.</th>
                  <th rowSpan={2} className="p-2 border-r dark:border-slate-700">घटीची टक्केवारी</th>
                  <th colSpan={3} className="p-2 border-r dark:border-slate-700">आवक बारदाना प्रकार</th>
                  <th colSpan={3} className="p-2">जावक बारदाना प्रकार</th>
                </tr>
                {/* Header Row 2 */}
                <tr className="border-b dark:border-slate-700">
                  <th className="p-2 border-r dark:border-slate-700">पोते</th>
                  <th className="p-2 border-r dark:border-slate-700">वजन क्विं.</th>
                  <th className="p-2 border-r dark:border-slate-700">पोते</th>
                  <th className="p-2 border-r dark:border-slate-700">वजन क्विं.</th>
                  <th className="p-2 border-r dark:border-slate-700">पोते</th>
                  <th className="p-2 border-r dark:border-slate-700">वजन क्विं.</th>
                  <th className="p-2 border-r dark:border-slate-700">पोते</th>
                  <th className="p-2 border-r dark:border-slate-700">वजन क्विं.</th>
                  
                  <th className="p-2 border-r dark:border-slate-700">नवीन SBT</th>
                  <th className="p-2 border-r dark:border-slate-700">जुने + एक. वाप.</th>
                  <th className="p-2 border-r dark:border-slate-700">एकूण बारदाना</th>
                  
                  <th className="p-2 border-r dark:border-slate-700">नवीन SBT</th>
                  <th className="p-2 border-r dark:border-slate-700">जुने + एक. वाप.</th>
                  <th className="p-2">एकूण बारदाना</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                {seasonsData.map((d, index) => {
                  const draft = actualStockDrafts[d.season.id];
                  const bagsInputValue = draft?.bags !== undefined
                    ? draft.bags
                    : (d.season.actualBags !== undefined ? String(d.season.actualBags) : '');
                  const weightInputValue = draft?.weight !== undefined
                    ? draft.weight
                    : (d.season.actualWeight !== undefined ? String(d.season.actualWeight) : '');

                  return (
                  <tr key={d.season.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                    <td className="p-2 border-r dark:border-slate-700 font-bold">{index + 1}</td>
                    <td className="p-2 border-r dark:border-slate-700 font-bold capitalize">{d.season.name}</td>
                    <td className="p-2 border-r dark:border-slate-700 font-semibold">{d.purchaseBags.toLocaleString()}</td>
                    <td className="p-2 border-r dark:border-slate-700 font-semibold">{d.purchaseWeight.toFixed(2)}</td>
                    <td className="p-2 border-r dark:border-slate-700 font-semibold">{d.dispatchBags.toLocaleString()}</td>
                    <td className="p-2 border-r dark:border-slate-700 font-semibold">{d.dispatchWeight.toFixed(2)}</td>
                    <td className="p-2 border-r dark:border-slate-700 text-slate-500">{d.bookBags.toLocaleString()}</td>
                    <td className="p-2 border-r dark:border-slate-700 text-slate-500">{d.bookWeight.toFixed(2)}</td>
                    
                    {/* Actual Stock inputs (saved onBlur / Enter to prevent per-keystroke Firestore writes) */}
                    <td className="p-1 border-r dark:border-slate-700">
                      <input
                        type="number"
                        min="0"
                        value={bagsInputValue}
                        placeholder={d.bookBags.toString()}
                        onChange={e => {
                          const val = e.target.value;
                          setActualStockDrafts(prev => ({
                            ...prev,
                            [d.season.id]: { ...prev[d.season.id], bags: val }
                          }));
                        }}
                        onBlur={e => commitActualStockField(d.season, 'actualBags', e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                        className="w-16 p-1 text-center border dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-bold text-xs"
                      />
                    </td>
                    <td className="p-1 border-r dark:border-slate-700">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={weightInputValue}
                        placeholder={d.bookWeight.toFixed(2)}
                        onChange={e => {
                          const val = e.target.value;
                          setActualStockDrafts(prev => ({
                            ...prev,
                            [d.season.id]: { ...prev[d.season.id], weight: val }
                          }));
                        }}
                        onBlur={e => commitActualStockField(d.season, 'actualWeight', e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                        className="w-20 p-1 text-center border dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-bold text-xs"
                      />
                    </td>
                    
                    <td className="p-2 border-r dark:border-slate-700 font-bold text-red-600 dark:text-red-400">{d.lossWeight.toFixed(2)}</td>
                    <td className="p-2 border-r dark:border-slate-700 font-bold text-red-600 dark:text-red-400">{d.lossPercent.toFixed(2)}%</td>
                    
                    <td className="p-2 border-r dark:border-slate-700">{d.inwardNew.toLocaleString()}</td>
                    <td className="p-2 border-r dark:border-slate-700">{d.inwardOld.toLocaleString()}</td>
                    <td className="p-2 border-r dark:border-slate-700 font-semibold">{d.inwardTotal.toLocaleString()}</td>
                    
                    <td className="p-2 border-r dark:border-slate-700">{d.outwardNew.toLocaleString()}</td>
                    <td className="p-2 border-r dark:border-slate-700">{d.outwardOld.toLocaleString()}</td>
                    <td className="p-2 font-semibold">{d.outwardTotal.toLocaleString()}</td>
                  </tr>
                  );
                })}
                {/* Grand Total Row */}
                <tr className="bg-slate-100 dark:bg-slate-900 font-black border-t-2 dark:border-slate-700 text-slate-800 dark:text-white">
                  <td colSpan={2} className="p-2.5 border-r dark:border-slate-700 text-left pl-4">एकूण (Total)</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalPurchaseBags.toLocaleString()}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalPurchaseWeight.toFixed(2)}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalDispatchBags.toLocaleString()}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalDispatchWeight.toFixed(2)}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalBookBags.toLocaleString()}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalBookWeight.toFixed(2)}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalActualBags.toLocaleString()}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalActualWeight.toFixed(2)}</td>
                  <td className="p-2.5 border-r dark:border-slate-700 text-red-600 dark:text-red-400">{totalLossWeight.toFixed(2)}</td>
                  <td className="p-2.5 border-r dark:border-slate-700 text-red-600 dark:text-red-400">{totalLossPercent.toFixed(2)}%</td>
                  
                  <td className="p-2.5 border-r dark:border-slate-700">{totalInwardNew.toLocaleString()}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalInwardOld.toLocaleString()}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalInwardTotal.toLocaleString()}</td>
                  
                  <td className="p-2.5 border-r dark:border-slate-700">{totalOutwardNew.toLocaleString()}</td>
                  <td className="p-2.5 border-r dark:border-slate-700">{totalOutwardOld.toLocaleString()}</td>
                  <td className="p-2.5">{totalOutwardTotal.toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="p-4 bg-slate-50 dark:bg-slate-900 border-t dark:border-slate-700 text-[10px] text-slate-500 font-bold space-y-1">
            <p>* प्रत्यक्ष शिल्लक (Actual Balance) चे रकाने एडिटेबल (Editable) आहेत. अंक टाईप करून रकान्याबाहेर क्लिक केल्यास किंवा Enter दाबल्यास घट-तूट मोजून सेव्ह केले जाईल.</p>
            <p>* आवक बारदाना व धानातील प्रारंभिक साठा / दुरुस्ती / घट ही आकडेवारी &apos;Inventory Entry&apos; मधील नोंदींवरून काढली जाते; &apos;जुने + एक. वाप.&apos; मध्ये जुनी आणि एकदा वापरलेली दोन्ही पोती समाविष्ट आहेत.</p>
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Purchase Storage Report') {
      const filteredSeasons = paddyReportSeasonFilter === 'All'
        ? paddySeasons
        : paddySeasons.filter(s => s.code === paddyReportSeasonFilter);

      const seasonsData = filteredSeasons.map(season => {
        const seasonPurchases = paddyPurchases.filter(p => p.season === season.code);

        const tribal = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.tribalMembers) || 0), 0);
        const nonTribal = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.nonTribalMembers) || 0), 0);
        const totalFarmers = tribal + nonTribal;

        const godownBags = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.godownBags) || 0), 0);
        const godownWeight = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.godownWeight) || 0), 0);

        const shedBags = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.shedBags) || 0), 0);
        const shedWeight = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.shedWeight) || 0), 0);

        const openBags = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.openBags) || 0), 0);
        const openWeight = seasonPurchases.reduce((acc, curr) => acc + (Number(curr.openWeight) || 0), 0);

        const totalBags = godownBags + shedBags + openBags;
        const totalWeight = godownWeight + shedWeight + openWeight;

        return {
          season,
          tribal,
          nonTribal,
          totalFarmers,
          godownBags,
          godownWeight,
          shedBags,
          shedWeight,
          openBags,
          openWeight,
          totalBags,
          totalWeight
        };
      });

      // Totals
      const totalTribal = seasonsData.reduce((sum, s) => sum + s.tribal, 0);
      const totalNonTribal = seasonsData.reduce((sum, s) => sum + s.nonTribal, 0);
      const grandTotalFarmers = totalTribal + totalNonTribal;

      const totalGodownBags = seasonsData.reduce((sum, s) => sum + s.godownBags, 0);
      const totalGodownWeight = seasonsData.reduce((sum, s) => sum + s.godownWeight, 0);
      
      const totalShedBags = seasonsData.reduce((sum, s) => sum + s.shedBags, 0);
      const totalShedWeight = seasonsData.reduce((sum, s) => sum + s.shedWeight, 0);

      const totalOpenBags = seasonsData.reduce((sum, s) => sum + s.openBags, 0);
      const totalOpenWeight = seasonsData.reduce((sum, s) => sum + s.openWeight, 0);

      const grandTotalBags = totalGodownBags + totalShedBags + totalOpenBags;
      const grandTotalWeight = totalGodownWeight + totalShedWeight + totalOpenWeight;

      const filteredDetailedPurchases = [...paddyPurchases]
        .filter(p => paddyReportSeasonFilter === 'All' || p.season === paddyReportSeasonFilter)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

      const round2Excel = (n: number) => Number((Number(n) || 0).toFixed(2));
      const seasonFileSuffix = paddyReportSeasonFilter === 'All'
        ? 'All'
        : paddyReportSeasonFilter.replace(/[^a-zA-Z0-9_-]/g, '_');

      const applyReportSheetStyle = (ws: any, headerRowCount: number) => {
        const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:A1');
        for (let R = range.s.r; R <= range.e.r; ++R) {
          for (let C = range.s.c; C <= range.e.c; ++C) {
            const cell_ref = XLSX.utils.encode_cell({ c: C, r: R });
            if (!ws[cell_ref]) continue;
            const isHeader = R < headerRowCount;
            const isTotal = R === range.e.r;
            ws[cell_ref].s = {
              alignment: {
                vertical: 'center',
                horizontal: 'center',
                wrapText: true
              },
              font: {
                bold: isHeader || isTotal,
                name: 'Calibri',
                size: isHeader ? 10 : 9
              },
              fill: isHeader
                ? { fgColor: { rgb: "EAEAEA" } }
                : isTotal
                ? { fgColor: { rgb: "F3F3F3" } }
                : undefined,
              border: {
                top: { style: 'thin', color: { rgb: "D3D3D3" } },
                bottom: { style: 'thin', color: { rgb: "D3D3D3" } },
                left: { style: 'thin', color: { rgb: "D3D3D3" } },
                right: { style: 'thin', color: { rgb: "D3D3D3" } }
              }
            };
          }
        }
      };

      const buildDetailedPurchaseSheet = () => {
        const headers = [
          [
            'अ. क्र.', 'दिनांक', 'हंगाम', 'खरेदी केंद्र',
            'शेतकरी संख्या', '', '',
            'गोदाम', '',
            'शेड', '',
            'उघड्यावर', '',
            'एकूण', ''
          ],
          [
            '', '', '', '',
            'आदिवासी', 'गैर-आदिवासी', 'एकूण शेतकरी',
            'पोते', 'वजन (क्विं.)',
            'पोते', 'वजन (क्विं.)',
            'पोते', 'वजन (क्विं.)',
            'पोते', 'वजन (क्विं.)'
          ]
        ];

        let sumT = 0;
        let sumNT = 0;
        let sumGB = 0;
        let sumGW = 0;
        let sumSB = 0;
        let sumSW = 0;
        let sumOB = 0;
        let sumOW = 0;

        const detailRows = filteredDetailedPurchases.map((p, idx) => {
          const t = Number(p.tribalMembers) || 0;
          const nt = Number(p.nonTribalMembers) || 0;
          const gB = Number(p.godownBags) || 0;
          const gW = Number(p.godownWeight) || 0;
          const sB = Number(p.shedBags) || 0;
          const sW = Number(p.shedWeight) || 0;
          const oB = Number(p.openBags) || 0;
          const oW = Number(p.openWeight) || 0;
          sumT += t;
          sumNT += nt;
          sumGB += gB;
          sumGW += gW;
          sumSB += sB;
          sumSW += sW;
          sumOB += oB;
          sumOW += oW;
          return [
            idx + 1,
            fmtDateDMY(p.date),
            p.season || '-',
            p.centerName || '-',
            t,
            nt,
            t + nt,
            gB,
            round2Excel(gW),
            sB,
            round2Excel(sW),
            oB,
            round2Excel(oW),
            gB + sB + oB,
            round2Excel(gW + sW + oW)
          ];
        });

        const totalRow = [
          'एकूण (Total)', '', '', '',
          sumT,
          sumNT,
          sumT + sumNT,
          sumGB,
          round2Excel(sumGW),
          sumSB,
          round2Excel(sumSW),
          sumOB,
          round2Excel(sumOW),
          sumGB + sumSB + sumOB,
          round2Excel(sumGW + sumSW + sumOW)
        ];

        const wsDetail = XLSX.utils.aoa_to_sheet([...headers, ...detailRows, totalRow]);
        wsDetail['!cols'] = [
          { wch: 7 }, { wch: 13 }, { wch: 10 }, { wch: 16 },
          { wch: 10 }, { wch: 12 }, { wch: 13 },
          { wch: 10 }, { wch: 13 },
          { wch: 10 }, { wch: 13 },
          { wch: 10 }, { wch: 13 },
          { wch: 11 }, { wch: 14 }
        ];
        wsDetail['!rows'] = [{ hpt: 24 }, { hpt: 24 }];
        wsDetail['!merges'] = [
          { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
          { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
          { s: { r: 0, c: 2 }, e: { r: 1, c: 2 } },
          { s: { r: 0, c: 3 }, e: { r: 1, c: 3 } },
          { s: { r: 0, c: 4 }, e: { r: 0, c: 6 } },
          { s: { r: 0, c: 7 }, e: { r: 0, c: 8 } },
          { s: { r: 0, c: 9 }, e: { r: 0, c: 10 } },
          { s: { r: 0, c: 11 }, e: { r: 0, c: 12 } },
          { s: { r: 0, c: 13 }, e: { r: 0, c: 14 } },
          { s: { r: headers.length + detailRows.length, c: 0 }, e: { r: headers.length + detailRows.length, c: 3 } }
        ];
        applyReportSheetStyle(wsDetail, 2);
        return wsDetail;
      };

      const exportDetailedPurchaseRecords = async () => {
        const wsDetail = buildDetailedPurchaseSheet();
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, wsDetail, "Detailed Purchase Records");
        await saveWorkbookBlob(
          wb,
          `Detailed_Purchase_Records_${seasonFileSuffix}_${format(new Date(), 'dd-MM-yyyy')}.xlsx`
        );
      };

      const exportPurchaseStorageReport = async () => {
        // Double headers matching screen
        const headers = [
          [
            'अ. क्र.', 'हंगाम', 
            'धान खरेदी केलेले शेतकरी संख्या', '', '', 
            'गोदामात खरेदी', '', 
            'शेडमध्ये खरेदी', '', 
            'उघड्यावर खरेदी', '', 
            'एकूण खरेदी साठा', ''
          ],
          [
            '', '', 
            'आदिवासी', 'गैर-आदिवासी', 'एकूण शेतकरी', 
            'पोते', 'वजन (क्विं.)', 
            'पोते', 'वजन (क्विं.)', 
            'पोते', 'वजन (क्विं.)', 
            'पोते', 'वजन (क्विं.)'
          ]
        ];

        const round2 = round2Excel;
        const rows = seasonsData.map((s, index) => [
          index + 1,
          s.season.name,
          s.tribal,
          s.nonTribal,
          s.totalFarmers,
          s.godownBags,
          round2(s.godownWeight),
          s.shedBags,
          round2(s.shedWeight),
          s.openBags,
          round2(s.openWeight),
          s.totalBags,
          round2(s.totalWeight)
        ]);

        const totalRow = [
          'एकूण (Total)',
          '',
          totalTribal,
          totalNonTribal,
          grandTotalFarmers,
          totalGodownBags,
          round2(totalGodownWeight),
          totalShedBags,
          round2(totalShedWeight),
          totalOpenBags,
          round2(totalOpenWeight),
          grandTotalBags,
          round2(grandTotalWeight)
        ];

        rows.push(totalRow as any);

        const ws = XLSX.utils.aoa_to_sheet([...headers, ...rows]);
        ws['!cols'] = [
          { wch: 7 }, { wch: 22 },
          { wch: 10 }, { wch: 12 }, { wch: 13 },
          { wch: 10 }, { wch: 13 },
          { wch: 10 }, { wch: 13 },
          { wch: 10 }, { wch: 13 },
          { wch: 11 }, { wch: 14 }
        ];
        ws['!rows'] = [{ hpt: 24 }, { hpt: 24 }];

        // Merging settings
        ws['!merges'] = [
          { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } }, // Sr No A1:A2
          { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } }, // Season B1:B2
          { s: { r: 0, c: 2 }, e: { r: 0, c: 4 } }, // Farmers C1:E1
          { s: { r: 0, c: 5 }, e: { r: 0, c: 6 } }, // Godown F1:G1
          { s: { r: 0, c: 7 }, e: { r: 0, c: 8 } }, // Shed H1:I1
          { s: { r: 0, c: 9 }, e: { r: 0, c: 10 } }, // Open J1:K1
          { s: { r: 0, c: 11 }, e: { r: 0, c: 12 } } // Total L1:M1
        ];

        applyReportSheetStyle(ws, 2);

        const wsDetail = buildDetailedPurchaseSheet();
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Purchase Storage Report");
        XLSX.utils.book_append_sheet(wb, wsDetail, "Detailed Purchase Records");
        await saveWorkbookBlob(
          wb,
          `Purchase_Storage_Report_${seasonFileSuffix}_${format(new Date(), 'dd-MM-yyyy')}.xlsx`
        );
      };

      return (
        <div className="space-y-6 animate-fade-in">
          {/* Summary Table */}
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col">
            <div className="p-4 md:p-6 border-b dark:border-slate-700 bg-emerald-600 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg md:text-xl font-bold">धान खरेदी शेतकरी संख्या व साठा विभागणी अहवाल</h2>
                <p className="text-xs text-emerald-100 mt-1">हंगाम निहाय शेतकरी वर्गवारी आणि एकूण खरेदी साठवणूक (गोदाम, शेड, उघड्यावर) — डिस्पॅच वजा करून शिल्लक पाहण्यासाठी &apos;धान शिल्लक साठा&apos; टॅब पहा</p>
              </div>
              <div className="shrink-0 flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-emerald-100">हंगाम निवडा (Season):</label>
                  <select
                    value={paddyReportSeasonFilter}
                    onChange={e => setPaddyReportSeasonFilter(e.target.value)}
                    className="p-1.5 border border-emerald-500 rounded bg-emerald-700 text-white font-bold text-xs outline-none"
                  >
                    <option value="All">सर्व हंगाम (All)</option>
                    {paddySeasons.map(s => (
                      <option key={s.id} value={s.code}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <button
                  onClick={exportPurchaseStorageReport}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded font-bold text-xs transition"
                >
                  <Download size={14} /> Excel
                </button>
              </div>
            </div>

            <div className="overflow-x-auto w-full">
              <table className="w-full text-xs border-collapse border dark:border-slate-700 min-w-[1000px] text-center">
                <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-200 font-bold">
                  <tr className="border-b dark:border-slate-700">
                    <th rowSpan={2} className="p-2.5 border-r dark:border-slate-700">अ. क्र.</th>
                    <th rowSpan={2} className="p-2.5 border-r dark:border-slate-700">हंगाम</th>
                    <th colSpan={3} className="p-2.5 border-r dark:border-slate-700">धान खरेदी केलेले शेतकरी संख्या</th>
                    <th colSpan={2} className="p-2.5 border-r dark:border-slate-700">गोदामात खरेदी</th>
                    <th colSpan={2} className="p-2.5 border-r dark:border-slate-700">शेडमध्ये खरेदी</th>
                    <th colSpan={2} className="p-2.5 border-r dark:border-slate-700">उघड्यावर खरेदी</th>
                    <th colSpan={2} className="p-2.5">एकूण खरेदी साठा</th>
                  </tr>
                  <tr className="border-b dark:border-slate-700">
                    <th className="p-2 border-r dark:border-slate-700">आदिवासी</th>
                    <th className="p-2 border-r dark:border-slate-700">गैर-आदिवासी</th>
                    <th className="p-2 border-r dark:border-slate-700">एकूण शेतकरी</th>

                    <th className="p-2 border-r dark:border-slate-700">पोते</th>
                    <th className="p-2 border-r dark:border-slate-700">वजन (क्विं.)</th>

                    <th className="p-2 border-r dark:border-slate-700">पोते</th>
                    <th className="p-2 border-r dark:border-slate-700">वजन (क्विं.)</th>

                    <th className="p-2 border-r dark:border-slate-700">पोते</th>
                    <th className="p-2 border-r dark:border-slate-700">वजन (क्विं.)</th>

                    <th className="p-2 border-r dark:border-slate-700">पोते</th>
                    <th className="p-2">वजन (क्विं.)</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                  {seasonsData.map((s, index) => (
                    <tr key={s.season.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                      <td className="p-2 border-r dark:border-slate-700 font-bold">{index + 1}</td>
                      <td className="p-2 border-r dark:border-slate-700 font-bold capitalize">{s.season.name}</td>
                      <td className="p-2 border-r dark:border-slate-700">{s.tribal.toLocaleString()}</td>
                      <td className="p-2 border-r dark:border-slate-700">{s.nonTribal.toLocaleString()}</td>
                      <td className="p-2 border-r dark:border-slate-700 font-semibold text-emerald-600">{s.totalFarmers.toLocaleString()}</td>

                      <td className="p-2 border-r dark:border-slate-700">{s.godownBags.toLocaleString()}</td>
                      <td className="p-2 border-r dark:border-slate-700">{s.godownWeight.toFixed(2)}</td>

                      <td className="p-2 border-r dark:border-slate-700">{s.shedBags.toLocaleString()}</td>
                      <td className="p-2 border-r dark:border-slate-700">{s.shedWeight.toFixed(2)}</td>

                      <td className="p-2 border-r dark:border-slate-700">{s.openBags.toLocaleString()}</td>
                      <td className="p-2 border-r dark:border-slate-700">{s.openWeight.toFixed(2)}</td>

                      <td className="p-2 border-r dark:border-slate-700 font-semibold">{s.totalBags.toLocaleString()}</td>
                      <td className="p-2 font-semibold">{s.totalWeight.toFixed(2)}</td>
                    </tr>
                  ))}
                  {/* Total Row */}
                  <tr className="bg-slate-100 dark:bg-slate-900 font-black border-t-2 dark:border-slate-700 text-slate-800 dark:text-white">
                    <td colSpan={2} className="p-2.5 border-r dark:border-slate-700 text-left pl-4">एकूण (Total)</td>
                    <td className="p-2.5 border-r dark:border-slate-700">{totalTribal.toLocaleString()}</td>
                    <td className="p-2.5 border-r dark:border-slate-700">{totalNonTribal.toLocaleString()}</td>
                    <td className="p-2.5 border-r dark:border-slate-700 text-emerald-600 dark:text-emerald-400">{grandTotalFarmers.toLocaleString()}</td>

                    <td className="p-2.5 border-r dark:border-slate-700">{totalGodownBags.toLocaleString()}</td>
                    <td className="p-2.5 border-r dark:border-slate-700">{totalGodownWeight.toFixed(2)}</td>

                    <td className="p-2.5 border-r dark:border-slate-700">{totalShedBags.toLocaleString()}</td>
                    <td className="p-2.5 border-r dark:border-slate-700">{totalShedWeight.toFixed(2)}</td>

                    <td className="p-2.5 border-r dark:border-slate-700">{totalOpenBags.toLocaleString()}</td>
                    <td className="p-2.5 border-r dark:border-slate-700">{totalOpenWeight.toFixed(2)}</td>

                    <td className="p-2.5 border-r dark:border-slate-700">{grandTotalBags.toLocaleString()}</td>
                    <td className="p-2.5">{grandTotalWeight.toFixed(2)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Stock Shift Reconciliation Card (preserves original purchase figures above) */}
          {(() => {
            const shifted = applyPaddyStockShifts(
              { godown: totalGodownBags, shed: totalShedBags, open: totalOpenBags },
              settings?.paddySettings?.stockShifts,
              paddyReportSeasonFilter === 'All' ? 'all' : paddyReportSeasonFilter,
              settings?.paddySettings?.bagWeightQtl || 0.4
            );
            if (shifted.relevantShifts.length === 0) return null;
            const fmtDelta = (n: number) => (n > 0 ? `+${n.toLocaleString()}` : n.toLocaleString());
            const deltaCls = (n: number) =>
              n > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : n < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-400';
            return (
              <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-indigo-200/80 dark:border-indigo-900/60 overflow-hidden">
                <div className="p-4 bg-indigo-600 text-white flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-sm md:text-base">
                      साठा स्थलांतर व निव्वळ विभागणी ताळेबंद (Stock Shift Reconciliation)
                    </h3>
                    <p className="text-[11px] text-indigo-100 mt-0.5">
                      वरील मूळ खरेदी नोंदी न बदलता केलेली स्थलांतरे ({shifted.relevantShifts.length} नोंदी • एकूण {shifted.totalShiftBags.toLocaleString()} पोती हलवली)
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse text-center">
                    <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 font-bold border-b dark:border-slate-700">
                      <tr>
                        <th className="p-2.5 text-left pl-4 border-r dark:border-slate-700">तपशील</th>
                        <th className="p-2.5 border-r dark:border-slate-700">गोदाम (पोती)</th>
                        <th className="p-2.5 border-r dark:border-slate-700">शेड (पोती)</th>
                        <th className="p-2.5 border-r dark:border-slate-700">उघड्यावर (पोती)</th>
                        <th className="p-2.5">एकूण (पोती)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y dark:divide-slate-700 font-mono">
                      <tr>
                        <td className="p-2.5 text-left pl-4 font-sans font-semibold border-r dark:border-slate-700">मूळ खरेदी (Purchase)</td>
                        <td className="p-2.5 border-r dark:border-slate-700">{totalGodownBags.toLocaleString()}</td>
                        <td className="p-2.5 border-r dark:border-slate-700">{totalShedBags.toLocaleString()}</td>
                        <td className="p-2.5 border-r dark:border-slate-700">{totalOpenBags.toLocaleString()}</td>
                        <td className="p-2.5 font-bold">{grandTotalBags.toLocaleString()}</td>
                      </tr>
                      <tr className="bg-indigo-50/40 dark:bg-indigo-950/20">
                        <td className="p-2.5 text-left pl-4 font-sans font-semibold border-r dark:border-slate-700">स्थलांतर बदल (± Shift)</td>
                        <td className={`p-2.5 border-r dark:border-slate-700 font-bold ${deltaCls(shifted.shiftDelta.godown)}`}>{fmtDelta(shifted.shiftDelta.godown)}</td>
                        <td className={`p-2.5 border-r dark:border-slate-700 font-bold ${deltaCls(shifted.shiftDelta.shed)}`}>{fmtDelta(shifted.shiftDelta.shed)}</td>
                        <td className={`p-2.5 border-r dark:border-slate-700 font-bold ${deltaCls(shifted.shiftDelta.open)}`}>{fmtDelta(shifted.shiftDelta.open)}</td>
                        <td className="p-2.5 font-bold text-slate-500">0</td>
                      </tr>
                      <tr className="bg-emerald-50/60 dark:bg-emerald-950/20 font-black text-slate-900 dark:text-white">
                        <td className="p-2.5 text-left pl-4 font-sans border-r dark:border-slate-700">स्थलांतरानंतर एकूण (Allocated)</td>
                        <td className="p-2.5 border-r dark:border-slate-700">{shifted.godown.toLocaleString()}</td>
                        <td className="p-2.5 border-r dark:border-slate-700">{shifted.shed.toLocaleString()}</td>
                        <td className="p-2.5 border-r dark:border-slate-700">{shifted.open.toLocaleString()}</td>
                        <td className="p-2.5 text-emerald-700 dark:text-emerald-400">{(shifted.godown + shifted.shed + shifted.open).toLocaleString()}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="border-t dark:border-slate-700 p-3 bg-slate-50 dark:bg-slate-900/40 overflow-x-auto">
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-2">स्थलांतर नोंदींचा तपशील:</div>
                  <table className="w-full text-[11px] text-left">
                    <thead>
                      <tr className="text-slate-500 uppercase border-b dark:border-slate-700">
                        <th className="p-1.5">दिनांक</th>
                        <th className="p-1.5 text-center">हंगाम</th>
                        <th className="p-1.5">कुठून → कुठे</th>
                        <th className="p-1.5 text-right">पोती</th>
                        <th className="p-1.5 text-right">वजन (Qtl)</th>
                        <th className="p-1.5">टीप</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y dark:divide-slate-700">
                      {shifted.relevantShifts.map(sh => (
                        <tr key={sh.id}>
                          <td className="p-1.5 font-semibold whitespace-nowrap">{fmtDateDMY(sh.date)}</td>
                          <td className="p-1.5 text-center font-bold">{sh.season}</td>
                          <td className="p-1.5 font-bold whitespace-nowrap">
                            {PADDY_LOCATION_LABELS_MR[sh.fromLocation]} → {PADDY_LOCATION_LABELS_MR[sh.toLocation]}
                          </td>
                          <td className="p-1.5 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400">{sh.bags.toLocaleString()}</td>
                          <td className="p-1.5 text-right font-mono">{Number(sh.weightQtl || 0).toFixed(2)}</td>
                          <td className="p-1.5 text-slate-500">{sh.remarks || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* Detailed Transaction Ledger */}
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-4 bg-slate-900 text-white font-bold text-sm flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span>खरेदी नोंदींचा तपशील (Detailed Purchase Records)</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-700 text-slate-200 text-[11px] font-bold">
                  {paddyReportSeasonFilter === 'All' ? 'सर्व हंगाम' : paddyReportSeasonFilter} • {filteredDetailedPurchases.length} नोंदी
                </span>
              </div>
              <button
                type="button"
                onClick={exportDetailedPurchaseRecords}
                disabled={filteredDetailedPurchases.length === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-40 text-white rounded font-bold text-xs transition"
                title="निवडलेल्या हंगामातील खरेदी नोंदींचा तपशील Excel मध्ये डाउनलोड करा"
              >
                <Download size={14} /> Excel
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 uppercase text-[10px] font-bold border-b dark:border-slate-700">
                  <tr>
                    <th className="p-3">दिनांक</th>
                    <th className="p-3 text-center">हंगाम</th>
                    <th className="p-3">खरेदी केंद्र</th>
                    <th className="p-3 text-center">आदिवासी शेतकरी</th>
                    <th className="p-3 text-center">गैर-आदिवासी</th>
                    <th className="p-3 text-right">गोदाम (पोते/वजन)</th>
                    <th className="p-3 text-right">शेड (पोते/वजन)</th>
                    <th className="p-3 text-right">उघड्यावर (पोते/वजन)</th>
                    <th className="p-3 text-right font-bold">एकूण (पोते/वजन)</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-slate-700">
                  {filteredDetailedPurchases.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-slate-500 font-semibold">
                        निवडलेल्या हंगामासाठी कोणतीही खरेदी नोंद उपलब्ध नाही.
                      </td>
                    </tr>
                  ) : filteredDetailedPurchases.map(p => {
                    const gB = Number(p.godownBags) || 0;
                    const gW = Number(p.godownWeight) || 0;
                    const sB = Number(p.shedBags) || 0;
                    const sW = Number(p.shedWeight) || 0;
                    const oB = Number(p.openBags) || 0;
                    const oW = Number(p.openWeight) || 0;
                    const totalB = gB + sB + oB;
                    const totalW = gW + sW + oW;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                        <td className="p-3 font-semibold">{fmtDateDMY(p.date)}</td>
                        <td className="p-3 text-center">
                          <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                            {p.season || '-'}
                          </span>
                        </td>
                        <td className="p-3">{p.centerName || '-'}</td>
                        <td className="p-3 text-center">{Number(p.tribalMembers) || 0}</td>
                        <td className="p-3 text-center">{Number(p.nonTribalMembers) || 0}</td>
                        <td className="p-3 text-right text-slate-500">{gB} / {gW.toFixed(2)}</td>
                        <td className="p-3 text-right text-slate-500">{sB} / {sW.toFixed(2)}</td>
                        <td className="p-3 text-right text-slate-500">{oB} / {oW.toFixed(2)}</td>
                        <td className="p-3 text-right font-bold text-emerald-600">{totalB} / {totalW.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Form A Report') {
      const selectedSeasonObj = paddyReportSeasonFilter === 'All'
        ? undefined
        : paddySeasons.find(s => s.code === paddyReportSeasonFilter);
      const effectiveMsp = Number(formAMspRate) > 0
        ? Number(formAMspRate)
        : (paddyCommissionConfigs.find(c => c.season === paddyReportSeasonFilter)?.mspCommonPerQtl ||
           settings.paddySettings?.mspCommonPerQtl ||
           2300);
      const bagWeightQtl = settings.paddySettings?.bagWeightQtl || 0.40;
      const startYearMatch = /^(\d{4})/.exec(formAStartDate || '');
      const endYearMatch = /^(\d{4})/.exec(formAEndDate || '');
      const schemeYearLabel = startYearMatch && endYearMatch
        ? `${startYearMatch[1]}-${endYearMatch[1].slice(-2)}`
        : '2026-27';
      const seasonDisplayLabel = selectedSeasonObj
        ? selectedSeasonObj.name
        : `सर्व हंगाम (${schemeYearLabel})`;

      const formAData = buildFormAData({
        selectedSeason: paddyReportSeasonFilter,
        seasons: paddySeasons,
        purchases: paddyPurchases,
        dispatches,
        dos: paddyDOs,
        tokens: paddyTokens,
        farmerProfiles: paddyFarmerProfiles,
        mspRate: effectiveMsp,
        startDate: formAStartDate || undefined,
        endDate: formAEndDate || undefined,
      });

      const handleSeasonChangeForFormA = (nextSeason: string) => {
        setPaddyReportSeasonFilter(nextSeason);
        const sObj = paddySeasons.find(s => s.code === nextSeason);
        if (sObj) {
          if (sObj.startDate) setFormAStartDate(sObj.startDate);
          if (sObj.endDate) setFormAEndDate(sObj.endDate);
          const cfg = paddyCommissionConfigs.find(c => c.season === nextSeason);
          if (cfg?.mspCommonPerQtl) setFormAMspRate(String(cfg.mspCommonPerQtl));
        }
      };

      const savedFormAOrgHeader = (settings.paddySettings?.formAOrgHeader || DEFAULT_FORM_A_ORG_HEADER).trim();
      const savedFormACenterFullName = (
        settings.paddySettings?.formACenterFullName || 'आदि. वि. का. सह. संस्था मर्या. ईळदा र. नं.1425'
      ).trim();
      const savedFormACenterShortName = (
        settings.paddySettings?.formACenterShortName || settings.paddySettings?.defaultCenterName || 'ईळदा'
      ).trim();

      const startEditFormAHeader = () => {
        setFormAOrgHeader(savedFormAOrgHeader);
        setFormACenterFullName(savedFormACenterFullName);
        setFormACenterShortName(savedFormACenterShortName);
        setIsEditingFormAHeader(true);
      };

      const cancelEditFormAHeader = () => {
        setFormAOrgHeader(savedFormAOrgHeader);
        setFormACenterFullName(savedFormACenterFullName);
        setFormACenterShortName(savedFormACenterShortName);
        setIsEditingFormAHeader(false);
      };

      const saveFormAHeader = () => {
        const nextOrg = formAOrgHeader.trim() || DEFAULT_FORM_A_ORG_HEADER;
        const nextFull = formACenterFullName.trim() || 'आदि. वि. का. सह. संस्था मर्या. ईळदा र. नं.1425';
        const nextShort = formACenterShortName.trim() || settings.paddySettings?.defaultCenterName || 'ईळदा';
        updateSettings({
          paddySettings: {
            ...settings.paddySettings,
            godownCapacity: settings.paddySettings?.godownCapacity ?? 10000,
            shedCapacity: settings.paddySettings?.shedCapacity ?? 5000,
            formAOrgHeader: nextOrg,
            formACenterFullName: nextFull,
            formACenterShortName: nextShort,
          }
        });
        setFormAOrgHeader(nextOrg);
        setFormACenterFullName(nextFull);
        setFormACenterShortName(nextShort);
        setIsEditingFormAHeader(false);
        showToast('लेटरहेड व खरेदी केंद्राचे नाव जतन झाले!', 'success', 'जतन झाले');
      };

      const exportFormAWorkbook = async () => {
        const wb = buildFormAWorkbook(formAData, {
          orgHeader: savedFormAOrgHeader,
          centerFullName: savedFormACenterFullName,
          centerShortName: savedFormACenterShortName,
          seasonDisplayLabel,
          schemeYearLabel,
          startDate: formAStartDate,
          endDate: formAEndDate,
          bagWeightQtl,
          mspRate: effectiveMsp,
        });
        const suffix = paddyReportSeasonFilter === 'All'
          ? 'All'
          : paddyReportSeasonFilter.replace(/[^a-zA-Z0-9_-]/g, '_');
        await saveWorkbookBlob(
          wb,
          `Form_A_Ghat_Darshak_${suffix}_${format(new Date(), 'dd-MM-yyyy')}.xlsx`
        );
      };

      const hasPurchaseOnlyCategory = formAData.categoryRows.some(r => r.source === 'purchases_only');

      return (
        <div className="space-y-5 animate-fade-in">
          {/* Header & Export */}
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-4 md:p-5 bg-emerald-700 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg md:text-xl font-bold">"अ" नमुना (Form A) — महामंडळ घट दर्शक व खरेदी तक्ता</h2>
                <p className="text-xs text-emerald-100 mt-1">
                  एकाच Excel फाईलमध्ये तिन्ही अधिकृत शीट्स: D.O. निहाय घट दर्शक, पास निहाय (TP) जावक आणि आदि / गैर-आदि खरेदी दर्शक (लाइव्ह SUM फॉर्म्युलांसह)
                </p>
              </div>
              <button
                type="button"
                onClick={exportFormAWorkbook}
                className="shrink-0 flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-emerald-50 text-emerald-800 rounded-xl font-bold text-xs md:text-sm shadow transition"
              >
                <FileSpreadsheet size={16} /> तिन्ही शीट्स Excel Export (.xlsx)
              </button>
            </div>

            {/* Editable Controls */}
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-900/50 border-b dark:border-slate-700">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">हंगाम निवडा (Season)</label>
                <select
                  value={paddyReportSeasonFilter}
                  onChange={e => handleSeasonChangeForFormA(e.target.value)}
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs"
                >
                  <option value="All">सर्व हंगाम (All)</option>
                  {paddySeasons.map(s => (
                    <option key={s.id} value={s.code}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">दिनांक पासून</label>
                <div className="relative flex items-center">
                  <input
                    type="date"
                    value={formAStartDate}
                    onChange={e => setFormAStartDate(e.target.value)}
                    className="date-input-with-custom-icon w-full p-2 pr-9 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs [color-scheme:light] dark:[color-scheme:dark]"
                  />
                  <button
                    type="button"
                    onClick={e => {
                      const el = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                      if (el?.showPicker) el.showPicker();
                      else el?.focus();
                    }}
                    className="absolute right-1.5 p-1 rounded bg-emerald-50 hover:bg-emerald-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-emerald-700 dark:text-emerald-300"
                    title="कॅलेंडरमधून दिनांक निवडा"
                    aria-label="सुरुवातीची तारीख कॅलेंडर उघडा"
                  >
                    <Calendar size={14} />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">दिनांक पर्यंत</label>
                <div className="relative flex items-center">
                  <input
                    type="date"
                    value={formAEndDate}
                    onChange={e => setFormAEndDate(e.target.value)}
                    className="date-input-with-custom-icon w-full p-2 pr-9 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs [color-scheme:light] dark:[color-scheme:dark]"
                  />
                  <button
                    type="button"
                    onClick={e => {
                      const el = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                      if (el?.showPicker) el.showPicker();
                      else el?.focus();
                    }}
                    className="absolute right-1.5 p-1 rounded bg-emerald-50 hover:bg-emerald-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-emerald-700 dark:text-emerald-300"
                    title="कॅलेंडरमधून दिनांक निवडा"
                    aria-label="शेवटची तारीख कॅलेंडर उघडा"
                  >
                    <Calendar size={14} />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">MSP दर (₹ / क्विंटल)</label>
                <input
                  type="number"
                  min="0"
                  value={formAMspRate}
                  onChange={e => setFormAMspRate(e.target.value)}
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800/80 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Lock size={13} className={isEditingFormAHeader ? 'text-amber-500' : 'text-slate-400'} />
                    <span>लेटरहेड व खरेदी केंद्र माहिती (Excel शीट्ससाठी)</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isEditingFormAHeader
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}>
                      {isEditingFormAHeader ? 'Edit Mode सुरू' : 'सुरक्षित (Locked)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {isEditingFormAHeader ? (
                      <>
                        <button
                          type="button"
                          onClick={cancelEditFormAHeader}
                          className="px-3 py-1 rounded-lg border dark:border-slate-600 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 hover:bg-slate-200 dark:hover:bg-slate-600 transition"
                        >
                          <X size={13} /> रद्द (Cancel)
                        </button>
                        <button
                          type="button"
                          onClick={saveFormAHeader}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition"
                        >
                          <Save size={13} /> Save (जतन करा)
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={startEditFormAHeader}
                        className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition"
                      >
                        <Edit size={13} /> Edit
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">लेटरहेड / उप प्रादेशिक कार्यालय ओळ</label>
                    {isEditingFormAHeader ? (
                      <input
                        type="text"
                        value={formAOrgHeader}
                        onChange={e => setFormAOrgHeader(e.target.value)}
                        className="w-full p-2 border-2 border-emerald-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold outline-none"
                      />
                    ) : (
                      <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                        {savedFormAOrgHeader}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">खरेदी केंद्राचे पूर्ण नाव (शीट १ व २)</label>
                    {isEditingFormAHeader ? (
                      <input
                        type="text"
                        value={formACenterFullName}
                        onChange={e => setFormACenterFullName(e.target.value)}
                        className="w-full p-2 border-2 border-emerald-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold outline-none"
                      />
                    ) : (
                      <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                        {savedFormACenterFullName}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">केंद्राचे लहान नाव (शीट ३)</label>
                    {isEditingFormAHeader ? (
                      <input
                        type="text"
                        value={formACenterShortName}
                        onChange={e => setFormACenterShortName(e.target.value)}
                        className="w-full p-2 border-2 border-emerald-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold outline-none"
                      />
                    ) : (
                      <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                        {savedFormACenterShortName}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Summary KPI Strip */}
            <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-3 bg-white dark:bg-slate-800">
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">एकूण खरेदी</div>
                <div className="text-base font-black text-emerald-900 dark:text-emerald-100">{formAData.totalPurchaseWeight.toFixed(2)} Qtl</div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">{formAData.totalPurchaseBags.toLocaleString()} पोते</div>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
                <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300">एकूण भरडाईस जावक</div>
                <div className="text-base font-black text-blue-900 dark:text-blue-100">{formAData.totalDispatchWeight.toFixed(2)} Qtl</div>
                <div className="text-[11px] text-blue-700 dark:text-blue-300">{formAData.totalDispatchBags.toLocaleString()} पोते</div>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800">
                <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">D.O. / मिल संख्या</div>
                <div className="text-base font-black text-indigo-900 dark:text-indigo-100">{formAData.doGroups.length}</div>
                <div className="text-[11px] text-indigo-700 dark:text-indigo-300">पास (TP): {formAData.doGroups.reduce((s, g) => s + g.passRows.length, 0)}</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">कालावधी</div>
                <div className="text-sm font-black text-amber-900 dark:text-amber-100">{fmtDotDate(formAStartDate) || '-'} ते {fmtDotDate(formAEndDate) || '-'}</div>
                <div className="text-[11px] text-amber-700 dark:text-amber-300">{seasonDisplayLabel}</div>
              </div>
            </div>
          </div>

          {/* Preview Sheet Selector */}
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-3 bg-slate-100 dark:bg-slate-900 border-b dark:border-slate-700 flex flex-wrap gap-2">
              {[
                { id: 'do' as const, label: 'शीट १: D.O. निहाय घट दर्शक' },
                { id: 'tp' as const, label: 'शीट २: पास निहाय (TP) जावक' },
                { id: 'category' as const, label: 'शीट ३: आदि / गैर-आदि खरेदी दर्शक' },
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFormAPreviewSheet(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    formAPreviewSheet === tab.id
                      ? 'bg-emerald-600 text-white shadow'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto p-3">
              {formAPreviewSheet === 'do' && (
                <table className="w-full text-xs border-collapse border dark:border-slate-700 text-center min-w-[780px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="p-2 border dark:border-slate-700">अ. क्र.</th>
                      <th className="p-2 border dark:border-slate-700 text-left">मिल / खरेदी तपशील</th>
                      <th className="p-2 border dark:border-slate-700">D.O. क्र.</th>
                      <th className="p-2 border dark:border-slate-700">D.O. दिनांक</th>
                      <th className="p-2 border dark:border-slate-700 text-right">वजन (क्विं.)</th>
                      <th className="p-2 border dark:border-slate-700 text-right">पोते</th>
                      <th className="p-2 border dark:border-slate-700 text-right">एकूण जावक (क्विं. / पोते)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                    <tr className="bg-emerald-50/70 dark:bg-emerald-900/20 font-bold">
                      <td className="p-2 border dark:border-slate-700">-</td>
                      <td className="p-2 border dark:border-slate-700 text-left">धान साधा. (एकूण खरेदी)</td>
                      <td className="p-2 border dark:border-slate-700">-</td>
                      <td className="p-2 border dark:border-slate-700">-</td>
                      <td className="p-2 border dark:border-slate-700 text-right">{formAData.totalPurchaseWeight.toFixed(2)}</td>
                      <td className="p-2 border dark:border-slate-700 text-right">{formAData.totalPurchaseBags}</td>
                      <td className="p-2 border dark:border-slate-700 text-right">-</td>
                    </tr>
                    {formAData.doGroups.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-slate-500 font-semibold">
                          या हंगाम / कालावधीसाठी कोणतीही डिस्पॅच नोंद उपलब्ध नाही.
                        </td>
                      </tr>
                    ) : formAData.doGroups.map(g => (
                      <tr key={`${g.doNumber}-${g.millName}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                        <td className="p-2 border dark:border-slate-700 font-bold">{g.srNo}</td>
                        <td className="p-2 border dark:border-slate-700 text-left font-semibold">{g.millName}</td>
                        <td className="p-2 border dark:border-slate-700 font-mono">{g.doNumber}</td>
                        <td className="p-2 border dark:border-slate-700">{g.doDate || '-'}</td>
                        <td className="p-2 border dark:border-slate-700 text-right">{g.weight.toFixed(2)}</td>
                        <td className="p-2 border dark:border-slate-700 text-right">{g.bags}</td>
                        <td className="p-2 border dark:border-slate-700 text-right font-bold text-blue-700 dark:text-blue-300">{g.weight.toFixed(2)} / {g.bags}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 dark:bg-slate-900 font-black text-slate-900 dark:text-white">
                      <td colSpan={4} className="p-2.5 border dark:border-slate-700 text-right">एकूण बेरीज -</td>
                      <td className="p-2.5 border dark:border-slate-700 text-right">{formAData.totalDispatchWeight.toFixed(2)}</td>
                      <td className="p-2.5 border dark:border-slate-700 text-right">{formAData.totalDispatchBags}</td>
                      <td className="p-2.5 border dark:border-slate-700 text-right">{formAData.totalDispatchWeight.toFixed(2)} / {formAData.totalDispatchBags}</td>
                    </tr>
                  </tbody>
                </table>
              )}

              {formAPreviewSheet === 'tp' && (
                <table className="w-full text-xs border-collapse border dark:border-slate-700 text-center min-w-[760px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="p-2 border dark:border-slate-700">अ. क्र.</th>
                      <th className="p-2 border dark:border-slate-700 text-left">मिलचे नाव</th>
                      <th className="p-2 border dark:border-slate-700">D.O. क्र.</th>
                      <th className="p-2 border dark:border-slate-700">पास नं. (TP)</th>
                      <th className="p-2 border dark:border-slate-700">दिनांक</th>
                      <th className="p-2 border dark:border-slate-700 text-right">वजन (क्विं.)</th>
                      <th className="p-2 border dark:border-slate-700 text-right">पोते</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                    {formAData.doGroups.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-slate-500 font-semibold">
                          या हंगाम / कालावधीसाठी कोणतीही पास (TP) नोंद उपलब्ध नाही.
                        </td>
                      </tr>
                    ) : formAData.doGroups.map(g => (
                      <React.Fragment key={`tp-${g.doNumber}-${g.millName}`}>
                        {g.passRows.map((pr, idx) => (
                          <tr key={`${g.doNumber}-${pr.tpNumber}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                            {idx === 0 && (
                              <>
                                <td rowSpan={g.passRows.length} className="p-2 border dark:border-slate-700 font-bold align-middle">{g.srNo}</td>
                                <td rowSpan={g.passRows.length} className="p-2 border dark:border-slate-700 text-left font-bold align-middle">{g.millName}</td>
                                <td rowSpan={g.passRows.length} className="p-2 border dark:border-slate-700 font-mono align-middle">{g.doNumber}</td>
                              </>
                            )}
                            <td className="p-2 border dark:border-slate-700 font-mono">{pr.tpNumber}</td>
                            <td className="p-2 border dark:border-slate-700">{pr.date || '-'}</td>
                            <td className="p-2 border dark:border-slate-700 text-right">{pr.weight.toFixed(2)}</td>
                            <td className="p-2 border dark:border-slate-700 text-right">{pr.bags}</td>
                          </tr>
                        ))}
                        <tr className="bg-blue-50/60 dark:bg-blue-900/20 font-bold text-blue-900 dark:text-blue-200">
                          <td colSpan={5} className="p-2 border dark:border-slate-700 text-right">{g.millName} उप-बेरीज</td>
                          <td className="p-2 border dark:border-slate-700 text-right">{g.weight.toFixed(2)}</td>
                          <td className="p-2 border dark:border-slate-700 text-right">{g.bags}</td>
                        </tr>
                      </React.Fragment>
                    ))}
                    <tr className="bg-slate-100 dark:bg-slate-900 font-black text-slate-900 dark:text-white">
                      <td colSpan={5} className="p-2.5 border dark:border-slate-700 text-right">एकूण बेरीज</td>
                      <td className="p-2.5 border dark:border-slate-700 text-right">{formAData.totalDispatchWeight.toFixed(2)}</td>
                      <td className="p-2.5 border dark:border-slate-700 text-right">{formAData.totalDispatchBags}</td>
                    </tr>
                  </tbody>
                </table>
              )}

              {formAPreviewSheet === 'category' && (
                <div className="space-y-3">
                  {hasPurchaseOnlyCategory && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                      * ज्या हंगामात <b>टोकन ट्रॅकर</b> मधील नोंदी नाहीत त्यासाठी आदिवासी / गैर-आदिवासी स्वतंत्र वजन व रक्कम रकाने रिकामे ठेवले आहेत (Excel मध्ये भरता येतील); एकूण वजन व MSP दरानुसार (₹{effectiveMsp}/Qtl) एकूण किंमत आपोआप दाखवली आहे.
                    </div>
                  )}
                  <table className="w-full text-xs border-collapse border dark:border-slate-700 text-center min-w-[900px]">
                    <thead className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200">
                      <tr>
                        <th rowSpan={2} className="p-2 border dark:border-slate-700">अ. क्र.</th>
                        <th rowSpan={2} className="p-2 border dark:border-slate-700">हंगाम</th>
                        <th rowSpan={2} className="p-2 border dark:border-slate-700">स्रोत</th>
                        <th colSpan={3} className="p-2 border dark:border-slate-700">आदिवासी कास्तकार</th>
                        <th colSpan={3} className="p-2 border dark:border-slate-700">बिगर आदिवासी कास्तकार</th>
                        <th colSpan={3} className="p-2 border dark:border-slate-700">एकूण खरेदी</th>
                      </tr>
                      <tr>
                        <th className="p-1.5 border dark:border-slate-700">संख्या</th>
                        <th className="p-1.5 border dark:border-slate-700">वजन (क्विं.)</th>
                        <th className="p-1.5 border dark:border-slate-700">किंमत (₹)</th>
                        <th className="p-1.5 border dark:border-slate-700">संख्या</th>
                        <th className="p-1.5 border dark:border-slate-700">वजन (क्विं.)</th>
                        <th className="p-1.5 border dark:border-slate-700">किंमत (₹)</th>
                        <th className="p-1.5 border dark:border-slate-700">संख्या</th>
                        <th className="p-1.5 border dark:border-slate-700">वजन (क्विं.)</th>
                        <th className="p-1.5 border dark:border-slate-700">किंमत (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                      {formAData.categoryRows.map(r => (
                        <tr key={r.seasonCode} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.srNo}</td>
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.seasonLabel}</td>
                          <td className="p-2 border dark:border-slate-700">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.source === 'tokens'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                            }`}>
                              {r.source === 'tokens' ? 'टोकन ट्रॅकर' : 'Paddy Purchase'}
                            </span>
                          </td>
                          <td className="p-2 border dark:border-slate-700">{r.tribalFarmers}</td>
                          <td className="p-2 border dark:border-slate-700">{r.tribalWeight !== null ? r.tribalWeight.toFixed(2) : '-'}</td>
                          <td className="p-2 border dark:border-slate-700">{r.tribalAmount !== null ? r.tribalAmount.toLocaleString('en-IN') : '-'}</td>
                          <td className="p-2 border dark:border-slate-700">{r.nonTribalFarmers}</td>
                          <td className="p-2 border dark:border-slate-700">{r.nonTribalWeight !== null ? r.nonTribalWeight.toFixed(2) : '-'}</td>
                          <td className="p-2 border dark:border-slate-700">{r.nonTribalAmount !== null ? r.nonTribalAmount.toLocaleString('en-IN') : '-'}</td>
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.totalFarmers}</td>
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.totalWeight.toFixed(2)}</td>
                          <td className="p-2 border dark:border-slate-700 font-bold text-emerald-700 dark:text-emerald-300">₹{r.totalAmount.toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Form F Report') {
      const selectedSeasonObj = paddyReportSeasonFilter === 'All'
        ? undefined
        : paddySeasons.find(s => s.code === paddyReportSeasonFilter);
      const bagWeightQtl = settings.paddySettings?.bagWeightQtl || 0.40;
      const startYearMatch = /^(\d{4})/.exec(formAStartDate || '');
      const endYearMatch = /^(\d{4})/.exec(formAEndDate || '');
      const schemeYearLabel = startYearMatch && endYearMatch
        ? `${startYearMatch[1]}-${endYearMatch[1].slice(-2)}`
        : '2026-27';
      const seasonDisplayLabel = selectedSeasonObj
        ? selectedSeasonObj.name
        : `सर्व हंगाम (${schemeYearLabel})`;

      const savedFormOrgHeader = (settings.paddySettings?.formAOrgHeader || DEFAULT_FORM_A_ORG_HEADER).trim();
      const savedFormCenterFullName = (
        settings.paddySettings?.formACenterFullName || 'आदि. वि. का. सह. संस्था मर्या. ईळदा र. नं.1425'
      ).trim();
      const savedFormCenterShortName = (
        settings.paddySettings?.formACenterShortName || settings.paddySettings?.defaultCenterName || 'ईळदा'
      ).trim();

      const startEditFormHeader = () => {
        setFormAOrgHeader(savedFormOrgHeader);
        setFormACenterFullName(savedFormCenterFullName);
        setFormACenterShortName(savedFormCenterShortName);
        setIsEditingFormAHeader(true);
      };

      const cancelEditFormHeader = () => {
        setFormAOrgHeader(savedFormOrgHeader);
        setFormACenterFullName(savedFormCenterFullName);
        setFormACenterShortName(savedFormCenterShortName);
        setIsEditingFormAHeader(false);
      };

      const saveFormHeader = () => {
        const nextOrg = formAOrgHeader.trim() || DEFAULT_FORM_A_ORG_HEADER;
        const nextFull = formACenterFullName.trim() || 'आदि. वि. का. सह. संस्था मर्या. ईळदा र. नं.1425';
        const nextShort = formACenterShortName.trim() || settings.paddySettings?.defaultCenterName || 'ईळदा';
        updateSettings({
          paddySettings: {
            ...settings.paddySettings,
            godownCapacity: settings.paddySettings?.godownCapacity ?? 10000,
            shedCapacity: settings.paddySettings?.shedCapacity ?? 5000,
            formAOrgHeader: nextOrg,
            formACenterFullName: nextFull,
            formACenterShortName: nextShort,
          }
        });
        setFormAOrgHeader(nextOrg);
        setFormACenterFullName(nextFull);
        setFormACenterShortName(nextShort);
        setIsEditingFormAHeader(false);
        showToast('लेटरहेड व खरेदी केंद्राचे नाव जतन झाले!', 'success', 'जतन झाले');
      };

      const formFDispatchData = buildFormAData({
        selectedSeason: paddyReportSeasonFilter,
        seasons: paddySeasons,
        purchases: paddyPurchases,
        dispatches,
        dos: paddyDOs,
        tokens: paddyTokens,
        farmerProfiles: paddyFarmerProfiles,
        startDate: formAStartDate || undefined,
        endDate: formAEndDate || undefined,
      });

      const formFSeasonRows = buildFormFSeasonSummaryRows({
        selectedSeason: paddyReportSeasonFilter,
        seasons: paddySeasons,
        purchases: paddyPurchases,
        dispatches,
        adjustments: inventoryAdjustments,
        startDate: formAStartDate,
        endDate: formAEndDate,
      });

      const totOpenBags = formFSeasonRows.reduce((s, r) => s + r.openingBags, 0);
      const totOpenWt = Number(formFSeasonRows.reduce((s, r) => s + r.openingWeight, 0).toFixed(2));
      const totDispBags = formFSeasonRows.reduce((s, r) => s + r.dispatchBags, 0);
      const totDispWt = Number(formFSeasonRows.reduce((s, r) => s + r.dispatchWeight, 0).toFixed(2));
      const totBookBags = formFSeasonRows.reduce((s, r) => s + r.bookBalanceBags, 0);
      const totBookWt = Number(formFSeasonRows.reduce((s, r) => s + r.bookBalanceWeight, 0).toFixed(2));
      const hasSeasonPurchaseFallback = formFSeasonRows.some(r => r.stockSource === 'season_purchases');

      const handleSeasonChangeForFormF = (nextSeason: string) => {
        setPaddyReportSeasonFilter(nextSeason);
        const sObj = paddySeasons.find(s => s.code === nextSeason);
        if (sObj) {
          if (sObj.startDate) setFormAStartDate(sObj.startDate);
          if (sObj.endDate) setFormAEndDate(sObj.endDate);
        }
      };

      const exportFormFWorkbook = async () => {
        const wb = buildFormFWorkbook(formFDispatchData, formFSeasonRows, {
          orgHeader: savedFormOrgHeader,
          centerFullName: savedFormCenterFullName,
          centerShortName: savedFormCenterShortName,
          seasonDisplayLabel,
          schemeYearLabel,
          startDate: formAStartDate,
          endDate: formAEndDate,
          bagWeightQtl,
        });
        const suffix = paddyReportSeasonFilter === 'All'
          ? 'All'
          : paddyReportSeasonFilter.replace(/[^a-zA-Z0-9_-]/g, '_');
        await saveWorkbookBlob(
          wb,
          `Form_F_Report_${suffix}_${format(new Date(), 'dd-MM-yyyy')}.xlsx`
        );
      };

      return (
        <div className="space-y-5 animate-fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-4 md:p-5 bg-indigo-700 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg md:text-xl font-bold">"फ" नमुना (Form F) — गोदाम जावक व घट/तूट अहवाल</h2>
                <p className="text-xs text-indigo-100 mt-1">
                  एकाच Excel फाईलमध्ये तिन्ही अधिकृत शीट्स: TP निहाय (फ नमुना), गोदाम जावक व घट (फ नमुना), आणि DO निहाय गोषवारा (लाइव्ह SUM फॉर्म्युलांसह)
                </p>
              </div>
              <button
                type="button"
                onClick={exportFormFWorkbook}
                className="shrink-0 flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-indigo-50 text-indigo-800 rounded-xl font-bold text-xs md:text-sm shadow transition"
              >
                <FileSpreadsheet size={16} /> तिन्ही शीट्स Excel Export (.xlsx)
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-900/50 border-b dark:border-slate-700">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">हंगाम निवडा (Season)</label>
                <select
                  value={paddyReportSeasonFilter}
                  onChange={e => handleSeasonChangeForFormF(e.target.value)}
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs"
                >
                  <option value="All">सर्व हंगाम (All)</option>
                  {paddySeasons.map(s => (
                    <option key={s.id} value={s.code}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">दिनांक पासून</label>
                <div className="relative flex items-center">
                  <input
                    type="date"
                    value={formAStartDate}
                    onChange={e => setFormAStartDate(e.target.value)}
                    className="date-input-with-custom-icon w-full p-2 pr-9 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs [color-scheme:light] dark:[color-scheme:dark]"
                  />
                  <button
                    type="button"
                    onClick={e => {
                      const el = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                      if (el?.showPicker) el.showPicker();
                      else el?.focus();
                    }}
                    className="absolute right-1.5 p-1 rounded bg-indigo-50 hover:bg-indigo-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-indigo-700 dark:text-indigo-300"
                    title="कॅलेंडरमधून दिनांक निवडा"
                    aria-label="सुरुवातीची तारीख कॅलेंडर उघडा"
                  >
                    <Calendar size={14} />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">दिनांक पर्यंत</label>
                <div className="relative flex items-center">
                  <input
                    type="date"
                    value={formAEndDate}
                    onChange={e => setFormAEndDate(e.target.value)}
                    className="date-input-with-custom-icon w-full p-2 pr-9 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs [color-scheme:light] dark:[color-scheme:dark]"
                  />
                  <button
                    type="button"
                    onClick={e => {
                      const el = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                      if (el?.showPicker) el.showPicker();
                      else el?.focus();
                    }}
                    className="absolute right-1.5 p-1 rounded bg-indigo-50 hover:bg-indigo-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-indigo-700 dark:text-indigo-300"
                    title="कॅलेंडरमधून दिनांक निवडा"
                    aria-label="शेवटची तारीख कॅलेंडर उघडा"
                  >
                    <Calendar size={14} />
                  </button>
                </div>
              </div>

              {/* Shared Locked Letterhead & Center Card */}
              <div className="sm:col-span-3 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800/80 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Lock size={13} className={isEditingFormAHeader ? 'text-amber-500' : 'text-slate-400'} />
                    <span>लेटरहेड व खरेदी केंद्र माहिती (Form A व Form F साठी सामाईक)</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isEditingFormAHeader
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}>
                      {isEditingFormAHeader ? 'Edit Mode सुरू' : 'सुरक्षित (Locked)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {isEditingFormAHeader ? (
                      <>
                        <button
                          type="button"
                          onClick={cancelEditFormHeader}
                          className="px-3 py-1 rounded-lg border dark:border-slate-600 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 hover:bg-slate-200 dark:hover:bg-slate-600 transition"
                        >
                          <X size={13} /> रद्द (Cancel)
                        </button>
                        <button
                          type="button"
                          onClick={saveFormHeader}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition"
                        >
                          <Save size={13} /> Save (जतन करा)
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={startEditFormHeader}
                        className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition"
                      >
                        <Edit size={13} /> Edit
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">लेटरहेड / उप प्रादेशिक कार्यालय ओळ</label>
                    {isEditingFormAHeader ? (
                      <input
                        type="text"
                        value={formAOrgHeader}
                        onChange={e => setFormAOrgHeader(e.target.value)}
                        className="w-full p-2 border-2 border-indigo-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold outline-none"
                      />
                    ) : (
                      <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                        {savedFormOrgHeader}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">खरेदी केंद्राचे पूर्ण नाव</label>
                    {isEditingFormAHeader ? (
                      <input
                        type="text"
                        value={formACenterFullName}
                        onChange={e => setFormACenterFullName(e.target.value)}
                        className="w-full p-2 border-2 border-indigo-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold outline-none"
                      />
                    ) : (
                      <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                        {savedFormCenterFullName}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">केंद्राचे लहान नाव</label>
                    {isEditingFormAHeader ? (
                      <input
                        type="text"
                        value={formACenterShortName}
                        onChange={e => setFormACenterShortName(e.target.value)}
                        className="w-full p-2 border-2 border-indigo-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold outline-none"
                      />
                    ) : (
                      <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                        {savedFormCenterShortName}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* KPI Strip */}
            <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-3 bg-white dark:bg-slate-800">
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">आरंभी / उपलब्ध साठा</div>
                <div className="text-base font-black text-emerald-900 dark:text-emerald-100">{totOpenWt.toFixed(2)} Qtl</div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">{totOpenBags.toLocaleString()} पोते</div>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
                <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300">एकूण भरडाईस जावक</div>
                <div className="text-base font-black text-blue-900 dark:text-blue-100">{totDispWt.toFixed(2)} Qtl</div>
                <div className="text-[11px] text-blue-700 dark:text-blue-300">{totDispBags.toLocaleString()} पोते</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">साठापुस्तक शिल्लक</div>
                <div className="text-base font-black text-amber-900 dark:text-amber-100">{totBookWt.toFixed(2)} Qtl</div>
                <div className="text-[11px] text-amber-700 dark:text-amber-300">{totBookBags.toLocaleString()} पोते</div>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800">
                <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">D.O. / पास (TP)</div>
                <div className="text-base font-black text-indigo-900 dark:text-indigo-100">{formFDispatchData.doGroups.length}</div>
                <div className="text-[11px] text-indigo-700 dark:text-indigo-300">पास (TP): {formFDispatchData.doGroups.reduce((s, g) => s + g.passRows.length, 0)}</div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-3 bg-slate-100 dark:bg-slate-900 border-b dark:border-slate-700 flex flex-wrap gap-2">
              {[
                { id: 'tp' as const, label: 'शीट १: TP निहाय (फ नमुना)' },
                { id: 'summary' as const, label: 'शीट २: गोदाम जावक व घट' },
                { id: 'do' as const, label: 'शीट ३: DO निहाय गोषवारा' },
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFormFPreviewSheet(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    formFPreviewSheet === tab.id
                      ? 'bg-indigo-600 text-white shadow'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto p-3">
              {formFPreviewSheet === 'tp' && (
                <table className="w-full text-xs border-collapse border dark:border-slate-700 text-center min-w-[780px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="p-2 border dark:border-slate-700">अ. क्र.</th>
                      <th className="p-2 border dark:border-slate-700">दिनांक</th>
                      <th className="p-2 border dark:border-slate-700">पास क्र. (TP)</th>
                      <th className="p-2 border dark:border-slate-700">D.O. क्र.</th>
                      <th className="p-2 border dark:border-slate-700 text-left">पार्टीचे नाव (मिल)</th>
                      <th className="p-2 border dark:border-slate-700 text-right">भरडाईस वजन (क्विं.)</th>
                      <th className="p-2 border dark:border-slate-700 text-right">पोते</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                    {formFDispatchData.doGroups.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-slate-500 font-semibold">
                          या हंगाम / कालावधीसाठी कोणतीही पास (TP) नोंद उपलब्ध नाही.
                        </td>
                      </tr>
                    ) : formFDispatchData.doGroups.map(g => (
                      <React.Fragment key={`ftp-${g.doNumber}-${g.millName}`}>
                        {g.passRows.map((pr, idx) => (
                          <tr key={`${g.doNumber}-${pr.tpNumber}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                            {idx === 0 && <td rowSpan={g.passRows.length} className="p-2 border dark:border-slate-700 font-bold">{g.srNo}</td>}
                            <td className="p-2 border dark:border-slate-700">{pr.date || '-'}</td>
                            <td className="p-2 border dark:border-slate-700 font-mono">{pr.tpNumber}</td>
                            {idx === 0 && <td rowSpan={g.passRows.length} className="p-2 border dark:border-slate-700 font-mono font-bold">{g.doNumber}</td>}
                            {idx === 0 && <td rowSpan={g.passRows.length} className="p-2 border dark:border-slate-700 text-left font-bold">{g.millName}</td>}
                            <td className="p-2 border dark:border-slate-700 text-right">{pr.weight.toFixed(2)}</td>
                            <td className="p-2 border dark:border-slate-700 text-right">{pr.bags}</td>
                          </tr>
                        ))}
                        <tr className="bg-indigo-50/60 dark:bg-indigo-900/20 font-bold text-indigo-900 dark:text-indigo-200">
                          <td colSpan={5} className="p-2 border dark:border-slate-700 text-right">{g.millName} एकूण</td>
                          <td className="p-2 border dark:border-slate-700 text-right">{g.weight.toFixed(2)}</td>
                          <td className="p-2 border dark:border-slate-700 text-right">{g.bags}</td>
                        </tr>
                      </React.Fragment>
                    ))}
                    <tr className="bg-slate-100 dark:bg-slate-900 font-black text-slate-900 dark:text-white">
                      <td colSpan={5} className="p-2.5 border dark:border-slate-700 text-right">एकूण बेरीज</td>
                      <td className="p-2.5 border dark:border-slate-700 text-right">{formFDispatchData.totalDispatchWeight.toFixed(2)}</td>
                      <td className="p-2.5 border dark:border-slate-700 text-right">{formFDispatchData.totalDispatchBags}</td>
                    </tr>
                  </tbody>
                </table>
              )}

              {formFPreviewSheet === 'summary' && (
                <div className="space-y-3">
                  {hasSeasonPurchaseFallback && (
                    <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-200">
                      * टीप: निवडलेल्या सुरुवातीच्या तारखेपूर्वी ({fmtDotDate(formAStartDate)}) आरंभी साठा नसल्यामुळे चालू हंगामाची एकूण खरेदी आवक <b>आरंभी / उपलब्ध साठा</b> म्हणून दाखवली आहे. प्रत्यक्ष शिल्लक <b>हंगामनिहाय साठा व घट</b> टॅबमध्ये भरल्यास घट-तूट व टक्केवारी आपोआप मोजली जाईल.
                    </div>
                  )}
                  <table className="w-full text-xs border-collapse border dark:border-slate-700 text-center min-w-[860px]">
                    <thead className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200">
                      <tr>
                        <th rowSpan={2} className="p-2 border dark:border-slate-700">अ. क्र.</th>
                        <th rowSpan={2} className="p-2 border dark:border-slate-700">हंगाम</th>
                        <th colSpan={2} className="p-2 border dark:border-slate-700">आरंभी / उपलब्ध साठा</th>
                        <th colSpan={2} className="p-2 border dark:border-slate-700">भरडाईस जावक</th>
                        <th colSpan={2} className="p-2 border dark:border-slate-700">साठापुस्तक शिल्लक</th>
                        <th colSpan={2} className="p-2 border dark:border-slate-700">प्रत्यक्ष शिल्लक</th>
                        <th colSpan={2} className="p-2 border dark:border-slate-700">घट-तूट</th>
                        <th rowSpan={2} className="p-2 border dark:border-slate-700">टक्के %</th>
                      </tr>
                      <tr>
                        <th className="p-1.5 border dark:border-slate-700">पोते</th>
                        <th className="p-1.5 border dark:border-slate-700">वजन</th>
                        <th className="p-1.5 border dark:border-slate-700">पोते</th>
                        <th className="p-1.5 border dark:border-slate-700">वजन</th>
                        <th className="p-1.5 border dark:border-slate-700">पोते</th>
                        <th className="p-1.5 border dark:border-slate-700">वजन</th>
                        <th className="p-1.5 border dark:border-slate-700">पोते</th>
                        <th className="p-1.5 border dark:border-slate-700">वजन</th>
                        <th className="p-1.5 border dark:border-slate-700">पोते</th>
                        <th className="p-1.5 border dark:border-slate-700">वजन</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                      {formFSeasonRows.map(r => (
                        <tr key={r.seasonCode} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.srNo}</td>
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.seasonLabel}</td>
                          <td className="p-2 border dark:border-slate-700">{r.openingBags.toLocaleString()}</td>
                          <td className="p-2 border dark:border-slate-700">{r.openingWeight.toFixed(2)}</td>
                          <td className="p-2 border dark:border-slate-700">{r.dispatchBags.toLocaleString()}</td>
                          <td className="p-2 border dark:border-slate-700">{r.dispatchWeight.toFixed(2)}</td>
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.bookBalanceBags.toLocaleString()}</td>
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.bookBalanceWeight.toFixed(2)}</td>
                          <td className="p-2 border dark:border-slate-700">{r.actualBalanceBags !== null ? r.actualBalanceBags.toLocaleString() : '-'}</td>
                          <td className="p-2 border dark:border-slate-700">{r.actualBalanceWeight !== null ? r.actualBalanceWeight.toFixed(2) : '-'}</td>
                          <td className="p-2 border dark:border-slate-700">{r.lossBags !== null ? r.lossBags.toLocaleString() : '-'}</td>
                          <td className="p-2 border dark:border-slate-700">{r.lossWeight !== null ? r.lossWeight.toFixed(2) : '-'}</td>
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.lossPercent !== null ? `${(r.lossPercent * 100).toFixed(2)}%` : '-'}</td>
                        </tr>
                      ))}
                      <tr className="bg-slate-100 dark:bg-slate-900 font-black text-slate-900 dark:text-white">
                        <td colSpan={2} className="p-2 border dark:border-slate-700">एकूण -</td>
                        <td className="p-2 border dark:border-slate-700">{totOpenBags.toLocaleString()}</td>
                        <td className="p-2 border dark:border-slate-700">{totOpenWt.toFixed(2)}</td>
                        <td className="p-2 border dark:border-slate-700">{totDispBags.toLocaleString()}</td>
                        <td className="p-2 border dark:border-slate-700">{totDispWt.toFixed(2)}</td>
                        <td className="p-2 border dark:border-slate-700">{totBookBags.toLocaleString()}</td>
                        <td className="p-2 border dark:border-slate-700">{totBookWt.toFixed(2)}</td>
                        <td colSpan={5} className="p-2 border dark:border-slate-700 text-slate-400">-</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {formFPreviewSheet === 'do' && (
                <table className="w-full text-xs border-collapse border dark:border-slate-700 text-center min-w-[780px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="p-2 border dark:border-slate-700">अ. क्र.</th>
                      <th className="p-2 border dark:border-slate-700 text-left">मिलचे नाव</th>
                      <th className="p-2 border dark:border-slate-700">D.O. क्र.</th>
                      <th className="p-2 border dark:border-slate-700">D.O. दिनांक</th>
                      <th className="p-2 border dark:border-slate-700 text-right">भरडाईस वजन (क्विं.)</th>
                      <th className="p-2 border dark:border-slate-700 text-right">पोते</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                    <tr className="bg-emerald-50/70 dark:bg-emerald-900/20 font-bold">
                      <td className="p-2 border dark:border-slate-700">-</td>
                      <td className="p-2 border dark:border-slate-700 text-left">धान साधा. (एकूण खरेदी)</td>
                      <td className="p-2 border dark:border-slate-700">-</td>
                      <td className="p-2 border dark:border-slate-700">-</td>
                      <td className="p-2 border dark:border-slate-700 text-right">{formFDispatchData.totalPurchaseWeight.toFixed(2)}</td>
                      <td className="p-2 border dark:border-slate-700 text-right">{formFDispatchData.totalPurchaseBags}</td>
                    </tr>
                    {formFDispatchData.doGroups.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-slate-500 font-semibold">
                          या हंगाम / कालावधीसाठी कोणतीही डिस्पॅच नोंद उपलब्ध नाही.
                        </td>
                      </tr>
                    ) : formFDispatchData.doGroups.map(g => (
                      <tr key={`fdo-${g.doNumber}-${g.millName}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                        <td className="p-2 border dark:border-slate-700 font-bold">{g.srNo}</td>
                        <td className="p-2 border dark:border-slate-700 text-left font-semibold">{g.millName}</td>
                        <td className="p-2 border dark:border-slate-700 font-mono">{g.doNumber}</td>
                        <td className="p-2 border dark:border-slate-700">{g.doDate || '-'}</td>
                        <td className="p-2 border dark:border-slate-700 text-right">{g.weight.toFixed(2)}</td>
                        <td className="p-2 border dark:border-slate-700 text-right">{g.bags}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 dark:bg-slate-900 font-black text-slate-900 dark:text-white">
                      <td colSpan={4} className="p-2.5 border dark:border-slate-700 text-right">एकूण बेरीज</td>
                      <td className="p-2.5 border dark:border-slate-700 text-right">{formFDispatchData.totalDispatchWeight.toFixed(2)}</td>
                      <td className="p-2.5 border dark:border-slate-700 text-right">{formFDispatchData.totalDispatchBags}</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Form G Report') {
      const selectedSeasonObj = paddyReportSeasonFilter === 'All'
        ? undefined
        : paddySeasons.find(s => s.code === paddyReportSeasonFilter);
      const startYearMatch = /^(\d{4})/.exec(formAStartDate || '');
      const endYearMatch = /^(\d{4})/.exec(formAEndDate || '');
      const schemeYearLabel = startYearMatch && endYearMatch
        ? `${startYearMatch[1]}-${endYearMatch[1].slice(-2)}`
        : '2026-27';
      const seasonDisplayLabel = selectedSeasonObj
        ? selectedSeasonObj.name
        : `सर्व हंगाम (${schemeYearLabel})`;

      const savedFormOrgHeader = (settings.paddySettings?.formAOrgHeader || DEFAULT_FORM_A_ORG_HEADER).trim();
      const savedFormCenterFullName = (
        settings.paddySettings?.formACenterFullName || 'आदि. वि. का. सह. संस्था मर्या. ईळदा र. नं.1425'
      ).trim();
      const savedFormCenterShortName = (
        settings.paddySettings?.formACenterShortName || settings.paddySettings?.defaultCenterName || 'ईळदा'
      ).trim();
      const officeMatch = /उप\s*-?\s*प्रादेशिक\s*कार्यालय\s*[-:]?\s*([^,\n]+)/.exec(savedFormOrgHeader);
      const subRegionalOffice = officeMatch?.[1]?.trim() || 'नवेगाव बांध';

      const actualsKey = paddyReportSeasonFilter || 'All';
      const savedActualsForSeason = settings.paddySettings?.formGActuals?.[actualsKey] || {};

      const formGData = buildFormGData({
        selectedSeason: paddyReportSeasonFilter,
        purchases: paddyPurchases,
        dispatches,
        adjustments: inventoryAdjustments,
        startDate: formAStartDate || undefined,
        endDate: formAEndDate || undefined,
        actualsMap: savedActualsForSeason,
      });

      const totInwardQty = formGData.inwardRows.reduce((s, r) => s + r.totalQty, 0);
      const totOutwardQty = formGData.outwardRows.reduce((s, r) => s + r.totalQty, 0);
      const totBookQty = formGData.mainRows.reduce((s, r) => s + r.bookTotal, 0);
      const hasAnyActual = formGData.mainRows.some(r => r.actualTotal !== null);
      const totActualQty = formGData.mainRows.reduce((s, r) => s + (r.actualTotal ?? 0), 0);
      const totDiffQty = hasAnyActual ? totActualQty - totBookQty : null;

      const startEditFormHeader = () => {
        setFormAOrgHeader(savedFormOrgHeader);
        setFormACenterFullName(savedFormCenterFullName);
        setFormACenterShortName(savedFormCenterShortName);
        setIsEditingFormAHeader(true);
      };

      const cancelEditFormHeader = () => {
        setFormAOrgHeader(savedFormOrgHeader);
        setFormACenterFullName(savedFormCenterFullName);
        setFormACenterShortName(savedFormCenterShortName);
        setIsEditingFormAHeader(false);
      };

      const saveFormHeader = () => {
        const nextOrg = formAOrgHeader.trim() || DEFAULT_FORM_A_ORG_HEADER;
        const nextFull = formACenterFullName.trim() || 'आदि. वि. का. सह. संस्था मर्या. ईळदा र. नं.1425';
        const nextShort = formACenterShortName.trim() || settings.paddySettings?.defaultCenterName || 'ईळदा';
        updateSettings({
          paddySettings: {
            ...settings.paddySettings,
            godownCapacity: settings.paddySettings?.godownCapacity ?? 10000,
            shedCapacity: settings.paddySettings?.shedCapacity ?? 5000,
            formAOrgHeader: nextOrg,
            formACenterFullName: nextFull,
            formACenterShortName: nextShort,
          }
        });
        setFormAOrgHeader(nextOrg);
        setFormACenterFullName(nextFull);
        setFormACenterShortName(nextShort);
        setIsEditingFormAHeader(false);
        showToast('लेटरहेड व खरेदी केंद्राचे नाव जतन झाले!', 'success', 'जतन झाले');
      };

      const startEditFormGActuals = () => {
        const drafts: Record<string, { filled?: string; empty?: string; shortageValue?: string; remark?: string }> = {};
        for (const def of FORM_G_ROW_DEFS) {
          const cur = savedActualsForSeason[def.key] || {};
          drafts[def.key] = {
            filled: typeof cur.filled === 'number' ? String(cur.filled) : '',
            empty: typeof cur.empty === 'number' ? String(cur.empty) : '',
            shortageValue: typeof cur.shortageValue === 'number' ? String(cur.shortageValue) : '',
            remark: cur.remark || '',
          };
        }
        setFormGActualDrafts(drafts);
        setIsEditingFormGActuals(true);
      };

      const saveFormGActuals = () => {
        const nextMap: Record<string, { filled?: number; empty?: number; shortageValue?: number; remark?: string }> = {};
        for (const def of FORM_G_ROW_DEFS) {
          const dr = formGActualDrafts[def.key];
          if (!dr) continue;
          const entry: { filled?: number; empty?: number; shortageValue?: number; remark?: string } = {};
          if (dr.filled !== undefined && dr.filled.trim() !== '') entry.filled = Number(dr.filled) || 0;
          if (dr.empty !== undefined && dr.empty.trim() !== '') entry.empty = Number(dr.empty) || 0;
          if (dr.shortageValue !== undefined && dr.shortageValue.trim() !== '') entry.shortageValue = Number(dr.shortageValue) || 0;
          if (dr.remark?.trim()) entry.remark = dr.remark.trim();
          if (Object.keys(entry).length > 0) nextMap[def.key] = entry;
        }
        updateSettings({
          paddySettings: {
            ...settings.paddySettings,
            godownCapacity: settings.paddySettings?.godownCapacity ?? 10000,
            shedCapacity: settings.paddySettings?.shedCapacity ?? 5000,
            formGActuals: {
              ...(settings.paddySettings?.formGActuals || {}),
              [actualsKey]: nextMap,
            },
          }
        });
        setIsEditingFormGActuals(false);
        showToast('प्रत्यक्ष बारदाना तपासणी शिल्लक जतन झाली!', 'success', 'जतन झाले');
      };

      const handleSeasonChangeForFormG = (nextSeason: string) => {
        setPaddyReportSeasonFilter(nextSeason);
        setIsEditingFormGActuals(false);
        const sObj = paddySeasons.find(s => s.code === nextSeason);
        if (sObj) {
          if (sObj.startDate) setFormAStartDate(sObj.startDate);
          if (sObj.endDate) setFormAEndDate(sObj.endDate);
        }
      };

      const exportFormGWorkbook = async () => {
        const wb = buildFormGWorkbook(formGData, {
          orgHeader: savedFormOrgHeader,
          subRegionalOffice,
          centerShortName: savedFormCenterShortName,
          seasonDisplayLabel,
          schemeYearLabel,
          startDate: formAStartDate,
          endDate: formAEndDate,
        });
        const suffix = paddyReportSeasonFilter === 'All'
          ? 'All'
          : paddyReportSeasonFilter.replace(/[^a-zA-Z0-9_-]/g, '_');
        await saveWorkbookBlob(
          wb,
          `Form_G_Bardana_${suffix}_${format(new Date(), 'dd-MM-yyyy')}.xlsx`
        );
      };

      return (
        <div className="space-y-5 animate-fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-4 md:p-5 bg-teal-700 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg md:text-xl font-bold">"ग" नमुना (Form G) — बारदाना आवक, जावक व शिल्लक अहवाल</h2>
                <p className="text-xs text-teal-100 mt-1">
                  एकाच Excel फाईलमध्ये तिन्ही अधिकृत शीट्स: आवक सपोर्टिंग, जावक सपोर्टिंग (Dispatch मधून) आणि मुख्य नमुना 'ग' (३९ रकाने, लाइव्ह SUM फॉर्म्युलांसह)
                </p>
              </div>
              <button
                type="button"
                onClick={exportFormGWorkbook}
                className="shrink-0 flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-teal-50 text-teal-800 rounded-xl font-bold text-xs md:text-sm shadow transition"
              >
                <FileSpreadsheet size={16} /> तिन्ही शीट्स Excel Export (.xlsx)
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-900/50 border-b dark:border-slate-700">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">हंगाम निवडा (Season)</label>
                <select
                  value={paddyReportSeasonFilter}
                  onChange={e => handleSeasonChangeForFormG(e.target.value)}
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs"
                >
                  <option value="All">सर्व हंगाम (All)</option>
                  {paddySeasons.map(s => (
                    <option key={s.id} value={s.code}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">दिनांक पासून</label>
                <div className="relative flex items-center">
                  <input
                    type="date"
                    value={formAStartDate}
                    onChange={e => setFormAStartDate(e.target.value)}
                    className="date-input-with-custom-icon w-full p-2 pr-9 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs [color-scheme:light] dark:[color-scheme:dark]"
                  />
                  <button
                    type="button"
                    onClick={e => {
                      const el = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                      if (el?.showPicker) el.showPicker();
                      else el?.focus();
                    }}
                    className="absolute right-1.5 p-1 rounded bg-teal-50 hover:bg-teal-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-teal-700 dark:text-teal-300"
                    title="कॅलेंडरमधून दिनांक निवडा"
                    aria-label="सुरुवातीची तारीख कॅलेंडर उघडा"
                  >
                    <Calendar size={14} />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">दिनांक पर्यंत</label>
                <div className="relative flex items-center">
                  <input
                    type="date"
                    value={formAEndDate}
                    onChange={e => setFormAEndDate(e.target.value)}
                    className="date-input-with-custom-icon w-full p-2 pr-9 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs [color-scheme:light] dark:[color-scheme:dark]"
                  />
                  <button
                    type="button"
                    onClick={e => {
                      const el = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                      if (el?.showPicker) el.showPicker();
                      else el?.focus();
                    }}
                    className="absolute right-1.5 p-1 rounded bg-teal-50 hover:bg-teal-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-teal-700 dark:text-teal-300"
                    title="कॅलेंडरमधून दिनांक निवडा"
                    aria-label="शेवटची तारीख कॅलेंडर उघडा"
                  >
                    <Calendar size={14} />
                  </button>
                </div>
              </div>

              {/* Shared Locked Letterhead & Center Card */}
              <div className="sm:col-span-3 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800/80 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Lock size={13} className={isEditingFormAHeader ? 'text-amber-500' : 'text-slate-400'} />
                    <span>लेटरहेड व खरेदी केंद्र माहिती (Form A, F व G साठी सामाईक)</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isEditingFormAHeader
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}>
                      {isEditingFormAHeader ? 'Edit Mode सुरू' : 'सुरक्षित (Locked)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {isEditingFormAHeader ? (
                      <>
                        <button
                          type="button"
                          onClick={cancelEditFormHeader}
                          className="px-3 py-1 rounded-lg border dark:border-slate-600 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 hover:bg-slate-200 dark:hover:bg-slate-600 transition"
                        >
                          <X size={13} /> रद्द (Cancel)
                        </button>
                        <button
                          type="button"
                          onClick={saveFormHeader}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition"
                        >
                          <Save size={13} /> Save (जतन करा)
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={startEditFormHeader}
                        className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition"
                      >
                        <Edit size={13} /> Edit
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">लेटरहेड / उप प्रादेशिक कार्यालय ओळ</label>
                    {isEditingFormAHeader ? (
                      <input
                        type="text"
                        value={formAOrgHeader}
                        onChange={e => setFormAOrgHeader(e.target.value)}
                        className="w-full p-2 border-2 border-teal-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold outline-none"
                      />
                    ) : (
                      <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                        {savedFormOrgHeader}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">खरेदी केंद्राचे पूर्ण नाव</label>
                    {isEditingFormAHeader ? (
                      <input
                        type="text"
                        value={formACenterFullName}
                        onChange={e => setFormACenterFullName(e.target.value)}
                        className="w-full p-2 border-2 border-teal-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold outline-none"
                      />
                    ) : (
                      <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                        {savedFormCenterFullName}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">केंद्र / गोदामाचे लहान नाव</label>
                    {isEditingFormAHeader ? (
                      <input
                        type="text"
                        value={formACenterShortName}
                        onChange={e => setFormACenterShortName(e.target.value)}
                        className="w-full p-2 border-2 border-teal-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold outline-none"
                      />
                    ) : (
                      <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                        {savedFormCenterShortName}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-3 bg-white dark:bg-slate-800">
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">बारदाना आवक</div>
                <div className="text-base font-black text-emerald-900 dark:text-emerald-100">{totInwardQty.toLocaleString()} नग</div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">नोंदी: {formGData.inwardRows.length}</div>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
                <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300">बारदाना जावक (Dispatch)</div>
                <div className="text-base font-black text-blue-900 dark:text-blue-100">{totOutwardQty.toLocaleString()} नग</div>
                <div className="text-[11px] text-blue-700 dark:text-blue-300">ट्रक: {formGData.outwardRows.length}</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">साठा रजिस्टर शिल्लक</div>
                <div className="text-base font-black text-amber-900 dark:text-amber-100">{totBookQty.toLocaleString()} नग</div>
                <div className="text-[11px] text-amber-700 dark:text-amber-300">मुख्य तक्ता (स्तंभ ३३)</div>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800">
                <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">प्रत्यक्ष शिल्लक / फरक</div>
                <div className="text-base font-black text-indigo-900 dark:text-indigo-100">{hasAnyActual ? `${totActualQty.toLocaleString()} नग` : '-'}</div>
                <div className="text-[11px] text-indigo-700 dark:text-indigo-300">फरक: {totDiffQty !== null ? totDiffQty.toLocaleString() : '-'}</div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden">
            <div className="p-3 bg-slate-100 dark:bg-slate-900 border-b dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'inward' as const, label: `शीट १: आवक सपोर्टिंग (${formGData.inwardRows.length})` },
                  { id: 'outward' as const, label: `शीट २: जावक सपोर्टिंग (${formGData.outwardRows.length})` },
                  { id: 'main' as const, label: "शीट ३: मुख्य नमुना 'ग' (३९ रकाने)" },
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFormGPreviewSheet(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      formGPreviewSheet === tab.id
                        ? 'bg-teal-600 text-white shadow'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {formGPreviewSheet === 'main' && (
                <div className="flex items-center gap-2">
                  {isEditingFormGActuals ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setIsEditingFormGActuals(false)}
                        className="px-3 py-1 rounded-lg border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold"
                      >
                        रद्द
                      </button>
                      <button
                        type="button"
                        onClick={saveFormGActuals}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Save size={13} /> प्रत्यक्ष शिल्लक Save करा
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={startEditFormGActuals}
                      className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <Edit size={13} /> प्रत्यक्ष तपासणी शिल्लक Edit
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="overflow-x-auto p-3">
              {formGPreviewSheet === 'inward' && (
                <table className="w-full text-xs border-collapse border dark:border-slate-700 text-center min-w-[780px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="p-2 border dark:border-slate-700">अ. क्र.</th>
                      <th className="p-2 border dark:border-slate-700">दिनांक</th>
                      <th className="p-2 border dark:border-slate-700">ट्रक नंबर</th>
                      <th className="p-2 border dark:border-slate-700 text-left">बारदाना कोठून आला / केंद्र</th>
                      <th className="p-2 border dark:border-slate-700">प्रकार</th>
                      <th className="p-2 border dark:border-slate-700">नविन</th>
                      <th className="p-2 border dark:border-slate-700">एकदा</th>
                      <th className="p-2 border dark:border-slate-700">उपयोगी / जुना</th>
                      <th className="p-2 border dark:border-slate-700">एकूण</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                    {formGData.inwardRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="p-6 text-slate-500 font-semibold">
                          या कालावधीत बारदाना आवक नोंद नाही. <b>Inventory Entry</b> मध्ये ट्रक क्र., कोठून आला व आवक स्रोत निवडून नोंद केल्यास येथे आपोआप दिसेल.
                        </td>
                      </tr>
                    ) : formGData.inwardRows.map(r => (
                      <tr key={`gi-${r.srNo}-${r.rawDate}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                        <td className="p-2 border dark:border-slate-700 font-bold">{r.srNo}</td>
                        <td className="p-2 border dark:border-slate-700">{r.date}</td>
                        <td className="p-2 border dark:border-slate-700 font-mono">{r.truckNumber}</td>
                        <td className="p-2 border dark:border-slate-700 text-left">{r.sourceName}</td>
                        <td className="p-2 border dark:border-slate-700">{r.bagLabel}</td>
                        <td className="p-2 border dark:border-slate-700">{r.newQty || '-'}</td>
                        <td className="p-2 border dark:border-slate-700">{r.usedOnceQty || '-'}</td>
                        <td className="p-2 border dark:border-slate-700">{r.oldOrUsableQty || '-'}</td>
                        <td className="p-2 border dark:border-slate-700 font-bold text-teal-700 dark:text-teal-300">{r.totalQty.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {formGPreviewSheet === 'outward' && (
                <table className="w-full text-xs border-collapse border dark:border-slate-700 text-center min-w-[760px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200">
                    <tr>
                      <th className="p-2 border dark:border-slate-700">अ. क्र.</th>
                      <th className="p-2 border dark:border-slate-700">दिनांक</th>
                      <th className="p-2 border dark:border-slate-700">ट्रक नंबर</th>
                      <th className="p-2 border dark:border-slate-700 text-left">बारदाना पोहच मिल / गोदाम</th>
                      <th className="p-2 border dark:border-slate-700">नविन</th>
                      <th className="p-2 border dark:border-slate-700">जुना</th>
                      <th className="p-2 border dark:border-slate-700">एकदा</th>
                      <th className="p-2 border dark:border-slate-700">एकूण</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                    {formGData.outwardRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-6 text-slate-500 font-semibold">
                          या कालावधीत कोणतीही बारदाना जावक (Dispatch) नोंद नाही.
                        </td>
                      </tr>
                    ) : formGData.outwardRows.map(r => (
                      <tr key={`go-${r.srNo}-${r.rawDate}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                        <td className="p-2 border dark:border-slate-700 font-bold">{r.srNo}</td>
                        <td className="p-2 border dark:border-slate-700">{r.date}</td>
                        <td className="p-2 border dark:border-slate-700 font-mono">{r.truckNumber}</td>
                        <td className="p-2 border dark:border-slate-700 text-left">{r.destinationName}</td>
                        <td className="p-2 border dark:border-slate-700">{r.newQty || '-'}</td>
                        <td className="p-2 border dark:border-slate-700">{r.oldQty || '-'}</td>
                        <td className="p-2 border dark:border-slate-700">{r.usedOnceQty || '-'}</td>
                        <td className="p-2 border dark:border-slate-700 font-bold text-blue-700 dark:text-blue-300">{r.totalQty.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {formGPreviewSheet === 'main' && (
                <table className="w-full text-xs border-collapse border dark:border-slate-700 text-center min-w-[1050px]">
                  <thead className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200">
                    <tr>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700">अ.क्र.</th>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700 text-left">बारदाना प्रकार</th>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700">आरंभी (5)</th>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700">एकूण आवक (18)</th>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700">भरडाई जावक (25)</th>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700">शेतकरी वाटप (27)</th>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700">रजिस्टर शिल्लक (33)</th>
                      <th colSpan={3} className="p-2 border dark:border-slate-700">प्रत्यक्ष तपासणी शिल्लक (34-36)</th>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700">फरक (37)</th>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700">किंमत (38)</th>
                      <th rowSpan={2} className="p-2 border dark:border-slate-700">शेरा (39)</th>
                    </tr>
                    <tr>
                      <th className="p-1 border dark:border-slate-700">मालासह</th>
                      <th className="p-1 border dark:border-slate-700">मोकळा</th>
                      <th className="p-1 border dark:border-slate-700">एकूण</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                    {formGData.mainRows.map(r => {
                      const dr = formGActualDrafts[r.key] || {};
                      return (
                        <tr key={r.key} className="hover:bg-slate-50 dark:hover:bg-slate-700/20">
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.srNo}</td>
                          <td className="p-2 border dark:border-slate-700 text-left font-bold">
                            {r.label}
                            {r.key === 'old_torn' && <span className="ml-1 text-[10px] text-slate-400">(जुना)</span>}
                            {r.key === 'used_torn' && <span className="ml-1 text-[10px] text-slate-400">(एकदा)</span>}
                          </td>
                          <td className="p-2 border dark:border-slate-700">{r.openingTotal.toLocaleString()}</td>
                          <td className="p-2 border dark:border-slate-700 font-semibold">{r.totalInTotal.toLocaleString()}</td>
                          <td className="p-2 border dark:border-slate-700">{r.millingFilled.toLocaleString()}</td>
                          <td className="p-2 border dark:border-slate-700">{r.farmerDistEmpty.toLocaleString()}</td>
                          <td className="p-2 border dark:border-slate-700 font-bold text-amber-700 dark:text-amber-300">{r.bookTotal.toLocaleString()}</td>
                          <td className="p-1.5 border dark:border-slate-700">
                            {isEditingFormGActuals ? (
                              <input
                                type="number"
                                value={dr.filled ?? ''}
                                onChange={e => setFormGActualDrafts(prev => ({ ...prev, [r.key]: { ...prev[r.key], filled: e.target.value } }))}
                                className="w-20 p-1 border rounded bg-white dark:bg-slate-900 text-center text-xs font-bold"
                              />
                            ) : (r.actualFilled !== null ? r.actualFilled.toLocaleString() : '-')}
                          </td>
                          <td className="p-1.5 border dark:border-slate-700">
                            {isEditingFormGActuals ? (
                              <input
                                type="number"
                                value={dr.empty ?? ''}
                                onChange={e => setFormGActualDrafts(prev => ({ ...prev, [r.key]: { ...prev[r.key], empty: e.target.value } }))}
                                className="w-20 p-1 border rounded bg-white dark:bg-slate-900 text-center text-xs font-bold"
                              />
                            ) : (r.actualEmpty !== null ? r.actualEmpty.toLocaleString() : '-')}
                          </td>
                          <td className="p-2 border dark:border-slate-700 font-bold">{r.actualTotal !== null ? r.actualTotal.toLocaleString() : '-'}</td>
                          <td className={`p-2 border dark:border-slate-700 font-bold ${
                            r.diffQty !== null && r.diffQty < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-300'
                          }`}>{r.diffQty !== null ? r.diffQty.toLocaleString() : '-'}</td>
                          <td className="p-1.5 border dark:border-slate-700">
                            {isEditingFormGActuals ? (
                              <input
                                type="number"
                                value={dr.shortageValue ?? ''}
                                onChange={e => setFormGActualDrafts(prev => ({ ...prev, [r.key]: { ...prev[r.key], shortageValue: e.target.value } }))}
                                className="w-20 p-1 border rounded bg-white dark:bg-slate-900 text-center text-xs"
                              />
                            ) : (r.shortageValue !== null ? r.shortageValue.toLocaleString('en-IN') : '-')}
                          </td>
                          <td className="p-1.5 border dark:border-slate-700">
                            {isEditingFormGActuals ? (
                              <input
                                type="text"
                                value={dr.remark ?? ''}
                                onChange={e => setFormGActualDrafts(prev => ({ ...prev, [r.key]: { ...prev[r.key], remark: e.target.value } }))}
                                className="w-28 p-1 border rounded bg-white dark:bg-slate-900 text-xs"
                              />
                            ) : (r.remark || '-')}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-100 dark:bg-slate-900 font-black text-slate-900 dark:text-white">
                      <td colSpan={2} className="p-2 border dark:border-slate-700">एकूण</td>
                      <td className="p-2 border dark:border-slate-700">{formGData.mainRows.reduce((s, r) => s + r.openingTotal, 0).toLocaleString()}</td>
                      <td className="p-2 border dark:border-slate-700">{formGData.mainRows.reduce((s, r) => s + r.totalInTotal, 0).toLocaleString()}</td>
                      <td className="p-2 border dark:border-slate-700">{formGData.mainRows.reduce((s, r) => s + r.millingFilled, 0).toLocaleString()}</td>
                      <td className="p-2 border dark:border-slate-700">{formGData.mainRows.reduce((s, r) => s + r.farmerDistEmpty, 0).toLocaleString()}</td>
                      <td className="p-2 border dark:border-slate-700">{totBookQty.toLocaleString()}</td>
                      <td className="p-2 border dark:border-slate-700">{hasAnyActual ? formGData.mainRows.reduce((s, r) => s + (r.actualFilled ?? 0), 0).toLocaleString() : '-'}</td>
                      <td className="p-2 border dark:border-slate-700">{hasAnyActual ? formGData.mainRows.reduce((s, r) => s + (r.actualEmpty ?? 0), 0).toLocaleString() : '-'}</td>
                      <td className="p-2 border dark:border-slate-700">{hasAnyActual ? totActualQty.toLocaleString() : '-'}</td>
                      <td className="p-2 border dark:border-slate-700">{totDiffQty !== null ? totDiffQty.toLocaleString() : '-'}</td>
                      <td colSpan={2} className="p-2 border dark:border-slate-700 text-slate-400">-</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      );
    }

    return <div className="p-8 text-center text-slate-500">Select a report from above.</div>;
  };

  // तारीख DD-MM-YYYY format मध्ये convert करण्यासाठी helper
  const fmtDateDMY = (dateStr: string) => {
    if (!dateStr || dateStr === 'N/A' || dateStr === '-') return dateStr;
    try {
      const [y, m, d] = dateStr.split('-');
      if (y && m && d) return `${d}-${m}-${y}`;
      return dateStr;
    } catch { return dateStr; }
  };

  const renderFYSelector = (allowAllTime = false, inline = false) => {
    const currentStartYear = new Date(settings.financialYearStart || '2026-04-01').getFullYear();
    const yearSet = new Set<number>([currentStartYear, currentStartYear - 1, currentStartYear - 2]);
    if (allowAllTime) {
      transactions.forEach(t => {
        const y = parseInt((t.date || '').slice(0, 4), 10);
        const m = parseInt((t.date || '').slice(5, 7), 10);
        if (Number.isFinite(y) && Number.isFinite(m)) {
          yearSet.add(m >= 4 ? y : y - 1);
        }
      });
    }

    const options = Array.from(yearSet)
      .sort((a, b) => b - a)
      .map(yr => {
        const tag =
          yr === currentStartYear
            ? `चालू आर्थिक वर्ष ${yr}-${(yr + 1).toString().slice(-2)}`
            : yr === currentStartYear - 1
            ? `मागील आर्थिक वर्ष ${yr}-${(yr + 1).toString().slice(-2)}`
            : `आर्थिक वर्ष ${yr}-${(yr + 1).toString().slice(-2)}`;
        return {
          label: tag,
          start: `${yr}-04-01`,
          end: `${yr + 1}-03-31`,
        };
      });

    const currentRange = selectedFYRange || {
      start: activeStart,
      end: activeEnd,
    };
    const currentVal = `${currentRange.start}_${currentRange.end}`;

    return (
      <div
        className={
          inline
            ? 'flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 w-full sm:w-auto print:hidden'
            : 'flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 bg-slate-100 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 w-full sm:w-auto self-start print:hidden mb-2'
        }
      >
        <span className="text-xs font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">आर्थिक वर्ष निवडा (FY):</span>
        <select
          value={currentVal}
          onChange={(e) => {
            const [start, end] = e.target.value.split('_');
            setSelectedFYRange({ start, end });
          }}
          className="w-full sm:w-auto px-3 py-2 sm:py-1.5 text-xs font-bold border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
        >
          {options.map(opt => (
            <option key={`${opt.start}_${opt.end}`} value={`${opt.start}_${opt.end}`}>
              {opt.label} ({opt.start.split('-').reverse().join('.')} ते {opt.end.split('-').reverse().join('.')})
            </option>
          ))}
          {allowAllTime && (
            <option value={`${FY_ALL_START}_${FY_ALL_END}`}>
              सर्व आर्थिक वर्षे (All Time)
            </option>
          )}
        </select>
      </div>
    );
  };

  const CollapsibleInfo = ({ title, text }: { title: string; text: string }) => {
    const [isOpen, setIsOpen] = useState(false);
    return (
      <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-xl p-2.5 text-xs md:text-sm text-blue-800 dark:text-blue-300 animate-fade-in mb-2">
        <div className="flex items-center justify-between cursor-pointer select-none" onClick={() => setIsOpen(!isOpen)}>
          <div className="flex items-center gap-2">
            <Info size={16} className="text-blue-500 shrink-0" />
            <span className="font-bold">{title}</span>
          </div>
          <button className="text-blue-500 hover:text-blue-700 font-medium text-[11px] px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 transition-colors">
            {isOpen ? 'माहिती लपवा (Hide)' : 'माहिती पहा (Show)'}
          </button>
        </div>
        {isOpen && (
          <div className="mt-2 pt-2 border-t border-blue-100 dark:border-blue-900/60 opacity-90 leading-relaxed">
            {text}
          </div>
        )}
      </div>
    );
  };

  const renderTabInfo = (subTab: string) => {
    let text = '';
    let title = '';
    switch (subTab) {
      case 'Regular (FY)':
        title = 'चालू वर्षातील कर्जदार (Regular Loans)';
        text = 'चालू आर्थिक वर्षात वाटप केलेले आणि सध्या कर्ज बाकी (Outstanding) असलेले सभासद यामध्ये दिसतात.';
        break;
      case 'Repaid (FY)':
        title = 'चालू वर्षात नील झालेली कर्जे (Repaid Loans)';
        text = 'चालू आर्थिक वर्षात कर्ज वाटप केलेल्यांपैकी ज्यांनी आपले कर्ज पूर्णपणे फेडून खाते नील (Repaid) केले आहे, त्यांची यादी येथे दिसते.';
        break;
      case 'Overdue Recoveries':
        title = 'जुनी थकीत कर्ज वसुली (Overdue Recoveries)';
        text = 'मागील वर्षातील थकीत (Overdue) कर्जदारांकडून चालू वर्षात जमा झालेली रक्कम आणि त्यांची शिल्लक कर्जबाकी येथे दिसते.';
        break;
      case 'Recovery Report':
        title = 'थकीत कर्जदार यादी (Outstanding Defaulters)';
        text = 'मागील आर्थिक वर्षातील सर्व थकीत कर्जदार सभासदांची संपूर्ण यादी, ज्यांच्याकडून चालू वर्षात कर्ज वसूल करायचे आहे.';
        break;
      case 'Loan Recovery Analysis':
        title = 'कर्ज वसुली विश्लेषण (Recovery Analysis)';
        text = 'महिन्यानुसार एकूण कर्ज वाटप, झालेले मुद्दल-व्याज वसुली, शासकीय कर्जमाफी आणि एकूण वसुलीची टक्केवारीचा मासिक गोषवारा येथे दिसतो.';
        break;
      default:
        return null;
    }

    return <CollapsibleInfo title={title} text={text} />;
  };

  const renderLoan = () => {
    const columns: Column<typeof loanData[0]>[] = [
      { header: 'No.', accessorKey: 'memberNo', width: '60px' },
      {
        header: 'Name', accessorKey: 'name', className: 'font-bold text-blue-600 hover:underline',
        render: (item) => <span onClick={(e) => { e.stopPropagation(); handleMemberClick(item.id); }}>{item.name}</span>
      },
      { header: 'Village', accessorKey: 'village' },
      { header: 'Loan Date', accessorKey: 'loanDate', render: (i) => fmtDateDMY(i.loanDate) },
      { header: 'Principal', accessorKey: 'principal', render: (i) => `${i.principal.toLocaleString()}` },
      { header: 'Interest', accessorKey: 'interest', render: (i) => `${i.interest.toLocaleString()}` },
      { header: 'Total', accessorKey: 'total', render: (i) => `${i.total.toLocaleString()}` },
      {
        header: 'Remind',
        accessorKey: 'id',
        width: '60px',
        render: (item) => {
          if (!item.mobile) return <span className="text-[9px] text-slate-400">No Mobile</span>;
          const msg = `*आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र.नं. १४२५*\n\nप्रिय सभासद, आपले कर्ज खात्यावरील एकूण येणे मुद्दल रु. ${item.principal.toLocaleString()} आणि व्याज रु. ${item.interest.toLocaleString()} (एकूण रु. ${item.total.toLocaleString()}) थकीत आहे. कृपया त्वरित बँकेत जमा करावे.`;
          const url = `https://wa.me/91${item.mobile.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(msg)}`;
          return (
            <button
              onClick={(e) => {
                e.stopPropagation();
                window.open(url, '_blank');
              }}
              className="p-1.5 rounded-lg bg-green-50 dark:bg-green-950/20 hover:bg-green-100 dark:hover:bg-green-900/40 text-green-600 dark:text-green-400 transition flex items-center justify-center shadow-sm"
              title="WhatsApp Reminder पाठवा"
            >
              <MessageSquare size={14} />
            </button>
          );
        }
      }
    ];

    // Filter logic for Loan tabs
    let displayData = loanData;

    if (activeSubTab === 'Recovery Report') {
      // Filter for Recovery Report - show only TRUE defaulters
      // Exclude current FY regular loans
      const fyStart = new Date(activeStart);
      const fyEnd = new Date(activeEnd);

      displayData = loanData.filter(item => {
        // Must have outstanding loan balance
        if (item.total <= 0) return false;

        // If no loan date, exclude
        if (item.loanDate === 'N/A') return false;

        const loanDate = new Date(item.loanDate);

        // Exclude loans from current FY (these are regular, not defaulters yet)
        if (loanDate >= fyStart && loanDate <= fyEnd) {
          return false; // Current FY loans - not defaulters
        }

        // Include all loans from BEFORE current FY (these are defaulters)
        return true;
      });
    }

    if (activeSubTab === 'Regular (FY)') {
      // Filter for Current Financial Year
      const fyStart = new Date(activeStart);
      const fyEnd = new Date(activeEnd);

      displayData = loanData.filter(item => {
        if (item.loanDate === 'N/A') return false;
        if (item.total <= 0) return false; // Exclude fully repaid loans
        const d = new Date(item.loanDate);
        return d >= fyStart && d <= fyEnd;
      });

      return (
        <div className="flex flex-col gap-4 h-full min-h-0">
          {renderFYSelector()}
          {renderTabInfo('Regular (FY)')}
          <div className="flex-1 min-h-0">
            <ReportTable
              title={`Regular Loans (FY) - ${activeStart.split('-').reverse().join('-')} to ${activeEnd.split('-').reverse().join('-')}`}
              columns={columns}
              data={displayData}
              onRowClick={(item) => handleMemberClick(item.id)}
              enableDateFilter={false}
            />
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Repaid (FY)') {
      const displayLoans = getFYLoans(activeStart, activeEnd)
        .filter(item => repaidFilter === 'repaid' ? item.isRepaid : !item.isRepaid)
        .map((item) => ({
          id: item.member.id,
          memberNo: item.member.memberNo,
          name: item.member.name,
          village: item.member.village,
          loanDate: item.loanDate,
          principal: repaidFilter === 'repaid' ? item.loanAmount : item.remainingPrincipal,
          repaymentDate: item.repaymentDate,
          repaymentAmount: item.repaymentAmount,
          days: item.daysUpToCutoff,
          interest: item.interest6,
          totalDue: (repaidFilter === 'repaid' ? item.loanAmount : item.remainingPrincipal) + (item.interest6 || 0)
        }));

      const columnsToUse: Column<any>[] = repaidFilter === 'repaid'
        ? [
            { header: 'No.', accessorKey: 'memberNo', width: '60px' },
            {
              header: 'Name', accessorKey: 'name', className: 'font-bold text-blue-600 hover:underline',
              render: (item) => <span onClick={(e) => { e.stopPropagation(); handleMemberClick(item.id); }}>{item.name}</span>
            },
            { header: 'Village', accessorKey: 'village' },
            { header: 'Loan Date', accessorKey: 'loanDate', render: (i) => fmtDateDMY(i.loanDate) },
            { header: 'Principal', accessorKey: 'principal', render: (i) => i.principal.toLocaleString() },
            { header: 'Repayment Date', accessorKey: 'repaymentDate', render: (i) => fmtDateDMY(i.repaymentDate) },
            { header: 'Repayment Amount', accessorKey: 'repaymentAmount', render: (i) => i.repaymentAmount.toLocaleString() },
          ]
        : [
            { header: 'No.', accessorKey: 'memberNo', width: '60px' },
            {
              header: 'Name', accessorKey: 'name', className: 'font-bold text-blue-600 hover:underline',
              render: (item) => <span onClick={(e) => { e.stopPropagation(); handleMemberClick(item.id); }}>{item.name}</span>
            },
            { header: 'Village', accessorKey: 'village' },
            { header: 'Loan Date', accessorKey: 'loanDate', render: (i) => fmtDateDMY(i.loanDate) },
            { header: 'Principal', accessorKey: 'principal', render: (i) => i.principal.toLocaleString() },
            { header: 'Days (to 31 Mar)', accessorKey: 'days', render: (i) => i.days },
            { header: '6% Interest (to 31 Mar)', accessorKey: 'interest', render: (i) => i.interest ? i.interest.toLocaleString() : '0', className: 'text-red-500 font-bold' },
            { header: 'Total (to 31 Mar)', accessorKey: 'totalDue', render: (i) => i.totalDue.toLocaleString(), className: 'font-bold' },
          ];

      return (
        <div className="flex flex-col gap-4 h-full min-h-0">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            {renderFYSelector()}
            <div className="flex gap-2">
              <button
                onClick={() => setRepaidFilter('repaid')}
                className={`px-4 py-1.5 text-xs font-bold rounded-lg border transition ${
                  repaidFilter === 'repaid'
                    ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                }`}
              >
                पूर्ण परतफेड केलेले (Repaid)
              </button>
              <button
                onClick={() => setRepaidFilter('outstanding')}
                className={`px-4 py-1.5 text-xs font-bold rounded-lg border transition ${
                  repaidFilter === 'outstanding'
                    ? 'bg-red-600 border-red-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                }`}
              >
                थकीत सभासद (Outstanding)
              </button>
            </div>
          </div>
          {renderTabInfo('Repaid (FY)')}
          <div className="flex-1 min-h-0">
            <ReportTable
              title={repaidFilter === 'repaid'
                ? `Repaid Loans (FY) - ${activeStart.split('-').reverse().join('-')} to ${activeEnd.split('-').reverse().join('-')}`
                : `Outstanding Loans (FY) - ${activeStart.split('-').reverse().join('-')} to ${activeEnd.split('-').reverse().join('-')}`
              }
              columns={columnsToUse}
              data={displayLoans}
              onRowClick={(item) => handleMemberClick(item.id)}
              enableDateFilter={false}
            />
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Overdue Recoveries') {
      const fyStart = new Date(activeStart);
      const fyEnd = new Date(activeEnd);

      // Find all Credit transactions of type Loan during this FY
      const recoveryTxns = transactions.filter(t => 
        t.type === 'Credit' && 
        t.accountType === 'Loan' && 
        new Date(t.date) >= fyStart && 
        new Date(t.date) <= fyEnd
      );

      // Group by member, filtering only members whose original loan was disbursed before fyStart
      const memberRecoveries = members.map(m => {
        const loanDateStr = m.originalLoanDate || m.lastLoanCalculationDate;
        if (!loanDateStr || new Date(loanDateStr) >= fyStart) {
          return null; // Exclude current FY loans
        }

        // Get all recoveries for this member in this FY
        const memberTxns = recoveryTxns.filter(t => t.memberId === m.id);
        if (memberTxns.length === 0) return null;

        const totalRecovered = memberTxns.reduce((sum, t) => 
          sum + (t.principalPaid || Math.max(0, t.amount - (t.interestPaid || 0))), 0
        );

        if (totalRecovered <= 0) return null;

        const sortedTxns = [...memberTxns].sort((a, b) => a.date.localeCompare(b.date));
        const lastPaymentDate = sortedTxns[sortedTxns.length - 1].date;

        return {
          id: m.id,
          memberNo: m.memberNo,
          name: m.name,
          village: m.village,
          loanDate: loanDateStr,
          recoveredAmount: totalRecovered,
          lastPaymentDate,
          remainingBalance: Math.max(0, m.loanPrincipal)
        };
      }).filter(Boolean) as any[];

      const recoveryColumns: Column<any>[] = [
        { header: 'No.', accessorKey: 'memberNo', width: '60px' },
        {
          header: 'Name', accessorKey: 'name', className: 'font-bold text-blue-600 hover:underline',
          render: (item) => <span onClick={(e) => { e.stopPropagation(); handleMemberClick(item.id); }}>{item.name}</span>
        },
        { header: 'Village', accessorKey: 'village' },
        { header: 'Loan Date (Original)', accessorKey: 'loanDate', render: (i) => fmtDateDMY(i.loanDate) },
        { header: 'Recovered Amount', accessorKey: 'recoveredAmount', render: (i) => i.recoveredAmount.toLocaleString(), className: 'text-green-600 font-bold' },
        { header: 'Last Payment Date', accessorKey: 'lastPaymentDate', render: (i) => fmtDateDMY(i.lastPaymentDate) },
        { header: 'Remaining Balance', accessorKey: 'remainingBalance', render: (i) => i.remainingBalance.toLocaleString(), className: 'text-slate-600 font-medium' },
      ];

      return (
        <div className="flex flex-col gap-4 h-full min-h-0">
          {renderFYSelector()}
          {renderTabInfo('Overdue Recoveries')}
          <div className="flex-1 min-h-0">
            <ReportTable
              title={`Overdue Recoveries (थकीत वसुली) - ${activeStart.split('-').reverse().join('-')} to ${activeEnd.split('-').reverse().join('-')}`}
              columns={recoveryColumns}
              data={memberRecoveries}
              onRowClick={(item) => handleMemberClick(item.id)}
              enableDateFilter={false}
            />
          </div>
        </div>
      );
    }

    if (activeSubTab === 'NPA List' || activeSubTab === 'Summary') {
      const isEmbeddedSummary = activeSubTab === 'NPA List' && showNPASummary;
      const isSummaryView = activeSubTab === 'Summary' || isEmbeddedSummary;
      const timePeriods = NPA_TIME_PERIODS;
      const activeUnpaid = getFYLoans(activeStart, activeEnd, true).filter(item => !item.isRepaid);
      const {
        npaData,
        summaryData,
        largeFarmerTotal,
        smallFarmerTotal,
        tribalTotal,
        generalTotal,
        grandTotal,
        yearwiseData
      } = computeNPAReportData(activeUnpaid, activeEnd, activeSubTab === 'Summary' ? 'ALL' : npaCategoryFilter);

      const handleExportNPADetailedExcel = async () => {
        const wb = XLSXStyle.utils.book_new();
        XLSXStyle.utils.book_append_sheet(wb, buildNPADetailedSheet(npaData, activeEnd, npaCategoryFilter), 'NPA_List');
        await saveWorkbookBlob(wb, `NPA_List_${activeEnd}.xlsx`);
      };

      const npaColumns: Column<any>[] = [
        { header: 'अ. क्र.', accessorKey: 'memberNo', width: '50px' },
        {
          header: 'कर्जदार सभासदाचे नाव', accessorKey: 'name', className: 'font-bold text-blue-600 hover:underline',
          render: (item) => <span onClick={(e) => { e.stopPropagation(); handleMemberClick(item.id); }}>{item.name}</span>
        },
        { header: 'गाव', accessorKey: 'village' },
        { header: 'खाते पान क्र.', accessorKey: 'ledgerPage', className: 'text-center' },
        
        { header: 'एकूण कर्ज बाकी (अमु)', accessorKey: 'stTotal', render: (i) => i.stTotal > 0 ? i.stTotal.toLocaleString() : '-' },
        { header: 'एकूण कर्ज बाकी (ममु)', accessorKey: 'mtTotal', render: (i) => i.mtTotal > 0 ? i.mtTotal.toLocaleString() : '-' },
        
        { header: '1 वर्ष थकीत (अमु)', accessorKey: 'st1', render: (i) => i.st1 > 0 ? i.st1.toLocaleString() : '-' },
        { header: '1 वर्ष थकीत (ममु)', accessorKey: 'mt1', render: (i) => i.mt1 > 0 ? i.mt1.toLocaleString() : '-' },
        
        { header: '2 वर्ष थकीत (अमु)', accessorKey: 'st2', render: (i) => i.st2 > 0 ? i.st2.toLocaleString() : '-' },
        { header: '2 वर्ष थकीत (ममु)', accessorKey: 'mt2', render: (i) => i.mt2 > 0 ? i.mt2.toLocaleString() : '-' },
        
        { header: '3 वर्ष थकीत (अमु)', accessorKey: 'st3', render: (i) => i.st3 > 0 ? i.st3.toLocaleString() : '-' },
        { header: '3 वर्ष थकीत (ममु)', accessorKey: 'mt3', render: (i) => i.mt3 > 0 ? i.mt3.toLocaleString() : '-' },
        
        { header: '4 वर्ष थकीत (अमु)', accessorKey: 'st4', render: (i) => i.st4 > 0 ? i.st4.toLocaleString() : '-' },
        { header: '4 वर्ष थकीत (ममु)', accessorKey: 'mt4', render: (i) => i.mt4 > 0 ? i.mt4.toLocaleString() : '-' },
        
        { header: '5 वर्ष थकीत (अमु)', accessorKey: 'st5', render: (i) => i.st5 > 0 ? i.st5.toLocaleString() : '-' },
        { header: '5 वर्ष थकीत (ममु)', accessorKey: 'mt5', render: (i) => i.mt5 > 0 ? i.mt5.toLocaleString() : '-' },
        
        { header: '५ वर्ष वरील (अमु)', accessorKey: 'stAbove5', render: (i) => i.stAbove5 > 0 ? i.stAbove5.toLocaleString() : '-' },
        { header: '५ वर्ष वरील (ममु)', accessorKey: 'mtAbove5', render: (i) => i.mtAbove5 > 0 ? i.mtAbove5.toLocaleString() : '-' },
        
        { header: 'एकूण थकीत रक्कम (अमु)', accessorKey: 'stOverdueAmt', render: (i) => i.stOverdueAmt > 0 ? i.stOverdueAmt.toLocaleString() : '-' },
        { header: 'एकूण थकीत रक्कम (ममु)', accessorKey: 'mtOverdueAmt', render: (i) => i.mtOverdueAmt > 0 ? i.mtOverdueAmt.toLocaleString() : '-' },
        
        { header: 'एकूण थकीत व्याज (अमु)', accessorKey: 'stOverdueInt', render: (i) => i.stOverdueInt > 0 ? i.stOverdueInt.toLocaleString() : '-' },
        { header: 'एकूण थकीत व्याज (ममु)', accessorKey: 'mtOverdueInt', render: (i) => i.mtOverdueInt > 0 ? i.mtOverdueInt.toLocaleString() : '-' },
      ];

      const handleNPAYearwiseCSV = async () => {
        const wb = XLSXStyle.utils.book_new();
        XLSXStyle.utils.book_append_sheet(wb, buildNPAYearwiseSummarySheet(yearwiseData, activeEnd), 'Yearwise Overdue Summary');
        await saveWorkbookBlob(wb, `Yearwise_Overdue_Summary_${activeEnd}.xlsx`);
      };

      const handleNPASummaryCSV = async () => {
        const wb = XLSXStyle.utils.book_new();
        XLSXStyle.utils.book_append_sheet(
          wb,
          buildNPACategorySummarySheet({
            summaryData,
            largeFarmerTotal,
            smallFarmerTotal,
            tribalTotal,
            generalTotal,
            grandTotal,
            activeEnd
          }),
          'NPA Summary'
        );
        await saveWorkbookBlob(wb, `NPA_Summary_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);

        await showConfirm({
          title: 'Export Successful!',
          titleMr: 'एक्सपोर्ट यशस्वी झाले!',
          message: 'Styled NPA Summary report exported successfully to Excel.',
          messageMr: 'NPA Summary रिपोर्ट एक्सेलमध्ये हुबेहूब रचनेसह एक्सपोर्ट झाला.',
          icon: '✅',
          confirmText: 'OK',
          confirmTextMr: 'ठीक आहे',
          confirmColor: 'green'
        });
      };

      // Share Function
      const handleNPASummaryShare = async () => {
        try {
          const shareUrl = 'https://society-ilada1425.vercel.app' + window.location.hash;
          if (Capacitor.isNativePlatform()) {
            await Share.share({
              title: 'Society Ilada - NPA Summary',
              text: 'Check out the NPA Summary report.',
              url: shareUrl,
              dialogTitle: 'Share NPA Summary'
            });
          } else if (navigator.share) {
            await navigator.share({
              title: 'Society Ilada - NPA Summary',
              text: 'Check out the NPA Summary report.',
              url: shareUrl,
            });
          } else {
            alert('Sharing is not supported on this device/browser.');
          }
        } catch (error) {
          console.log('Error sharing:', error);
        }
      };

      const renderNPAControlCard = () => (
        <div className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-sm border dark:border-slate-700 flex flex-col gap-2.5 print:hidden">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-4">
            {renderFYSelector(false, true)}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 w-full sm:w-auto">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">प्रवर्ग निवडा (Category):</span>
              <select
                value={npaCategoryFilter}
                onChange={(e) => setNpaCategoryFilter(e.target.value)}
                disabled={showNPASummary}
                className={`w-full sm:w-auto px-3 py-2 sm:py-1.5 text-xs font-bold border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 ${showNPASummary ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <option value="ALL">सर्व (ALL)</option>
                <option value="LARGE_TRIBAL">मोठे कृषक आदिवासी</option>
                <option value="LARGE_NON_TRIBAL">मोठे कृषक गैर आदिवासी</option>
                <option value="SMALL_TRIBAL">लघु कृषक आदिवासी</option>
                <option value="SMALL_NON_TRIBAL">लघु कृषक गैर आदिवासी</option>
              </select>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
            <button
              onClick={() => setShowNPASummary(prev => !prev)}
              className="w-full sm:w-auto justify-center px-3.5 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all shadow bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2"
            >
              <FileText size={16} />
              {showNPASummary ? 'तपशीलवार यादी (Detailed)' : 'गोषवारा अहवाल (Summary)'}
            </button>
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
              <button
                onClick={showNPASummary ? (summaryViewType === 'yearwise' ? handleNPAYearwiseCSV : handleNPASummaryCSV) : handleExportNPADetailedExcel}
                className="justify-center px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all shadow bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
              >
                <Download size={16} />
                Excel Export
              </button>
              <button
                onClick={() => handleExportNPACombinedExcel(showNPASummary ? 'ALL' : npaCategoryFilter)}
                className="justify-center px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all shadow bg-teal-600 hover:bg-teal-700 text-white flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
                title="वर्ष निहाय NPA यादी व गोषवारा दोन्ही एकाच Excel फाईलमध्ये डाउनलोड करा"
              >
                <FileSpreadsheet size={16} />
                <span>Combined Excel</span>
                <span className="hidden sm:inline"> (NPA यादी + गोषवारा)</span>
              </button>
            </div>
          </div>
          {showNPASummary && (
            <div className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              * गोषवारा अहवालात सर्व प्रवर्गांचा एकत्रित तपशील दर्शवला जातो.
            </div>
          )}
        </div>
      );

      const renderSummaryViewSwitcher = () => (
        <div className="grid grid-cols-2 sm:inline-flex gap-1.5 p-1 bg-slate-100 dark:bg-slate-700/50 rounded-xl w-full sm:w-auto self-start">
          <button
            onClick={() => setSummaryViewType('category')}
            className={`px-3 sm:px-4 py-2 text-xs font-bold rounded-lg transition-all text-center ${summaryViewType === 'category' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
          >
            कृषकानुसार (Default)
          </button>
          <button
            onClick={() => setSummaryViewType('yearwise')}
            className={`px-3 sm:px-4 py-2 text-xs font-bold rounded-lg transition-all text-center ${summaryViewType === 'yearwise' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
          >
            थकीत सभासदांची वर्षवार माहिती
          </button>
        </div>
      );

      if (!isSummaryView) {
        return (
          <div className="flex flex-col gap-3 h-full w-full max-w-full min-w-0">
            {renderNPAControlCard()}
            <ReportTable
              title={`दिनांक ${activeEnd.split('-').reverse().join('.')} ची थकीत कर्जदार व चालू कर्ज बाकी यादी`}
              columns={npaColumns}
              data={npaData}
              onRowClick={(item) => handleMemberClick(item.id)}
              enableDateFilter={false}
            />
          </div>
        );
      }

      // Render custom table
      if (summaryViewType === 'yearwise') {
        return (
          <div className="flex flex-col gap-3 h-full w-full max-w-full min-w-0">
            {isEmbeddedSummary ? renderNPAControlCard() : renderFYSelector()}
            {renderSummaryViewSwitcher()}

            <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in zoom-in duration-300">
              <div className="bg-blue-900 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
                <div>
                  <h2 className="text-xl font-bold text-center md:text-left">थकीत सभासदांची वर्षवार माहिती</h2>
                  <p className="text-sm text-center md:text-left opacity-80 mt-1">आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं.1425</p>
                </div>
                {!isEmbeddedSummary && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={handleNPAYearwiseCSV}
                      className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
                    >
                      <Download size={16} /> Export Excel
                    </button>
                    <button
                      onClick={() => handleExportNPACombinedExcel('ALL')}
                      className="flex items-center gap-2 px-3 py-2 bg-teal-500/30 hover:bg-teal-500/50 text-white rounded-lg transition text-sm font-medium border border-teal-300/40"
                      title="वर्ष निहाय NPA यादी व गोषवारा दोन्ही एकाच Excel फाईलमध्ये डाउनलोड करा"
                    >
                      <FileSpreadsheet size={16} /> Combined Excel (NPA यादी + गोषवारा)
                    </button>
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-auto p-4 min-h-[400px]">
                <div className="text-center mb-6">
                  <h3 className="text-lg font-bold text-slate-800 dark:text-white">आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं.1425</h3>
                  <h4 className="text-md font-semibold text-slate-600 dark:text-slate-300 mt-1">
                    दिनांक {activeEnd.split('-').reverse().join('/')} च्या स्थरावरील थकीत सभासदांची वर्षवार माहिती
                  </h4>
                </div>

                <table className="w-full text-xs border-collapse border dark:border-slate-700">
                  <thead className="bg-slate-100 dark:bg-slate-900 sticky top-0">
                    <tr className="text-center font-bold">
                      <th rowSpan={2} className="border border-slate-300 dark:border-slate-600 p-2">अ. क्र.</th>
                      <th rowSpan={2} className="border border-slate-300 dark:border-slate-600 p-2">कर्ज प्रकार</th>
                      <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2">1 वर्षा पर्यंत</th>
                      <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2">2 वर्षा पर्यंत</th>
                      <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2">3 वर्षा पर्यंत</th>
                      <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2">4 वर्षा पर्यंत</th>
                      <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2">5 वर्षा पर्यंत</th>
                      <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2">5 वर्षा वरील</th>
                      <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2 bg-yellow-50 dark:bg-yellow-950/30">एकूण थकीत रक्कम</th>
                      <th className="border border-slate-300 dark:border-slate-600 p-2 bg-red-50 dark:bg-red-950/30">एकूण थकीत व्याज</th>
                    </tr>
                    <tr className="bg-slate-50 dark:bg-slate-800 text-center font-semibold text-[10px]">
                      {[...Array(7)].map((_, i) => (
                        <React.Fragment key={i}>
                          <th className="border border-slate-300 dark:border-slate-600 p-1">स. संख्या</th>
                          <th className="border border-slate-300 dark:border-slate-600 p-1">रक्कम</th>
                        </React.Fragment>
                      ))}
                      <th className="border border-slate-300 dark:border-slate-600 p-1">रक्कम</th>
                    </tr>
                  </thead>
                  <tbody>
                    {yearwiseData.map((row) => {
                      const isTotal = row.id === 0;
                      return (
                        <tr 
                          key={row.loanType} 
                          className={`hover:bg-slate-50 dark:hover:bg-slate-700/50 text-center ${isTotal ? 'bg-slate-100 dark:bg-slate-900 font-bold border-t-2 border-slate-400 dark:border-slate-600' : ''}`}
                        >
                          <td className="border border-slate-300 dark:border-slate-600 p-2">{isTotal ? '' : row.id}</td>
                          <td className="border border-slate-300 dark:border-slate-600 p-2 text-left font-bold">{row.loanType}</td>
                          
                          <td className="border border-slate-300 dark:border-slate-600 p-2">{row['1yr_count'] || '0'}</td>
                          <td className="border border-slate-300 dark:border-slate-600 p-2 text-right font-mono">{(row['1yr_amount'] || 0).toLocaleString()}</td>
                          
                          <td className="border border-slate-300 dark:border-slate-600 p-2">{row['2yr_count'] || '0'}</td>
                          <td className="border border-slate-300 dark:border-slate-600 p-2 text-right font-mono">{(row['2yr_amount'] || 0).toLocaleString()}</td>
                          
                          <td className="border border-slate-300 dark:border-slate-600 p-2">{row['3yr_count'] || '0'}</td>
                          <td className="border border-slate-300 dark:border-slate-600 p-2 text-right font-mono">{(row['3yr_amount'] || 0).toLocaleString()}</td>
                          
                          <td className="border border-slate-300 dark:border-slate-600 p-2">{row['4yr_count'] || '0'}</td>
                          <td className="border border-slate-300 dark:border-slate-600 p-2 text-right font-mono">{(row['4yr_amount'] || 0).toLocaleString()}</td>
                          
                          <td className="border border-slate-300 dark:border-slate-600 p-2">{row['5yr_count'] || '0'}</td>
                          <td className="border border-slate-300 dark:border-slate-600 p-2 text-right font-mono">{(row['5yr_amount'] || 0).toLocaleString()}</td>
                          
                          <td className="border border-slate-300 dark:border-slate-600 p-2">{row['above5yr_count'] || '0'}</td>
                          <td className="border border-slate-300 dark:border-slate-600 p-2 text-right font-mono">{(row['above5yr_amount'] || 0).toLocaleString()}</td>
                          
                          <td className="border border-slate-300 dark:border-slate-600 p-2 bg-yellow-50/50 dark:bg-yellow-950/10">{row.total_count || '0'}</td>
                          <td className="border border-slate-300 dark:border-slate-600 p-2 text-right font-bold font-mono bg-yellow-50/50 dark:bg-yellow-950/10">{(row.total_amount || 0).toLocaleString()}</td>
                          
                          <td className="border border-slate-300 dark:border-slate-600 p-2 text-right font-bold font-mono bg-red-50/50 dark:bg-red-950/10">{(row.interest_amount || 0).toLocaleString()}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="flex flex-col gap-3 h-full w-full max-w-full min-w-0">
          {isEmbeddedSummary ? renderNPAControlCard() : renderFYSelector()}
          {renderSummaryViewSwitcher()}

          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in zoom-in duration-300">
          <div className="bg-blue-900 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
              <h2 className="text-xl font-bold text-center md:text-left">NPA Summary (गोषवारा)</h2>
              <p className="text-sm text-center md:text-left opacity-80 mt-1">आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईलदा</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleNPASummaryShare}
                className="flex items-center gap-2 px-3 py-2 bg-indigo-500/20 hover:bg-indigo-500/40 text-indigo-100 rounded-lg transition text-sm font-medium border border-indigo-400/30"
              >
                <Share2 size={16} /> Share
              </button>
              {!isEmbeddedSummary && (
                <>
                  <button
                    onClick={handleNPASummaryCSV}
                    className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
                  >
                    <Download size={16} /> CSV
                  </button>
                  <button
                    onClick={() => handleExportNPACombinedExcel('ALL')}
                    className="flex items-center gap-2 px-3 py-2 bg-teal-500/30 hover:bg-teal-500/50 text-white rounded-lg transition text-sm font-medium border border-teal-300/40"
                    title="वर्ष निहाय NPA यादी व गोषवारा दोन्ही एकाच Excel फाईलमध्ये डाउनलोड करा"
                  >
                    <FileSpreadsheet size={16} /> Combined Excel (NPA यादी + गोषवारा)
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-auto min-h-[380px] max-h-[75vh]">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-900 sticky top-0 z-10">
                {/* Row 1: Periods */}
                <tr>
                  <th rowSpan={3} className="border dark:border-slate-600 p-2 font-bold">अ. क्र.</th>
                  <th rowSpan={3} className="border dark:border-slate-600 p-2 font-bold">कृषकाचे प्रकार</th>
                  {timePeriods.map(period => (
                    <th key={period.key} colSpan={4} className="border dark:border-slate-600 p-2 font-bold text-center">
                      {period.label}
                    </th>
                  ))}
                  <th colSpan={2} rowSpan={2} className="border dark:border-slate-600 p-2 font-bold text-center">
                    एकूण थकीत व्याज
                  </th>
                </tr>
                {/* Row 2: Loan Types (Alp / Madhyam) */}
                <tr>
                  {timePeriods.map(period => (
                    <React.Fragment key={`${period.key}-type`}>
                      <th colSpan={2} className="border dark:border-slate-600 p-1 font-bold text-center bg-yellow-100 dark:bg-yellow-900/40 text-xs text-yellow-800 dark:text-yellow-200 border-b-2 border-yellow-300">अल्प मुदत</th>
                      <th colSpan={2} className="border dark:border-slate-600 p-1 font-bold text-center bg-yellow-100 dark:bg-yellow-900/40 text-xs text-yellow-800 dark:text-yellow-200 border-b-2 border-yellow-300">मध्यम मुदत</th>
                    </React.Fragment>
                  ))}
                </tr>
                {/* Row 3: Count / Amount */}
                <tr>
                  {timePeriods.map(period => (
                    <React.Fragment key={`${period.key}-metrics`}>
                      {/* Alp Metrics */}
                      <th className="border dark:border-slate-600 p-1 font-medium bg-green-50 dark:bg-green-900/30 text-[10px] text-green-700">संख्या</th>
                      <th className="border dark:border-slate-600 p-1 font-medium bg-green-50 dark:bg-green-900/30 text-[10px] text-green-700">रक्कम</th>
                      {/* Madhyam Metrics */}
                      <th className="border dark:border-slate-600 p-1 font-medium bg-blue-50 dark:bg-blue-900/30 text-[10px] text-blue-700">संख्या</th>
                      <th className="border dark:border-slate-600 p-1 font-medium bg-blue-50 dark:bg-blue-900/30 text-[10px] text-blue-700">रक्कम</th>
                    </React.Fragment>
                  ))}
                  {/* Total Overdue Interest Metrics */}
                  <th className="border dark:border-slate-600 p-1 font-medium bg-slate-50 dark:bg-slate-800 text-[10px]">संख्या</th>
                  <th className="border dark:border-slate-600 p-1 font-medium bg-slate-50 dark:bg-slate-800 text-[10px]">रक्कम</th>
                </tr>
              </thead>
              <tbody>
                {/* Row 1: Large Farmer Tribal */}
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-700">
                  <td className="border dark:border-slate-600 p-2 text-center">{summaryData[0].id}</td>
                  <td className="border dark:border-slate-600 p-2 font-bold">{summaryData[0].category}</td>
                  {timePeriods.map(period => (
                    <React.Fragment key={`${summaryData[0].id}-${period.key}`}>
                      <td className="border dark:border-slate-600 p-2 text-center text-green-700 bg-green-50/30">{summaryData[0][`${period.key}_alp_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-700 bg-green-50/30">{(summaryData[0][`${period.key}_alp_amount`] || 0).toLocaleString()}</td>
                      <td className="border dark:border-slate-600 p-2 text-center text-blue-700 bg-blue-50/30">{summaryData[0][`${period.key}_madhyam_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-700 bg-blue-50/30">{(summaryData[0][`${period.key}_madhyam_amount`] || 0).toLocaleString()}</td>
                    </React.Fragment>
                  ))}
                  <td className="border dark:border-slate-600 p-2 text-center">{summaryData[0].overdueInterest_count || 0}</td>
                  <td className="border dark:border-slate-600 p-2 text-right font-mono">{(summaryData[0].overdueInterest_amount || 0).toLocaleString()}</td>
                </tr>
                {/* Row 2: Large Farmer Non-Tribal */}
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-700">
                  <td className="border dark:border-slate-600 p-2 text-center">{summaryData[1].id}</td>
                  <td className="border dark:border-slate-600 p-2 font-bold">{summaryData[1].category}</td>
                  {timePeriods.map(period => (
                    <React.Fragment key={`${summaryData[1].id}-${period.key}`}>
                      <td className="border dark:border-slate-600 p-2 text-center text-green-700 bg-green-50/30">{summaryData[1][`${period.key}_alp_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-700 bg-green-50/30">{(summaryData[1][`${period.key}_alp_amount`] || 0).toLocaleString()}</td>
                      <td className="border dark:border-slate-600 p-2 text-center text-blue-700 bg-blue-50/30">{summaryData[1][`${period.key}_madhyam_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-700 bg-blue-50/30">{(summaryData[1][`${period.key}_madhyam_amount`] || 0).toLocaleString()}</td>
                    </React.Fragment>
                  ))}
                  <td className="border dark:border-slate-600 p-2 text-center">{summaryData[1].overdueInterest_count || 0}</td>
                  <td className="border dark:border-slate-600 p-2 text-right font-mono">{(summaryData[1].overdueInterest_amount || 0).toLocaleString()}</td>
                </tr>
                {/* Subtotal: Large Farmer */}
                <tr className="bg-amber-50 dark:bg-amber-900/20 font-bold">
                  <td className="border dark:border-slate-600 p-2 text-center"></td>
                  <td className="border dark:border-slate-600 p-2 text-amber-700 dark:text-amber-400">{largeFarmerTotal.category}</td>
                  {timePeriods.map(period => (
                    <React.Fragment key={`large-${period.key}`}>
                      <td className="border dark:border-slate-600 p-2 text-center text-amber-700 dark:text-amber-400">{largeFarmerTotal[`${period.key}_alp_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-amber-700 dark:text-amber-400">{(largeFarmerTotal[`${period.key}_alp_amount`] || 0).toLocaleString()}</td>
                      <td className="border dark:border-slate-600 p-2 text-center text-amber-800 dark:text-amber-300 bg-amber-100/30">{largeFarmerTotal[`${period.key}_madhyam_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-amber-800 dark:text-amber-300 bg-amber-100/30">{(largeFarmerTotal[`${period.key}_madhyam_amount`] || 0).toLocaleString()}</td>
                    </React.Fragment>
                  ))}
                  <td className="border dark:border-slate-600 p-2 text-center text-amber-700 dark:text-amber-400">{largeFarmerTotal.overdueInterest_count || 0}</td>
                  <td className="border dark:border-slate-600 p-2 text-right font-mono text-amber-700 dark:text-amber-400">{(largeFarmerTotal.overdueInterest_amount || 0).toLocaleString()}</td>
                </tr>
                {/* Row 3: Small Farmer Tribal */}
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-700">
                  <td className="border dark:border-slate-600 p-2 text-center">{summaryData[2].id}</td>
                  <td className="border dark:border-slate-600 p-2 font-bold">{summaryData[2].category}</td>
                  {timePeriods.map(period => (
                    <React.Fragment key={`${summaryData[2].id}-${period.key}`}>
                      <td className="border dark:border-slate-600 p-2 text-center text-green-700 bg-green-50/30">{summaryData[2][`${period.key}_alp_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-700 bg-green-50/30">{(summaryData[2][`${period.key}_alp_amount`] || 0).toLocaleString()}</td>
                      <td className="border dark:border-slate-600 p-2 text-center text-blue-700 bg-blue-50/30">{summaryData[2][`${period.key}_madhyam_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-700 bg-blue-50/30">{(summaryData[2][`${period.key}_madhyam_amount`] || 0).toLocaleString()}</td>
                    </React.Fragment>
                  ))}
                  <td className="border dark:border-slate-600 p-2 text-center">{summaryData[2].overdueInterest_count || 0}</td>
                  <td className="border dark:border-slate-600 p-2 text-right font-mono">{(summaryData[2].overdueInterest_amount || 0).toLocaleString()}</td>
                </tr>
                {/* Row 4: Small Farmer Non-Tribal */}
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-700">
                  <td className="border dark:border-slate-600 p-2 text-center">{summaryData[3].id}</td>
                  <td className="border dark:border-slate-600 p-2 font-bold">{summaryData[3].category}</td>
                  {timePeriods.map(period => (
                    <React.Fragment key={`${summaryData[3].id}-${period.key}`}>
                      <td className="border dark:border-slate-600 p-2 text-center text-green-700 bg-green-50/30">{summaryData[3][`${period.key}_alp_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-700 bg-green-50/30">{(summaryData[3][`${period.key}_alp_amount`] || 0).toLocaleString()}</td>
                      <td className="border dark:border-slate-600 p-2 text-center text-blue-700 bg-blue-50/30">{summaryData[3][`${period.key}_madhyam_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-700 bg-blue-50/30">{(summaryData[3][`${period.key}_madhyam_amount`] || 0).toLocaleString()}</td>
                    </React.Fragment>
                  ))}
                  <td className="border dark:border-slate-600 p-2 text-center">{summaryData[3].overdueInterest_count || 0}</td>
                  <td className="border dark:border-slate-600 p-2 text-right font-mono">{(summaryData[3].overdueInterest_amount || 0).toLocaleString()}</td>
                </tr>
                {/* Subtotal: Small Farmer */}
                <tr className="bg-amber-50 dark:bg-amber-900/20 font-bold">
                  <td className="border dark:border-slate-600 p-2 text-center"></td>
                  <td className="border dark:border-slate-600 p-2 text-amber-700 dark:text-amber-400">{smallFarmerTotal.category}</td>
                  {timePeriods.map(period => (
                    <React.Fragment key={`small-${period.key}`}>
                      <td className="border dark:border-slate-600 p-2 text-center text-amber-700 dark:text-amber-400">{smallFarmerTotal[`${period.key}_alp_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-amber-700 dark:text-amber-400">{(smallFarmerTotal[`${period.key}_alp_amount`] || 0).toLocaleString()}</td>
                      <td className="border dark:border-slate-600 p-2 text-center text-amber-800 dark:text-amber-300 bg-amber-100/30">{smallFarmerTotal[`${period.key}_madhyam_count`] || 0}</td>
                      <td className="border dark:border-slate-600 p-2 text-right font-mono text-amber-800 dark:text-amber-300 bg-amber-100/30">{(smallFarmerTotal[`${period.key}_madhyam_amount`] || 0).toLocaleString()}</td>
                    </React.Fragment>
                  ))}
                  <td className="border dark:border-slate-600 p-2 text-center text-amber-700 dark:text-amber-400">{smallFarmerTotal.overdueInterest_count || 0}</td>
                  <td className="border dark:border-slate-600 p-2 text-right font-mono text-amber-700 dark:text-amber-400">{(smallFarmerTotal.overdueInterest_amount || 0).toLocaleString()}</td>
                </tr>
                {/* Grand Total */}
                <tr className="bg-blue-600 text-white font-bold">
                  <td className="border border-blue-500 p-2 text-center"></td>
                  <td className="border border-blue-500 p-2">एकूण</td>
                  {timePeriods.map(period => (
                    <React.Fragment key={`grand-${period.key}`}>
                      <td className="border border-blue-500 p-2 text-center text-blue-900 bg-blue-100">{grandTotal[`${period.key}_alp_count`] || 0}</td>
                      <td className="border border-blue-500 p-2 text-right font-mono text-blue-900 bg-blue-100">{(grandTotal[`${period.key}_alp_amount`] || 0).toLocaleString()}</td>
                      <td className="border border-blue-500 p-2 text-center bg-blue-200 text-blue-900">{grandTotal[`${period.key}_madhyam_count`] || 0}</td>
                      <td className="border border-blue-500 p-2 text-right font-mono bg-blue-200 text-blue-900">{(grandTotal[`${period.key}_madhyam_amount`] || 0).toLocaleString()}</td>
                    </React.Fragment>
                  ))}
                  <td className="border border-blue-500 p-2 text-center">{grandTotal.overdueInterest_count || 0}</td>
                  <td className="border border-blue-500 p-2 text-right font-mono">{(grandTotal.overdueInterest_amount || 0).toLocaleString()}</td>
                </tr>
              </tbody>
            </table>

            {/* Summary Section - Inside scrollable container for mobile visibility */}
            <div className="mt-6 p-4 bg-slate-50 dark:bg-slate-900 border-t-4 border-blue-600">
              <h3 className="font-bold text-center mb-4 text-slate-700 dark:text-slate-300">सारांश (Summary)</h3>
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-200 dark:bg-slate-800">
                  <tr>
                    <th rowSpan={2} className="border dark:border-slate-600 p-2 font-bold">प्रकार</th>
                    <th colSpan={4} className="border dark:border-slate-600 p-2 font-bold text-center">एकूण कर्ज बाकी</th>
                    <th colSpan={4} className="border dark:border-slate-600 p-2 font-bold text-center">एकूण वरीत (Overdue)</th>
                  </tr>
                  <tr>
                    <th className="border dark:border-slate-600 p-1 font-medium bg-green-50 dark:bg-green-900/30 text-[10px] text-green-700">अल्प मुदत संख्या</th>
                    <th className="border dark:border-slate-600 p-1 font-medium bg-green-50 dark:bg-green-900/30 text-[10px] text-green-700">अल्प मुदत रक्कम</th>
                    <th className="border dark:border-slate-600 p-1 font-medium bg-blue-50 dark:bg-blue-900/30 text-[10px] text-blue-700">मध्यम मुदत संख्या</th>
                    <th className="border dark:border-slate-600 p-1 font-medium bg-blue-50 dark:bg-blue-900/30 text-[10px] text-blue-700">मध्यम मुदत रक्कम</th>
                    <th className="border dark:border-slate-600 p-1 font-medium bg-green-50 dark:bg-green-900/30 text-[10px] text-green-700">अल्प मुदत संख्या</th>
                    <th className="border dark:border-slate-600 p-1 font-medium bg-green-50 dark:bg-green-900/30 text-[10px] text-green-700">अल्प मुदत रक्कम</th>
                    <th className="border dark:border-slate-600 p-1 font-medium bg-blue-50 dark:bg-blue-900/30 text-[10px] text-blue-700">मध्यम मुदत संख्या</th>
                    <th className="border dark:border-slate-600 p-1 font-medium bg-blue-50 dark:bg-blue-900/30 text-[10px] text-blue-700">मध्यम मुदत रक्कम</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="hover:bg-slate-100 dark:hover:bg-slate-700">
                    <td className="border dark:border-slate-600 p-2 font-bold">आदिवासी घटक</td>
                    {/* Total Outstanding */}
                    <td className="border dark:border-slate-600 p-2 text-center text-green-700 bg-green-50/30">{tribalTotal.total_alp_count || 0}</td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-700 bg-green-50/30">{(tribalTotal.total_alp_amount || 0).toLocaleString()}</td>
                    <td className="border dark:border-slate-600 p-2 text-center text-blue-700 bg-blue-50/30">{tribalTotal.total_madhyam_count || 0}</td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-700 bg-blue-50/30">{(tribalTotal.total_madhyam_amount || 0).toLocaleString()}</td>

                    {/* Total Overdue */}
                    <td className="border dark:border-slate-600 p-2 text-center text-green-700 font-bold bg-green-50/50">
                      {(tribalTotal['1yr_alp_count'] || 0) + (tribalTotal['2yr_alp_count'] || 0) + (tribalTotal['3yr_alp_count'] || 0) +
                        (tribalTotal['4yr_alp_count'] || 0) + (tribalTotal['5yr_alp_count'] || 0) + (tribalTotal['above5yr_alp_count'] || 0)}
                    </td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-700 font-bold bg-green-50/50">
                      {((tribalTotal['1yr_alp_amount'] || 0) + (tribalTotal['2yr_alp_amount'] || 0) + (tribalTotal['3yr_alp_amount'] || 0) +
                        (tribalTotal['4yr_alp_amount'] || 0) + (tribalTotal['5yr_alp_amount'] || 0) + (tribalTotal['above5yr_alp_amount'] || 0)).toLocaleString()}
                    </td>
                    <td className="border dark:border-slate-600 p-2 text-center text-blue-700 font-bold bg-blue-50/50">
                      {(tribalTotal['1yr_madhyam_count'] || 0) + (tribalTotal['2yr_madhyam_count'] || 0) + (tribalTotal['3yr_madhyam_count'] || 0) +
                        (tribalTotal['4yr_madhyam_count'] || 0) + (tribalTotal['5yr_madhyam_count'] || 0) + (tribalTotal['above5yr_madhyam_count'] || 0)}
                    </td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-700 font-bold bg-blue-50/50">
                      {((tribalTotal['1yr_madhyam_amount'] || 0) + (tribalTotal['2yr_madhyam_amount'] || 0) + (tribalTotal['3yr_madhyam_amount'] || 0) +
                        (tribalTotal['4yr_madhyam_amount'] || 0) + (tribalTotal['5yr_madhyam_amount'] || 0) + (tribalTotal['above5yr_madhyam_amount'] || 0)).toLocaleString()}
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-100 dark:hover:bg-slate-700">
                    <td className="border dark:border-slate-600 p-2 font-bold">सर्व साधारण घटक</td>
                    {/* Total Outstanding */}
                    <td className="border dark:border-slate-600 p-2 text-center text-green-700 bg-green-50/30">{generalTotal.total_alp_count || 0}</td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-700 bg-green-50/30">{(generalTotal.total_alp_amount || 0).toLocaleString()}</td>
                    <td className="border dark:border-slate-600 p-2 text-center text-blue-700 bg-blue-50/30">{generalTotal.total_madhyam_count || 0}</td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-700 bg-blue-50/30">{(generalTotal.total_madhyam_amount || 0).toLocaleString()}</td>

                    {/* Total Overdue */}
                    <td className="border dark:border-slate-600 p-2 text-center text-green-700 font-bold bg-green-50/50">
                      {(generalTotal['1yr_alp_count'] || 0) + (generalTotal['2yr_alp_count'] || 0) + (generalTotal['3yr_alp_count'] || 0) +
                        (generalTotal['4yr_alp_count'] || 0) + (generalTotal['5yr_alp_count'] || 0) + (generalTotal['above5yr_alp_count'] || 0)}
                    </td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-700 font-bold bg-green-50/50">
                      {((generalTotal['1yr_alp_amount'] || 0) + (generalTotal['2yr_alp_amount'] || 0) + (generalTotal['3yr_alp_amount'] || 0) +
                        (generalTotal['4yr_alp_amount'] || 0) + (generalTotal['5yr_alp_amount'] || 0) + (generalTotal['above5yr_alp_amount'] || 0)).toLocaleString()}
                    </td>
                    <td className="border dark:border-slate-600 p-2 text-center text-blue-700 font-bold bg-blue-50/50">
                      {(generalTotal['1yr_madhyam_count'] || 0) + (generalTotal['2yr_madhyam_count'] || 0) + (generalTotal['3yr_madhyam_count'] || 0) +
                        (generalTotal['4yr_madhyam_count'] || 0) + (generalTotal['5yr_madhyam_count'] || 0) + (generalTotal['above5yr_madhyam_count'] || 0)}
                    </td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-700 font-bold bg-blue-50/50">
                      {((generalTotal['1yr_madhyam_amount'] || 0) + (generalTotal['2yr_madhyam_amount'] || 0) + (generalTotal['3yr_madhyam_amount'] || 0) +
                        (generalTotal['4yr_madhyam_amount'] || 0) + (generalTotal['5yr_madhyam_amount'] || 0) + (generalTotal['above5yr_madhyam_amount'] || 0)).toLocaleString()}
                    </td>
                  </tr>
                  <tr className="bg-blue-100 dark:bg-blue-900/30 font-bold">
                    <td className="border dark:border-slate-600 p-2">एकूण योगिदा</td>
                    {/* Total Outstanding */}
                    <td className="border dark:border-slate-600 p-2 text-center text-green-800">{grandTotal.total_alp_count || 0}</td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-800">{(grandTotal.total_alp_amount || 0).toLocaleString()}</td>
                    <td className="border dark:border-slate-600 p-2 text-center text-blue-800 bg-blue-200/50">{grandTotal.total_madhyam_count || 0}</td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-800 bg-blue-200/50">{(grandTotal.total_madhyam_amount || 0).toLocaleString()}</td>

                    {/* Total Overdue */}
                    <td className="border dark:border-slate-600 p-2 text-center text-green-800">
                      {(grandTotal['1yr_alp_count'] || 0) + (grandTotal['2yr_alp_count'] || 0) + (grandTotal['3yr_alp_count'] || 0) +
                        (grandTotal['4yr_alp_count'] || 0) + (grandTotal['5yr_alp_count'] || 0) + (grandTotal['above5yr_alp_count'] || 0)}
                    </td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-green-800">
                      {((grandTotal['1yr_alp_amount'] || 0) + (grandTotal['2yr_alp_amount'] || 0) + (grandTotal['3yr_alp_amount'] || 0) +
                        (grandTotal['4yr_alp_amount'] || 0) + (grandTotal['5yr_alp_amount'] || 0) + (grandTotal['above5yr_alp_amount'] || 0)).toLocaleString()}
                    </td>
                    <td className="border dark:border-slate-600 p-2 text-center text-blue-800 bg-blue-200/50">
                      {(grandTotal['1yr_madhyam_count'] || 0) + (grandTotal['2yr_madhyam_count'] || 0) + (grandTotal['3yr_madhyam_count'] || 0) +
                        (grandTotal['4yr_madhyam_count'] || 0) + (grandTotal['5yr_madhyam_count'] || 0) + (grandTotal['above5yr_madhyam_count'] || 0)}
                    </td>
                    <td className="border dark:border-slate-600 p-2 text-right font-mono text-blue-800 bg-blue-200/50">
                      {((grandTotal['1yr_madhyam_amount'] || 0) + (grandTotal['2yr_madhyam_amount'] || 0) + (grandTotal['3yr_madhyam_amount'] || 0) +
                        (grandTotal['4yr_madhyam_amount'] || 0) + (grandTotal['5yr_madhyam_amount'] || 0) + (grandTotal['above5yr_madhyam_amount'] || 0)).toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      );
    }

    if (activeSubTab === 'Loan Recovery Analysis') {
      const fyStart = new Date(activeStart);
      const fyEnd = new Date(activeEnd);
      const startYear = fyStart.getFullYear();

      const monthsConfig = [
        { name: 'एप्रिल (April)', monthIndex: 3 }, // April is 3 (0-indexed)
        { name: 'मे (May)', monthIndex: 4 },
        { name: 'जून (June)', monthIndex: 5 },
        { name: 'जुलै (July)', monthIndex: 6 },
        { name: 'ऑगस्ट (August)', monthIndex: 7 },
        { name: 'सप्टेंबर (September)', monthIndex: 8 },
        { name: 'ऑक्टोबर (October)', monthIndex: 9 },
        { name: 'नोव्हेंबर (November)', monthIndex: 10 },
        { name: 'डिसेंबर (December)', monthIndex: 11 },
        { name: 'जानेवारी (January)', monthIndex: 0 },
        { name: 'फेब्रुवारी (February)', monthIndex: 1 },
        { name: 'मार्च (March)', monthIndex: 2 }
      ];

      const analysisData = monthsConfig.map((mConfig, index) => {
        const year = mConfig.monthIndex >= 3 ? startYear : startYear + 1;
        
        // Month boundary dates
        const monthStart = new Date(year, mConfig.monthIndex, 1);
        const monthEnd = new Date(year, mConfig.monthIndex + 1, 0); // Last day of month

        // Find all Debit transactions of type Loan (Disbursements) during this specific month & year
        const monthTxnDisb = transactions.filter(t => {
          if (t.type !== 'Debit' || t.accountType !== 'Loan') return false;
          const d = new Date(t.date);
          return d >= monthStart && d <= monthEnd;
        });

        const monthTxnMemberIds = new Set(monthTxnDisb.map(t => t.memberId).filter(Boolean));

        // Find all legacy/imported disbursements during this specific month & year
        const monthLegacyDisb = members.filter(m => {
          if (!m.originalLoanDate) return false;
          const d = new Date(m.originalLoanDate);
          const isDateInMonth = d >= monthStart && d <= monthEnd;
          return isDateInMonth && (m.loanPrincipal || 0) > 0 && !monthTxnMemberIds.has(m.id);
        }).map(m => ({
          memberId: m.id,
          amount: m.loanPrincipal,
          date: m.originalLoanDate
        }));

        const monthDisbTxns = [...monthTxnDisb, ...monthLegacyDisb];

        const disbAmount = monthDisbTxns.reduce((sum, t) => sum + t.amount, 0);
        const uniqueMembers = new Set(monthDisbTxns.map(t => t.memberId).filter(Boolean));
        const memberCount = uniqueMembers.size;

        let totalRepayment = 0;
        let totalInterest = 0;
        let totalWaiver = 0;

        monthDisbTxns.forEach(disb => {
          if (!disb.memberId) return;

          // Find subsequent loan disbursement date for this member (if any) to prevent matching future loan repayments
          const subsequentDisb = transactions.filter(t => 
            t.memberId === disb.memberId &&
            t.type === 'Debit' &&
            t.accountType === 'Loan' &&
            t.date > disb.date
          ).sort((a, b) => a.date.localeCompare(b.date))[0];

          const limitDate = subsequentDisb ? new Date(subsequentDisb.date) : new Date('9999-12-31');

          // Find all repayments (Credits) made on or after this disbursement date and before subsequent loan disbursement
          const repayments = transactions.filter(t => 
            t.memberId === disb.memberId &&
            t.type === 'Credit' &&
            t.accountType === 'Loan' &&
            t.date >= disb.date &&
            new Date(t.date) < limitDate
          );

          // Separate regular payments from government waivers
          const regularRepayments = repayments.filter(t => !t.isGovtWaiver);
          const waiverRepayments = repayments.filter(t => t.isGovtWaiver);

          const prinPaid = regularRepayments.reduce((sum, t) =>
            sum + (t.principalPaid !== undefined ? t.principalPaid : Math.max(0, t.amount - (t.interestPaid || 0))), 0
          );
          const intPaid = regularRepayments.reduce((sum, t) => sum + (t.interestPaid || 0), 0);
          const waivedAmt = waiverRepayments.reduce((sum, t) => sum + (t.waivedAmount || t.amount), 0);

          totalRepayment += prinPaid;
          totalInterest += intPaid;
          totalWaiver += waivedAmt;
        });

        const balance = Math.max(0, disbAmount - totalRepayment - totalWaiver);
        const recoveryPercentage = disbAmount > 0 ? ((totalRepayment + totalWaiver) / disbAmount) * 100 : 0;

        return {
          id: index + 1,
          monthName: mConfig.name,
          memberCount,
          disbAmount,
          repayment: totalRepayment,
          interest: totalInterest,
          waiver: totalWaiver,
          balance,
          recoveryPercentage
        };
      });

      const analysisColumns: Column<any>[] = [
        { header: 'अ. क्र.', accessorKey: 'id', width: '50px' },
        { header: 'महिना (Month)', accessorKey: 'monthName', className: 'font-bold' },
        { header: 'सभासद संख्या', accessorKey: 'memberCount', className: 'text-center', render: (i) => i.memberCount || '-' },
        { header: 'कर्ज वाटप (₹)', accessorKey: 'disbAmount', render: (i) => i.disbAmount > 0 ? i.disbAmount.toLocaleString() : '-' },
        { header: 'मुद्दल वसुली (₹)', accessorKey: 'repayment', render: (i) => i.repayment > 0 ? i.repayment.toLocaleString() : '-' },
        { header: 'व्याज वसुली (₹)', accessorKey: 'interest', render: (i) => i.interest > 0 ? i.interest.toLocaleString() : '-' },
        { header: 'शासकीय कर्जमाफी (₹)', accessorKey: 'waiver', render: (i) => i.waiver > 0 ? i.waiver.toLocaleString() : '-' },
        { header: 'आजअखेर शिल्लक (₹)', accessorKey: 'balance', render: (i) => i.balance > 0 ? i.balance.toLocaleString() : '-' },
        { header: 'वसुली %', accessorKey: 'recoveryPercentage', render: (i) => `${i.recoveryPercentage.toFixed(2)}%` }
      ];

      return (
        <div className="flex flex-col gap-4 h-full w-full max-w-full min-w-0">
          {renderFYSelector()}
          {renderTabInfo('Loan Recovery Analysis')}
          <div className="flex-1 min-h-0">
            <ReportTable
              title={`मासिक कर्ज वाटप व वसुली विश्लेषण अहवाल (FY)`}
              columns={analysisColumns}
              data={analysisData}
              enableDateFilter={false}
              enableSearch={false}
            />
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Demand Register') {
      const {
        targetYear,
        demandData,
        largeStats,
        smallStats,
        totalStats1,
        adivasiStats,
        nonAdivasiStats,
        stTotalInterest,
        mtTotalInterest
      } = computeDemandRegisterData(members, transactions, settings, demandDate);

      const filteredDemandData = filterDemandRows(demandData);

      const demandColumns = [
        { header: 'अ. क्र.', accessorKey: 'memberNo', width: '60px' },
        {
          header: 'कर्जदार सभासदाचे नाव', accessorKey: 'name', className: 'font-bold text-blue-600 hover:underline',
          render: (item: any) => <span onClick={(e) => { e.stopPropagation(); handleMemberClick(item.id); }}>{item.name}</span>
        },
        { header: 'गाव', accessorKey: 'village' },
        { header: 'खाते पान क्र.', accessorKey: 'ledgerPageNo' },
        { header: 'चालू थकीत वर्ष', accessorKey: 'overdueYears', className: 'text-center' },
        { header: 'कर्ज प्रकार', accessorKey: 'loanType', className: 'text-center' },
        { header: 'कर्ज उचल तारीख', accessorKey: 'loanDate', render: (i: any) => i.loanDate.split('-').reverse().join('-') },
        { header: 'कर्ज बाकी रक्कम', accessorKey: 'principal', render: (i: any) => i.principal.toLocaleString() },
        { header: 'अमु थकीत मुद्दल', accessorKey: 'stOverduePrin', render: (i: any) => i.stOverduePrin ? i.stOverduePrin.toLocaleString() : '-' },
        { header: 'अमु चालू मुद्दल', accessorKey: 'stCurrentPrin', render: (i: any) => i.stCurrentPrin ? i.stCurrentPrin.toLocaleString() : '-' },
        { header: 'अमु थकीत व्याज', accessorKey: 'stOverdueInt', render: (i: any) => i.stOverdueInt ? i.stOverdueInt.toLocaleString() : '-' },
        { header: 'ममु थकीत मुद्दल', accessorKey: 'mtOverduePrin', render: (i: any) => i.mtOverduePrin ? i.mtOverduePrin.toLocaleString() : '-' },
        { header: 'ममु चालू मुद्दल', accessorKey: 'mtCurrentPrin', render: (i: any) => i.mtCurrentPrin ? i.mtCurrentPrin.toLocaleString() : '-' },
        { header: 'ममु थकीत व्याज', accessorKey: 'mtOverdueInt', render: (i: any) => i.mtOverdueInt ? i.mtOverdueInt.toLocaleString() : '-' },
        { header: 'एकूण कर्ज मागणी रक्कम', accessorKey: 'totalDemand', render: (i: any) => i.totalDemand.toLocaleString(), className: 'font-bold text-green-600' },
        { header: 'शेरा', accessorKey: 'remarks' }
      ];

      const renderDemandSummaryTable = () => {
        const fmtNum = (val: number) => val === 0 ? '-' : val.toLocaleString();
        
        return (
          <div className="flex flex-col gap-8 bg-white dark:bg-slate-800 p-6 rounded-2xl border dark:border-slate-700 shadow-lg overflow-y-auto overflow-x-auto max-h-[70vh] md:max-h-[75vh] mobile-scroll">
            {/* Header branding */}
            <div className="text-center border-b pb-4 mb-4 dark:border-slate-700">
              <h2 className="text-xl font-bold text-slate-800 dark:text-white">आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र.नं. १४२५</h2>
              <p className="text-sm font-semibold text-slate-600 dark:text-slate-400 mt-1">
                दिनांक {demandDate.split('-').reverse().join('/')} ची अमु /ममु /चालू /थकीत कर्ज बाकी /कर्ज मागणी ( गोषवारा ) सन {targetYear}-{String(targetYear + 1).substring(2)}
              </p>
            </div>

            {/* Table 1: Land Wise */}
            <div>
              <h3 className="text-md font-bold text-slate-800 dark:text-slate-200 mb-2">१. कृषक प्रकारानुसार वर्गीकरण (Classification by Farmer Type)</h3>
              <table className="w-full text-center border-collapse border border-slate-300 dark:border-slate-600 text-xs min-w-[900px]">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                    <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-2">अ. क्र.</th>
                    <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-2">कृषकाचे प्रकार</th>
                    <th colSpan={4} className="border border-slate-300 dark:border-slate-600 p-1">एकूण कर्ज बाकी रक्कम</th>
                    <th colSpan={6} className="border border-slate-300 dark:border-slate-600 p-1">दि. {demandDate.split('-').reverse().join('/')} ची अमु कर्ज मागणी</th>
                    <th colSpan={6} className="border border-slate-300 dark:border-slate-600 p-1">दि. {demandDate.split('-').reverse().join('/')} ची ममु कर्ज मागणी</th>
                    <th colSpan={6} className="border border-slate-300 dark:border-slate-600 p-1">दि. {demandDate.split('-').reverse().join('/')} ची अमु/ममु एकूण कर्ज मागणी</th>
                  </tr>
                  <tr className="bg-slate-50 dark:bg-slate-750 text-slate-700 dark:text-slate-300">
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">अल्प मुदती</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">मध्यम मुदती</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">थकीत</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">चालु</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">एकुण</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">थकीत</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">चालु</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">एकुण</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">थकीत</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">चालु</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">एकुण</th>
                  </tr>
                  <tr className="bg-slate-50 dark:bg-slate-750 text-slate-600 dark:text-slate-400 text-[10px]">
                    {Array(11).fill(0).map((_, i) => (
                      <React.Fragment key={i}>
                        <th className="border border-slate-300 dark:border-slate-600 p-1 font-normal">सभा.</th>
                        <th className="border border-slate-300 dark:border-slate-600 p-1 font-normal">रक्कम</th>
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-slate-800 dark:text-slate-200">
                  {/* Row 1: Large */}
                  <tr>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">१</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold text-left bg-green-50/20">मोठे कृषक</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{largeStats.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(largeStats.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{largeStats.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(largeStats.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{largeStats.stOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(largeStats.stOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{largeStats.stCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(largeStats.stCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{largeStats.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(largeStats.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{largeStats.mtOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(largeStats.mtOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{largeStats.mtCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(largeStats.mtCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{largeStats.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(largeStats.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{largeStats.combOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(largeStats.combOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{largeStats.combCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(largeStats.combCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{largeStats.combTotalCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(largeStats.combTotalAmount)}</td>
                  </tr>
                  {/* Row 2: Small */}
                  <tr>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">२</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold text-left bg-green-50/20">लघु कृषक</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{smallStats.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(smallStats.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{smallStats.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(smallStats.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{smallStats.stOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(smallStats.stOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{smallStats.stCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(smallStats.stCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{smallStats.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(smallStats.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{smallStats.mtOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(smallStats.mtOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{smallStats.mtCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(smallStats.mtCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{smallStats.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(smallStats.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{smallStats.combOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(smallStats.combOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{smallStats.combCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(smallStats.combCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{smallStats.combTotalCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(smallStats.combTotalAmount)}</td>
                  </tr>
                  {/* Totals */}
                  <tr className="bg-slate-100 dark:bg-slate-700/60 font-bold">
                    <td colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2 text-center">एकुण बेरीज</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.combOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.combOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.combCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.combCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{totalStats1.combTotalCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(totalStats1.combTotalAmount)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Table 2: Caste wise */}
            <div>
              <h3 className="text-md font-bold text-slate-800 dark:text-slate-200 mb-2">२. प्रवर्गानुसार वर्गीकरण (Classification by Category)</h3>
              <table className="w-full text-center border-collapse border border-slate-300 dark:border-slate-600 text-xs min-w-[900px]">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                    <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-2">अ. क्र.</th>
                    <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-2">कृषकाचे प्रकार</th>
                    <th colSpan={4} className="border border-slate-300 dark:border-slate-600 p-1">एकूण कर्ज बाकी रक्कम</th>
                    <th colSpan={6} className="border border-slate-300 dark:border-slate-600 p-1">दि. {demandDate.split('-').reverse().join('/')} ची अमु कर्ज मागणी</th>
                    <th colSpan={6} className="border border-slate-300 dark:border-slate-600 p-1">दि. {demandDate.split('-').reverse().join('/')} ची ममु कर्ज मागणी</th>
                    <th colSpan={6} className="border border-slate-300 dark:border-slate-600 p-1">दि. {demandDate.split('-').reverse().join('/')} ची अमु/ममु एकूण कर्ज मागणी</th>
                  </tr>
                  <tr className="bg-slate-50 dark:bg-slate-750 text-slate-700 dark:text-slate-300">
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">अल्प मुदती</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">मध्यम मुदती</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">थकीत</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">चालु</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">एकुण</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">थकीत</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">चालु</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">एकुण</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">थकीत</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">चालु</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">एकुण</th>
                  </tr>
                  <tr className="bg-slate-50 dark:bg-slate-750 text-slate-600 dark:text-slate-400 text-[10px]">
                    {Array(11).fill(0).map((_, i) => (
                      <React.Fragment key={i}>
                        <th className="border border-slate-300 dark:border-slate-600 p-1 font-normal">सभा.</th>
                        <th className="border border-slate-300 dark:border-slate-600 p-1 font-normal">रक्कम</th>
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-slate-800 dark:text-slate-200">
                  {/* Row 1: Adivasi */}
                  <tr>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">१</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold text-left bg-blue-50/20">आदिवासी कृषक</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{adivasiStats.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(adivasiStats.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{adivasiStats.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(adivasiStats.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{adivasiStats.stOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(adivasiStats.stOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{adivasiStats.stCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(adivasiStats.stCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{adivasiStats.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(adivasiStats.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{adivasiStats.mtOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(adivasiStats.mtOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{adivasiStats.mtCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(adivasiStats.mtCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{adivasiStats.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(adivasiStats.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{adivasiStats.combOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(adivasiStats.combOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{adivasiStats.combCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(adivasiStats.combCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{adivasiStats.combTotalCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(adivasiStats.combTotalAmount)}</td>
                  </tr>
                  {/* Row 2: Non Adivasi */}
                  <tr>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">२</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold text-left bg-blue-50/20">गैर-आदिवासी कृषक</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{nonAdivasiStats.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(nonAdivasiStats.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{nonAdivasiStats.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(nonAdivasiStats.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{nonAdivasiStats.stOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(nonAdivasiStats.stOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{nonAdivasiStats.stCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(nonAdivasiStats.stCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{nonAdivasiStats.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(nonAdivasiStats.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{nonAdivasiStats.mtOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(nonAdivasiStats.mtOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{nonAdivasiStats.mtCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(nonAdivasiStats.mtCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{nonAdivasiStats.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(nonAdivasiStats.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{nonAdivasiStats.combOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(nonAdivasiStats.combOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{nonAdivasiStats.combCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(nonAdivasiStats.combCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{nonAdivasiStats.combTotalCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(nonAdivasiStats.combTotalAmount)}</td>
                  </tr>
                  {/* Totals */}
                  <tr className="bg-slate-100 dark:bg-slate-700/60 font-bold">
                    <td colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2 text-center">एकुण</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.combOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.combOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.combCurrentCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.combCurrentAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">{totalStats1.combTotalCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono font-bold">{fmtNum(totalStats1.combTotalAmount)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Table 3: Term wise */}
            <div className="max-w-xl">
              <h3 className="text-md font-bold text-slate-800 dark:text-slate-200 mb-2">३. मुदतीनुसार वर्गीकरण (Classification by Term)</h3>
              <table className="w-full text-center border-collapse border border-slate-300 dark:border-slate-600 text-xs">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold">
                    <th className="border border-slate-300 dark:border-slate-600 p-2">अ. क्र.</th>
                    <th className="border border-slate-300 dark:border-slate-600 p-2">कृषकाचे प्रकार</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">एकूण कर्ज बाकी रक्कम</th>
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1">एकूण थकीत रक्कम</th>
                    <th className="border border-slate-300 dark:border-slate-600 p-2">एकूण व्याज</th>
                  </tr>
                  <tr className="bg-slate-50 dark:bg-slate-750 text-slate-600 dark:text-slate-400 text-[10px]">
                    <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1"></th>
                    <th className="border border-slate-300 dark:border-slate-600 p-1 font-normal">सभा.</th>
                    <th className="border border-slate-300 dark:border-slate-600 p-1 font-normal">रक्कम</th>
                    <th className="border border-slate-300 dark:border-slate-600 p-1 font-normal">सभा.</th>
                    <th className="border border-slate-300 dark:border-slate-600 p-1 font-normal">रक्कम</th>
                    <th className="border border-slate-300 dark:border-slate-600 p-1 font-normal">रक्कम</th>
                  </tr>
                </thead>
                <tbody className="text-slate-800 dark:text-slate-200">
                  {/* Row 1: ST */}
                  <tr>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">१</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold text-left bg-purple-50/20">अल्प मुदती</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono text-right text-red-600 font-semibold">{fmtNum(stTotalInterest)}</td>
                  </tr>
                  {/* Row 2: MT */}
                  <tr>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold">२</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-bold text-left bg-purple-50/20">मध्यम मुदती</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.mtOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.mtOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono text-right text-red-600 font-semibold">{fmtNum(mtTotalInterest)}</td>
                  </tr>
                  {/* Totals */}
                  <tr className="bg-slate-100 dark:bg-slate-700/60 font-bold">
                    <td colSpan={2} className="border border-slate-300 dark:border-slate-600 p-2 text-center">एकुण</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stCount + totalStats1.mtCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stAmount + totalStats1.mtAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2">{totalStats1.stOverdueCount + totalStats1.mtOverdueCount}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono">{fmtNum(totalStats1.stOverdueAmount + totalStats1.mtOverdueAmount)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-2 font-mono text-right text-red-600 font-bold">{fmtNum(stTotalInterest + mtTotalInterest)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        );
      };

      const handleExportDemandSummaryExcel = async () => {
        const ws = buildDemandSummarySheet({
          demandDate,
          targetYear,
          largeStats,
          smallStats,
          totalStats1,
          adivasiStats,
          nonAdivasiStats,
          stTotalInterest,
          mtTotalInterest
        });
        const wb = XLSXStyle.utils.book_new();
        XLSXStyle.utils.book_append_sheet(wb, ws, 'Goshwara_Summary');
        await saveWorkbookBlob(wb, `Karj_Magani_Goshwara_${demandDate}.xlsx`);
      };

      const handleExportDemandDetailedExcel = async () => {
        if (filteredDemandData.length === 0) {
          alert('डाउनलोड करण्यासाठी कोणतीही माहिती उपलब्ध नाही.');
          return;
        }
        const ws = buildDemandDetailedSheet(filteredDemandData, demandDate, targetYear, demandFilter);
        const wb = XLSXStyle.utils.book_new();
        XLSXStyle.utils.book_append_sheet(wb, ws, 'Karj_Magani_Yadi');
        await saveWorkbookBlob(wb, `Karj_Magani_Yadi_${demandDate}.xlsx`);
      };

      const handleExportDemandCombinedExcel = async () => {
        const detailRows = filteredDemandData.length > 0 ? filteredDemandData : demandData;
        if (detailRows.length === 0) {
          alert('डाउनलोड करण्यासाठी कोणतीही माहिती उपलब्ध नाही.');
          return;
        }
        const wb = XLSXStyle.utils.book_new();
        const wsDetailed = buildDemandDetailedSheet(detailRows, demandDate, targetYear, demandFilter);
        const wsSummary = buildDemandSummarySheet({
          demandDate,
          targetYear,
          largeStats,
          smallStats,
          totalStats1,
          adivasiStats,
          nonAdivasiStats,
          stTotalInterest,
          mtTotalInterest
        });
        XLSXStyle.utils.book_append_sheet(wb, wsDetailed, 'Karj_Magani_Yadi');
        XLSXStyle.utils.book_append_sheet(wb, wsSummary, 'Goshwara_Summary');
        await saveWorkbookBlob(wb, `Karj_Magani_And_Goshwara_${demandDate}.xlsx`);
      };

      return (
        <div className="flex flex-col gap-3 min-h-0">
          <div className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-sm border dark:border-slate-700 flex flex-col gap-2.5 print:hidden">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 w-full sm:w-auto">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">मागणी यादी तारीख (Report Date):</span>
                <input
                  type="date"
                  value={demandDate}
                  onChange={(e) => setDemandDate(e.target.value)}
                  className="w-full sm:w-auto px-3 py-2 sm:py-1.5 text-xs font-bold border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 w-full sm:w-auto">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">सभासद प्रकार (Filter):</span>
                <select
                  value={demandFilter}
                  onChange={(e) => setDemandFilter(e.target.value as 'all' | 'current' | 'overdue')}
                  className="w-full sm:w-auto px-3 py-2 sm:py-1.5 text-xs font-bold border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">सर्व कर्जदार सभासद (All)</option>
                  <option value="current">फक्त चालू सभासद - चालू आर्थिक वर्ष (Current FY)</option>
                  <option value="overdue">फक्त थकीत सभासद (Overdue Only)</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
              <button
                onClick={() => setShowDemandSummary(!showDemandSummary)}
                className="w-full sm:w-auto justify-center px-3.5 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all shadow bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2"
              >
                <FileText size={16} />
                {showDemandSummary ? 'तपशीलवार यादी (Detailed)' : 'गोषवारा अहवाल (Summary)'}
              </button>
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
                <button
                  onClick={showDemandSummary ? handleExportDemandSummaryExcel : handleExportDemandDetailedExcel}
                  className="justify-center px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all shadow bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
                >
                  <Download size={16} />
                  Excel Export
                </button>
                <button
                  onClick={handleExportDemandCombinedExcel}
                  className="justify-center px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all shadow bg-teal-600 hover:bg-teal-700 text-white flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
                  title="कर्ज मागणी यादी आणि गोषवारा दोन्ही शीट्स एकाच Excel फाईलमध्ये डाउनलोड करा"
                >
                  <FileSpreadsheet size={16} />
                  <span>Combined Excel</span>
                  <span className="hidden sm:inline"> (यादी + गोषवारा)</span>
                </button>
              </div>
            </div>
            <div className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              * ही कर्ज मागणी यादी निवडलेल्या तारखेपर्यंतची आर्थिक वर्षानुसार थकबाकी व चालू कर्जाचा तपशील दर्शवते.
            </div>
          </div>
          <div className="flex-1 min-h-0">
            {showDemandSummary ? renderDemandSummaryTable() : (
              <ReportTable
                title={`अमु/ममु/चालू/थकीत कर्ज बाकी व कर्ज मागणी यादी (सन ${targetYear}-${String(targetYear + 1).substring(2)})`}
                columns={demandColumns}
                data={filteredDemandData}
                onRowClick={(item) => handleMemberClick(item.id)}
                enableDateFilter={false}
              />
            )}
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Crop-wise 7/12') {
      const displayData = members.map((m, idx) => {
        const ratePerAcre = settings.nclRatePerAcre || 32000;
        const landVal = parseFloat(m.landArea || '0') || 0;
        const limit = landVal * ratePerAcre;
        
        return {
          id: m.id,
          idx: idx + 1,
          memberNo: m.memberNo,
          name: m.name,
          village: m.village,
          landArea: landVal.toFixed(2),
          cropSown: 'धान (Paddy) / सोयाबीन',
          limit: limit
        };
      });

      const columns = [
        { header: 'अ.क्र.', accessorKey: 'idx', width: '60px' },
        { header: 'सभासद क्र.', accessorKey: 'memberNo' },
        { header: 'नाव', accessorKey: 'name' },
        { header: 'गाव', accessorKey: 'village' },
        { header: 'आराजी / क्षेत्र (Ha.R)', accessorKey: 'landArea' },
        { header: 'पीक पेरा (Crop Sown)', accessorKey: 'cropSown' },
        { header: 'कर्ज मर्यादा (₹)', accessorKey: 'limit', render: (i: any) => i.limit.toLocaleString() }
      ];

      return (
        <div className="flex flex-col gap-4 h-full min-h-0">
          <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
            <h3 className="font-bold text-amber-800 dark:text-amber-400 text-lg mb-1">७/१२ आणि ८-अ नुसार पीक पेरा अहवाल</h3>
            <p className="text-sm text-amber-700 dark:text-amber-500">सभासदांचे शेती क्षेत्र आणि त्यानुसार त्यांची पिके व कर्जमर्यादा.</p>
          </div>
          <div className="flex-1 min-h-0">
            <ReportTable 
              title="पीक पेरा अहवाल" 
              columns={columns} 
              data={displayData} 
              onRowClick={(item) => handleMemberClick(item.id)} 
              enableDateFilter={false} 
            />
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-4 h-full min-h-0">
        {renderTabInfo(activeSubTab === 'Recovery Report' ? 'Recovery Report' : activeSubTab)}
        <div className="flex-1 min-h-0">
          <ReportTable title={`${activeSubTab} Report`} columns={columns} data={displayData} onRowClick={(item) => handleMemberClick(item.id)} enableDateFilter={false} />
        </div>
      </div>
    );
  };

  const renderMembership = () => {
    if (activeSubTab === 'Shares Capital') {
      const getSharesForMember = (m: any) => {
        if (sharesPeriod === 'today') {
          return m.shareBalance || 0;
        }
        const fyStart = settings.financialYearStart || '2026-04-01';
        const fyYear = new Date(fyStart).getFullYear();
        const cutoffDate = sharesPeriod === 'current_fy' ? `${fyYear + 1}-03-31` : `${fyYear}-03-31`;
        
        if (m.membershipDate && m.membershipDate > cutoffDate) {
          return 0;
        }
        
        let balance = m.shareBalance || 0;
        const txnsAfter = transactions.filter(t => 
          t.memberId === m.id && 
          t.accountType === 'Shares' && 
          t.date > cutoffDate
        );
        txnsAfter.forEach(t => {
          if (t.type === 'Credit') balance -= t.amount;
          else if (t.type === 'Debit') balance += t.amount;
        });
        return balance;
      };

      // Filter members who have shares > 0 and apply quick/custom filters, and sort numerically by memberNo
      const sharesMembers = members
        .map(m => ({
          ...m,
          tempShareBalance: getSharesForMember(m)
        }))
        .filter(m => m.tempShareBalance > 0)
        .filter(m => {
          const balance = m.tempShareBalance;
          
          if (sharesQuickFilter !== 'all') {
            if (sharesQuickFilter === '10') return balance === 10;
            if (sharesQuickFilter === '17') return balance === 17;
            if (sharesQuickFilter === '120') return balance === 120;
            if (sharesQuickFilter === '199') return balance === 199;
            if (sharesQuickFilter === '200') return balance === 200;
            if (sharesQuickFilter === '300') return balance === 300;
            if (sharesQuickFilter === '500') return balance === 500;
            if (sharesQuickFilter === '517') return balance === 517;
            if (sharesQuickFilter === '1000') return balance === 1000;
            if (sharesQuickFilter === 'above200') return balance > 200;
            if (sharesQuickFilter === 'above500') return balance > 500;
            if (sharesQuickFilter === 'above1000') return balance > 1000;
          }
          
          if (sharesMinAmount !== '' && balance < sharesMinAmount) return false;
          if (sharesMaxAmount !== '' && balance > sharesMaxAmount) return false;
          
          return true;
        })
        .sort((a, b) => {
          const numA = parseInt(a.memberNo.replace(/\D/g, '')) || 0;
          const numB = parseInt(b.memberNo.replace(/\D/g, '')) || 0;
          if (numA !== numB) return numA - numB;
          return a.memberNo.localeCompare(b.memberNo);
        });

      const halfLength = Math.ceil(sharesMembers.length / 2);
      const leftHalf = sharesMembers.slice(0, halfLength);
      const rightHalf = sharesMembers.slice(halfLength);

      const leftTotal = leftHalf.reduce((sum, m) => sum + m.tempShareBalance, 0);
      const rightTotal = rightHalf.reduce((sum, m) => sum + m.tempShareBalance, 0);

      const handleSharesCapitalExport = () => {
        const ws: any = {};
        const merges: any[] = [];

        // Styles
        const titleStyle = { font: { name: 'Calibri', sz: 14, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
        const subtitleStyleLeft = { font: { name: 'Calibri', sz: 11, bold: true }, alignment: { horizontal: 'left', vertical: 'center' } };
        const subtitleStyleRight = { font: { name: 'Calibri', sz: 11, bold: true }, alignment: { horizontal: 'right', vertical: 'center' } };
        const headerStyle = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, fill: { fgColor: { rgb: 'E2E8F0' } }, border: { top: { style: 'thin', color: { rgb: '000000' } }, bottom: { style: 'thin', color: { rgb: '000000' } }, left: { style: 'thin', color: { rgb: '000000' } }, right: { style: 'thin', color: { rgb: '000000' } } } };
        const cellCenter = { font: { name: 'Calibri', sz: 9 }, alignment: { horizontal: 'center', vertical: 'center' }, border: { top: { style: 'thin', color: { rgb: 'D3D3D3' } }, bottom: { style: 'thin', color: { rgb: 'D3D3D3' } }, left: { style: 'thin', color: { rgb: 'D3D3D3' } }, right: { style: 'thin', color: { rgb: 'D3D3D3' } } } };
        const cellLeft = { font: { name: 'Calibri', sz: 9 }, alignment: { horizontal: 'left', vertical: 'center' }, border: { top: { style: 'thin', color: { rgb: 'D3D3D3' } }, bottom: { style: 'thin', color: { rgb: 'D3D3D3' } }, left: { style: 'thin', color: { rgb: 'D3D3D3' } }, right: { style: 'thin', color: { rgb: 'D3D3D3' } } } };
        const cellRight = { font: { name: 'Calibri', sz: 9 }, alignment: { horizontal: 'right', vertical: 'center' }, border: { top: { style: 'thin', color: { rgb: 'D3D3D3' } }, bottom: { style: 'thin', color: { rgb: 'D3D3D3' } }, left: { style: 'thin', color: { rgb: 'D3D3D3' } }, right: { style: 'thin', color: { rgb: 'D3D3D3' } } } };
        const totalStyle = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'right', vertical: 'center' }, fill: { fgColor: { rgb: 'F1F5F9' } }, border: { top: { style: 'thin', color: { rgb: '000000' } }, bottom: { style: 'double', color: { rgb: '000000' } }, left: { style: 'thin', color: { rgb: '000000' } }, right: { style: 'thin', color: { rgb: '000000' } } } };
        const totalLabelStyle = { font: { name: 'Calibri', sz: 9, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, fill: { fgColor: { rgb: 'F1F5F9' } }, border: { top: { style: 'thin', color: { rgb: '000000' } }, bottom: { style: 'double', color: { rgb: '000000' } }, left: { style: 'thin', color: { rgb: '000000' } }, right: { style: 'thin', color: { rgb: '000000' } } } };

        const setCell = (r: number, c: number, val: any, style: any = {}, z: string | null = null) => {
          const cellRef = XLSXStyle.utils.encode_cell({ r, c });
          ws[cellRef] = { v: val, t: typeof val === 'number' ? 'n' : 's', s: style };
          if (z) ws[cellRef].z = z;
        };

        // Header Title (A1:N1 merged)
        merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 13 } });
        setCell(0, 0, "आदिवासी विविध कार्यकारी सहकारी संस्था मयो. ईळदा र. नं. १४२५ विकास खंड- अर्जुनी/मोरगांव", titleStyle);
        for(let c=1; c<14; c++) setCell(0, c, "");

        // Subtitles (Row 2)
        merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 6 } });
        let periodTitle = "हिस्से यादी";
        if (sharesPeriod === 'today') periodTitle = "हिस्से यादी (आज अखेर)";
        else if (sharesPeriod === 'current_fy') periodTitle = "हिस्से यादी (चालू आर्थिक वर्ष)";
        else periodTitle = "हिस्से यादी (मागील आर्थिक वर्ष)";
        setCell(1, 0, periodTitle, subtitleStyleLeft);
        for(let c=1; c<=6; c++) setCell(1, c, "");

        merges.push({ s: { r: 1, c: 7 }, e: { r: 1, c: 13 } });
        const curYear = new Date(activeEnd).getFullYear();
        setCell(1, 7, `सन:- ${curYear - 1}-${String(curYear).slice(2)}`, subtitleStyleRight);
        for(let c=8; c<14; c++) setCell(1, c, "");

        // Table Headers (Row 3)
        const leftHeaders = ["अ. क्र.", "सभासदाचे नाव", "गाव", "Gender", "Cast", "सभासद क्रमांक", "हिस्से रक्कम"];
        const rightHeaders = ["अ. क्र.", "सभासदाचे नाव", "गाव", "Gender", "Cast", "सभासद क्रमांक", "हिस्से रक्कम"];

        leftHeaders.forEach((h, c) => setCell(2, c, h, headerStyle));
        rightHeaders.forEach((h, c) => setCell(2, c + 7, h, headerStyle));

        // Data Rows
        for (let i = 0; i < halfLength; i++) {
          const r = 3 + i;
          const leftItem = leftHalf[i];
          const rightItem = rightHalf[i];

          // Left Half
          if (leftItem) {
            setCell(r, 0, i + 1, cellCenter);
            setCell(r, 1, leftItem.name, cellLeft);
            setCell(r, 2, leftItem.village, cellLeft);
            setCell(r, 3, leftItem.gender, cellCenter);
            setCell(r, 4, leftItem.category || 'GEN', cellCenter);
            setCell(r, 5, leftItem.memberNo, cellCenter);
            setCell(r, 6, leftItem.tempShareBalance || 0, cellRight, '#,##,##0');
          } else {
            for(let c=0; c<7; c++) setCell(r, c, "", cellCenter);
          }

          // Right Half
          if (rightItem) {
            setCell(r, 7, halfLength + i + 1, cellCenter);
            setCell(r, 8, rightItem.name, cellLeft);
            setCell(r, 9, rightItem.village, cellLeft);
            setCell(r, 10, rightItem.gender, cellCenter);
            setCell(r, 11, rightItem.category || 'GEN', cellCenter);
            setCell(r, 12, rightItem.memberNo, cellCenter);
            setCell(r, 13, rightItem.tempShareBalance || 0, cellRight, '#,##,##0');
          } else {
            for(let c=7; c<14; c++) setCell(r, c, "", cellCenter);
          }
        }

        // Totals Row
        const totalRowIdx = 3 + halfLength;
        for(let c=0; c<6; c++) setCell(totalRowIdx, c, "", totalLabelStyle);
        setCell(totalRowIdx, 6, leftTotal, totalStyle, '#,##,##0');

        for(let c=7; c<13; c++) setCell(totalRowIdx, c, "", totalLabelStyle);
        setCell(totalRowIdx, 13, rightTotal, totalStyle, '#,##,##0');

        ws['!merges'] = merges;
        ws['!cols'] = [
          { wch: 6 },  { wch: 22 }, { wch: 12 }, { wch: 8 }, { wch: 8 }, { wch: 12 }, { wch: 12 }, // Left half
          { wch: 6 },  { wch: 22 }, { wch: 12 }, { wch: 8 }, { wch: 8 }, { wch: 12 }, { wch: 12 }  // Right half
        ];
        ws['!ref'] = `A1:N${totalRowIdx + 1}`;

        const wb = XLSXStyle.utils.book_new();
        XLSXStyle.utils.book_append_sheet(wb, ws, "Shares List");

        const excelBuffer = XLSXStyle.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        downloadBlob(blob, `Shares_Capital_Report_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
      };

      const handleSharesCapitalImportTemplate = () => {
        const ws: any = {};
        
        const headerStyle = { font: { name: 'Calibri', sz: 10, bold: true }, fill: { fgColor: { rgb: 'E2EFDA' } }, alignment: { horizontal: 'center', vertical: 'center' }, border: { top: { style: 'thin', color: { rgb: '000000' } }, bottom: { style: 'thin', color: { rgb: '000000' } }, left: { style: 'thin', color: { rgb: '000000' } }, right: { style: 'thin', color: { rgb: '000000' } } } };
        const cellStyle = { font: { name: 'Calibri', sz: 10 }, border: { top: { style: 'thin', color: { rgb: 'D3D3D3' } }, bottom: { style: 'thin', color: { rgb: 'D3D3D3' } }, left: { style: 'thin', color: { rgb: 'D3D3D3' } }, right: { style: 'thin', color: { rgb: 'D3D3D3' } } } };
        
        const headers = ["सभासद क्रमांक (Member No)", "नाव (Name)", "चालू हिस्से रक्कम (Current Shares)", "नवीन हिस्से जमा (Add New Shares)"];
        headers.forEach((h, i) => {
          ws[XLSXStyle.utils.encode_cell({ r: 0, c: i })] = { v: h, t: 's', s: headerStyle };
        });

        const sortedMembersList = [...members].sort((a, b) => (parseInt(a.memberNo) || 0) - (parseInt(b.memberNo) || 0));
        sortedMembersList.forEach((m, idx) => {
          const r = idx + 1;
          ws[XLSXStyle.utils.encode_cell({ r, c: 0 })] = { v: m.memberNo, t: 's', s: cellStyle };
          ws[XLSXStyle.utils.encode_cell({ r, c: 1 })] = { v: m.name, t: 's', s: cellStyle };
          ws[XLSXStyle.utils.encode_cell({ r, c: 2 })] = { v: m.shareBalance || 0, t: 'n', s: cellStyle };
          ws[XLSXStyle.utils.encode_cell({ r, c: 3 })] = { v: "", t: 's', s: cellStyle };
        });

        ws['!ref'] = `A1:D${sortedMembersList.length + 1}`;
        ws['!cols'] = [{ wch: 25 }, { wch: 30 }, { wch: 25 }, { wch: 30 }];

        const wb = XLSXStyle.utils.book_new();
        XLSXStyle.utils.book_append_sheet(wb, ws, "Shares_Template");

        const excelBuffer = XLSXStyle.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        downloadBlob(blob, `Shares_Import_Template.xlsx`);
      };

      const handleSharesCapitalImport = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setImportPendingFile(file);
        setImportPaymentMode('Cash');
        setImportSelectedBankId('');

        setImportCallback(() => (mode: 'Cash' | 'Bank', bankId: string) => {
          const reader = new FileReader();
          reader.onload = (evt) => {
            try {
              const data = new Uint8Array(evt.target?.result as ArrayBuffer);
              const workbook = XLSX.read(data, { type: 'array' });
              const sheetName = workbook.SheetNames[0];
              const worksheet = workbook.Sheets[sheetName];
              const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];

              if (rows.length <= 1) {
                alert("Excel फाईल रिकामी आहे.");
                return;
              }

              const headers = (rows[0] || []).map(h => String(h || '').toLowerCase());
              const memberNoIdx = headers.findIndex(h => h.includes("सभासद क्रमांक") || h.includes("member no") || h.includes("memberno"));
              const sharesAddIdx = headers.findIndex(h => h.includes("नवीन हिस्से") || h.includes("add new shares") || h.includes("sharesadd") || h.includes("add shares"));

              if (memberNoIdx === -1 || sharesAddIdx === -1) {
                alert("Excel शीटमध्ये 'सभासद क्रमांक (Member No)' किंवा 'नवीन हिस्से जमा (Add New Shares)' हे रकाने सापडले नाहीत. कृपया रकान्याचे नाव बदलू नका.");
                return;
              }

              let updatedCount = 0;
              let totalAmountAdded = 0;
              const updatedMembersList = [...members];
              const newTransactions: any[] = [];

              for (let i = 1; i < rows.length; i++) {
                const row = rows[i];
                if (!row || row.length <= Math.max(memberNoIdx, sharesAddIdx)) continue;

                const memberNo = String(row[memberNoIdx] || '').trim();
                const newSharesAddedVal = parseFloat(String(row[sharesAddIdx] || '').trim());

                if (memberNo && !isNaN(newSharesAddedVal) && newSharesAddedVal > 0) {
                  const mIdx = updatedMembersList.findIndex(m => String(m.memberNo).trim() === memberNo);
                  if (mIdx !== -1) {
                    const memberObj = updatedMembersList[mIdx];
                    const updatedMember = {
                      ...memberObj,
                      shareBalance: (memberObj.shareBalance || 0) + newSharesAddedVal
                    };
                    updatedMembersList[mIdx] = updatedMember;

                    const txnId = `txn-share-import-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 4)}`;
                    const newTxn = {
                      id: txnId,
                      memberId: memberObj.id,
                      type: 'Credit' as any,
                      accountType: 'Shares' as any,
                      amount: newSharesAddedVal,
                      date: format(new Date(), 'yyyy-MM-dd'),
                      details: `Excel Import: हिस्से जमा (${mode === 'Bank' ? 'बँक व्यवहार' : 'रोख'}) (Shares Added: ₹${newSharesAddedVal})`,
                      remarks: `Shares Import`,
                      bankId: mode === 'Bank' ? bankId : undefined
                    };
                    newTransactions.push(newTxn);

                    updatedCount++;
                    totalAmountAdded += newSharesAddedVal;
                  }
                }
              }

              if (updatedCount > 0) {
                updateMembers(updatedMembersList);
                setTransactions(prev => [...prev, ...newTransactions]);

                if (mode === 'Bank' && bankId) {
                  setSocietyBanks(prev => prev.map(b => {
                    if (b.id === bankId) {
                      return { ...b, balance: b.balance + totalAmountAdded };
                    }
                    return b;
                  }));
                }

                alert(`यशस्वीरित्या ${updatedCount} सभासदांचे हिस्से जमा केले! एकूण हिस्से बेरीज: ₹${totalAmountAdded.toLocaleString()} (${mode === 'Bank' ? 'बँक खात्यात जमा' : 'रोख जमा'})`);
              } else {
                alert("Excel शीटमध्ये कोणतीही नवीन हिस्से रक्कम सापडली नाही.");
              }
            } catch (err: any) {
              console.error("Shares Import Error:", err);
              alert("Excel फाईल वाचताना त्रुटी आली. कृपया योग्य टेम्प्लेट वापरा.");
            } finally {
              setShowImportModeModal(false);
              setImportPendingFile(null);
              setImportCallback(null);
            }
          };
          reader.readAsArrayBuffer(file);
        });

        setShowImportModeModal(true);
      };

      return (
        <div className="flex flex-col gap-4 h-full w-full max-w-full min-w-0">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in duration-300">
            {/* Header section with print/export */}
            <div className="bg-blue-900 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
              <div className="text-center md:text-left">
                <h2 className="text-xl font-bold">हिस्से यादी (Shares Capital List)</h2>
                <p className="text-xs opacity-80 mt-1">आदिवासी विविध कार्यकारी सहकारी संस्था मयो. ईळदा र. नं. १४२५</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleSharesCapitalImportTemplate}
                  className="flex items-center gap-2 px-3 py-2 bg-indigo-500/20 hover:bg-indigo-500/40 text-indigo-100 rounded-lg transition text-sm font-medium border border-indigo-400/30"
                  title="Import Excel Template डाऊनलोड करा"
                >
                  <Download size={16} /> Import Template
                </button>
                <button
                  onClick={() => document.getElementById('shares-import-excel-input')?.click()}
                  className="flex items-center gap-2 px-3 py-2 bg-amber-500/20 hover:bg-amber-500/40 text-amber-100 rounded-lg transition text-sm font-medium border border-amber-400/30"
                  title="Excel द्वारे नवीन हिस्से जमा करा"
                >
                  <Upload size={16} /> हिस्से Excel Import
                </button>
                <input
                  id="shares-import-excel-input"
                  type="file"
                  accept=".xlsx, .xls"
                  className="hidden"
                  onChange={handleSharesCapitalImport}
                  onClick={(e: any) => { e.target.value = null; }}
                />
                <button
                  onClick={handleSharesCapitalExport}
                  className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
                >
                  <Download size={16} /> Export Excel
                </button>
              </div>
            </div>

            {/* Filter Section */}
            <div className="p-4 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">कालावधी (Period):</label>
                  <select 
                    value={sharesPeriod} 
                    onChange={(e) => setSharesPeriod(e.target.value as any)}
                    className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg text-xs bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold"
                  >
                    <option value="today">आज अखेर (As of Today)</option>
                    <option value="current_fy">चालू आर्थिक वर्ष (Current FY)</option>
                    <option value="previous_fy">मागील आर्थिक वर्ष (Previous FY)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">जलद हिस्से फिल्टर (Quick Filter):</label>
                  <select 
                    value={sharesQuickFilter} 
                    onChange={(e) => {
                      setSharesQuickFilter(e.target.value);
                      if (e.target.value !== 'all') {
                        setSharesMinAmount('');
                        setSharesMaxAmount('');
                      }
                    }}
                    className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg text-xs bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200"
                  >
                    <option value="all">सर्व (All)</option>
                    <option value="10">फक्त १० रु.</option>
                    <option value="17">फक्त १७ रु.</option>
                    <option value="120">फक्त १२० रु.</option>
                    <option value="199">फक्त १९९ रु.</option>
                    <option value="200">फक्त २०० रु.</option>
                    <option value="300">फक्त ३०० रु.</option>
                    <option value="500">फक्त ५०० रु.</option>
                    <option value="517">फक्त ५१७ रु.</option>
                    <option value="1000">फक्त १००० रु.</option>
                    <option value="above200">२०० पेक्षा जास्त (&gt; 200)</option>
                    <option value="above500">५०० पेक्षा जास्त (&gt; 500)</option>
                    <option value="above1000">१००० पेक्षा जास्त (&gt; 1000)</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">किमान हिस्से (Min):</label>
                    <input 
                      type="number"
                      value={sharesMinAmount}
                      placeholder="उदा. २००"
                      disabled={sharesQuickFilter !== 'all'}
                      onChange={(e) => setSharesMinAmount(e.target.value === '' ? '' : Number(e.target.value))}
                      className="p-2 w-28 border border-slate-300 dark:border-slate-600 rounded-lg text-xs bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 disabled:opacity-50"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">कमाल हिस्से (Max):</label>
                    <input 
                      type="number"
                      value={sharesMaxAmount}
                      placeholder="उदा. ५००"
                      disabled={sharesQuickFilter !== 'all'}
                      onChange={(e) => setSharesMaxAmount(e.target.value === '' ? '' : Number(e.target.value))}
                      className="p-2 w-28 border border-slate-300 dark:border-slate-600 rounded-lg text-xs bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 disabled:opacity-50"
                    />
                  </div>
                </div>

                <button 
                  onClick={() => {
                    setSharesQuickFilter('all');
                    setSharesMinAmount('');
                    setSharesMaxAmount('');
                    setSharesPeriod('today');
                  }}
                  className="px-3 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold self-end transition-all"
                >
                  फिल्टर रिसेट
                </button>
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-900/50 flex justify-between text-xs border-b border-slate-200 dark:border-slate-700 font-bold text-slate-500 dark:text-slate-400">
              <span>एकूण हिस्सेदार: {sharesMembers.length}</span>
              <span>एकूण हिस्से रक्कम: ₹{(leftTotal + rightTotal).toLocaleString()}</span>
            </div>

            {/* Split Tables Container */}
            <div className="flex-1 overflow-auto p-4">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 items-start">
                
                {/* Left Table */}
                <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-800">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-700 font-bold text-slate-700 dark:text-slate-200">
                      <tr>
                        <th className="p-2 border-b text-center w-12">अ. क्र.</th>
                        <th className="p-2 border-b">सभासदाचे नाव</th>
                        <th className="p-2 border-b">गाव</th>
                        <th className="p-2 border-b text-center">Gender</th>
                        <th className="p-2 border-b text-center">Cast</th>
                        <th className="p-2 border-b text-center">क्रमांक</th>
                        <th className="p-2 border-b text-right">हिस्से रक्कम</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leftHalf.map((m, idx) => (
                        <tr 
                          key={m.id} 
                          onClick={() => handleMemberClick(m.id)}
                          className="hover:bg-blue-50/50 dark:hover:bg-slate-700/50 cursor-pointer border-b dark:border-slate-700"
                        >
                          <td className="p-2 text-center text-slate-500">{idx + 1}</td>
                          <td className="p-2 font-bold text-blue-600 dark:text-blue-400 hover:underline">{m.name}</td>
                          <td className="p-2 text-slate-600 dark:text-slate-400">{m.village}</td>
                          <td className="p-2 text-center text-slate-500">{m.gender}</td>
                          <td className="p-2 text-center text-slate-500">{m.category || 'GEN'}</td>
                          <td className="p-2 text-center text-slate-600 dark:text-slate-300 font-mono font-bold">{m.memberNo}</td>
                          <td className="p-2 text-right font-mono font-bold text-slate-900 dark:text-white">₹{m.tempShareBalance.toLocaleString()}</td>
                        </tr>
                      ))}
                      <tr className="bg-slate-100 dark:bg-slate-700 font-bold text-slate-800 dark:text-white border-t-2">
                        <td colSpan={6} className="p-2 text-center">एकूण हिस्से रक्कम (डावी बाजू)</td>
                        <td className="p-2 text-right font-mono text-lg text-emerald-600 dark:text-emerald-400">₹{leftTotal.toLocaleString()}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Right Table */}
                <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-800">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-700 font-bold text-slate-700 dark:text-slate-200">
                      <tr>
                        <th className="p-2 border-b text-center w-12">अ. क्र.</th>
                        <th className="p-2 border-b">सभासदाचे नाव</th>
                        <th className="p-2 border-b">गाव</th>
                        <th className="p-2 border-b text-center">Gender</th>
                        <th className="p-2 border-b text-center">Cast</th>
                        <th className="p-2 border-b text-center">क्रमांक</th>
                        <th className="p-2 border-b text-right">हिस्से रक्कम</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rightHalf.map((m, idx) => (
                        <tr 
                          key={m.id} 
                          onClick={() => handleMemberClick(m.id)}
                          className="hover:bg-blue-50/50 dark:hover:bg-slate-700/50 cursor-pointer border-b dark:border-slate-700"
                        >
                          <td className="p-2 text-center text-slate-500">{halfLength + idx + 1}</td>
                          <td className="p-2 font-bold text-blue-600 dark:text-blue-400 hover:underline">{m.name}</td>
                          <td className="p-2 text-slate-600 dark:text-slate-400">{m.village}</td>
                          <td className="p-2 text-center text-slate-500">{m.gender}</td>
                          <td className="p-2 text-center text-slate-500">{m.category || 'GEN'}</td>
                          <td className="p-2 text-center text-slate-600 dark:text-slate-300 font-mono font-bold">{m.memberNo}</td>
                          <td className="p-2 text-right font-mono font-bold text-slate-900 dark:text-white">₹{m.tempShareBalance.toLocaleString()}</td>
                        </tr>
                      ))}
                      <tr className="bg-slate-100 dark:bg-slate-700 font-bold text-slate-800 dark:text-white border-t-2">
                        <td colSpan={6} className="p-2 text-center">एकूण हिस्से रक्कम (उजवी बाजू)</td>
                        <td className="p-2 text-right font-mono text-lg text-emerald-600 dark:text-emerald-400">₹{rightTotal.toLocaleString()}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

              </div>
            </div>

          </div>
        </div>
      );
    }

    if (activeSubTab === 'Shares Summary') {
      const gendersList = ['Male', 'Female', 'Other'];
      const categoriesList = ['OPEN', 'SC', 'ST', 'OBC', 'NT'];

      const getCategoryLabelMr = (cat: string) => {
        if (cat === 'OPEN') return 'Gen';
        return cat;
      };

      const getGenderLabelMr = (gender: string) => {
        if (gender === 'Male') return 'Male';
        if (gender === 'Female') return 'Female';
        return 'Transg';
      };

      // Calculate counts and amounts
      const matrix: Record<string, Record<string, { count: number; amount: number }>> = {};
      gendersList.forEach(g => {
        matrix[g] = {};
        categoriesList.forEach(c => {
          matrix[g][c] = { count: 0, amount: 0 };
        });
      });

      members.forEach(m => {
        const g = gendersList.includes(m.gender) ? m.gender : 'Other';
        const c = categoriesList.includes(m.category) ? m.category : 'OPEN';
        if (matrix[g] && matrix[g][c]) {
          matrix[g][c].count += 1;
          matrix[g][c].amount += (m.shareBalance || 0);
        }
      });

      const genderTotals: Record<string, { count: number; amount: number }> = {};
      gendersList.forEach(g => {
        let totalCount = 0;
        let totalAmount = 0;
        categoriesList.forEach(c => {
          totalCount += matrix[g][c].count;
          totalAmount += matrix[g][c].amount;
        });
        genderTotals[g] = { count: totalCount, amount: totalAmount };
      });

      const categoryTotals: Record<string, { count: number; amount: number }> = {};
      categoriesList.forEach(c => {
        let totalCount = 0;
        let totalAmount = 0;
        gendersList.forEach(g => {
          totalCount += matrix[g][c].count;
          totalAmount += matrix[g][c].amount;
        });
        categoryTotals[c] = { count: totalCount, amount: totalAmount };
      });

      const grandTotalCount = gendersList.reduce((sum, g) => sum + genderTotals[g].count, 0);
      const grandTotalAmount = gendersList.reduce((sum, g) => sum + genderTotals[g].amount, 0);

      // Bottom distribution statistics
      const sharesCount = (cond: (val: number) => boolean) => {
        return members.filter(m => cond(m.shareBalance || 0)).length;
      };

      const distUnder10 = sharesCount(v => v > 0 && v <= 1000);
      const distUnder100 = sharesCount(v => v > 0 && v <= 10000);
      const distAbove100 = sharesCount(v => v > 10000);
      const distUnder20000 = sharesCount(v => v > 0 && v <= 20000);
      const distAbove20000 = sharesCount(v => v > 20000);

      const handleSharesSummaryExport = () => {
        const ws: any = {};
        const merges: any[] = [];

        // Styles
        const titleStyle = { font: { name: 'Calibri', sz: 14, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
        const headerStyle = {
          font: { name: 'Calibri', sz: 9, bold: true },
          alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
          fill: { fgColor: { rgb: 'E2E8F0' } },
          border: {
            top: { style: 'thin', color: { rgb: '000000' } },
            bottom: { style: 'thin', color: { rgb: '000000' } },
            left: { style: 'thin', color: { rgb: '000000' } },
            right: { style: 'thin', color: { rgb: '000000' } }
          }
        };
        const cellCenter = {
          font: { name: 'Calibri', sz: 9 },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: {
            top: { style: 'thin', color: { rgb: 'D3D3D3' } },
            bottom: { style: 'thin', color: { rgb: 'D3D3D3' } },
            left: { style: 'thin', color: { rgb: 'D3D3D3' } },
            right: { style: 'thin', color: { rgb: 'D3D3D3' } }
          }
        };
        const cellRight = {
          font: { name: 'Calibri', sz: 9 },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: {
            top: { style: 'thin', color: { rgb: 'D3D3D3' } },
            bottom: { style: 'thin', color: { rgb: 'D3D3D3' } },
            left: { style: 'thin', color: { rgb: 'D3D3D3' } },
            right: { style: 'thin', color: { rgb: 'D3D3D3' } }
          }
        };
        const totalStyle = {
          font: { name: 'Calibri', sz: 9, bold: true },
          alignment: { horizontal: 'center', vertical: 'center' },
          fill: { fgColor: { rgb: 'F1F5F9' } },
          border: {
            top: { style: 'thin', color: { rgb: '000000' } },
            bottom: { style: 'double', color: { rgb: '000000' } },
            left: { style: 'thin', color: { rgb: '000000' } },
            right: { style: 'thin', color: { rgb: '000000' } }
          }
        };
        const totalStyleRight = {
          font: { name: 'Calibri', sz: 9, bold: true },
          alignment: { horizontal: 'right', vertical: 'center' },
          fill: { fgColor: { rgb: 'F1F5F9' } },
          border: {
            top: { style: 'thin', color: { rgb: '000000' } },
            bottom: { style: 'double', color: { rgb: '000000' } },
            left: { style: 'thin', color: { rgb: '000000' } },
            right: { style: 'thin', color: { rgb: '000000' } }
          }
        };

        ws['A2'] = { v: "Number of member of the co-operetive society", t: 's', s: titleStyle };
        merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 13 } });

        ws['A3'] = { v: "संस्थेचे एकुण सभासद त्यांचे हिस्से रक्कम", t: 's', s: titleStyle };
        merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: 13 } });

        const headers1 = [
          "S. n.", "Gender", "Gen", "", "SC", "", "ST", "", "OBC", "", "NT", "", "Total Member", "Total Amount"
        ];
        headers1.forEach((val, colIdx) => {
          const cellRef = XLSXStyle.utils.encode_cell({ r: 4, c: colIdx });
          ws[cellRef] = { v: val, t: 's', s: headerStyle };
        });

        const headers2 = [
          "", "", "Member", "Amount", "Member", "Amount", "Member", "Amount", "Member", "Amount", "Member", "Amount", "", ""
        ];
        headers2.forEach((val, colIdx) => {
          const cellRef = XLSXStyle.utils.encode_cell({ r: 5, c: colIdx });
          ws[cellRef] = { v: val, t: 's', s: headerStyle };
        });

        merges.push({ s: { r: 4, c: 0 }, e: { r: 5, c: 0 } });
        merges.push({ s: { r: 4, c: 1 }, e: { r: 5, c: 1 } });
        merges.push({ s: { r: 4, c: 2 }, e: { r: 4, c: 3 } });
        merges.push({ s: { r: 4, c: 4 }, e: { r: 4, c: 5 } });
        merges.push({ s: { r: 4, c: 6 }, e: { r: 4, c: 7 } });
        merges.push({ s: { r: 4, c: 8 }, e: { r: 4, c: 9 } });
        merges.push({ s: { r: 4, c: 10 }, e: { r: 4, c: 11 } });
        merges.push({ s: { r: 4, c: 12 }, e: { r: 5, c: 12 } });
        merges.push({ s: { r: 4, c: 13 }, e: { r: 5, c: 13 } });

        let rowIdx = 6;
        gendersList.forEach((gender, idx) => {
          ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 0 })] = { v: idx + 1, t: 'n', s: cellCenter };
          ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 1 })] = { v: getGenderLabelMr(gender), t: 's', s: cellCenter };

          let colC = 2;
          categoriesList.forEach(cat => {
            const data = matrix[gender][cat];
            ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: colC })] = { v: data.count, t: 'n', s: cellCenter };
            ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: colC + 1 })] = { v: data.amount, t: 'n', s: cellRight };
            colC += 2;
          });

          ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 12 })] = { v: genderTotals[gender].count, t: 'n', s: cellCenter };
          ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 13 })] = { v: genderTotals[gender].amount, t: 'n', s: cellRight };
          rowIdx++;
        });

        ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 0 })] = { v: "", t: 's', s: totalStyle };
        ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 1 })] = { v: "Total", t: 's', s: totalStyle };

        let colTotalIdx = 2;
        categoriesList.forEach(cat => {
          ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: colTotalIdx })] = { v: categoryTotals[cat].count, t: 'n', s: totalStyle };
          ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: colTotalIdx + 1 })] = { v: "", t: 's', s: totalStyle };
          colTotalIdx += 2;
        });
        ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 12 })] = { v: grandTotalCount, t: 'n', s: totalStyle };
        ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: 13 })] = { v: grandTotalAmount, t: 'n', s: totalStyleRight };

        rowIdx += 3;

        const distHeaders = ["Under 10", "Under 100", "Above 100", "Under 20000", "Above 20000"];
        distHeaders.forEach((val, colIdx) => {
          ws[XLSXStyle.utils.encode_cell({ r: rowIdx, c: colIdx + 1 })] = { v: val, t: 's', s: headerStyle };
        });
        const distValues = [distUnder10, distUnder100, distAbove100, distUnder20000, distAbove20000];
        distValues.forEach((val, colIdx) => {
          ws[XLSXStyle.utils.encode_cell({ r: rowIdx + 1, c: colIdx + 1 })] = { v: val, t: 'n', s: cellCenter };
        });

        ws['!merges'] = merges;
        ws['!ref'] = `A1:N${rowIdx + 3}`;
        ws['!cols'] = [
          { wch: 6 },  { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 10 },
          { wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 10 }, { wch: 12 },
          { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 16 }
        ];

        const wb = XLSXStyle.utils.book_new();
        XLSXStyle.utils.book_append_sheet(wb, ws, "Shares Summary");
        const excelBuffer = XLSXStyle.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        downloadBlob(blob, `Shares_Capital_Summary_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
      };

      return (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in zoom-in duration-300">
          <div className="bg-emerald-600 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
              <h2 className="text-xl font-bold text-center md:text-left">संस्थेचे एकूण सभासद व त्यांचे हिस्से रक्कम गोषवारा</h2>
              <p className="text-sm text-center md:text-left opacity-80 mt-1">Number of member of the co-operative society & Share Capital Summary</p>
            </div>
            <button
              onClick={handleSharesSummaryExport}
              className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
            >
              <Download size={16} /> Export Excel
            </button>
          </div>

          <div className="flex-1 overflow-auto p-6">
            <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-800 mb-6">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-700 font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 text-center">
                    <th className="p-3 border-r dark:border-slate-600" rowSpan={2}>S. n.</th>
                    <th className="p-3 border-r dark:border-slate-600" rowSpan={2}>Gender</th>
                    <th className="p-3 border-r dark:border-slate-600" colSpan={2}>Gen</th>
                    <th className="p-3 border-r dark:border-slate-600" colSpan={2}>SC</th>
                    <th className="p-3 border-r dark:border-slate-600" colSpan={2}>ST</th>
                    <th className="p-3 border-r dark:border-slate-600" colSpan={2}>OBC</th>
                    <th className="p-3 border-r dark:border-slate-600" colSpan={2}>NT</th>
                    <th className="p-3 border-r dark:border-slate-600" rowSpan={2}>Total Member</th>
                    <th className="p-3" rowSpan={2}>Total Amount</th>
                  </tr>
                  <tr className="bg-slate-50 dark:bg-slate-700/50 font-bold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 text-center">
                    <th className="p-2 border-r dark:border-slate-600">Member</th>
                    <th className="p-2 border-r dark:border-slate-600">Amount</th>
                    <th className="p-2 border-r dark:border-slate-600">Member</th>
                    <th className="p-2 border-r dark:border-slate-600">Amount</th>
                    <th className="p-2 border-r dark:border-slate-600">Member</th>
                    <th className="p-2 border-r dark:border-slate-600">Amount</th>
                    <th className="p-2 border-r dark:border-slate-600">Member</th>
                    <th className="p-2 border-r dark:border-slate-600">Amount</th>
                    <th className="p-2 border-r dark:border-slate-600">Member</th>
                    <th className="p-2 border-r dark:border-slate-600">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {gendersList.map((gender, idx) => (
                    <tr key={gender} className="border-b dark:border-slate-700 hover:bg-slate-50/50 dark:hover:bg-slate-700/50 text-center">
                      <td className="p-2 border-r dark:border-slate-600 text-slate-500">{idx + 1}</td>
                      <td className="p-2 border-r dark:border-slate-600 font-bold">{getGenderLabelMr(gender)}</td>
                      {categoriesList.map(cat => {
                        const data = matrix[gender][cat];
                        return (
                          <React.Fragment key={cat}>
                            <td className="p-2 border-r dark:border-slate-600 font-mono">{data.count}</td>
                            <td className="p-2 border-r dark:border-slate-600 text-right font-mono">₹{data.amount.toLocaleString()}</td>
                          </React.Fragment>
                        );
                      })}
                      <td className="p-2 border-r dark:border-slate-600 font-bold font-mono text-blue-600 dark:text-blue-400">{genderTotals[gender].count}</td>
                      <td className="p-2 text-right font-bold font-mono text-emerald-600 dark:text-emerald-400">₹{genderTotals[gender].amount.toLocaleString()}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 dark:bg-slate-700 font-bold text-slate-800 dark:text-white text-center border-t-2">
                    <td className="p-2 border-r dark:border-slate-600" colSpan={2}>Total</td>
                    {categoriesList.map(cat => (
                      <React.Fragment key={cat}>
                        <td className="p-2 border-r dark:border-slate-600 font-mono">{categoryTotals[cat].count}</td>
                        <td className="p-2 border-r dark:border-slate-600 font-mono">-</td>
                      </React.Fragment>
                    ))}
                    <td className="p-2 border-r dark:border-slate-600 font-bold font-mono text-blue-800 dark:text-blue-200">{grandTotalCount}</td>
                    <td className="p-2 text-right font-bold font-mono text-emerald-700 dark:text-emerald-300">₹{grandTotalAmount.toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Distribution stats */}
            <div className="grid grid-cols-5 gap-4 mt-6">
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-700 text-center">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold mb-1">Under 10</div>
                <div className="text-xl font-bold font-mono">{distUnder10}</div>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-700 text-center">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold mb-1">Under 100</div>
                <div className="text-xl font-bold font-mono">{distUnder100}</div>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-700 text-center">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold mb-1">Above 100</div>
                <div className="text-xl font-bold font-mono">{distAbove100}</div>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-700 text-center">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold mb-1">Under 20000</div>
                <div className="text-xl font-bold font-mono">{distUnder20000}</div>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-700 text-center">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold mb-1">Above 20000</div>
                <div className="text-xl font-bold font-mono">{distAbove20000}</div>
              </div>
            </div>

          </div>
        </div>
      );
    }

    if (activeSubTab === 'Caste Summary') {
      // Summary Table using real data aggregation
      const summaryMap = memberReportData.reduce((acc, curr) => {
        const cat = curr.category || 'Unknown';
        acc[cat] = (acc[cat] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      const summaryData = Object.entries(summaryMap).map(([cat, count], idx) => ({
        id: idx + 1,
        category: cat,
        count: count as number
      }));

      // Add total row
      const totalCount = summaryData.reduce((sum, item) => sum + item.count, 0);
      summaryData.push({
        id: 0,
        category: 'एकूण (Total)',
        count: totalCount
      });

      const columns = [
        { header: 'Category', accessorKey: 'category' },
        { header: 'Count', accessorKey: 'count' },
      ];
      return <ReportTable title="Caste Summary" columns={columns} data={summaryData} enableSearch={false} />;
    }

    // --- NEW: Gender Summary Report ---
    if (activeSubTab === 'Gender Summary') {
      const genderMap = members.reduce((acc, curr) => {
        const gender = curr.gender || 'Unknown';
        acc[gender] = (acc[gender] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      const total = members.length;
      const summaryData = Object.entries(genderMap).map(([gender, count], idx) => ({
        id: idx + 1,
        gender: gender === 'Male' ? 'पुरुष (Male)' : gender === 'Female' ? 'महिला (Female)' : gender,
        count: count as number,
        percentage: total > 0 ? (((count as number) / total) * 100).toFixed(1) + '%' : '0%'
      }));

      // Add total row
      summaryData.push({
        id: 0,
        gender: 'एकूण (Total)',
        count: total,
        percentage: '100%'
      });

      const handleExportGenderSummary = async () => {
        const headers = ['लिंग (Gender)', 'संख्या (Count)', 'टक्केवारी (%)'];
        const rows = summaryData.map(item => [
          item.gender,
          item.count,
          item.percentage
        ]);
        const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Gender Summary");
        XLSX.writeFile(wb, `Gender_Summary_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);

        await showConfirm({
          title: 'Export Successful!',
          titleMr: 'एक्सपोर्ट यशस्वी झाले!',
          message: 'Gender Summary report exported successfully to Excel.',
          messageMr: 'Gender Summary रिपोर्ट एक्सेलमध्ये यशस्वीपणे एक्सपोर्ट झाला.',
          icon: '✅',
          confirmText: 'OK',
          confirmTextMr: 'ठीक आहे',
          confirmColor: 'green'
        });
      };

      const handleShareGenderSummary = async () => {
        try {
          const shareUrl = 'https://society-ilada1425.vercel.app' + window.location.hash;
          if (Capacitor.isNativePlatform()) {
            await Share.share({
              title: 'Society Ilada - Gender Summary',
              text: 'Gender-wise member distribution report.',
              url: shareUrl,
              dialogTitle: 'Share Gender Summary'
            });
          } else if (navigator.share) {
            await navigator.share({
              title: 'Society Ilada - Gender Summary',
              text: 'Gender-wise member distribution report.',
              url: shareUrl,
            });
          } else {
            alert('Sharing is not supported on this device/browser.');
          }
        } catch (error) {
          console.log('Error sharing:', error);
        }
      };

      const columns = [
        { header: 'अ. क्र.', accessorKey: 'id', render: (i: any) => i.id === 0 ? '' : i.id, width: '80px' },
        { header: 'लिंग (Gender)', accessorKey: 'gender', className: 'font-bold' },
        { header: 'संख्या (Count)', accessorKey: 'count', className: 'text-center' },
        { header: 'टक्केवारी (%)', accessorKey: 'percentage', className: 'text-center font-mono' },
      ];

      return (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in zoom-in duration-300">
          <div className="bg-emerald-600 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
              <h2 className="text-xl font-bold text-center md:text-left">Gender Summary (लिंग गोषवारा)</h2>
              <p className="text-sm text-center md:text-left opacity-80 mt-1">सभासदांचे लिंगनिहाय वितरण</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleShareGenderSummary}
                className="flex items-center gap-2 px-3 py-2 bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-100 rounded-lg transition text-sm font-medium border border-emerald-400/30"
              >
                <Share2 size={16} /> Share
              </button>
              <button
                onClick={handleExportGenderSummary}
                className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
              >
                <Download size={16} /> CSV
              </button>
            </div>
          </div>
          <div className="flex-1 flex flex-col min-h-0 p-4">
            <ReportTable title="" columns={columns} data={summaryData} enableSearch={false} />
          </div>
        </div>
      );
    }

    // --- NEW: Gender + Category Report ---
    if (activeSubTab === 'Gender + Category') {
      const getCategoryLabel = (cat: string) => {
        switch (cat) {
          case 'ST': return 'आदिवासी (ST)';
          case 'SC': return 'विशेष घटक (SC)';
          case 'OBC': return 'सर्व साधारण (OBC)';
          case 'OPEN': return 'इतर (OPEN)';
          default: return cat;
        }
      };

      const categories = ['ST', 'SC', 'OBC', 'OPEN'];
      const genders = ['Male', 'Female', 'Other'];

      const crossTabData: any[] = [];
      let rowId = 1;

      categories.forEach(cat => {
        genders.forEach(gender => {
          const count = members.filter(m => m.category === cat && m.gender === gender).length;
          if (count > 0) {
            const genderLabel = gender === 'Male' ? 'पुरुष' : gender === 'Female' ? 'महिला' : 'इतर';
            crossTabData.push({
              id: rowId++,
              category: getCategoryLabel(cat),
              gender: genderLabel,
              count: count
            });
          }
        });

        // Subtotal for category
        const categoryTotal = members.filter(m => m.category === cat).length;
        if (categoryTotal > 0) {
          crossTabData.push({
            id: 0,
            category: getCategoryLabel(cat) + ' - एकूण',
            gender: '',
            count: categoryTotal,
            isSubtotal: true
          });
        }
      });

      // Grand Total
      crossTabData.push({
        id: 0,
        category: 'सर्व एकूण (Grand Total)',
        gender: '',
        count: members.length,
        isGrandTotal: true
      });

      const handleExportGenderCategory = async () => {
        const headers = ['वर्ग (Category)', 'लिंग (Gender)', 'संख्या (Count)'];
        const rows = crossTabData.map(item => [
          item.category,
          item.gender,
          item.count
        ]);
        const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Gender by Category");
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        downloadBlob(blob, `Gender_by_Category_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);

        await showConfirm({
          title: 'Export Successful!',
          titleMr: 'एक्सपोर्ट यशस्वी झाले!',
          message: 'Gender by Category report exported successfully to Excel.',
          messageMr: 'Gender by Category रिपोर्ट एक्सेलमध्ये यशस्वीपणे एक्सपोर्ट झाला.',
          icon: '✅',
          confirmText: 'OK',
          confirmTextMr: 'ठीक आहे',
          confirmColor: 'green'
        });
      };

      const handleShareGenderCategory = async () => {
        try {
          const shareUrl = 'https://society-ilada1425.vercel.app' + window.location.hash;
          if (Capacitor.isNativePlatform()) {
            await Share.share({
              title: 'Society Ilada - Gender + Category Report',
              text: 'Gender and category-wise member distribution.',
              url: shareUrl,
              dialogTitle: 'Share Gender + Category'
            });
          } else if (navigator.share) {
            await navigator.share({
              title: 'Society Ilada - Gender + Category Report',
              text: 'Gender and category-wise member distribution.',
              url: shareUrl,
            });
          } else {
            alert('Sharing is not supported on this device/browser.');
          }
        } catch (error) {
          console.log('Error sharing:', error);
        }
      };

      const columns = [
        { header: 'अ. क्र.', accessorKey: 'id', render: (i: any) => i.id === 0 ? '' : i.id, width: '80px' },
        {
          header: 'प्रवर्ग (Category)',
          accessorKey: 'category',
          className: 'font-bold',
          render: (i: any) => i.isSubtotal || i.isGrandTotal ? <span className={i.isGrandTotal ? 'text-blue-700 font-bold' : 'text-amber-700'}>{i.category}</span> : i.category
        },
        { header: 'लिंग (Gender)', accessorKey: 'gender' },
        {
          header: 'संख्या (Count)',
          accessorKey: 'count',
          className: 'text-center font-mono',
          render: (i: any) => i.isGrandTotal ? <span className="font-bold text-blue-700">{i.count}</span> : i.count
        },
      ];

      return (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in zoom-in duration-300">
          <div className="bg-emerald-600 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
              <h2 className="text-xl font-bold text-center md:text-left">Gender + Category (लिंग आणि प्रवर्ग)</h2>
              <p className="text-sm text-center md:text-left opacity-80 mt-1">जातीनिहाय महिला/पुरुष सभासद</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleShareGenderCategory}
                className="flex items-center gap-2 px-3 py-2 bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-100 rounded-lg transition text-sm font-medium border border-emerald-400/30"
              >
                <Share2 size={16} /> Share
              </button>
              <button
                onClick={handleExportGenderCategory}
                className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
              >
                <Download size={16} /> CSV
              </button>
            </div>
          </div>
          <div className="flex-1 flex flex-col min-h-0 p-4">
            <ReportTable title="" columns={columns} data={crossTabData} enableSearch={false} />
          </div>
        </div>
      );
    }

    // --- NEW: Gender + Village Report ---
    if (activeSubTab === 'Gender + Village') {
      const villages = Array.from(new Set(members.map(m => m.village).filter(v => v && v.trim() !== ''))).sort();

      const villageData = villages.map((village, idx) => {
        const maleCount = members.filter(m => m.village === village && m.gender === 'Male').length;
        const femaleCount = members.filter(m => m.village === village && m.gender === 'Female').length;
        const otherCount = members.filter(m => m.village === village && m.gender === 'Other').length;
        const total = maleCount + femaleCount + otherCount;

        return {
          id: idx + 1,
          village: village,
          male: maleCount,
          female: femaleCount,
          other: otherCount,
          total: total
        };
      });

      // Grand Total
      const grandTotal = {
        id: 0,
        village: 'एकूण (Total)',
        male: villageData.reduce((sum, v) => sum + v.male, 0),
        female: villageData.reduce((sum, v) => sum + v.female, 0),
        other: villageData.reduce((sum, v) => sum + v.other, 0),
        total: members.length
      };
      villageData.push(grandTotal);

      const handleExportGenderVillage = async () => {
        const headers = ['अ. क्र.', 'गाव (Village)', 'पुरुष (Male)', 'महिला (Female)', 'इतर (Other)', 'एकूण (Total)'];
        const rows = villageData.map(item => [
          item.id || '',
          item.village,
          item.male,
          item.female,
          item.other,
          item.total
        ]);
        const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Gender-Village Summary");
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        downloadBlob(blob, `Gender_Village_Summary_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);

        await showConfirm({
          title: 'Export Successful!',
          titleMr: 'एक्सपोर्ट यशस्वी झाले!',
          message: 'Gender by Village report exported successfully to Excel.',
          messageMr: 'Gender by Village रिपोर्ट एक्सेलमध्ये यशस्वीपणे एक्सपोर्ट झाला.',
          icon: '✅',
          confirmText: 'OK',
          confirmTextMr: 'ठीक आहे',
          confirmColor: 'green'
        });
      };

      const handleShareGenderVillage = async () => {
        try {
          const shareUrl = 'https://society-ilada1425.vercel.app' + window.location.hash;
          if (Capacitor.isNativePlatform()) {
            await Share.share({
              title: 'Society Ilada - Gender + Village Report',
              text: 'Village-wise gender distribution of members.',
              url: shareUrl,
              dialogTitle: 'Share Gender + Village'
            });
          } else if (navigator.share) {
            await navigator.share({
              title: 'Society Ilada - Gender + Village Report',
              text: 'Village-wise gender distribution of members.',
              url: shareUrl,
            });
          } else {
            alert('Sharing is not supported on this device/browser.');
          }
        } catch (error) {
          console.log('Error sharing:', error);
        }
      };

      const columns = [
        { header: 'अ. क्र.', accessorKey: 'id', render: (i: any) => i.id === 0 ? '' : i.id, width: '80px' },
        {
          header: 'गाव (Village)',
          accessorKey: 'village',
          className: 'font-bold',
          render: (i: any) => i.id === 0 ? <span className="text-blue-700 font-bold">{i.village}</span> : i.village
        },
        { header: 'पुरुष (Male)', accessorKey: 'male', className: 'text-center text-blue-600 font-mono' },
        { header: 'महिला (Female)', accessorKey: 'female', className: 'text-center text-pink-600 font-mono' },
        { header: 'इतर (Other)', accessorKey: 'other', className: 'text-center text-slate-600 font-mono' },
        {
          header: 'एकूण (Total)',
          accessorKey: 'total',
          className: 'text-center font-bold font-mono',
          render: (i: any) => i.id === 0 ? <span className="text-blue-700 font-bold">{i.total}</span> : i.total
        },
      ];

      return (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in zoom-in duration-300">
          <div className="bg-emerald-600 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
              <h2 className="text-xl font-bold text-center md:text-left">Gender + Village (गावनिहाय लिंग)</h2>
              <p className="text-sm text-center md:text-left opacity-80 mt-1">गावनिहाय महिला/पुरुष वितरण</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleShareGenderVillage}
                className="flex items-center gap-2 px-3 py-2 bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-100 rounded-lg transition text-sm font-medium border border-emerald-400/30"
              >
                <Share2 size={16} /> Share
              </button>
              <button
                onClick={handleExportGenderVillage}
                className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
              >
                <Download size={16} /> CSV
              </button>
            </div>
          </div>
          <div className="flex-1 flex flex-col min-h-0 p-4">
            <ReportTable title="" columns={columns} data={villageData} enableSearch={false} />
          </div>
        </div>
      );
    }

    // --- NEW: Gender Financial Report ---
    if (activeSubTab === 'Gender Financial') {
      const genders = ['Male', 'Female'];
      const todayStr = new Date().toISOString().split('T')[0];

      const financialData = genders.map((gender, idx) => {
        const genderMembers = members.filter(m => m.gender === gender);
        const count = genderMembers.length;

        const totalShares = genderMembers.reduce((sum, m) => sum + (m.shareBalance || 0), 0);
        const totalSavings = genderMembers.reduce((sum, m) => sum + (m.savingsBalance || 0), 0);
        const totalLoanPrincipal = genderMembers.reduce((sum, m) => sum + (m.loanPrincipal || 0), 0);

        // Calculate total loan interest (stored + accrued)
        const totalLoanInterest = genderMembers.reduce((sum, m) => {
          let memberInterest = m.loanInterestDue || 0;

          // Add accrued interest for members with outstanding loans
          if (m.loanPrincipal > 0) {
            const lastDate = m.lastLoanCalculationDate || m.originalLoanDate || '2022-04-01';
            const { interest: accrued } = calculateLoanInterest(
              m.loanPrincipal,
              lastDate,
              todayStr,
              settings.financialYearStart,
              settings.financialYearEnd,
              true,
              m.originalLoanDate,
              settings.firstYearInterestRate || 6,
              settings.subsequentYearInterestRate || 12,
              m.loanInterestDue || 0
            );
            memberInterest += accrued;
          }

          return sum + memberInterest;
        }, 0);

        const totalFD = genderMembers.reduce((sum, m) => sum + (m.fdBalance || 0), 0);

        const avgShares = count > 0 ? Math.round(totalShares / count) : 0;
        const avgSavings = count > 0 ? Math.round(totalSavings / count) : 0;
        const avgLoan = count > 0 ? Math.round(totalLoanPrincipal / count) : 0;

        return {
          id: idx + 1,
          gender: gender === 'Male' ? 'पुरुष (Male)' : 'महिला (Female)',
          count: count,
          totalShares: totalShares,
          avgShares: avgShares,
          totalSavings: totalSavings,
          avgSavings: avgSavings,
          totalLoanPrincipal: totalLoanPrincipal,
          avgLoan: avgLoan,
          totalLoanInterest: totalLoanInterest,
          totalFD: totalFD
        };
      });

      // Grand Total
      const grandTotal = {
        id: 0,
        gender: 'एकूण (Total)',
        count: members.length,
        totalShares: financialData.reduce((sum, g) => sum + g.totalShares, 0),
        avgShares: 0,
        totalSavings: financialData.reduce((sum, g) => sum + g.totalSavings, 0),
        avgSavings: 0,
        totalLoanPrincipal: financialData.reduce((sum, g) => sum + g.totalLoanPrincipal, 0),
        avgLoan: 0,
        totalLoanInterest: financialData.reduce((sum, g) => sum + g.totalLoanInterest, 0),
        totalFD: financialData.reduce((sum, g) => sum + g.totalFD, 0)
      };
      financialData.push(grandTotal);

      const handleExportGenderFinancial = async () => {
        const headers = [
          'लिंग (Gender)', 'संख्या', 'एकूण शेअर', 'सरासरी शेअर',
          'एकूण बचत', 'सरासरी बचत', 'एकूण कर्ज', 'सरासरी कर्ज',
          'एकूण व्याज', 'एकूण FD'
        ];
        const rows = financialData.map(item => [
          item.gender,
          item.count,
          item.totalShares,
          item.avgShares || '-',
          item.totalSavings,
          item.avgSavings || '-',
          item.totalLoanPrincipal,
          item.avgLoan || '-',
          item.totalLoanInterest,
          item.totalFD
        ]);
        const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Gender Financial");
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        downloadBlob(blob, `Gender_Financial_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);

        await showConfirm({
          title: 'Export Successful!',
          titleMr: 'एक्सपोर्ट यशस्वी झाले!',
          message: 'Gender Financial report exported successfully to Excel.',
          messageMr: 'Gender Financial रिपोर्ट एक्सेलमध्ये यशस्वीपणे एक्सपोर्ट झाला.',
          icon: '✅',
          confirmText: 'OK',
          confirmTextMr: 'ठीक आहे',
          confirmColor: 'green'
        });
      };

      const handleShareGenderFinancial = async () => {
        try {
          const shareUrl = 'https://society-ilada1425.vercel.app' + window.location.hash;
          if (Capacitor.isNativePlatform()) {
            await Share.share({
              title: 'Society Ilada - Gender Financial Report',
              text: 'Gender-wise financial summary of members.',
              url: shareUrl,
              dialogTitle: 'Share Gender Financial'
            });
          } else if (navigator.share) {
            await navigator.share({
              title: 'Society Ilada - Gender Financial Report',
              text: 'Gender-wise financial summary of members.',
              url: shareUrl,
            });
          } else {
            alert('Sharing is not supported on this device/browser.');
          }
        } catch (error) {
          console.log('Error sharing:', error);
        }
      };

      const columns = [
        { header: 'अ. क्र.', accessorKey: 'id', render: (i: any) => i.id === 0 ? '' : i.id, width: '60px' },
        {
          header: 'लिंग (Gender)',
          accessorKey: 'gender',
          className: 'font-bold',
          render: (i: any) => i.id === 0 ? <span className="text-blue-700 font-bold">{i.gender}</span> : i.gender
        },
        { header: 'संख्या', accessorKey: 'count', className: 'text-center' },
        { header: 'एकूण शेअर', accessorKey: 'totalShares', render: (i: any) => `₹${i.totalShares.toLocaleString()}`, className: 'text-right font-mono text-green-600' },
        { header: 'सरासरी शेअर', accessorKey: 'avgShares', render: (i: any) => i.avgShares > 0 ? `₹${i.avgShares.toLocaleString()}` : '-', className: 'text-right font-mono text-xs' },
        { header: 'एकूण बचत', accessorKey: 'totalSavings', render: (i: any) => `₹${i.totalSavings.toLocaleString()}`, className: 'text-right font-mono text-blue-600' },
        { header: 'सरासरी बचत', accessorKey: 'avgSavings', render: (i: any) => i.avgSavings > 0 ? `₹${i.avgSavings.toLocaleString()}` : '-', className: 'text-right font-mono text-xs' },
        { header: 'एकूण कर्ज', accessorKey: 'totalLoanPrincipal', render: (i: any) => `₹${i.totalLoanPrincipal.toLocaleString()}`, className: 'text-right font-mono text-red-600' },
        { header: 'सरासरी कर्ज', accessorKey: 'avgLoan', render: (i: any) => i.avgLoan > 0 ? `₹${i.avgLoan.toLocaleString()}` : '-', className: 'text-right font-mono text-xs' },
        { header: 'एकूण व्याज', accessorKey: 'totalLoanInterest', render: (i: any) => `₹${i.totalLoanInterest.toLocaleString()}`, className: 'text-right font-mono text-orange-600' },
        { header: 'एकूण FD', accessorKey: 'totalFD', render: (i: any) => `₹${i.totalFD.toLocaleString()}`, className: 'text-right font-mono text-purple-600' },
      ];

      return (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in zoom-in duration-300">
          <div className="bg-emerald-600 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
              <h2 className="text-xl font-bold text-center md:text-left">Gender Financial (लिंगनिहाय आर्थिक)</h2>
              <p className="text-sm text-center md:text-left opacity-80 mt-1">महिला/पुरुष सभासदांचे आर्थिक तपशील</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleShareGenderFinancial}
                className="flex items-center gap-2 px-3 py-2 bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-100 rounded-lg transition text-sm font-medium border border-emerald-400/30"
              >
                <Share2 size={16} /> Share
              </button>
              <button
                onClick={handleExportGenderFinancial}
                className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
              >
                <Download size={16} /> CSV
              </button>
            </div>
          </div>
          <div className="flex-1 flex flex-col min-h-0 p-4">
            <ReportTable title="" columns={columns} data={financialData} enableSearch={false} />
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Land Holding') {
      const columns = [
        { header: 'No.', accessorKey: 'id', width: '60px' },
        { header: 'Name', accessorKey: 'name' },
        { header: 'Village', accessorKey: 'village' },
        { header: 'Land', accessorKey: 'land' },
        { header: 'Share Bal', accessorKey: 'shareBalance', render: (i: any) => `₹${i.shareBalance}` },
      ];
      return <ReportTable title="Land Holding Report" columns={columns} data={memberReportData} onRowClick={(item) => handleMemberClick(item.realId)} />;
    }

    if (activeSubTab === 'KYC & Documents') {
      const displayData = members.map((m, idx) => {
        const missing = [];
        if (!m.aadhar || m.aadhar.length < 12) missing.push('आधार कार्ड');
        if (!m.bankAccountNo) missing.push('बँक खाते');
        if (!m.mobile || m.mobile.length < 10) missing.push('मोबाईल क्र.');
        if (!m.photoUrl) missing.push('फोटो');
        
        return {
          id: m.id,
          idx: idx + 1,
          memberNo: m.memberNo,
          name: m.name,
          village: m.village,
          aadhar: m.aadhar || '-',
          bankAccountNo: m.bankAccountNo || '-',
          mobile: m.mobile || '-',
          missingDocs: missing.length > 0 ? missing.join(', ') : 'सर्व पूर्ण (All OK)',
          isPending: missing.length > 0
        };
      });
      
      const columns = [
        { header: 'अ.क्र.', accessorKey: 'idx' },
        { header: 'सभासद क्र.', accessorKey: 'memberNo' },
        { header: 'नाव', accessorKey: 'name' },
        { header: 'गाव', accessorKey: 'village' },
        { header: 'आधार क्र.', accessorKey: 'aadhar' },
        { header: 'बँक खाते', accessorKey: 'bankAccountNo' },
        { header: 'मोबाईल', accessorKey: 'mobile' },
        { 
          header: 'अपूर्ण कागदपत्रे / माहिती', 
          accessorKey: 'missingDocs', 
          render: (item: any) => (
            <span className={item.isPending ? 'text-red-600 font-bold' : 'text-emerald-600 font-bold'}>
              {item.missingDocs}
            </span>
          ) 
        }
      ];

      return (
        <div className="flex flex-col gap-4 h-full min-h-0">
          <div className="flex-1 min-h-0">
            <ReportTable 
              title="KYC आणि डॉक्युमेंट्स तपासणी अहवाल" 
              columns={columns} 
              data={displayData} 
              onRowClick={(item) => handleMemberClick(item.id)} 
              enableDateFilter={false} 
            />
          </div>
        </div>
      );
    }
    
    if (activeSubTab === 'Voter List') {
      // Fetch all loans exactly ONCE to avoid O(N^2) heavy calculations inside the map
      const allActiveLoans = getFYLoans(activeStart, activeEnd, true);
      const loanLookup = new Map();
      allActiveLoans.forEach(l => loanLookup.set(l.member.id, l));

      const displayData = members.filter(m => m.isActive).map((m, idx) => {
        const currentLoan = loanLookup.get(m.id);
        const hasOverdue = currentLoan && !currentLoan.isRepaid && currentLoan.interest6 && currentLoan.interest6 > 0;
        
        return {
          id: m.id,
          idx: idx + 1,
          memberNo: m.memberNo,
          name: m.name,
          village: m.village,
          shares: m.shareBalance,
          status: hasOverdue ? 'थकबाकीदार (अपात्र)' : 'पात्र (Eligible)',
          isEligible: !hasOverdue
        };
      });

      const columns = [
        { header: 'अ.क्र.', accessorKey: 'idx' },
        { header: 'सभासद क्र.', accessorKey: 'memberNo' },
        { header: 'नाव', accessorKey: 'name' },
        { header: 'गाव', accessorKey: 'village' },
        { header: 'शेअर्स (₹)', accessorKey: 'shares', render: (i: any) => i.shares.toLocaleString() },
        { 
          header: 'मतदान पात्रता', 
          accessorKey: 'status', 
          render: (item: any) => (
            <span className={item.isEligible ? 'text-emerald-600 font-bold px-2 py-1 bg-emerald-50 rounded border border-emerald-200' : 'text-red-600 font-bold px-2 py-1 bg-red-50 rounded border border-red-200'}>
              {item.status}
            </span>
          ) 
        }
      ];

      return (
        <div className="flex flex-col gap-4 h-full min-h-0">
          <div className="flex gap-4 p-1">
            <div className="p-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg shadow-sm flex-1">
              <p className="text-sm font-bold text-emerald-800 dark:text-emerald-400">एकूण पात्र मतदार</p>
              <p className="text-3xl font-black text-emerald-600 dark:text-emerald-500">{displayData.filter(d => d.isEligible).length}</p>
            </div>
            <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg shadow-sm flex-1">
              <p className="text-sm font-bold text-red-800 dark:text-red-400">एकूण अपात्र मतदार (थकबाकीदार)</p>
              <p className="text-3xl font-black text-red-600 dark:text-red-500">{displayData.filter(d => !d.isEligible).length}</p>
            </div>
          </div>
          <div className="flex-1 min-h-0">
            <ReportTable 
              title="पात्र मतदार यादी (Voter List)" 
              columns={columns} 
              data={displayData} 
              onRowClick={(item) => handleMemberClick(item.id)} 
              enableDateFilter={false} 
            />
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Dividend Distribution') {
      const displayData = members.filter(m => m.shareBalance > 0).map((m, idx) => {
        const dividendAmount = Math.round(m.shareBalance * (dividendRate / 100));
        return {
          id: m.id,
          idx: idx + 1,
          memberNo: m.memberNo,
          name: m.name,
          village: m.village,
          shares: m.shareBalance,
          dividend: dividendAmount
        };
      });

      const totalShares = displayData.reduce((sum, d) => sum + d.shares, 0);
      const totalDividend = displayData.reduce((sum, d) => sum + d.dividend, 0);

      const columns = [
        { header: 'अ.क्र.', accessorKey: 'idx' },
        { header: 'सभासद क्र.', accessorKey: 'memberNo' },
        { header: 'नाव', accessorKey: 'name' },
        { header: 'गाव', accessorKey: 'village' },
        { header: 'शेअर्स (₹)', accessorKey: 'shares', render: (i: any) => i.shares.toLocaleString() },
        { header: 'लाभांश रक्कम (₹)', accessorKey: 'dividend', render: (i: any) => i.dividend.toLocaleString(), className: 'font-bold text-emerald-600' }
      ];

      return (
        <div className="flex flex-col gap-4 h-full min-h-0">
          <div className="flex flex-col sm:flex-row gap-4 p-4 bg-white dark:bg-slate-800 border dark:border-slate-700 rounded-xl shadow-sm items-center shrink-0">
            <div className="flex items-center gap-3 flex-1">
              <label className="font-bold text-slate-700 dark:text-slate-300">लाभांश दर (Dividend %):</label>
              <input 
                type="number" 
                value={dividendRate} 
                onChange={e => setDividendRate(parseFloat(e.target.value) || 0)} 
                className="w-24 p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-700 text-lg font-bold text-blue-600 focus:ring-2 focus:ring-blue-500 outline-none"
                step="0.1"
                min="0"
                max="100"
              />
              <span className="font-bold text-slate-500">%</span>
            </div>
            <div className="flex gap-4">
              <div className="text-right">
                <p className="text-xs text-slate-500">एकूण शेअर्स</p>
                <p className="text-lg font-bold text-slate-800 dark:text-white">₹{totalShares.toLocaleString()}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">वाटप लाभांश</p>
                <p className="text-lg font-bold text-emerald-600">₹{totalDividend.toLocaleString()}</p>
              </div>
            </div>
          </div>
          <div className="flex-1 min-h-0">
            <ReportTable 
              title={`लाभांश वाटप पत्रक (${dividendRate}% दराने)`}
              columns={columns} 
              data={displayData} 
              onRowClick={(item) => handleMemberClick(item.id)} 
              enableDateFilter={false} 
            />
          </div>
        </div>
      );
    }

    return <div className="p-8 text-center text-slate-500">Feature '{activeSubTab}' is under development.</div>;
  };

  const renderSchemes = () => {
    const {
      startYear,
      endYear,
      subsidyRatePercent,
      maxPrincipalLimit,
      allResolvedIncentiveData,
      summaryData
    } = computeDeshmukhIncentiveData(
      members,
      transactions,
      deshmukhFY,
      settings,
      activeDeshmukhOverride
    );

    const rateMr = formatPercentMarathi(subsidyRatePercent);
    const limitLabel = formatLimitLabelMarathi(maxPrincipalLimit);

    const filteredIncentiveRaw = allResolvedIncentiveData.filter(
      item => deshmukhCategory === 'ALL' || item.category === deshmukhCategory
    );

    const currentStartYr = new Date(settings.financialYearStart || '2026-04-01').getFullYear();
    const deshmukhYearSet = new Set<number>([currentStartYr, currentStartYr - 1, currentStartYr - 2]);
    transactions.forEach(t => {
      const y = parseInt((t.date || '').slice(0, 4), 10);
      const m = parseInt((t.date || '').slice(5, 7), 10);
      if (Number.isFinite(y) && Number.isFinite(m)) {
        deshmukhYearSet.add(m >= 4 ? y : y - 1);
      }
    });
    const deshmukhFyOptions = Array.from(deshmukhYearSet)
      .sort((a, b) => b - a)
      .map(yr => `${yr}-${String(yr + 1).slice(-2)}`);

    const handleSaveDeshmukhFYRate = () => {
      if (!isDeshmukhDraftValid) {
        showToast('कृपया 0 ते 100 च्या दरम्यान वैध व्याज सवलत दर टाका.', 'warning', 'अवैध सवलत दर');
        return;
      }
      const nextRatesByFY = { ...(settings.deshmukhRatesByFY || {}) };
      nextRatesByFY[deshmukhFY] = parsedDeshmukhDraft;
      updateSettings({ deshmukhRatesByFY: nextRatesByFY });
      showToast(`${deshmukhFY} साठी व्याज सवलत दर ${parsedDeshmukhDraft}% जतन केला!`, 'success', 'FY दर जतन');
    };

    const handleResetDeshmukhFYRate = () => {
      const nextRatesByFY = { ...(settings.deshmukhRatesByFY || {}) };
      delete nextRatesByFY[deshmukhFY];
      const defaultRate = settings.deshmukhSubsidyRate ?? 3;
      updateSettings({ deshmukhRatesByFY: nextRatesByFY });
      setDeshmukhRateDraft(String(defaultRate));
      showToast(`${deshmukhFY} साठी डिफॉल्ट ${defaultRate}% दर पुन्हा लागू केला.`, 'info', 'डिफॉल्ट दर लागू');
    };

    const handleDeshmukhDetailedExport = async () => {
      const ws = buildDeshmukhDetailedSheet(
        filteredIncentiveRaw,
        startYear,
        endYear,
        deshmukhCategory,
        fmtDateDMY,
        settings,
        societyBanks,
        activeDeshmukhOverride
      );
      const wb = XLSXStyle.utils.book_new();
      XLSXStyle.utils.book_append_sheet(wb, ws, 'Deshmukh List');
      await saveWorkbookBlob(wb, `Dr_Panjabrao_Deshmukh_Incentive_List_${deshmukhFY}_${deshmukhCategory}.xlsx`);
    };

    const handleDeshmukhSummaryExport = async () => {
      const ws = buildDeshmukhSummarySheet(summaryData, deshmukhFY, startYear, endYear, settings, societyBanks, activeDeshmukhOverride);
      const wb = XLSXStyle.utils.book_new();
      XLSXStyle.utils.book_append_sheet(wb, ws, 'Deshmukh Summary');
      await saveWorkbookBlob(wb, `Dr_Panjabrao_Deshmukh_Incentive_Summary_${deshmukhFY}.xlsx`);
    };

    const handleDeshmukhCombinedExport = async () => {
      const wb = XLSXStyle.utils.book_new();
      const wsList = buildDeshmukhDetailedSheet(
        filteredIncentiveRaw,
        startYear,
        endYear,
        deshmukhCategory,
        fmtDateDMY,
        settings,
        societyBanks,
        activeDeshmukhOverride
      );
      const wsSummary = buildDeshmukhSummarySheet(summaryData, deshmukhFY, startYear, endYear, settings, societyBanks, activeDeshmukhOverride);
      XLSXStyle.utils.book_append_sheet(wb, wsList, 'Deshmukh_List');
      XLSXStyle.utils.book_append_sheet(wb, wsSummary, 'Deshmukh_Summary');
      await saveWorkbookBlob(wb, `Dr_Panjabrao_Deshmukh_Combined_${deshmukhFY}_${deshmukhCategory}.xlsx`);
    };

    const fySelector = (
      <div className="mb-4 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border dark:border-slate-700 flex justify-between items-center gap-4 flex-wrap">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <label className="text-sm font-bold text-slate-700 dark:text-slate-200">आर्थिक वर्ष निवडा (Select FY):</label>
            <select
              value={deshmukhFY}
              onChange={(e) => {
                hasUserSelectedDeshmukhFYRef.current = true;
                setDeshmukhFY(e.target.value);
              }}
              className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-bold focus:ring-2 focus:ring-blue-500 outline-none text-sm"
            >
              {deshmukhFyOptions.map(fy => (
                <option key={fy} value={fy}>{fy}</option>
              ))}
            </select>
          </div>

          {activeSubTab === 'Dr. P. Deshmukh Incentive' && (
            <div className="flex items-center gap-3">
              <label className="text-sm font-bold text-slate-700 dark:text-slate-200">प्रवर्ग निवडा (Category):</label>
              <select
                value={deshmukhCategory}
                onChange={(e) => setDeshmukhCategory(e.target.value)}
                className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-bold focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              >
                <option value="ALL">सर्व (ALL)</option>
                <option value="ST">अनुसूचित जमाती (ST)</option>
                <option value="SC">अनुसूचित जाती (SC)</option>
                <option value="OBC">इतर मागासवर्गीय (OBC)</option>
                <option value="OPEN">सर्वसाधारण (OPEN)</option>
              </select>
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap bg-white dark:bg-slate-700/70 px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
              सवलत दर (%):
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.25"
              value={deshmukhRateDraft}
              onChange={(e) => setDeshmukhRateDraft(e.target.value)}
              aria-label="Deshmukh Subsidy Rate Percent"
              className="w-20 p-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-black text-center text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
            />
            {isDeshmukhRateDirty && (
              <button
                type="button"
                onClick={handleSaveDeshmukhFYRate}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-sm"
                title={`${deshmukhFY} साठी ${parsedDeshmukhDraft}% दर सेव्ह करा`}
              >
                <Check size={13} /> {deshmukhFY} साठी जतन करा
              </button>
            )}
            {savedDeshmukhConfig.hasFYOverride && (
              <button
                type="button"
                onClick={handleResetDeshmukhFYRate}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-600 hover:bg-slate-200 dark:hover:bg-slate-500 text-slate-700 dark:text-slate-100 text-[11px] font-bold transition"
                title={`डिफॉल्ट (${settings.deshmukhSubsidyRate ?? 3}%) वर परत आणा`}
              >
                <RotateCcw size={12} /> डिफॉल्ट ({settings.deshmukhSubsidyRate ?? 3}%)
              </button>
            )}
          </div>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold bg-emerald-100/50 dark:bg-emerald-950/30 px-3 py-1.5 rounded-lg text-emerald-800 dark:text-emerald-300 border border-emerald-200/50 dark:border-emerald-800/30">
          वाटप: ०१/०४/{startYear} ते ३१/०३/{endYear} • कटऑफ: ३०/०६/{endYear} • {limitLabel}पर्यंत अल्पमुदत पीक कर्ज • {rateMr}% दर
        </span>
      </div>
    );

    if (activeSubTab === 'Dr. P. Deshmukh Incentive') {
      const incentiveData = filteredIncentiveRaw.map((item, idx) => ({
        ...item,
        product: item.product.toLocaleString(),
        id: idx + 1
      }));

      const totalPrincipalSum = filteredIncentiveRaw.reduce((s, r) => s + r.principal, 0);
      const totalProductSum = filteredIncentiveRaw.reduce((s, r) => s + r.product, 0);
      const totalSubsidySum = filteredIncentiveRaw.reduce((s, r) => s + (r.subsidy || 0), 0);

      const columns: Column<typeof incentiveData[0]>[] = [
        { header: 'अ. क्र.', accessorKey: 'id', width: '50px' },
        { header: 'खाते पान क्र.', accessorKey: 'ledgerPageNo', width: '70px', className: 'font-mono text-center' },
        { header: 'सभासदांचे नाव', accessorKey: 'name', className: 'font-bold text-slate-700 dark:text-slate-300' },
        { header: 'प्रवर्ग', accessorKey: 'category' },
        { header: 'गांव', accessorKey: 'village' },
        { header: 'कर्ज तारीख', accessorKey: 'loanDate', render: (i) => fmtDateDMY(i.loanDate) },
        { header: 'परतफेड दिनांक', accessorKey: 'repaymentDate', render: (i) => fmtDateDMY(i.repaymentDate) },
        { header: 'दिवस', accessorKey: 'days' },
        { header: `मुद्दल (${limitLabel}पर्यंत)`, accessorKey: 'principal', render: (i) => `${i.principal.toLocaleString()}` },
        { header: 'प्रॉडक्ट', accessorKey: 'product', width: '200px', className: 'text-xs font-mono text-slate-600 dark:text-slate-400' },
        {
          header: `${subsidyRatePercent}% व्याज सवलत रक्कम`,
          accessorKey: 'subsidy',
          render: (i) => i.subsidy !== undefined && i.subsidy !== null ? `${i.subsidy.toLocaleString()}` : '',
          className: 'font-bold text-green-600 text-center'
        },
        { header: 'बँक खाते', accessorKey: 'bankAccount', className: 'font-mono text-xs' },
      ];

      return (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in zoom-in duration-300">
          <div className="bg-emerald-600 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
              <h2 className="text-xl font-bold text-center md:text-left">डॉ. पंजाबराव देशमुख व्याज सवलत योजना यादी</h2>
              <p className="text-sm text-center md:text-left opacity-80 mt-1">Detailed list for Dr. P. Deshmukh Interest Subvention</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleDeshmukhDetailedExport}
                className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
              >
                <Download size={16} /> Export Excel (प्रमाणपत्रासह)
              </button>
              <button
                onClick={handleDeshmukhCombinedExport}
                className="flex items-center gap-2 px-3 py-2 bg-white/15 hover:bg-white/25 text-white rounded-lg transition text-sm font-medium border border-white/30"
                title="देशमुख योजना यादी व गोषवारा दोन्ही शीट्स एकाच Excel फाईलमध्ये डाउनलोड करा"
              >
                <FileSpreadsheet size={16} /> Combined Excel (यादी + गोषवारा)
              </button>
            </div>
          </div>
          <div className="flex-1 flex flex-col min-h-0 p-4 gap-3">
            {fySelector}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border dark:border-slate-700">
                <div className="text-slate-500 font-bold">पात्र शेतकरी</div>
                <div className="text-base font-black text-slate-800 dark:text-white">{filteredIncentiveRaw.length}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
                <div className="text-blue-700 dark:text-blue-300 font-bold">पात्र कर्ज / परतफेड</div>
                <div className="text-base font-black text-blue-900 dark:text-blue-100">₹{totalPrincipalSum.toLocaleString()}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border dark:border-slate-700">
                <div className="text-slate-500 font-bold">एकूण प्रॉडक्ट</div>
                <div className="text-base font-black text-slate-800 dark:text-white">{totalProductSum.toLocaleString()}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                <div className="text-emerald-700 dark:text-emerald-300 font-bold">एकूण {rateMr}% व्याज सवलत</div>
                <div className="text-base font-black text-emerald-800 dark:text-emerald-200">₹{totalSubsidySum.toLocaleString()}</div>
              </div>
            </div>
            <div className="flex-1 overflow-auto">
              <ReportTable title="" columns={columns} data={incentiveData} enableDateFilter={false} enableExport={false} enableShare={false} onRowClick={(item) => handleMemberClick(item.realId)} />
            </div>
          </div>
        </div>
      );
    }

    if (activeSubTab === 'Summary') {
      const summaryRowsWithTotals = [...summaryData];
      if (summaryRowsWithTotals.length > 0) {
        const totals = summaryRowsWithTotals.reduce((acc, curr) => ({
          id: 0,
          category: 'एकूण',
          crop: '',
          memberCount: acc.memberCount + curr.memberCount,
          disbursement: acc.disbursement + curr.disbursement,
          repayment: acc.repayment + curr.repayment,
          product: acc.product + curr.product,
          subsidy: acc.subsidy + curr.subsidy,
          totalBenefit: acc.totalBenefit + curr.totalBenefit
        }), { memberCount: 0, disbursement: 0, repayment: 0, product: 0, subsidy: 0, totalBenefit: 0 } as any);
        summaryRowsWithTotals.push(totals);
      }

      const columns: Column<any>[] = [
        { header: 'अ. क्र.', accessorKey: 'id', render: (i) => i.id === 0 ? '' : i.id },
        { header: 'प्रवर्ग', accessorKey: 'category', render: (i) => i.id === 0 ? <span className="font-black text-emerald-700 dark:text-emerald-400">{i.category}</span> : i.category },
        { header: 'पिकाचे नाव', accessorKey: 'crop' },
        { header: 'सभासद संख्या', accessorKey: 'memberCount', className: 'text-center font-bold' },
        { header: 'कर्जवाटप रक्कम', accessorKey: 'disbursement', render: (i) => i.disbursement.toLocaleString(), className: 'font-semibold' },
        { header: 'कर्ज परतफेड', accessorKey: 'repayment', render: (i) => i.repayment.toLocaleString(), className: 'font-semibold' },
        { header: 'प्रॉडक्ट', accessorKey: 'product', render: (i) => i.product.toLocaleString() },
        { header: `${rateMr}% व्याज सवलत रुपये`, accessorKey: 'subsidy', render: (i) => i.subsidy.toLocaleString(), className: 'text-green-600 font-bold' },
        { header: 'एकूण व्याज सवलत लाभाची रक्कम', accessorKey: 'totalBenefit', render: (i) => i.totalBenefit.toLocaleString(), className: 'text-green-600 font-bold' },
      ];

      return (
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-in fade-in zoom-in duration-300">
          <div className="bg-emerald-600 text-white p-4 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
              <h2 className="text-xl font-bold text-center md:text-left">डॉ. पंजाबराव देशमुख व्याज सवलत योजना - एकत्रीकरण गोषवारा</h2>
              <p className="text-sm text-center md:text-left opacity-80 mt-1">Summary of Dr. P. Deshmukh Interest Subvention</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleDeshmukhSummaryExport}
                className="flex items-center gap-2 px-3 py-2 bg-green-500/20 hover:bg-green-500/40 text-green-100 rounded-lg transition text-sm font-medium border border-green-400/30"
              >
                <Download size={16} /> Export Excel
              </button>
              <button
                onClick={handleDeshmukhCombinedExport}
                className="flex items-center gap-2 px-3 py-2 bg-white/15 hover:bg-white/25 text-white rounded-lg transition text-sm font-medium border border-white/30"
                title="देशमुख योजना यादी व गोषवारा दोन्ही शीट्स एकाच Excel फाईलमध्ये डाउनलोड करा"
              >
                <FileSpreadsheet size={16} /> Combined Excel (यादी + गोषवारा)
              </button>
            </div>
          </div>
          <div className="flex-1 flex flex-col min-h-0 p-4">
            {fySelector}
            <div className="flex-1 overflow-auto">
              <ReportTable title="" columns={columns} data={summaryRowsWithTotals} enableExport={false} enableShare={false} />
            </div>
          </div>
        </div>
      );
    }

    return <div className="p-8 text-center text-slate-500">Feature '{activeSubTab}' is under development.</div>;
  };

  const renderBankIncentive = () => {
    const allIncentiveLoans = getFYLoans(activeStart, activeEnd);

    if (activeSubTab === 'Within ₹50,000' || activeSubTab === 'Above ₹50,000') {
      const isAbove = activeSubTab === 'Above ₹50,000';
      const filteredLoans = allIncentiveLoans.filter(item =>
        isAbove ? item.loanAmount > 50000 : item.loanAmount <= 50000
      );

      const incentiveData = filteredLoans.map((item, idx) => ({
        id: idx + 1,
        realId: item.member.id,
        name: item.member.name,
        loanDate: item.loanDate,
        loanAmount: item.loanAmount,
        repaymentDate: item.repaymentDate,
        repaymentAmount: item.repaymentAmount,
        remainingPrincipal: item.remainingPrincipal,
        days: item.days,
        product: item.product,
        interest3: item.interest3,
        interest2_5: item.interest2_5,
        bankAccount: item.member.bankAccountNo || 'N/A'
      }));

      const totalDisb = filteredLoans.reduce((s, i) => s + i.loanAmount, 0);
      const totalRepaid = filteredLoans.reduce((s, i) => s + i.repaymentAmount, 0);
      const totalRemaining = filteredLoans.reduce((s, i) => s + i.remainingPrincipal, 0);
      const fullRepaidCnt = filteredLoans.filter(i => i.isRepaid).length;
      const totalInt3 = filteredLoans.reduce((s, i) => s + (i.interest3 || 0), 0);
      const totalInt25 = filteredLoans.reduce((s, i) => s + (i.interest2_5 || 0), 0);

      const fmtDate = (dateStr: string) => {
        if (!dateStr || dateStr === '-') return '-';
        try {
          const [y, m, d] = dateStr.split('-');
          if (y && m && d) return `${d}-${m}-${y}`;
          return dateStr;
        } catch { return dateStr; }
      };

      const columns: Column<any>[] = [
        { header: 'अ. क्र.', accessorKey: 'id', width: '50px' },
        { header: 'सभासदांचे नाव', accessorKey: 'name', className: 'font-bold' },
        { header: 'कर्ज तारीख', accessorKey: 'loanDate', render: (i) => fmtDate(i.loanDate) },
        { header: 'कर्ज रक्कम', accessorKey: 'loanAmount', render: (i) => `${i.loanAmount.toLocaleString()}` },
        { header: 'परतफेड तारीख', accessorKey: 'repaymentDate', render: (i) => fmtDate(i.repaymentDate) },
        { header: 'परतफेड रक्कम', accessorKey: 'repaymentAmount', render: (i) => i.repaymentAmount > 0 ? `${i.repaymentAmount.toLocaleString()}` : '-' },
        { header: 'बाकी मुद्दल', accessorKey: 'remainingPrincipal', render: (i) => i.remainingPrincipal > 0 ? `${i.remainingPrincipal.toLocaleString()}` : '-', className: 'text-amber-600 font-semibold' },
        { header: 'दिवस', accessorKey: 'days', render: (i) => i.days > 0 ? i.days : '-' },
        { header: 'प्रॉडक्ट', accessorKey: 'product', render: (i) => i.product > 0 ? i.product.toLocaleString() : '-' },
        { header: '3% व्याज', accessorKey: 'interest3', render: (i) => i.interest3 ? `${i.interest3.toLocaleString()}` : '-', className: 'text-blue-600 font-bold text-center' },
        { header: '2.50% व्याज', accessorKey: 'interest2_5', render: (i) => i.interest2_5 ? `${i.interest2_5.toLocaleString()}` : '-', className: 'text-indigo-600 font-bold text-center' },
      ];

      return (
        <div className="flex flex-col gap-3 h-full">
          {renderFYSelector()}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border dark:border-slate-700">
              <div className="text-slate-500 font-bold">सभासद (पूर्ण परतफेड)</div>
              <div className="text-sm font-black text-slate-800 dark:text-white">{filteredLoans.length} ({fullRepaidCnt} पूर्ण)</div>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border dark:border-slate-700">
              <div className="text-slate-500 font-bold">एकूण कर्जवाटप</div>
              <div className="text-sm font-black text-slate-800 dark:text-white">₹{totalDisb.toLocaleString()}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
              <div className="text-emerald-700 dark:text-emerald-300 font-bold">एकूण परतफेड</div>
              <div className="text-sm font-black text-emerald-800 dark:text-emerald-100">₹{totalRepaid.toLocaleString()}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
              <div className="text-amber-700 dark:text-amber-300 font-bold">चालु बाकी मुद्दल</div>
              <div className="text-sm font-black text-amber-800 dark:text-amber-100">₹{totalRemaining.toLocaleString()}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
              <div className="text-blue-700 dark:text-blue-300 font-bold">एकूण 3% व्याज</div>
              <div className="text-sm font-black text-blue-800 dark:text-blue-100">₹{totalInt3.toLocaleString()}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800">
              <div className="text-indigo-700 dark:text-indigo-300 font-bold">एकूण 2.50% व्याज</div>
              <div className="text-sm font-black text-indigo-800 dark:text-indigo-100">₹{totalInt25.toLocaleString()}</div>
            </div>
          </div>
          <ReportTable title={`Bank Incentive - ${activeSubTab}`} columns={columns} data={incentiveData} enableDateFilter={false} onRowClick={(item) => handleMemberClick(item.realId)} />
        </div>
      );
    }

    if (activeSubTab === 'Summary') {
      const summaryData = computeBankIncentiveSummary(allIncentiveLoans, activeEnd);

      const columns: Column<any>[] = [
        { header: 'अ. क्र.', accessorKey: 'id', render: (i) => i.id === 0 ? '' : i.id },
        { header: 'सभासद संख्या', accessorKey: 'memberCount' },
        { header: 'कर्ज वाटप मर्यादा', accessorKey: 'limit', render: (i) => i.id === 0 ? <span className="font-bold text-blue-600">{i.limit}</span> : i.limit },
        { header: 'कर्जवाटप तारीख', accessorKey: 'disbDate' },
        { header: 'कर्जवाटप रक्कम', accessorKey: 'disbAmount', render: (i) => i.disbAmount.toLocaleString() },
        { header: 'कर्जपरतफेड तारीख', accessorKey: 'repaidDate' },
        { header: 'सभासद संख्या (परतफेड)', accessorKey: 'repaidMemberCount' },
        { header: 'रक्कम (परतफेड)', accessorKey: 'repaymentAmount', render: (i) => i.repaymentAmount.toLocaleString() },
        { header: 'प्रॉडक्ट', accessorKey: 'product', render: (i) => i.product.toLocaleString() },
        { header: '3% प्रमाणे व्याज', accessorKey: 'interest3', render: (i) => i.interest3.toLocaleString(), className: 'text-blue-600' },
        { header: '2.50% प्रमाणे व्याज', accessorKey: 'interest2_5', render: (i) => i.interest2_5.toLocaleString(), className: 'text-indigo-600' },
        { header: 'चालु कर्जबाकी', accessorKey: 'balance', render: (i) => i.balance.toLocaleString() },
        { header: 'एकूण', accessorKey: 'total', render: (i) => i.total === 0 ? '-' : i.total.toLocaleString(), className: 'font-bold' },
      ];

      return (
        <div className="flex flex-col gap-4 h-full">
          {renderFYSelector()}
          <ReportTable title="Bank Incentive Summary (गोषवारा)" columns={columns} data={summaryData} enableDateFilter={false} />
        </div>
      );
    }
    return null;
  };

  const appendNPASheetsToWorkbook = (wb: any, categoryFilter = 'ALL') => {
    const unpaidNpa = getFYLoans(activeStart, activeEnd, true).filter(item => !item.isRepaid);
    const npaBundle = computeNPAReportData(unpaidNpa, activeEnd, categoryFilter);
    XLSXStyle.utils.book_append_sheet(
      wb,
      buildNPADetailedSheet(npaBundle.npaData, activeEnd, categoryFilter),
      'NPA_List'
    );
    XLSXStyle.utils.book_append_sheet(
      wb,
      buildNPACategorySummarySheet({
        summaryData: npaBundle.summaryData,
        largeFarmerTotal: npaBundle.largeFarmerTotal,
        smallFarmerTotal: npaBundle.smallFarmerTotal,
        tribalTotal: npaBundle.tribalTotal,
        generalTotal: npaBundle.generalTotal,
        grandTotal: npaBundle.grandTotal,
        activeEnd
      }),
      'NPA_Goshwara'
    );
    XLSXStyle.utils.book_append_sheet(
      wb,
      buildNPAYearwiseSummarySheet(npaBundle.yearwiseData, activeEnd),
      'NPA_Yearwise'
    );
    return npaBundle;
  };

  const handleExportNPACombinedExcel = async (categoryFilter = npaCategoryFilter) => {
    const wb = XLSXStyle.utils.book_new();
    appendNPASheetsToWorkbook(wb, categoryFilter);
    await saveWorkbookBlob(wb, `NPA_Yadi_And_Goshwara_${activeEnd}.xlsx`);
  };

  const handleExportCategoryCombinedExcel = async () => {
    const wb = XLSXStyle.utils.book_new();
    const todayStr = format(new Date(), 'yyyy-MM-dd');

    if (selectedCategory === 'loan') {
      const demandInfo = computeDemandRegisterData(members, transactions, settings, demandDate);
      const filteredRows = filterDemandRows(demandInfo.demandData);
      const detailRows = filteredRows.length > 0 ? filteredRows : demandInfo.demandData;

      XLSXStyle.utils.book_append_sheet(
        wb,
        buildDemandDetailedSheet(detailRows, demandDate, demandInfo.targetYear, demandFilter),
        'Karj_Magani_Yadi'
      );
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildDemandSummarySheet({
          demandDate,
          targetYear: demandInfo.targetYear,
          largeStats: demandInfo.largeStats,
          smallStats: demandInfo.smallStats,
          totalStats1: demandInfo.totalStats1,
          adivasiStats: demandInfo.adivasiStats,
          nonAdivasiStats: demandInfo.nonAdivasiStats,
          stTotalInterest: demandInfo.stTotalInterest,
          mtTotalInterest: demandInfo.mtTotalInterest
        }),
        'Magani_Goshwara'
      );

      const appendLoanStatusSheet = (sheetName: string, title: string, items: typeof loanData) => {
        const rows = items.map(d => [
          d.memberNo,
          d.name,
          d.village,
          d.loanType,
          d.loanDate,
          d.principal,
          d.interest,
          d.total,
          d.overdueDays
        ]);
        const ws = buildGenericStyledSheet({
          title,
          subtitle: `तारीख: ${fmtDateDMY(todayStr)}`,
          headers: ['सभासद क्र.', 'कर्जदार सभासदाचे नाव', 'गाव', 'कर्ज प्रकार', 'कर्ज उचल तारीख', 'मुद्दल बाकी (₹)', 'थकीत व्याज (₹)', 'एकूण बाकी (₹)', 'थकीत दिवस'],
          rows,
          totalsRow: [
            'एकूण', '', '', '', '',
            items.reduce((s, d) => s + d.principal, 0),
            items.reduce((s, d) => s + d.interest, 0),
            items.reduce((s, d) => s + d.total, 0),
            ''
          ],
          alignments: ['center', 'left', 'center', 'center', 'center', 'right', 'right', 'right', 'center'],
          colWidths: [12, 28, 16, 14, 15, 16, 16, 16, 12]
        });
        XLSXStyle.utils.book_append_sheet(wb, ws, sheetName);
      };

      appendLoanStatusSheet('All_Outstanding', 'सर्व कर्ज बाकी यादी (All Outstanding)', loanData);

      const fyStart = new Date(activeStart);
      const defaulterRows = loanData.filter(d => d.total > 0 && d.loanDate !== 'N/A' && new Date(d.loanDate) < fyStart);
      appendLoanStatusSheet('Overdue_Defaulters', 'थकीत वसुली यादी (Overdue Defaulters)', defaulterRows);

      appendNPASheetsToWorkbook(wb);

      const ratePerAcre = settings.nclRatePerAcre || 32000;
      const cropRows = members.map((m, idx) => {
        const landVal = parseFloat(m.landArea || '0') || 0;
        return [
          idx + 1,
          m.memberNo,
          m.name,
          m.village,
          Number(landVal.toFixed(2)),
          'धान (Paddy) / सोयाबीन',
          Math.round(landVal * ratePerAcre)
        ];
      });
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: '७/१२ आणि ८-अ नुसार पीक पेरा अहवाल',
          headers: ['अ.क्र.', 'सभासद क्र.', 'नाव', 'गाव', 'आराजी / क्षेत्र (Ha.R)', 'पीक पेरा (Crop Sown)', 'कर्ज मर्यादा (₹)'],
          rows: cropRows,
          totalsRow: [
            '', '', 'एकूण', '',
            Number(cropRows.reduce((s, r) => s + Number(r[4]), 0).toFixed(2)),
            '',
            cropRows.reduce((s, r) => s + Number(r[6]), 0)
          ],
          alignments: ['center', 'center', 'left', 'center', 'right', 'center', 'right'],
          colWidths: [8, 12, 28, 16, 18, 24, 16]
        }),
        'Crop_Wise_7_12'
      );

      await saveWorkbookBlob(wb, `Loan_All_Reports_${demandDate}.xlsx`);
      return;
    }

    if (selectedCategory === 'schemes') {
      const { startYear, endYear, allResolvedIncentiveData, summaryData } = computeDeshmukhIncentiveData(
        members,
        transactions,
        deshmukhFY,
        settings,
        activeDeshmukhOverride
      );
      const filteredList = allResolvedIncentiveData.filter(
        item => deshmukhCategory === 'ALL' || item.category === deshmukhCategory
      );
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildDeshmukhDetailedSheet(filteredList, startYear, endYear, deshmukhCategory, fmtDateDMY, settings, societyBanks, activeDeshmukhOverride),
        'Deshmukh_List'
      );
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildDeshmukhSummarySheet(summaryData, deshmukhFY, startYear, endYear, settings, societyBanks, activeDeshmukhOverride),
        'Deshmukh_Summary'
      );
      await saveWorkbookBlob(wb, `Dr_Panjabrao_Deshmukh_All_${deshmukhFY}.xlsx`);
      return;
    }

    if (selectedCategory === 'bank_incentive') {
      const allIncentiveLoans = getFYLoans(activeStart, activeEnd);
      const appendIncentiveBracketSheet = (sheetName: string, title: string, list: typeof allIncentiveLoans) => {
        const rows = list.map((item, idx) => [
          idx + 1,
          item.member.name,
          fmtDateDMY(item.loanDate),
          item.loanAmount,
          fmtDateDMY(item.repaymentDate),
          item.repaymentAmount,
          item.remainingPrincipal,
          item.days,
          item.product,
          item.interest3 || 0,
          item.interest2_5 || 0
        ]);
        XLSXStyle.utils.book_append_sheet(
          wb,
          buildGenericStyledSheet({
            title,
            subtitle: `कालावधी: ${fmtDateDMY(activeStart)} ते ${fmtDateDMY(activeEnd)}`,
            headers: ['अ. क्र.', 'सभासदांचे नाव', 'कर्ज तारीख', 'कर्ज रक्कम', 'परतफेड तारीख', 'परतफेड रक्कम', 'बाकी मुद्दल', 'दिवस', 'प्रॉडक्ट', '3% व्याज', '2.50% व्याज'],
            rows,
            totalsRow: [
              '', 'एकूण', '',
              list.reduce((s, i) => s + i.loanAmount, 0),
              '',
              list.reduce((s, i) => s + i.repaymentAmount, 0),
              list.reduce((s, i) => s + i.remainingPrincipal, 0),
              '',
              list.reduce((s, i) => s + i.product, 0),
              list.reduce((s, i) => s + (i.interest3 || 0), 0),
              list.reduce((s, i) => s + (i.interest2_5 || 0), 0)
            ],
            alignments: ['center', 'left', 'center', 'right', 'center', 'right', 'right', 'center', 'right', 'right', 'right'],
            colWidths: [8, 28, 14, 15, 14, 15, 14, 10, 16, 14, 14]
          }),
          sheetName
        );
      };

      appendIncentiveBracketSheet('Within_50000', 'बँक प्रोत्साहन - ५०,००० /- पावेतो', allIncentiveLoans.filter(i => i.loanAmount <= 50000));
      appendIncentiveBracketSheet('Above_50000', 'बँक प्रोत्साहन - ५०,००० /- चे वरील', allIncentiveLoans.filter(i => i.loanAmount > 50000));

      const summaryRowsFull = computeBankIncentiveSummary(allIncentiveLoans, activeEnd);
      const summaryDataRows = summaryRowsFull.filter((r: any) => r.id !== 0);
      const summaryRows = summaryDataRows.map((r: any) => [
        r.id, r.memberCount, r.limit, r.disbAmount, r.repaidDate,
        r.repaidMemberCount, r.repaymentAmount, r.product, r.interest3, r.interest2_5, r.balance, r.total
      ]);
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Bank Incentive Summary (गोषवारा)',
          subtitle: `कालावधी: ${fmtDateDMY(activeStart)} ते ${fmtDateDMY(activeEnd)}`,
          headers: ['अ. क्र.', 'सभासद संख्या', 'कर्ज वाटप मर्यादा', 'कर्जवाटप रक्कम', 'परतफेड दिनांक', 'परतफेड सभासद', 'परतफेड रक्कम', 'प्रॉडक्ट', '3% व्याज', '2.50% व्याज', 'चालु कर्जबाकी', 'एकूण'],
          rows: summaryRows,
          totalsRow: [
            '',
            summaryRows.reduce((s, r) => s + Number(r[1]), 0),
            'एकूण',
            summaryRows.reduce((s, r) => s + Number(r[3]), 0),
            '',
            summaryRows.reduce((s, r) => s + Number(r[5]), 0),
            summaryRows.reduce((s, r) => s + Number(r[6]), 0),
            summaryRows.reduce((s, r) => s + Number(r[7]), 0),
            summaryRows.reduce((s, r) => s + Number(r[8]), 0),
            summaryRows.reduce((s, r) => s + Number(r[9]), 0),
            summaryRows.reduce((s, r) => s + Number(r[10]), 0),
            summaryRows.reduce((s, r) => s + Number(r[11]), 0)
          ],
          alignments: ['center', 'center', 'left', 'right', 'center', 'center', 'right', 'right', 'right', 'right', 'right', 'right'],
          colWidths: [8, 12, 22, 16, 14, 14, 16, 18, 14, 14, 16, 16]
        }),
        'Summary_Goshwara'
      );

      await saveWorkbookBlob(wb, `Bank_Incentive_All_${activeStart}_to_${activeEnd}.xlsx`);
      return;
    }

    if (selectedCategory === 'financial') {
      const daybookExport = buildDaybookRows({
        transactions,
        members,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
      });

      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Daybook (रोजकीर्द)',
          subtitle: `${financialBounds.label} | तारीख: ${fmtDateDMY(todayStr)}`,
          headers: ['तारीख', 'प्रकार', 'खाते', 'सभासद / संबंधित', 'माध्यम', 'तपशील', 'रक्कम (₹)'],
          rows: daybookExport.map(t => [
            fmtDateDMY(t.date),
            t.type === 'Credit' ? 'Receipt (जमा)' : 'Payment (खर्च)',
            t.categoryLabel,
            t.memberDisplayName,
            t.modeLabel === 'Bank' ? 'बँक' : t.modeLabel === 'Waiver' ? 'कर्जमाफी' : 'रोख',
            t.details || '',
            t.amount
          ]),
          alignments: ['center', 'center', 'left', 'left', 'center', 'left', 'right'],
          colWidths: [14, 16, 24, 24, 12, 34, 16]
        }),
        'Daybook'
      );

      const rpExport = computeReceiptAndPaymentSummary({
        transactions,
        societyBanks,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
      });
      const rpRows: Array<Array<string | number>> = [
        ['आरंभीची रोख शिल्लक (Opening Cash)', 'OPENING', rpExport.openingCash],
        ['आरंभीची बँक शिल्लक (Opening Bank)', 'OPENING', rpExport.openingBank],
        ...rpExport.receiptGroups.map(([cat, amt]) => [cat, 'RECEIPT (जमा)', amt]),
        ...rpExport.paymentGroups.map(([cat, amt]) => [cat, 'PAYMENT (खर्च)', amt]),
        ['कालावधी एकूण जमा (Period Receipts)', 'Summary', rpExport.totalReceipts],
        ['कालावधी एकूण खर्च (Period Payments)', 'Summary', rpExport.totalPayments],
        ['अखेरची रोख शिल्लक (Closing Cash)', 'CLOSING', rpExport.closingCash],
        ['अखेरची बँक शिल्लक (Closing Bank)', 'CLOSING', rpExport.closingBank],
      ];
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Receipt & Payment Account (जमा-खर्च पत्रक)',
          subtitle: financialBounds.label,
          headers: ['तपशील / खाते (Category)', 'प्रकार (Type)', 'रक्कम (₹)'],
          rows: rpRows,
          totalsRow: ['अखेर रोख + बँक शिल्लक (Closing Total)', '', rpExport.closingTotal],
          alignments: ['left', 'center', 'right'],
          colWidths: [38, 18, 18]
        }),
        'Receipt_and_Payment'
      );

      const plExport = computeFinancialProfitAndLoss({
        members,
        societyBanks,
        transactions,
        staffSalaries,
        paddySocietyBills,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
      });
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Profit & Loss Statement (नफा-तोटा पत्रक)',
          subtitle: financialBounds.label,
          headers: ['तपशील (Item)', 'रक्कम (₹)'],
          rows: [
            ['वसूल कर्ज व्याज उत्पन्न (Interest Collected)', plExport.interestCollected],
            ['धान कमिशन व भाडे बिले जमा (Paddy Bills)', plExport.paddyBillsReceived],
            ['एकूण उत्पन्न (Total Realized Income)', plExport.totalIncome],
            ...plExport.expenseBreakdown.map(([cat, amt]) => [`खर्च: ${cat}`, amt]),
            ['कर्मचारी पगार अदा (Staff Salaries Paid)', plExport.salariesPaid],
            ['एकूण खर्च (Total Expenditure)', plExport.totalExpenditure],
            ['सदस्यांकडील येणे बाकी व्याज (Booked Interest Info)', plExport.bookedInterestDue],
          ],
          totalsRow: ['निव्वळ नफा / तोटा (Net Surplus / Deficit)', plExport.netSurplus],
          alignments: ['left', 'right'],
          colWidths: [44, 20]
        }),
        'Profit_and_Loss'
      );

      const ledgerExport = computeGeneralLedgerData({
        transactions,
        members,
        selectedAccount: filterLedgerAccount,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
      });
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: `General Ledger (खातेवही) - ${filterLedgerAccount}`,
          subtitle: `${financialBounds.label} | आरंभीची शिल्लक: ₹${ledgerExport.openingBalance.toLocaleString('en-IN')}`,
          headers: ['दिनांक', 'प्रकार', 'खाते', 'सभासद / संबंधित', 'तपशील', 'जमा (₹)', 'नावे (₹)', 'शिल्लक (₹)'],
          rows: ledgerExport.rowsAsc.map(r => [
            fmtDateDMY(r.date),
            r.type === 'Credit' ? 'जमा' : 'नावे',
            r.categoryLabel,
            r.memberDisplayName,
            r.details || '-',
            r.creditAmount > 0 ? r.creditAmount : '',
            r.debitAmount > 0 ? r.debitAmount : '',
            r.runningBalance
          ]),
          totalsRow: ['', '', 'एकूण', '', '', ledgerExport.totalCredit, ledgerExport.totalDebit, ledgerExport.closingBalance],
          alignments: ['center', 'center', 'left', 'left', 'left', 'right', 'right', 'right'],
          colWidths: [13, 10, 22, 22, 30, 14, 14, 16]
        }),
        'General_Ledger'
      );

      const bsExport = computeFinancialBalanceSheet({
        members,
        societyBanks,
        transactions,
        staffSalaries,
        paddySocietyBills,
        startDate: financialBounds.start,
        endDate: financialBounds.end,
        isAllTime: financialBounds.isAllTime,
        includeBookedInterestInAssets: includeBalanceSheetInterest,
      });
      const bsRows: Array<Array<string | number>> = [
        ...bsExport.liabilities.map(item => ['LIABILITIES (देणी)', item.name, item.amount]),
        ['LIABILITIES (देणी)', 'एकूण देणी (Total Liabilities)', bsExport.totalLiab],
        ...bsExport.assets.map(item => ['ASSETS (मालमत्ता)', item.name, item.amount]),
        ['ASSETS (मालमत्ता)', 'एकूण मालमत्ता (Total Assets)', bsExport.totalAssets],
      ];
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Balance Sheet (ताळेबंद)',
          subtitle: `As of ${financialBounds.isAllTime ? fmtDateDMY(todayStr) : fmtDateDMY(financialBounds.end)}`,
          headers: ['बाजू (Side)', 'तपशील (Particulars)', 'रक्कम (₹)'],
          rows: bsRows,
          totalsRow: ['Summary', 'फरक (Assets - Liabilities)', bsExport.totalAssets - bsExport.totalLiab],
          alignments: ['center', 'left', 'right'],
          colWidths: [22, 40, 20]
        }),
        'Balance_Sheet'
      );

      await saveWorkbookBlob(wb, `Financial_All_Reports_${todayStr}.xlsx`);
      return;
    }

    if (selectedCategory === 'membership') {
      const shareMembers = members
        .filter(m => (m.shareBalance || 0) > 0)
        .sort((a, b) => {
          const numA = parseInt(a.memberNo.replace(/\D/g, '')) || 0;
          const numB = parseInt(b.memberNo.replace(/\D/g, '')) || 0;
          return numA !== numB ? numA - numB : a.memberNo.localeCompare(b.memberNo);
        });
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Shares Capital Register (भागभांडवल यादी)',
          headers: ['सभासद क्र.', 'सभासदांचे नाव', 'गाव', 'प्रवर्ग', 'लिंग', 'भागभांडवल / शेअर्स (₹)'],
          rows: shareMembers.map(m => [m.memberNo, m.name, m.village, m.category || '', m.gender || '', m.shareBalance || 0]),
          totalsRow: ['एकूण', '', '', '', '', shareMembers.reduce((s, m) => s + (m.shareBalance || 0), 0)],
          alignments: ['center', 'left', 'center', 'center', 'center', 'right'],
          colWidths: [12, 28, 16, 12, 12, 20]
        }),
        'Shares_Capital'
      );

      const casteSummary = ['ST', 'SC', 'OBC', 'OPEN'].map(cat => {
        const grp = members.filter(m => m.category === cat);
        return ['प्रवर्ग (Caste)', cat, grp.length, grp.reduce((s, m) => s + (m.shareBalance || 0), 0), grp.reduce((s, m) => s + (m.loanPrincipal || 0), 0)];
      });
      const genderSummary = ['Male', 'Female'].map(g => {
        const grp = members.filter(m => m.gender === g);
        return ['लिंग (Gender)', g === 'Male' ? 'पुरुष (Male)' : 'महिला (Female)', grp.length, grp.reduce((s, m) => s + (m.shareBalance || 0), 0), grp.reduce((s, m) => s + (m.loanPrincipal || 0), 0)];
      });
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'प्रवर्ग व लिंग निहाय गोषवारा (Caste & Gender Summary)',
          headers: ['वर्गीकरण', 'गट', 'सभासद संख्या', 'एकूण शेअर्स (₹)', 'एकूण कर्ज बाकी (₹)'],
          rows: [...casteSummary, ...genderSummary],
          totalsRow: ['एकूण सभासद', '', members.length, members.reduce((s, m) => s + (m.shareBalance || 0), 0), members.reduce((s, m) => s + (m.loanPrincipal || 0), 0)],
          alignments: ['center', 'left', 'center', 'right', 'right'],
          colWidths: [18, 20, 14, 18, 18]
        }),
        'Caste_Gender_Summary'
      );

      const allActiveLoans = getFYLoans(activeStart, activeEnd, true);
      const loanLookup = new Map();
      allActiveLoans.forEach(l => loanLookup.set(l.member.id, l));
      const voterRows = members.filter(m => m.isActive).map((m, idx) => {
        const currentLoan = loanLookup.get(m.id);
        const hasOverdue = currentLoan && !currentLoan.isRepaid && currentLoan.interest6 && currentLoan.interest6 > 0;
        return [idx + 1, m.memberNo, m.name, m.village, m.shareBalance || 0, hasOverdue ? 'थकबाकीदार (अपात्र)' : 'पात्र (Eligible)'];
      });
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'पात्र मतदार यादी (Voter List)',
          headers: ['अ.क्र.', 'सभासद क्र.', 'नाव', 'गाव', 'शेअर्स (₹)', 'मतदान पात्रता'],
          rows: voterRows,
          alignments: ['center', 'center', 'left', 'center', 'right', 'center'],
          colWidths: [8, 12, 28, 16, 14, 22]
        }),
        'Voter_List'
      );

      const divRows = shareMembers.map((m, idx) => [
        idx + 1,
        m.memberNo,
        m.name,
        m.village,
        m.shareBalance,
        Math.round(m.shareBalance * (dividendRate / 100))
      ]);
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: `लाभांश वाटप यादी (Dividend @ ${dividendRate}%)`,
          headers: ['अ.क्र.', 'सभासद क्र.', 'नाव', 'गाव', 'शेअर्स (₹)', 'लाभांश रक्कम (₹)'],
          rows: divRows,
          totalsRow: ['', '', 'एकूण', '', divRows.reduce((s, r) => s + Number(r[4]), 0), divRows.reduce((s, r) => s + Number(r[5]), 0)],
          alignments: ['center', 'center', 'left', 'center', 'right', 'right'],
          colWidths: [8, 12, 28, 16, 16, 18]
        }),
        'Dividend_Distribution'
      );

      const kycRows = members.map((m, idx) => {
        const missing = [];
        if (!m.aadhar || m.aadhar.length < 12) missing.push('आधार कार्ड');
        if (!m.bankAccountNo) missing.push('बँक खाते');
        if (!m.mobile || m.mobile.length < 10) missing.push('मोबाईल क्र.');
        if (!m.photoUrl) missing.push('फोटो');
        return [idx + 1, m.memberNo, m.name, m.village, m.aadhar || '-', m.bankAccountNo || '-', m.mobile || '-', missing.length > 0 ? missing.join(', ') : 'सर्व पूर्ण (All OK)'];
      });
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'KYC आणि डॉक्युमेंट्स तपासणी अहवाल',
          headers: ['अ.क्र.', 'सभासद क्र.', 'नाव', 'गाव', 'आधार क्र.', 'बँक खाते', 'मोबाईल', 'अपूर्ण कागदपत्रे / माहिती'],
          rows: kycRows,
          alignments: ['center', 'center', 'left', 'center', 'center', 'center', 'center', 'left'],
          colWidths: [8, 12, 26, 14, 16, 18, 14, 28]
        }),
        'KYC_Documents'
      );

      await saveWorkbookBlob(wb, `Membership_All_Reports_${todayStr}.xlsx`);
      return;
    }

    if (selectedCategory === ('inventory' as CategoryId)) {
      const exportSeasonCode = paddyReportSeasonFilter === 'All' ? 'all' : paddyReportSeasonFilter;
      const exportSeasonMeta = paddyReportSeasonFilter === 'All'
        ? null
        : paddySeasons.find(s => s.code === paddyReportSeasonFilter) || null;
      const exportSeasonLabel = exportSeasonMeta ? `${exportSeasonMeta.code} - ${exportSeasonMeta.name}` : 'सर्व हंगाम (All)';

      const overallExportStock = computePaddyStockSummary({
        paddyPurchases,
        dispatches,
        inventoryAdjustments,
        paddySeasons,
        seasonCode: exportSeasonCode,
      });

      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Paddy Stock Report (धान साठा अहवाल)',
          subtitle: `हंगाम: ${exportSeasonLabel} | तारीख: ${fmtDateDMY(todayStr)}`,
          headers: ['तपशील / साठा विभाग', 'पोती (Bags)', 'वजन (Qtl)'],
          rows: [
            ['Total Purchased (एकूण खरेदी)', overallExportStock.purchaseTotal.bags, Number(overallExportStock.purchaseTotal.weight.toFixed(2))],
            ['Stock Adjustments (प्रारंभिक / दुरुस्ती / घट)', overallExportStock.adjustmentTotal.bags, Number(overallExportStock.adjustmentTotal.weight.toFixed(2))],
            ['Total Dispatched (एकूण वाहतूक)', overallExportStock.dispatchTotal.bags, Number(overallExportStock.dispatchTotal.weight.toFixed(2))],
            ['Current Stock (सध्याचा एकूण साठा)', overallExportStock.closingTotal.bags, Number(overallExportStock.closingTotal.weight.toFixed(2))],
            ['Godown Stock (गोदाम)', overallExportStock.godown.bags, Number(overallExportStock.godown.weight.toFixed(2))],
            ['Shed Stock (शेड)', overallExportStock.shed.bags, Number(overallExportStock.shed.weight.toFixed(2))],
            ['Open Stock (उघड्यावर)', overallExportStock.open.bags, Number(overallExportStock.open.weight.toFixed(2))]
          ],
          alignments: ['left', 'right', 'right'],
          colWidths: [38, 16, 16]
        }),
        'Paddy_Stock'
      );

      const { newBags, oldBags, usedOnceBags } = overallExportStock.gunnyBags;
      const totRec = newBags.receivedNet + oldBags.receivedNet + usedOnceBags.receivedNet;
      const totUsed = newBags.usedInPurchase + oldBags.usedInPurchase + usedOnceBags.usedInPurchase;
      const totRem = newBags.remainingEmpty + oldBags.remainingEmpty + usedOnceBags.remainingEmpty;
      const totDisp = newBags.dispatchedWithPaddy + oldBags.dispatchedWithPaddy + usedOnceBags.dispatchedWithPaddy;

      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Gunny Bags Inventory (रिकाम्या पोत्यांचा साठा)',
          subtitle: `हंगाम: ${exportSeasonLabel}`,
          headers: ['पोत्यांचा प्रकार', 'प्रारंभिक / जमा आवक', 'खरेदीत वापरलेले', 'शिल्लक रिकामी पोती', 'मिलकडे भरती पाठवलेली'],
          rows: [
            ['New Bags (नवीन)', newBags.receivedNet, newBags.usedInPurchase, newBags.remainingEmpty, newBags.dispatchedWithPaddy],
            ['Old Bags (जुने)', oldBags.receivedNet, oldBags.usedInPurchase, oldBags.remainingEmpty, oldBags.dispatchedWithPaddy],
            ['Used Once (एकदा वापरलेले)', usedOnceBags.receivedNet, usedOnceBags.usedInPurchase, usedOnceBags.remainingEmpty, usedOnceBags.dispatchedWithPaddy]
          ],
          totalsRow: ['एकूण', totRec, totUsed, totRem, totDisp],
          alignments: ['left', 'right', 'right', 'right', 'right'],
          colWidths: [28, 20, 18, 20, 22]
        }),
        'Gunny_Bags'
      );

      const exportSeasons = paddyReportSeasonFilter === 'All'
        ? paddySeasons
        : paddySeasons.filter(s => s.code === paddyReportSeasonFilter);

      const seasonRows = exportSeasons.map(season => {
        const sp = paddyPurchases.filter(p => p.season === season.code);
        const bagBags = sp.reduce((acc, curr) => acc + (Number(curr.newBags) || 0) + (Number(curr.oldBags) || 0) + (Number(curr.usedOnceBags) || 0), 0);
        const bagWt = sp.reduce((acc, curr) => acc + (Number(curr.newWeight) || 0) + (Number(curr.oldWeight) || 0) + (Number(curr.usedOnceWeight) || 0), 0);
        const sStock = computePaddyStockSummary({
          paddyPurchases,
          dispatches,
          inventoryAdjustments,
          paddySeasons,
          seasonCode: season.code,
        });
        const pBags = sStock.purchaseTotal.bags > 0 ? sStock.purchaseTotal.bags : bagBags;
        const pWt = sStock.purchaseTotal.weight > 0 ? sStock.purchaseTotal.weight : bagWt;
        const dBags = sStock.dispatchTotal.bags;
        const dWt = sStock.dispatchTotal.weight;
        const bBags = Math.max(0, pBags + sStock.adjustmentTotal.bags - dBags);
        const bWt = Math.max(0, pWt + sStock.adjustmentTotal.weight - dWt);
        const actBags = season.actualBags !== undefined ? season.actualBags : bBags;
        const actWt = season.actualWeight !== undefined ? season.actualWeight : bWt;
        const lossWt = Math.max(0, bWt - actWt);
        return [
          season.code,
          pBags, Number(pWt.toFixed(2)),
          dBags, Number(dWt.toFixed(2)),
          bBags, Number(bWt.toFixed(2)),
          actBags, Number(actWt.toFixed(2)),
          Number(lossWt.toFixed(2))
        ];
      });
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Paddy Season Summary (हंगामनिहाय धान गोषवारा)',
          headers: ['हंगाम', 'खरेदी पोती', 'खरेदी वजन (Qtl)', 'वाहतूक पोती', 'वाहतूक वजन (Qtl)', 'बुक शिल्लक पोती', 'बुक वजन (Qtl)', 'प्रत्यक्ष पोती', 'प्रत्यक्ष वजन (Qtl)', 'घट वजन (Qtl)'],
          rows: seasonRows,
          totalsRow: [
            'एकूण',
            seasonRows.reduce((s, r) => s + Number(r[1]), 0),
            Number(seasonRows.reduce((s, r) => s + Number(r[2]), 0).toFixed(2)),
            seasonRows.reduce((s, r) => s + Number(r[3]), 0),
            Number(seasonRows.reduce((s, r) => s + Number(r[4]), 0).toFixed(2)),
            seasonRows.reduce((s, r) => s + Number(r[5]), 0),
            Number(seasonRows.reduce((s, r) => s + Number(r[6]), 0).toFixed(2)),
            seasonRows.reduce((s, r) => s + Number(r[7]), 0),
            Number(seasonRows.reduce((s, r) => s + Number(r[8]), 0).toFixed(2)),
            Number(seasonRows.reduce((s, r) => s + Number(r[9]), 0).toFixed(2))
          ],
          alignments: ['center', 'right', 'right', 'right', 'right', 'right', 'right', 'right', 'right', 'right'],
          colWidths: [14, 12, 16, 12, 16, 15, 16, 14, 16, 14]
        }),
        'Season_Summary'
      );

      const storageRows = exportSeasons.map(season => {
        const sp = paddyPurchases.filter(p => p.season === season.code);
        const tribal = sp.reduce((acc, curr) => acc + (Number(curr.tribalMembers) || 0), 0);
        const nonTribal = sp.reduce((acc, curr) => acc + (Number(curr.nonTribalMembers) || 0), 0);
        const gB = sp.reduce((acc, curr) => acc + (Number(curr.godownBags) || 0), 0);
        const gW = sp.reduce((acc, curr) => acc + (Number(curr.godownWeight) || 0), 0);
        const sB = sp.reduce((acc, curr) => acc + (Number(curr.shedBags) || 0), 0);
        const sW = sp.reduce((acc, curr) => acc + (Number(curr.shedWeight) || 0), 0);
        const oB = sp.reduce((acc, curr) => acc + (Number(curr.openBags) || 0), 0);
        const oW = sp.reduce((acc, curr) => acc + (Number(curr.openWeight) || 0), 0);
        return [
          season.name,
          tribal,
          nonTribal,
          tribal + nonTribal,
          gB,
          Number(gW.toFixed(2)),
          sB,
          Number(sW.toFixed(2)),
          oB,
          Number(oW.toFixed(2)),
          gB + sB + oB,
          Number((gW + sW + oW).toFixed(2))
        ];
      });
      XLSXStyle.utils.book_append_sheet(
        wb,
        buildGenericStyledSheet({
          title: 'Purchase Storage Report (खरेदी साठवणूक विभागणी)',
          subtitle: 'फक्त खरेदी साठवणूक तपशील (डिस्पॅच वजा न करता)',
          headers: ['हंगाम', 'आदिवासी', 'गैर-आदिवासी', 'एकूण शेतकरी', 'गोदाम पोती', 'गोदाम (Qtl)', 'शेड पोती', 'शेड (Qtl)', 'उघड्यावर पोती', 'उघड्यावर (Qtl)', 'एकूण पोती', 'एकूण (Qtl)'],
          rows: storageRows,
          totalsRow: [
            'एकूण',
            storageRows.reduce((s, r) => s + Number(r[1]), 0),
            storageRows.reduce((s, r) => s + Number(r[2]), 0),
            storageRows.reduce((s, r) => s + Number(r[3]), 0),
            storageRows.reduce((s, r) => s + Number(r[4]), 0),
            Number(storageRows.reduce((s, r) => s + Number(r[5]), 0).toFixed(2)),
            storageRows.reduce((s, r) => s + Number(r[6]), 0),
            Number(storageRows.reduce((s, r) => s + Number(r[7]), 0).toFixed(2)),
            storageRows.reduce((s, r) => s + Number(r[8]), 0),
            Number(storageRows.reduce((s, r) => s + Number(r[9]), 0).toFixed(2)),
            storageRows.reduce((s, r) => s + Number(r[10]), 0),
            Number(storageRows.reduce((s, r) => s + Number(r[11]), 0).toFixed(2))
          ],
          alignments: ['left', 'right', 'right', 'right', 'right', 'right', 'right', 'right', 'right', 'right', 'right', 'right'],
          colWidths: [20, 10, 12, 13, 11, 13, 10, 12, 13, 14, 11, 14]
        }),
        'Purchase_Storage'
      );

      await saveWorkbookBlob(wb, `Inventory_All_Reports_${todayStr}.xlsx`);
    }
  };

  const renderContent = () => {
    switch (selectedCategory) {
      case 'financial': return renderFinancial();
      case 'loan': return renderLoan();
      case 'membership': return renderMembership();
      case 'schemes': return renderSchemes();
      case 'bank_incentive': return renderBankIncentive();
      case 'inventory' as CategoryId: return renderInventory();
      default: return null;
    }
  };

  // --- Main Render ---

  if (!selectedCategory) {
    // Grid View
    return (
      <div className="p-4 md:p-8 pb-24 animate-fade-in">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-white mb-6 flex items-center gap-2">
          <FileText className="text-blue-600" /> Reports Center
        </h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {REPORT_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => handleCategoryClick(cat.id)}
              className="group bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700 hover:shadow-xl hover:border-blue-200 dark:hover:border-blue-800 transition-all text-left flex flex-col justify-between h-48 relative overflow-hidden"
            >
              <div className={`absolute top-0 right-0 w-24 h-24 ${cat.color} opacity-10 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110`}></div>

              <div>
                <div className={`w-12 h-12 ${cat.color} text-white rounded-xl flex items-center justify-center mb-4 shadow-md`}>
                  {cat.icon}
                </div>
                <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-1 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                  {cat.title}
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {cat.subTabs.length} Report Types
                </p>
              </div>

              <div className="flex items-center text-sm font-medium text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors self-start mt-4">
                View Reports <ChevronRight size={16} className="ml-1" />
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Details View
  const currentCategory = REPORT_CATEGORIES.find(c => c.id === selectedCategory);
  const useMobileSubTabMenu = Boolean(selectedCategory && MOBILE_SUBTAB_MENU_CATEGORIES.has(selectedCategory));

  const getSubTabLabel = (tab: string): string => {
    if (settings.memberNameLanguage === 'en') return tab;
    switch (tab) {
      case 'Daybook': return 'रोजकीर्द (Daybook)';
      case 'Receipt & Payment': return 'जमा-खर्च पत्रक';
      case 'Profit & Loss': return 'नफा-तोटा पत्रक';
      case 'General Ledger': return 'खातेवही (Ledger)';
      case 'Balance Sheet': return 'ताळेबंद (Balance Sheet)';
      case 'All Outstanding': return 'सर्व थकबाकी';
      case 'Regular (FY)': return 'नियमित कर्ज (चालू वर्ष)';
      case 'Recovery Report': return 'वसुली अहवाल';
      case 'Repaid (FY)': return 'परतफेड कर्ज (चालू वर्ष)';
      case 'Overdue Recoveries': return 'थकीत वसुली';
      case 'NPA List': return 'एनपीए (NPA) यादी';
      case 'Summary': return 'गोषवारा';
      case 'Loan Recovery Analysis': return 'कर्ज वसुली विश्लेषण';
      case 'Demand Register': return 'कर्ज मागणी यादी';
      case 'Paddy Stock': return 'धान शिल्लक साठा';
      case 'Gunny Bags': return 'बारदाना (पोती) साठा';
      case 'Paddy Season Report': return 'हंगामनिहाय साठा व घट';
      case 'Purchase Storage Report': return 'खरेदी साठवणूक विभागणी';
      case 'Form A Report': return 'अ नमुना (Form A)';
      case 'Form F Report': return 'फ नमुना (Form F)';
      case 'Form G Report': return 'ग नमुना (Form G)';
      default: return tab;
    }
  };

  return (
    <div className="flex flex-col min-h-screen">
      {/* Top Navigation Bar (Sticky + auto frosted blur on scroll) */}
      <StickyPageHeader
        className="p-2 sm:p-3 md:px-5 md:py-3"
        defaultClassName="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shadow-sm"
        scrolledClassName="bg-white/90 dark:bg-slate-800/90 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                onClick={handleBack}
                aria-label="Back"
                className="p-1.5 sm:p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition text-slate-600 dark:text-slate-300 shrink-0"
              >
                <ArrowLeft size={19} />
              </button>
              <div className={`p-1.5 sm:p-2 rounded-lg ${currentCategory?.color} text-white shrink-0`}>
                {currentCategory?.icon}
              </div>
              <div className="min-w-0">
                <h1 className="text-[15px] sm:text-xl font-bold text-slate-800 dark:text-white leading-tight truncate">
                  {currentCategory?.title}
                </h1>
                {useMobileSubTabMenu && activeSubTab && (
                  <p className="sm:hidden text-[11px] font-semibold text-blue-600 dark:text-blue-400 leading-tight truncate mt-0.5">
                    {getSubTabLabel(activeSubTab)}
                  </p>
                )}
              </div>
            </div>

            {useMobileSubTabMenu && (
              <div className="relative sm:hidden shrink-0" ref={mobileSubTabMenuRef}>
                <button
                  ref={mobileSubTabButtonRef}
                  type="button"
                  onClick={() => {
                    if (!showMobileSubTabMenu && mobileSubTabButtonRef.current) {
                      const rect = mobileSubTabButtonRef.current.getBoundingClientRect();
                      setMobileSubTabMenuPos({
                        top: Math.max(68, Math.min(rect.bottom + 6, window.innerHeight - 160)),
                        right: Math.max(12, window.innerWidth - rect.right),
                      });
                    }
                    setShowMobileSubTabMenu(prev => !prev);
                  }}
                  aria-label="रिपोर्ट आणि अधिक पर्याय"
                  aria-expanded={showMobileSubTabMenu}
                  aria-haspopup="menu"
                  className={`p-2 rounded-xl border transition shadow-sm ${
                    showMobileSubTabMenu
                      ? 'bg-slate-200 dark:bg-slate-600 border-slate-300 dark:border-slate-500 text-slate-900 dark:text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <MoreVertical size={20} />
                </button>

                {showMobileSubTabMenu && typeof document !== 'undefined' && createPortal(
                  <>
                    <div
                      className="fixed inset-0 z-[10001] bg-slate-900/20 dark:bg-black/40 backdrop-blur-[3px] sm:hidden"
                      onClick={() => setShowMobileSubTabMenu(false)}
                      aria-hidden="true"
                    />
                    <div
                      role="menu"
                      style={{ top: mobileSubTabMenuPos.top, right: mobileSubTabMenuPos.right }}
                      className="fixed z-[10002] w-72 max-w-[calc(100vw-24px)] rounded-2xl bg-white/80 dark:bg-slate-800/80 backdrop-blur-xl backdrop-saturate-150 border border-white/70 dark:border-slate-600/60 shadow-2xl ring-1 ring-black/5 dark:ring-white/10 py-2 sm:hidden"
                    >
                      <div className="px-4 py-1.5 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <span>रिपोर्ट पर्याय</span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 text-xs font-bold">
                          {currentCategory?.subTabs.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowMobileSubTabMenu(false);
                          handleExportCategoryCombinedExcel();
                        }}
                        className="w-full px-4 py-2.5 text-left text-[15px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-500/10 dark:hover:bg-teal-400/20 flex items-center gap-3 whitespace-nowrap transition-colors"
                      >
                        <FileSpreadsheet size={19} className="text-teal-600 dark:text-teal-400 shrink-0" />
                        <span>Combined Excel (सर्व शीट्स)</span>
                      </button>
                      <div className="my-1.5 border-t border-slate-200/70 dark:border-slate-600/60" />
                      <div className="max-h-[55vh] overflow-y-auto">
                        {currentCategory?.subTabs.map((tab) => {
                          const isActive = activeSubTab === tab;
                          return (
                            <button
                              key={tab}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setShowMobileSubTabMenu(false);
                                navigate(`/reports/${categoryId}/${encodeURIComponent(tab)}`);
                              }}
                              className={`w-full px-4 py-2.5 text-left text-[15px] flex items-center justify-between gap-3 transition-colors ${
                                isActive
                                  ? 'bg-blue-500/15 dark:bg-blue-400/20 text-blue-700 dark:text-blue-300 font-semibold'
                                  : 'text-slate-800 dark:text-slate-100 font-medium hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
                              }`}
                            >
                              <span className="leading-snug">{getSubTabLabel(tab)}</span>
                              {isActive && <Check size={18} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>,
                  document.body
                )}
              </div>
            )}

            <button
              onClick={handleExportCategoryCombinedExcel}
              className={`${useMobileSubTabMenu ? 'hidden sm:flex' : 'flex'} px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all shadow bg-teal-600 hover:bg-teal-700 text-white items-center gap-1.5 sm:gap-2 shrink-0`}
              title="या विभागातील सर्व अहवाल एकाच Excel फाईलमध्ये वेगवेगळ्या शीट्सवर डाउनलोड करा"
            >
              <FileSpreadsheet size={15} />
              <span className="sm:hidden">Combined Excel</span>
              <span className="hidden sm:inline">Combined Excel (सर्व शीट्स)</span>
            </button>
          </div>

          {/* Sub-Tabs Scroller (Desktop for all categories; Mobile for small categories) */}
          <div className={`${useMobileSubTabMenu ? 'hidden sm:flex' : 'flex'} gap-2 overflow-x-auto pb-1 scrollbar-none`}>
            {currentCategory?.subTabs.map((tab) => (
              <button
                key={tab}
                onClick={() => navigate(`/reports/${categoryId}/${encodeURIComponent(tab)}`)}
                className={`
                   px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all
                   ${activeSubTab === tab
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-md'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'}
                `}
              >
                {getSubTabLabel(tab)}
              </button>
            ))}
          </div>
        </div>
      </StickyPageHeader>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-h-0 p-3 md:p-5 pb-24 bg-slate-50 dark:bg-slate-900">
        {renderContent()}
      </div>

      {/* Import Mode Selection Modal */}
      {showImportModeModal && (
        <div className="fixed inset-0 bg-black/60 z-[110] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 border dark:border-slate-700 animate-fade-in-up">
            <h3 className="font-bold text-lg mb-2 text-slate-800 dark:text-white flex items-center gap-2">
              <Upload className="text-blue-600" size={20} /> व्यवहार माध्यम निवडा (Select Import Mode)
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Excel मधून रकमा इंपोर्ट करताना त्या रोख (Cash in Hand) मध्ये जमा करायच्या आहेत की बँकेत जमा करायच्या आहेत हे निवडा.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-2">व्यवहार माध्यम (Payment Mode)</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="radio"
                      name="importPaymentMode"
                      value="Cash"
                      checked={importPaymentMode === 'Cash'}
                      onChange={() => setImportPaymentMode('Cash')}
                      className="accent-blue-600"
                    />
                    रोख (Cash in Hand)
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="radio"
                      name="importPaymentMode"
                      value="Bank"
                      checked={importPaymentMode === 'Bank'}
                      onChange={() => {
                        setImportPaymentMode('Bank');
                        if (societyBanks.length > 0) {
                          setImportSelectedBankId(societyBanks[0].id);
                        }
                      }}
                      className="accent-blue-600"
                    />
                    बँक व्यवहार (Bank Account)
                  </label>
                </div>
              </div>

              {importPaymentMode === 'Bank' && (
                <div className="animate-fade-in">
                  <label className="block text-xs font-bold text-slate-500 mb-1">बँक खाते निवडा (Select Bank)</label>
                  <select
                    value={importSelectedBankId}
                    onChange={e => setImportSelectedBankId(e.target.value)}
                    className="w-full p-2 border dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold text-xs"
                  >
                    <option value="">-- बँक खाते निवडा --</option>
                    {societyBanks.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} - {b.accountType} ({b.accountNo})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => {
                  setShowImportModeModal(false);
                  setImportPendingFile(null);
                }}
                className="px-4 py-2 border dark:border-slate-600 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 text-xs font-bold transition"
              >
                रद्द करा (Cancel)
              </button>
              <button
                type="button"
                onClick={() => {
                  if (importCallback) {
                    importCallback(importPaymentMode, importSelectedBankId);
                  }
                }}
                disabled={importPaymentMode === 'Bank' && !importSelectedBankId}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-xs font-bold transition shadow-md"
              >
                अपलोड करा (Confirm Import)
              </button>
            </div>
          </div>
        </div>
      )}

      <SecurityPinModal
        isOpen={showPinModal}
        onClose={() => setShowPinModal(false)}
        onSuccess={confirmDelete}
        title="Confirm Deletion"
      />
    </div>
  );
};

export default Reports;
