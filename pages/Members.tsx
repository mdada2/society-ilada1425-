
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useScrollRestoration } from '../utils/useScrollRestoration';
import { Plus, User, UserCheck, Trash2, X, AlertTriangle, Download, Upload, Image as ImageIcon, FileSpreadsheet, Edit3, RotateCcw, ScanLine, Loader2, Camera, Share2, Filter, ChevronLeft, ChevronRight, ArrowLeft, FileText, MoreVertical } from 'lucide-react';
import SearchInput from '../components/SearchInput';
import StickyPageHeader from '../components/StickyPageHeader';
import { Member, AccountType, TransactionType } from '../types';
import { calculateLoanInterest } from '../utils/loanCalculator';
import { format } from 'date-fns';
import { scanIDCard } from '../services/ai';
import { compressReceiptImage } from '../utils/expenseStatementUtils';
import VillagePickerInput from '../components/VillagePickerInput';
import { downloadBlob } from '../utils/downloadUtils';
import { resolveColumnLabel } from '../utils/columnLabels';
import { exportMembersToExcel } from '../services/excelExport';
import {
  BulkDisbursementDraftRow,
  HistoryFilterType,
  calculateMaxCropLoanLimit,
  computeHistoryStatement,
  getDisbursementHistoryWithShares,
  validateBulkImportDisbursements,
} from '../utils/loanDisbursementUtils';
import * as XLSX from 'xlsx';
import XLSXStyle from 'xlsx-js-style';

const Members = () => {
  const { members, addMember, deleteMember, settings, importMembers, updateMembers, addTransaction, transactions, nclRecords, societyBanks, paddyFarmerProfiles, paddyTokens, currentAccess } = useApp();
  const isAdminUser = currentAccess?.isAdmin !== false;
  const paddyFarmerCount = useMemo(() => {
    const keys = new Set<string>();
    paddyFarmerProfiles.forEach(p => keys.add(`${p.season}__${(p.paddyFarmerId || p.name).trim().toLowerCase()}`));
    paddyTokens.forEach(t => keys.add(`${t.season}__${(t.paddyFarmerId || t.farmerName).trim().toLowerCase()}`));
    return keys.size;
  }, [paddyFarmerProfiles, paddyTokens]);
  const { showConfirm, showToast } = useDialog();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const listScrollRef = useRef<HTMLDivElement>(null);
  const skipFirstSearchEffectRef = useRef(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addFormError, setAddFormError] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [memberToDelete, setMemberToDelete] = useState<string | null>(null);
  const [deletePin, setDeletePin] = useState('');
  const [deleteError, setDeleteError] = useState('');

  // Search with debouncing (hydrated from URL for Back navigation)
  const initialQuery = searchParams.get('q') || '';
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [search, setSearch] = useState(initialQuery);

  // Pagination State - Responsive items per page
  const [currentPage, setCurrentPage] = useState(() => {
    const p = parseInt(searchParams.get('page') || '1', 10);
    return !isNaN(p) && p > 0 ? p : 1;
  });
  const [itemsPerPage, setItemsPerPage] = useState<number>(() => {
    // Mobile: 25 items, Desktop: 50 items (0 = All)
    return typeof window !== 'undefined' && window.innerWidth < 768 ? 25 : 50;
  });

  // Filter State
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [filterVillage, setFilterVillage] = useState(() => searchParams.get('village') || '');
  const [filterCategory, setFilterCategory] = useState(() => searchParams.get('cat') || '');
  const [filterStatus, setFilterStatus] = useState(() => searchParams.get('status') || 'All');
  const [filterFarmerType, setFilterFarmerType] = useState(() => searchParams.get('ftype') || '');

  // OCR State
  const [isScanning, setIsScanning] = useState(false);

  // Mobile compact actions dropdown menu
  const [showMobileActionsMenu, setShowMobileActionsMenu] = useState(false);
  const [mobileMenuPos, setMobileMenuPos] = useState({ top: 116, right: 12 });
  const mobileActionsMenuRef = useRef<HTMLDivElement>(null);
  const mobileActionsButtonRef = useRef<HTMLButtonElement>(null);
  const mobileImportInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!showMobileActionsMenu) return;

    const updatePosition = () => {
      const btn = mobileActionsButtonRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      setMobileMenuPos({
        top: Math.max(68, Math.min(rect.bottom + 6, window.innerHeight - 160)),
        right: Math.max(12, window.innerWidth - rect.right),
      });
    };

    updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMobileActionsMenu(false);
    };
    const handleScroll = () => setShowMobileActionsMenu(false);

    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [showMobileActionsMenu]);

  // Search debouncing - 300ms delay (skip initial hydration so restored page number isn't wiped)
  useEffect(() => {
    if (skipFirstSearchEffectRef.current) {
      skipFirstSearchEffectRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setCurrentPage(1); // Reset to first page on search
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const getInitialNewMember = (): Partial<Member> => ({
    category: 'OPEN',
    gender: 'Male',
    farmerType: 'Small Farmer',
    loanType: 'Short Term',
    designation: 'शेतकरी',
    isActive: true,
    isSuccessor: false,
    shareBalance: 0,
    savingsBalance: 0,
    loanPrincipal: 0,
    loanInterestDue: 0,
    fdBalance: 0,
    photoUrl: '',
    farmerId: '',
    nameEn: '',
    villageEn: '',
    ledgerPageNo: '',
    membershipDate: format(new Date(), 'yyyy-MM-dd')
  });

  // Form State
  const [newMember, setNewMember] = useState<Partial<Member>>(getInitialNewMember);

  // Real-time duplicate check
  const isDuplicateMemberNo = useMemo(() => {
    const trimmed = (newMember.memberNo || '').trim().toLowerCase();
    if (!trimmed) return false;
    return members.some(m => (m.memberNo || '').trim().toLowerCase() === trimmed);
  }, [newMember.memberNo, members]);

  // -- New Loan Tab State --
  const [activeTab, setActiveTab] = useState<'list' | 'new_loan' | 'history'>(() => {
    const t = searchParams.get('tab');
    return t === 'new_loan' || t === 'history' ? t : 'list';
  });

  useEffect(() => {
    const next = new URLSearchParams();
    if (activeTab !== 'list') next.set('tab', activeTab);
    if (search.trim()) next.set('q', search);
    if (currentPage > 1) next.set('page', String(currentPage));
    if (filterVillage) next.set('village', filterVillage);
    if (filterCategory) next.set('cat', filterCategory);
    if (filterStatus !== 'All') next.set('status', filterStatus);
    if (filterFarmerType) next.set('ftype', filterFarmerType);
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [activeTab, search, currentPage, filterVillage, filterCategory, filterStatus, filterFarmerType]);

  useScrollRestoration(`members_scroll_${activeTab}`, listScrollRef, `${activeTab}_${currentPage}`);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [disbursementData, setDisbursementData] = useState<Record<string, { shareAmount: number, loanAmount: number, date: string, loanType: string, landArea?: string, farmerTypeRule?: string }>>({});
  const [disbursedLog, setDisbursedLog] = useState<Set<string>>(new Set());
  const [disbursedDetailsMap, setDisbursedDetailsMap] = useState<Record<string, { shareAmount: number, loanAmount: number, date: string, loanType: string }>>({});

  // -- Bulk Import Disbursement States --
  const [bulkDisburseList, setBulkDisburseList] = useState<any[]>([]);
  const [showBulkDisburseModal, setShowBulkDisburseModal] = useState(false);
  const [showLoanImportModeModal, setShowLoanImportModeModal] = useState(false);
  const [loanImportPaymentMode, setLoanImportPaymentMode] = useState<'Cash' | 'Bank'>('Bank');
  const [loanImportSelectedBankId, setLoanImportSelectedBankId] = useState('');
  const [importSource, setImportSource] = useState<'excel' | 'manual' | 'single' | null>(null);
  const [singleDisburseMemberId, setSingleDisburseMemberId] = useState<string | null>(null);

  // Auto-select KCC bank account on load
  useEffect(() => {
    if (societyBanks && societyBanks.length > 0) {
      const kccBank = societyBanks.find(b => 
        String(b.accountType || '').toLowerCase().includes('kcc') || 
        String(b.bankName || '').toLowerCase().includes('kcc')
      );
      if (kccBank) {
        setLoanImportSelectedBankId(kccBank.id);
      } else {
        setLoanImportSelectedBankId(societyBanks[0].id);
      }
    }
  }, [societyBanks]);

  // -- Bulk Setup States --
  const [bulkDate, setBulkDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [bulkAmount, setBulkAmount] = useState<number | ''>('');
  const [bulkType, setBulkType] = useState<string>('Short Term');

  // -- History Filter States --
  const [historyDate, setHistoryDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [historyFilterType, setHistoryFilterType] = useState<HistoryFilterType>('date');
  const [historyCustomStart, setHistoryCustomStart] = useState(() => settings.financialYearStart || '2026-04-01');
  const [historyCustomEnd, setHistoryCustomEnd] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [historySearch, setHistorySearch] = useState('');
  const [showHistoryStatement, setShowHistoryStatement] = useState(false);

  // -- Disbursement Handlers --
  const handleDisbursementChange = (id: string, field: string, value: any) => {
    setDisbursementData(prev => ({
      ...prev,
      [id]: {
        ...(prev[id] || {
          shareAmount: 0,
          loanAmount: bulkAmount || Math.max(0, members.find(m => m.id === id)?.loanPrincipal || 0),
          date: bulkDate || format(new Date(), 'yyyy-MM-dd'),
          loanType: bulkType || members.find(m => m.id === id)?.loanType || 'Short Term',
          landArea: members.find(m => m.id === id)?.landArea || '0.00'
        }),
        [field]: value
      }
    }));
  };

  const handleBulkDateChange = (newDate: string) => {
    setBulkDate(newDate);
    setDisbursementData(prev => {
      const updated = { ...prev };
      selectedMemberIds.forEach(id => {
        const m = members.find(x => x.id === id);
        updated[id] = {
          ...(updated[id] || {
            shareAmount: 0,
            loanAmount: bulkAmount || Math.max(0, m?.loanPrincipal || 0),
            loanType: bulkType || m?.loanType || 'Short Term',
            landArea: m?.landArea || '0.00'
          }),
          date: newDate
        };
      });
      return updated;
    });
  };

  const handleBulkAmountChange = (newAmount: number | '') => {
    setBulkAmount(newAmount);
    if (newAmount === '') return;
    setDisbursementData(prev => {
      const updated = { ...prev };
      selectedMemberIds.forEach(id => {
        const m = members.find(x => x.id === id);
        updated[id] = {
          ...(updated[id] || {
            shareAmount: 0,
            date: bulkDate || format(new Date(), 'yyyy-MM-dd'),
            loanType: bulkType || m?.loanType || 'Short Term',
            landArea: m?.landArea || '0.00'
          }),
          loanAmount: newAmount
        };
      });
      return updated;
    });
  };

  const handleBulkTypeChange = (newType: string) => {
    setBulkType(newType);
    setDisbursementData(prev => {
      const updated = { ...prev };
      selectedMemberIds.forEach(id => {
        const m = members.find(x => x.id === id);
        updated[id] = {
          ...(updated[id] || {
            shareAmount: 0,
            loanAmount: bulkAmount || Math.max(0, m?.loanPrincipal || 0),
            date: bulkDate || format(new Date(), 'yyyy-MM-dd'),
            landArea: m?.landArea || '0.00'
          }),
          loanType: newType
        };
      });
      return updated;
    });
  };

  const handleToggleMemberSelection = (id: string) => {
    const member = members.find(m => m.id === id);
    if (member && activeTab === 'new_loan' && ((member.loanPrincipal || 0) > 0 || (member.loanInterestDue || 0) > 0)) {
      showToast(
        `या सभासदाचे आधीचे कर्ज बाकी आहे! (शिल्लक मुद्दल: ₹${(member.loanPrincipal || 0).toLocaleString()})`,
        'warning',
        'कर्ज बाकी'
      );
      return;
    }

    setSelectedMemberIds(prev => {
      const isSelected = prev.includes(id);
      if (isSelected) {
        return prev.filter(x => x !== id);
      } else {
        setDisbursementData(prevData => ({
          ...prevData,
          [id]: {
            shareAmount: prevData[id]?.shareAmount || 0,
            loanAmount: prevData[id]?.loanAmount || bulkAmount || Math.max(0, member?.loanPrincipal || 0),
            date: prevData[id]?.date || bulkDate || format(new Date(), 'yyyy-MM-dd'),
            loanType: prevData[id]?.loanType || bulkType || member?.loanType || 'Short Term',
            landArea: prevData[id]?.landArea || member?.landArea || '0.00'
          }
        }));
        return [...prev, id];
      }
    });
  };

  const handleSaveDisbursement = (
    id: string,
    customData?: { shareAmount: number, loanAmount: number, date: string, loanType: string, landArea?: string, farmerTypeRule?: string },
    bankId?: string,
    seqIndex: number = 0
  ): boolean => {
    if (disbursedLog.has(id)) return false;

    const member = members.find(m => m.id === id);
    if (!member) return false;

    const data = customData || disbursementData[id] || {
      shareAmount: 0,
      loanAmount: Math.max(0, member.loanPrincipal || 0),
      date: bulkDate || format(new Date(), 'yyyy-MM-dd'),
      loanType: member.loanType || 'Short Term',
      landArea: member.landArea || '0.00'
    };

    const safeLoanAmount = Number(data.loanAmount);
    const safeShareAmount = Number(data.shareAmount) || 0;

    if (!Number.isFinite(safeLoanAmount) || safeLoanAmount <= 0) {
      showToast(`कृपया ${member.name} साठी ₹0 पेक्षा जास्त वैध कर्ज रक्कम भरा.`, 'warning', 'अवैध रक्कम');
      return false;
    }
    if (!Number.isFinite(safeShareAmount) || safeShareAmount < 0) {
      showToast(`कृपया ${member.name} साठी वैध शेअर्स रक्कम भरा.`, 'warning', 'अवैध शेअर्स');
      return false;
    }
    if (!data.date) {
      showToast('कृपया कर्ज वाटप दिनांक निवडा.', 'warning');
      return false;
    }

    let appliedRuleDetail = '';
    if (data.farmerTypeRule && data.farmerTypeRule !== member.farmerType) {
      appliedRuleDetail = ` [नियम लागू: ${data.farmerTypeRule === 'Large Farmer' ? 'मोठे कृषक' : 'लघु कृषक'}]`;
    }

    const baseTs = Date.now() + seqIndex * 2;
    const randSuffix = Math.random().toString(36).slice(2, 7);

    // 1. Add Loan Disbursement Transaction (DEBIT) — AppContext.addTransaction updates `bankId` balance once automatically
    const loanTxn = {
      id: `LN-DISB-${id}-${baseTs}-${randSuffix}`,
      date: data.date,
      memberId: id,
      memberName: member.name,
      accountType: AccountType.LOAN,
      type: TransactionType.DEBIT,
      amount: safeLoanAmount,
      details: `Loan Disbursed / कर्ज वाटप करण्यात आले (${data.loanType})${appliedRuleDetail}`,
      timestamp: baseTs,
      bankId: bankId
    };

    addTransaction(loanTxn, {
      loanType: data.loanType as any,
      landArea: data.landArea
    });

    // 2. Add Share Addition Transaction (CREDIT) if shareAmount > 0 — AppContext.addTransaction credits `bankId` automatically
    if (safeShareAmount > 0) {
      const shareTxn = {
        id: `SH-DISB-${id}-${baseTs + 1}-${randSuffix}`,
        date: data.date,
        memberId: id,
        memberName: member.name,
        accountType: AccountType.SHARES,
        type: TransactionType.CREDIT,
        amount: safeShareAmount,
        details: `Shares added during loan disbursement / कर्ज वाटपाच्या वेळी शेअर्स जमा`,
        timestamp: baseTs + 1,
        bankId: bankId
      };
      addTransaction(shareTxn);
    }

    setDisbursedDetailsMap(prev => ({
      ...prev,
      [id]: {
        shareAmount: safeShareAmount,
        loanAmount: safeLoanAmount,
        date: data.date,
        loanType: data.loanType || 'Short Term'
      }
    }));

    setDisbursedLog(prev => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    return true;
  };

  const executeManualBulkDisburse = (mode: 'Cash' | 'Bank', bankId: string) => {
    let successCount = 0;

    selectedMemberIds.forEach((id, idx) => {
      if (disbursedLog.has(id)) return;

      const member = members.find(m => m.id === id);
      if (!member) return;

      const data = disbursementData[id] || {
        shareAmount: 0,
        loanAmount: Number(bulkAmount) || 0,
        date: bulkDate || format(new Date(), 'yyyy-MM-dd'),
        loanType: bulkType || member.loanType || 'Short Term',
        landArea: member.landArea || '0.00'
      };

      if (!Number.isFinite(Number(data.loanAmount)) || Number(data.loanAmount) <= 0) return;

      const saved = handleSaveDisbursement(id, data, mode === 'Bank' ? bankId : undefined, idx);
      if (saved) successCount++;
    });

    if (successCount > 0) {
      showToast(
        `${successCount} सभासदांचे कर्ज वाटप यशस्वीरित्या जतन झाले! (${mode === 'Bank' ? 'बँक खात्यातून वजा' : 'रोख मधून वजा'})`,
        'success',
        'कर्ज वाटप पूर्ण'
      );
      setSelectedMemberIds([]);
    } else {
      showToast('सेव्ह करण्यासाठी कोणतेही वैध नवीन कर्ज वाटप आढळले नाही.', 'warning');
    }
    setShowLoanImportModeModal(false);
    setImportSource(null);
  };

  const handleSingleDisburseClick = (id: string) => {
    if (disbursedLog.has(id)) {
      showToast('या सभासदाला या सत्रात आधीच कर्ज वाटप सेव्ह झाले आहे.', 'info');
      return;
    }
    const member = members.find(m => m.id === id);
    if (!member) return;

    const data = disbursementData[id] || {
      shareAmount: 0,
      loanAmount: Number(bulkAmount) || 0,
      date: bulkDate || format(new Date(), 'yyyy-MM-dd'),
      loanType: bulkType || member.loanType || 'Short Term'
    };

    if (!Number.isFinite(Number(data.loanAmount)) || Number(data.loanAmount) <= 0) {
      showToast('कृपया ₹0 पेक्षा जास्त वैध कर्ज रक्कम भरा.', 'warning');
      return;
    }

    setSingleDisburseMemberId(id);
    setLoanImportPaymentMode('Bank');
    setImportSource('single');
    setShowLoanImportModeModal(true);
  };

  const executeSingleDisburse = (mode: 'Cash' | 'Bank', bankId: string) => {
    if (!singleDisburseMemberId) return;
    const id = singleDisburseMemberId;

    const member = members.find(m => m.id === id);
    if (!member) return;

    const data = disbursementData[id] || {
      shareAmount: 0,
      loanAmount: Number(bulkAmount) || 0,
      date: bulkDate || format(new Date(), 'yyyy-MM-dd'),
      loanType: bulkType || member.loanType || 'Short Term',
      landArea: member.landArea || '0.00'
    };

    const saved = handleSaveDisbursement(id, data, mode === 'Bank' ? bankId : undefined, 0);
    if (saved) {
      showToast(
        `${member.name} यांचे कर्ज वाटप यशस्वीरित्या जतन झाले! (${mode === 'Bank' ? 'बँक खात्यातून वजा' : 'रोख मधून वजा'})`,
        'success',
        'कर्ज वाटप पूर्ण'
      );
    }
    setShowLoanImportModeModal(false);
    setSingleDisburseMemberId(null);
    setImportSource(null);
  };

  const handleBulkSaveDisbursements = () => {
    if (selectedMemberIds.length === 0) {
      showToast('कृपया कर्ज वाटपासाठी किमान एक सभासद निवडा.', 'warning');
      return;
    }

    setLoanImportPaymentMode('Bank');
    setImportSource('manual');
    setShowLoanImportModeModal(true);
  };

  // Precompute disbursement history, paired shares (no double counting), and Gozwara statement
  const { items: disbursementsOnHistoryDate, totals: historyTotals, bounds: historyBounds } = useMemo(
    () =>
      getDisbursementHistoryWithShares({
        transactions,
        members,
        filterType: historyFilterType,
        historyDate,
        settings,
        customStart: historyCustomStart,
        customEnd: historyCustomEnd,
        searchQuery: historySearch,
      }),
    [transactions, members, historyFilterType, historyDate, settings, historyCustomStart, historyCustomEnd, historySearch]
  );

  const historyStatement = useMemo(
    () => computeHistoryStatement(disbursementsOnHistoryDate, members, historyBounds.fyStartForPeriod),
    [disbursementsOnHistoryDate, members, historyBounds.fyStartForPeriod]
  );

  const generateHistoryCSV = (items: typeof disbursementsOnHistoryDate) => {
    if (items.length === 0) return null;

    const headers = [
      "Member No / सभासद क्र.",
      "Name / नाव",
      "Village / गाव",
      "Loan Account No / कर्ज खाते क्र.",
      "Shares Added / शेअर्स जमा",
      "Principal Amount / कर्ज मुद्दल",
      "Date / तारीख",
      "Loan Type / कर्ज प्रकार"
    ];

    const rows = items.map(item => {
      const m = item.memberId ? membersMap.get(item.memberId) : undefined;
      if (!m) return [];

      return [
        m.memberNo,
        m.name,
        m.village,
        m.loanAccountNo || 'N/A',
        item.sharesAdded || 0,
        item.amount || 0,
        item.date,
        item.loanType
      ];
    }).filter(row => row.length > 0);

    return { headers, rows };
  };

  const handleExportStatementExcel = async () => {
    const societyName = settings.societyName || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं. १४२५';
    const title = "खरीप पीक कर्ज वाटप स्टेटमेंट (गोषवारा)";
    const subtitle = historyBounds.subtitleText;

    const headers = [
      "अ. क्र.",
      "कर्ज वाटप तपशिल",
      "सभासद संख्या",
      "एकूण क्षेत्र (एकर / Acres)",
      "कर्ज रक्कम (₹)",
      "शेअर्स (हिस्से) रक्कम (₹)",
      "निव्वळ देय रक्कम (₹)"
    ];

    const rows = [
      [societyName],
      [title],
      [subtitle],
      [],
      headers,
      ["१", "मोठे कृषक", historyStatement.largeFarmer.count, parseFloat(historyStatement.largeFarmer.land.toFixed(2)), historyStatement.largeFarmer.loan, historyStatement.largeFarmer.shares, historyStatement.largeFarmer.net],
      ["२", "लघु कृषक", historyStatement.smallFarmer.count, parseFloat(historyStatement.smallFarmer.land.toFixed(2)), historyStatement.smallFarmer.loan, historyStatement.smallFarmer.shares, historyStatement.smallFarmer.net],
      ["", "एकूण (कृषक प्रकार)", historyStatement.largeFarmer.count + historyStatement.smallFarmer.count, parseFloat((historyStatement.largeFarmer.land + historyStatement.smallFarmer.land).toFixed(2)), historyStatement.largeFarmer.loan + historyStatement.smallFarmer.loan, historyStatement.largeFarmer.shares + historyStatement.smallFarmer.shares, historyStatement.largeFarmer.net + historyStatement.smallFarmer.net],
      [],
      ["३", "ST", historyStatement.st.count, parseFloat(historyStatement.st.land.toFixed(2)), historyStatement.st.loan, historyStatement.st.shares, historyStatement.st.net],
      ["४", "SC", historyStatement.sc.count, parseFloat(historyStatement.sc.land.toFixed(2)), historyStatement.sc.loan, historyStatement.sc.shares, historyStatement.sc.net],
      ["५", "गैर आदि. (OBC+Open)", historyStatement.nonTribal.count, parseFloat(historyStatement.nonTribal.land.toFixed(2)), historyStatement.nonTribal.loan, historyStatement.nonTribal.shares, historyStatement.nonTribal.net],
      ["", "एकूण (वर्गवारी)", historyStatement.st.count + historyStatement.sc.count + historyStatement.nonTribal.count, parseFloat((historyStatement.st.land + historyStatement.sc.land + historyStatement.nonTribal.land).toFixed(2)), historyStatement.st.loan + historyStatement.sc.loan + historyStatement.nonTribal.loan, historyStatement.st.shares + historyStatement.sc.shares + historyStatement.nonTribal.shares, historyStatement.st.net + historyStatement.sc.net + historyStatement.nonTribal.net],
      [],
      ["६", "महिला सभासद", historyStatement.female.count, parseFloat(historyStatement.female.land.toFixed(2)), historyStatement.female.loan, historyStatement.female.shares, historyStatement.female.net],
      [],
      ["७", "चालू सभासद", historyStatement.regular.count, parseFloat(historyStatement.regular.land.toFixed(2)), historyStatement.regular.loan, historyStatement.regular.shares, historyStatement.regular.net],
      ["८", "थकीत/खंडित सभासद", historyStatement.defaulter.count, parseFloat(historyStatement.defaulter.land.toFixed(2)), historyStatement.defaulter.loan, historyStatement.defaulter.shares, historyStatement.defaulter.net],
      ["९", "नवीन सभासद", historyStatement.newMember.count, parseFloat(historyStatement.newMember.land.toFixed(2)), historyStatement.newMember.loan, historyStatement.newMember.shares, historyStatement.newMember.net],
      ["", "एकूण (सभासद पात्रता)", historyStatement.regular.count + historyStatement.defaulter.count + historyStatement.newMember.count, parseFloat((historyStatement.regular.land + historyStatement.defaulter.land + historyStatement.newMember.land).toFixed(2)), historyStatement.regular.loan + historyStatement.defaulter.loan + historyStatement.newMember.loan, historyStatement.regular.shares + historyStatement.defaulter.shares + historyStatement.newMember.shares, historyStatement.regular.net + historyStatement.defaulter.net + historyStatement.newMember.net]
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(rows);

    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 6 } }
    ];

    XLSX.utils.book_append_sheet(wb, ws, "Gozwara Statement");
    const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    await downloadBlob(blob, `Crop_Loan_Statement_Gozwara_${historyBounds.fileSuffix}.xlsx`);
  };

  const handleExportHistoryList = async () => {
    if (disbursementsOnHistoryDate.length === 0) {
      showToast('एक्सपोर्ट करण्यासाठी कोणतेही कर्ज वाटप उपलब्ध नाही.', 'info');
      return;
    }

    const fileSuffix = historyBounds.fileSuffix;
    let selectedDateLabel = historyBounds.subtitleText;
    if (historyFilterType === 'date') {
      try {
        selectedDateLabel = format(new Date(historyDate), 'dd/MM/yyyy');
      } catch {
        selectedDateLabel = historyDate;
      }
    }

    const ws: any = {};
    const merges: any[] = [];

    const titleStyle = { font: { name: 'Calibri', sz: 14, bold: true }, alignment: { horizontal: 'center', vertical: 'center' } };
    const metaStyle = { font: { name: 'Calibri', sz: 11, bold: true }, alignment: { horizontal: 'left', vertical: 'center' } };
    const metaStyleRight = { font: { name: 'Calibri', sz: 11, bold: true }, alignment: { horizontal: 'right', vertical: 'center' } };
    const headerStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, fill: { fgColor: { rgb: 'F1F5F9' } }, border: { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } } };
    const sectionHeaderStyle = { font: { name: 'Calibri', sz: 11, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, fill: { fgColor: { rgb: 'E2E8F0' } }, border: { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } } };
    const cellCenter = { font: { name: 'Calibri', sz: 10 }, alignment: { horizontal: 'center', vertical: 'center' }, border: { top: { style: 'thin', color: { rgb: 'D3D3D3' } }, bottom: { style: 'thin', color: { rgb: 'D3D3D3' } }, left: { style: 'thin', color: { rgb: 'D3D3D3' } }, right: { style: 'thin', color: { rgb: 'D3D3D3' } } } };
    const cellLeft = { font: { name: 'Calibri', sz: 10 }, alignment: { horizontal: 'left', vertical: 'center' }, border: { top: { style: 'thin', color: { rgb: 'D3D3D3' } }, bottom: { style: 'thin', color: { rgb: 'D3D3D3' } }, left: { style: 'thin', color: { rgb: 'D3D3D3' } }, right: { style: 'thin', color: { rgb: 'D3D3D3' } } } };
    const cellRight = { font: { name: 'Calibri', sz: 10 }, alignment: { horizontal: 'right', vertical: 'center' }, border: { top: { style: 'thin', color: { rgb: 'D3D3D3' } }, bottom: { style: 'thin', color: { rgb: 'D3D3D3' } }, left: { style: 'thin', color: { rgb: 'D3D3D3' } }, right: { style: 'thin', color: { rgb: 'D3D3D3' } } } };
    const totalStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'right', vertical: 'center' }, border: { top: { style: 'thin' }, bottom: { style: 'double' }, left: { style: 'thin' }, right: { style: 'thin' } } };
    const totalLabelStyle = { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'center', vertical: 'center' }, border: { top: { style: 'thin' }, bottom: { style: 'double' }, left: { style: 'thin' }, right: { style: 'thin' } } };

    const setCell = (r: number, c: number, val: any, style: any = {}, z: string | null = null) => {
      const cellRef = XLSXStyle.utils.encode_cell({ r, c });
      ws[cellRef] = { v: val, t: typeof val === 'number' ? 'n' : 's', s: style };
      if (z) ws[cellRef].z = z;
    };

    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 13 } });
    setCell(0, 0, settings.societyName || "Adiwasi Vividh Karykari Sahakari Sanstha Ilada R. N. 1425", titleStyle);
    for (let c = 1; c < 14; c++) setCell(0, c, "");

    merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 13 } });
    setCell(1, 0, "KCC Disbursement Excel Sheet", titleStyle);
    for (let c = 1; c < 14; c++) setCell(1, c, "");

    merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: 2 } });
    setCell(2, 0, `PACs Name : ${settings.nclSocietySubtitle || settings.societyName || 'Ilada'}`, metaStyle);
    for (let c = 1; c <= 2; c++) setCell(2, c, "");

    merges.push({ s: { r: 2, c: 3 }, e: { r: 2, c: 6 } });
    setCell(2, 3, `Year : ${historyBounds.fyLabel}`, metaStyle);
    for (let c = 4; c <= 6; c++) setCell(2, c, "");

    merges.push({ s: { r: 2, c: 7 }, e: { r: 2, c: 13 } });
    setCell(2, 7, `Date :- ${selectedDateLabel}`, metaStyleRight);
    for (let c = 8; c < 14; c++) setCell(2, c, "");

    const headers = [
      "Member No", "Name", "Village", "Aadhar Number", "Br. Code No.", "GL Code",
      "Loan Account No", "Payable Amount", "CR/DR", "Particular", "Land Area in Acre",
      "Shares Amount", "Principal Amount", "Mobile No."
    ];
    headers.forEach((h, c) => setCell(3, c, h, headerStyle));

    let currentRow = 4;

    const processGroup = (groupLabel: string, items: typeof disbursementsOnHistoryDate) => {
      if (items.length === 0) return { payable: 0, land: 0, shares: 0, principal: 0 };

      merges.push({ s: { r: currentRow, c: 0 }, e: { r: currentRow, c: 13 } });
      setCell(currentRow, 0, groupLabel, sectionHeaderStyle);
      for (let c = 1; c < 14; c++) setCell(currentRow, c, "");
      currentRow++;

      let gPayable = 0, gLand = 0, gShares = 0, gPrincipal = 0;

      items.forEach(item => {
        const m = item.memberId ? membersMap.get(item.memberId) : undefined;
        const name = m?.name || item.memberName || 'N/A';
        const village = m?.village || 'N/A';
        const aadhar = m?.aadhar || 'N/A';
        const loanAcc = m?.loanAccountNo || 'N/A';
        const mobile = m?.mobile || '';

        const sharesAmount = item.sharesAdded || 0;
        const principalAmount = item.amount || 0;
        const payableAmount = item.netPayable;
        // member.landArea is stored in Acres directly
        const landAreaVal = item.landAcres;

        gPayable += payableAmount;
        gLand += landAreaVal;
        gShares += sharesAmount;
        gPrincipal += principalAmount;

        setCell(currentRow, 0, m?.memberNo || 'N/A', cellCenter);
        setCell(currentRow, 1, name, cellLeft);
        setCell(currentRow, 2, village, cellLeft);
        setCell(currentRow, 3, aadhar, cellCenter);
        setCell(currentRow, 4, 20, cellCenter);
        setCell(currentRow, 5, 9001, cellCenter);
        setCell(currentRow, 6, loanAcc, cellCenter);
        setCell(currentRow, 7, payableAmount, cellRight, '#,##,##0');
        setCell(currentRow, 8, "CR", cellCenter);
        setCell(currentRow, 9, item.loanType === 'Medium Term' ? "MT Loan" : "KCC Loan", cellCenter);
        setCell(currentRow, 10, parseFloat(landAreaVal.toFixed(2)), cellRight, '0.00');
        setCell(currentRow, 11, sharesAmount, cellRight, '#,##,##0');
        setCell(currentRow, 12, principalAmount, cellRight, '#,##,##0');
        setCell(currentRow, 13, mobile, cellCenter);

        currentRow++;
      });

      for (let c = 0; c < 14; c++) {
        if (c === 7) setCell(currentRow, c, gPayable, totalStyle, '#,##,##0');
        else if (c === 10) setCell(currentRow, c, parseFloat(gLand.toFixed(2)), totalStyle, '0.00');
        else if (c === 11) setCell(currentRow, c, gShares, totalStyle, '#,##,##0');
        else if (c === 12) setCell(currentRow, c, gPrincipal, totalStyle, '#,##,##0');
        else setCell(currentRow, c, "", totalLabelStyle);
      }
      currentRow++;

      return { payable: gPayable, land: gLand, shares: gShares, principal: gPrincipal };
    };

    const smallItems = disbursementsOnHistoryDate.filter(d => d.appliedFarmerType !== 'Large Farmer');
    const bigItems = disbursementsOnHistoryDate.filter(d => d.appliedFarmerType === 'Large Farmer');

    const smallTotals = processGroup("K.C.C.- Small", smallItems);
    const bigTotals = processGroup("K.C.C.- Big", bigItems);

    for (let c = 0; c < 14; c++) {
      if (c === 1) setCell(currentRow, c, "Total", totalLabelStyle);
      else if (c === 7) setCell(currentRow, c, smallTotals.payable + bigTotals.payable, totalStyle, '#,##,##0');
      else if (c === 10) setCell(currentRow, c, parseFloat((smallTotals.land + bigTotals.land).toFixed(2)), totalStyle, '0.00');
      else if (c === 11) setCell(currentRow, c, smallTotals.shares + bigTotals.shares, totalStyle, '#,##,##0');
      else if (c === 12) setCell(currentRow, c, smallTotals.principal + bigTotals.principal, totalStyle, '#,##,##0');
      else setCell(currentRow, c, "", totalLabelStyle);
    }

    ws['!merges'] = merges;
    ws['!ref'] = `A1:N${currentRow + 1}`;
    ws['!cols'] = [
      { wch: 10 }, { wch: 25 }, { wch: 15 }, { wch: 16 }, { wch: 10 }, { wch: 10 },
      { wch: 18 }, { wch: 14 }, { wch: 8 }, { wch: 12 }, { wch: 15 }, { wch: 14 },
      { wch: 15 }, { wch: 14 }
    ];

    const wb = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(wb, ws, "KCC Disbursement");

    const excelBuffer = XLSXStyle.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    await downloadBlob(blob, `KCC_Disbursement_${fileSuffix}.xlsx`);
  };

  const handleShareHistoryList = async () => {
    const fileSuffix = historyBounds.fileSuffix;
    const subtitleText = historyBounds.subtitleText;

    const data = generateHistoryCSV(disbursementsOnHistoryDate);
    if (!data) { showToast('शेअर करण्यासाठी कोणतेही कर्ज वाटप उपलब्ध नाही.', 'info'); return; }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([data.headers, ...data.rows]);
    XLSX.utils.book_append_sheet(wb, ws, "Disbursements");
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const file = new File([blob], `Loan_Disbursements_${fileSuffix}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `Loan Disbursements - ${fileSuffix}`,
          text: `Loan disbursement history (${subtitleText}).`
        });
      } catch (error) { console.error('Share failed:', error); }
    } else {
      await downloadBlob(blob, `Loan_Disbursements_${fileSuffix}.xlsx`);
    }
  };

  const generateDisbursementCSV = () => {
    const idsToExport = Array.from(disbursedLog);
    if (idsToExport.length === 0) return null;

    const headers = ["Member No", "Name", "Total Share Balance", "Shares Added", "New Loan Principal", "Loan Account No", "Loan Date", "Loan Type"];
    const rows = idsToExport.map(id => {
      const m = membersMap.get(id);
      if (!m) return [];
      const snap = disbursedDetailsMap[id] || disbursementData[id];
      return [
        m.memberNo, m.name, m.shareBalance, snap?.shareAmount || 0, snap?.loanAmount || m.loanPrincipal,
        m.loanAccountNo || 'N/A', snap?.date || m.originalLoanDate || '', snap?.loanType || m.loanType
      ];
    }).filter(row => row.length > 0);

    return { headers, rows };
  };

  const handleExportDisbursedList = async () => {
    const data = generateDisbursementCSV();
    if (!data) {
      showToast("अद्याप कोणतेही नवीन कर्ज वाटप सेव्ह केलेले नाही.", 'info');
      return;
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([data.headers, ...data.rows]);
    XLSX.utils.book_append_sheet(wb, ws, "Disbursements");
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    await downloadBlob(blob, `Loan_Disbursement_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);
  };

  const handleShareDisbursedList = async () => {
    const data = generateDisbursementCSV();
    if (!data) {
      showToast("शेअर करण्यासाठी सेव्ह केलेली कर्ज वाटप यादी उपलब्ध नाही.", 'info');
      return;
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([data.headers, ...data.rows]);
    XLSX.utils.book_append_sheet(wb, ws, "Disbursements");
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const file = new File([blob], `Loan_Disbursement_${format(new Date(), 'dd-MM-yyyy')}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: 'Loan Disbursement List',
          text: 'Here is the list of members who received loans.'
        });
      } catch (error) { console.error('Share failed:', error); }
    } else {
      await downloadBlob(blob, `Loan_Disbursement_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);
    }
  };

  // Unique Villages for Filter
  const uniqueVillages = useMemo(() => {
    const villages = new Set(members.map(m => m.village).filter(v => v && v.trim() !== ''));
    return Array.from(villages).sort();
  }, [members]);

  // Optimized Search Index - Pre-compute for faster filtering
  const searchIndex = useMemo(() =>
    members.map(m => ({
      id: m.id,
      searchText: `${m.name} ${m.nameEn || ''} ${m.villageEn || ''} ${m.memberNo} ${m.mobile}`.toLowerCase()
    })), [members]
  );

  // Members Map for O(1) lookup
  const membersMap = useMemo(() =>
    new Map(members.map(m => [m.id, m])), [members]
  );

  // Optimized Filter Logic with Search Index
  const filteredMembers = useMemo(() => {
    let filtered = members;

    // Fast search using pre-computed index
    if (search) {
      const searchLower = search.toLowerCase();
      const matchedIds = searchIndex
        .filter(idx => idx.searchText.includes(searchLower))
        .map(idx => idx.id);
      filtered = matchedIds.map(id => membersMap.get(id)!);
    }

    // Apply other filters
    return filtered.filter(m => {
      const matchesVillage = filterVillage ? m.village === filterVillage : true;
      const matchesCategory = filterCategory ? m.category === filterCategory : true;

      // Enhanced Status Filter Logic
      let matchesStatus = true;
      if (filterStatus === 'Active') {
        matchesStatus = m.isActive;
      } else if (filterStatus === 'Inactive') {
        matchesStatus = !m.isActive;
      } else if (filterStatus === 'Regular (FY)') {
        // Current FY borrowers ONLY - members with loans from current FY
        // Exclude defaulters from previous years
        const hasLoan = (m.loanPrincipal || 0) > 0;
        if (!hasLoan) {
          matchesStatus = false;
        } else {
          // Check if loan is from current FY
          const loanDate = m.originalLoanDate || m.lastLoanCalculationDate;
          if (loanDate) {
            const fyStart = new Date(settings.financialYearStart || '2026-04-01');
            const fyEnd = new Date(settings.financialYearEnd || '2027-03-31');
            const loanDateObj = new Date(loanDate);
            // Include ONLY current FY loans
            matchesStatus = loanDateObj >= fyStart && loanDateObj <= fyEnd;
          } else {
            matchesStatus = false; // No date info - exclude
          }
        }
      } else if (filterStatus === 'Defaulters') {
        // TRUE Defaulters - members with outstanding loans from BEFORE current FY
        // Exclude current FY - they are regular borrowers, not defaulters
        const hasOutstanding = (m.loanPrincipal || 0) > 0 || (m.loanInterestDue || 0) > 0;
        if (!hasOutstanding) {
          matchesStatus = false;
        } else {
          // Check if loan is from current FY
          const loanDate = m.originalLoanDate || m.lastLoanCalculationDate;
          if (loanDate) {
            const fyStart = new Date(settings.financialYearStart || '2026-04-01');
            const fyEnd = new Date(settings.financialYearEnd || '2027-03-31');
            const loanDateObj = new Date(loanDate);
            // Exclude current FY loans
            if (loanDateObj >= fyStart && loanDateObj <= fyEnd) {
              matchesStatus = false; // Current FY loan - not a defaulter
            } else {
              matchesStatus = true; // Loan from before current FY - TRUE defaulter
            }
          } else {
            matchesStatus = true; // No date info - include by default
          }
        }
      }
      // 'All' status returns true (no filtering)

      const matchesFarmerType = filterFarmerType ? m.farmerType === filterFarmerType : true;

      // In New Loan tab, show all active members, but selection is restricted if they have an active loan
      if (activeTab === 'new_loan') {
        return matchesVillage && matchesCategory && matchesStatus && matchesFarmerType && m.isActive;
      }

      return matchesVillage && matchesCategory && matchesStatus && matchesFarmerType;
    });
  }, [members, search, searchIndex, membersMap, filterVillage, filterCategory, filterStatus, filterFarmerType, activeTab]);

  // Pagination Logic (itemsPerPage === 0 means All)
  const effectiveItemsPerPage = itemsPerPage === 0 ? Math.max(1, filteredMembers.length) : itemsPerPage;
  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / effectiveItemsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedMembers = useMemo(() => {
    const startIndex = (safeCurrentPage - 1) * effectiveItemsPerPage;
    const endIndex = startIndex + effectiveItemsPerPage;
    return filteredMembers.slice(startIndex, endIndex);
  }, [filteredMembers, safeCurrentPage, effectiveItemsPerPage]);

  const oneYearAgoStr = useMemo(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 1);
    return d.toISOString().split('T')[0];
  }, []);

  const activeFiltersCount = (filterVillage ? 1 : 0) + (filterCategory ? 1 : 0) + (filterFarmerType ? 1 : 0) + (filterStatus !== 'All' ? 1 : 0);

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setFilterVillage('');
    setFilterCategory('');
    setFilterStatus('All');
    setFilterFarmerType('');
    setCurrentPage(1);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAddFormError('');

    const trimmedName = (newMember.name || '').trim();
    const trimmedMemberNo = (newMember.memberNo || '').trim();
    const trimmedVillage = (newMember.village || '').trim();
    const trimmedMobile = (newMember.mobile || '').trim();
    const trimmedAadhar = (newMember.aadhar || '').trim();
    const trimmedFarmerId = (newMember.farmerId || '').trim();
    const trimmedLandArea = (newMember.landArea || '').trim();

    if (!trimmedName || !trimmedMemberNo || !trimmedVillage) {
      setAddFormError('कृपया सभासदाचे नाव, सभासद क्रमांक आणि गाव भरणे आवश्यक आहे.');
      return;
    }

    if (isDuplicateMemberNo) {
      setAddFormError(`सभासद क्रमांक "${trimmedMemberNo}" आधीच नोंदलेला आहे. कृपया दुसरा क्रमांक वापरा.`);
      return;
    }

    if (trimmedMobile && !/^\d{10}$/.test(trimmedMobile)) {
      setAddFormError('मोबाईल क्रमांक १० अंकी असावा.');
      return;
    }

    if (trimmedAadhar && !/^\d{12}$/.test(trimmedAadhar)) {
      setAddFormError('आधार क्रमांक १२ अंकी असावा.');
      return;
    }

    if (trimmedFarmerId && trimmedFarmerId.length < 12) {
      setAddFormError('शेतकरी आयडी (Farmer ID) किमान १२ अंकी असावा.');
      return;
    }

    if (trimmedLandArea && (isNaN(Number(trimmedLandArea)) || Number(trimmedLandArea) < 0)) {
      setAddFormError('जमीन क्षेत्र (एकर) योग्य अंकात भरा (उदा. 2.50).');
      return;
    }

    const member: Member = {
      id: Date.now().toString(),
      name: trimmedName,
      nameEn: newMember.nameEn?.trim() || undefined,
      village: trimmedVillage,
      villageEn: newMember.villageEn?.trim() || undefined,
      gender: newMember.gender || 'Male',
      designation: newMember.designation?.trim() || 'शेतकरी',
      dob: newMember.dob || '',
      membershipDate: newMember.membershipDate || '',
      category: (newMember.category || 'OPEN') as Member['category'],
      memberNo: trimmedMemberNo,
      bankAccountNo: newMember.bankAccountNo?.trim() || '',
      ifscCode: newMember.ifscCode?.trim().toUpperCase().replace(/\s+/g, '') || '',
      landArea: trimmedLandArea,
      loanAccountNo: newMember.loanAccountNo?.trim() || '',
      loanType: newMember.loanType || 'Short Term',
      farmerType: newMember.farmerType || 'Small Farmer',
      mobile: trimmedMobile,
      aadhar: trimmedAadhar,
      farmerId: trimmedFarmerId,
      ledgerPageNo: newMember.ledgerPageNo?.trim() || undefined,
      isSuccessor: Boolean(newMember.isSuccessor),
      photoUrl: newMember.photoUrl,
      isActive: true,
      shareBalance: 0,
      savingsBalance: 0,
      loanPrincipal: 0,
      loanInterestDue: 0,
      fdBalance: 0,
      originalLoanDate: newMember.lastLoanCalculationDate || (newMember.loanPrincipal ? '2022-04-01' : undefined),
      lastLoanCalculationDate: newMember.lastLoanCalculationDate
    };

    addMember(member);
    setAddFormError('');
    setShowAddModal(false);
    setNewMember(getInitialNewMember());
    showToast(`${member.name} (#${member.memberNo}) नवीन सभासद यशस्वीरित्या जोडला!`, 'success', 'Member Added');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressedDataUrl = await compressReceiptImage(file);
      setNewMember(prev => ({ ...prev, photoUrl: compressedDataUrl }));
    } catch {
      showToast('फोटो लोड करताना त्रुटी आली. कृपया दुसरी इमेज निवडा.', 'error', 'Photo Upload Error');
    }
  };

  const handleScanID = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsScanning(true);
    try {
      const compressedDataUrl = await compressReceiptImage(file);
      const base64 = compressedDataUrl.includes(',') ? compressedDataUrl.split(',')[1] : '';
      if (!base64) {
        showToast('इमेज वाचता आली नाही. कृपया स्पष्ट फोटो निवडा.', 'error', 'AI Scan अयशस्वी');
        return;
      }

      const extractedData = await scanIDCard(base64);
      if (!extractedData || (!extractedData.name && !extractedData.idNo && !extractedData.dob)) {
        showToast('ID कार्डवरील माहिती स्पष्ट वाचता आली नाही. कृपया हाताने माहिती भरा.', 'error', 'AI Scan अयशस्वी');
        return;
      }

      const rawName = String(extractedData.name || '').trim();
      const isDevanagariName = /[\u0900-\u097F]/.test(rawName);
      const cleanAadhar = String(extractedData.idNo || '').replace(/\D/g, '').slice(0, 12);
      const cleanGender = extractedData.gender === 'Female' || extractedData.gender === 'Other'
        ? extractedData.gender
        : 'Male';

      setNewMember(prev => ({
        ...prev,
        ...(rawName ? (isDevanagariName ? { name: rawName } : { nameEn: rawName, name: prev.name || rawName }) : {}),
        ...(extractedData.dob && /^\d{4}-\d{2}-\d{2}$/.test(String(extractedData.dob)) ? { dob: String(extractedData.dob) } : {}),
        ...(cleanAadhar.length === 12 ? { aadhar: cleanAadhar } : {}),
        ...(extractedData.gender ? { gender: cleanGender } : {}),
      }));

      showToast('ID कार्डवरील माहिती फॉर्ममध्ये ऑटो-भरली! कृपया तपासून जतन करा.', 'success', 'AI Scan पूर्ण');
    } catch {
      showToast('AI Scan करताना तांत्रिक अडचण आली.', 'error', 'AI Scan त्रुटी');
    } finally {
      setIsScanning(false);
    }
  };

  const initiateDelete = (id: string) => {
    setMemberToDelete(id);
    setDeletePin('');
    setDeleteError('');
    setShowDeleteModal(true);
  };

  const confirmDelete = () => {
    if (deletePin === settings.securityPin && memberToDelete) {
      deleteMember(memberToDelete);
      setShowDeleteModal(false);
      setMemberToDelete(null);
    } else {
      setDeleteError("Incorrect Safety PIN");
    }
  };

  // handleExportMembers and handleShareMembers were already replaced or are being cleaned up
  // Ensuring only Excel export is used.


  const handleShareMembersExcel = async () => {
    const membersToExport = filteredMembers;
    if (membersToExport.length === 0) { alert("No members to share."); return; }

    const data = exportMembersToExcel(membersToExport, true) as { blob: Blob, fileName: string };
    const file = new File([data.blob], data.fileName, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: 'Member List',
          text: 'Here is the exported Member List from Society Ilada App.'
        });
      } catch (error) { console.error('Share failed:', error); }
    } else { alert("Sharing not supported on this device/browser."); }
  };

  const handleExportMembersExcel = async () => {
    const result = exportMembersToExcel(filteredMembers, true);
    if (result && 'blob' in result) {
      await downloadBlob(result.blob, result.fileName);
    }
    await showConfirm({
      title: 'Export Successful!',
      titleMr: 'एक्सपोर्ट यशस्वी झाले!',
      message: `Successfully exported ${filteredMembers.length} members to Excel file.`,
      messageMr: `${filteredMembers.length} सभासद एक्सेल फाईलमध्ये यशस्वीपणे एक्सपोर्ट झाले.`,
      icon: '✅',
      confirmText: 'OK',
      confirmTextMr: 'ठीक आहे',
      confirmColor: 'green'
    });
  };

  const handleDownloadTemplate = () => {
    const headers = ["MemberNo", "Name", "NameEn", "Designation", "Gender", "Village", "VillageEn", "MembershipDate", "Mobile", "Category", "DOB", "Aadhar", "FarmerId", "OriginalLoanPrincipal", "OriginalLoanDate", "LastLoanPrincipal", "LastPaymentDate", "LoanInterestDue", "LoanAccountNo", "LoanType", "BankAccountNo", "IFSCCode", "LandArea", "SavingsBalance", "ShareBalance", "FDBalance", "खाते पान क्र."];
    const sampleRow = ["101", "Sample Name (मराठीत)", "Sample Name (English)", "शेतकरी", "Male", "इळदा", "Ilada", "01-01-2022", "9999999999", "OPEN", "01-01-1990", "123456789012", "987654321098", "50000", "01-04-2024", "50000", "01-04-2024", "0", "LN001", "Short Term", "BANK001", "SBIN0001234", "2.5", "0", "0", "0", "45"];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
    XLSX.utils.book_append_sheet(wb, ws, "Template");
    XLSX.writeFile(wb, "Import_Template.xlsx");
  };

  const handleDownloadDisbursementTemplate = async () => {
    const headers = ["MemberNo", "LandArea", "SharesAdded", "LoanAmount", "LoanType", "FarmerTypeRule"];
    const sampleRow = ["101", "1.5", "1000", "45000", "Short Term", "Small Farmer"];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
    XLSX.utils.book_append_sheet(wb, ws, "New_Loan_Template");
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    await downloadBlob(blob, "New_Loan_Import_Template.xlsx");
  };

  const parseNumberSafe = (val: string) => {
    if (!val) return 0;
    const clean = val.replace(/[,₹\s"]/g, '');
    return parseFloat(clean) || 0;
  };

  const parseDateSafe = (val: any) => {
    if (val === undefined || val === null || val === '') return undefined;
    if (val instanceof Date) {
      return format(val, 'yyyy-MM-dd');
    }
    const strVal = String(val).trim().replace(/^"|"$/g, '');
    if (/^\d+(\.\d+)?$/.test(strVal)) {
      const serial = parseFloat(strVal);
      if (serial > 29221 && serial < 65743) {
        const utc_days = Math.floor(serial - 25569);
        const utc_value = utc_days * 86400;
        const date_info = new Date(utc_value * 1000);
        const localDate = new Date(date_info.getTime() + date_info.getTimezoneOffset() * 60000);
        return format(localDate, 'yyyy-MM-dd');
      }
    }
    if (!strVal) return undefined;
    if (/^\d{4}-\d{2}-\d{2}$/.test(strVal)) return strVal;
    const parts = strVal.split(/[-/]/);
    if (parts.length === 3) {
      if (parts[2].length === 4) return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      if (parts[0].length === 4) return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
    return undefined;
  };

  const handleImportDisbursementExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];
        if (rows.length === 0) return;

        // Find the first non-empty row containing headers
        let headerRowIndex = 0;
        for (let i = 0; i < rows.length; i++) {
          if (rows[i] && rows[i].some(cell => cell !== undefined && cell !== null && String(cell).trim() !== '')) {
            headerRowIndex = i;
            break;
          }
        }

        const headers = (rows[headerRowIndex] as string[]).map(h => String(h || '').trim().toLowerCase());
        const findCol = (possibleNames: string[]) => headers.findIndex(h => {
          const cleanH = h.replace(/[^a-zA-Z0-9\u0900-\u097F]/g, '');
          if (!cleanH) return false;
          return possibleNames.some(p => {
            const cleanP = p.replace(/[^a-zA-Z0-9\u0900-\u097F]/g, '');
            return cleanH === cleanP || cleanH.includes(cleanP) || cleanP.includes(cleanH);
          });
        });

        const idxMemberNo = findCol(['memberno', 'member no', 'no', 'id', 'no.', 'नोंदणी क्र.', 'नोंदणी क्र']);
        const idxLand = findCol(['landarea', 'land', 'area', 'जमीन']);
        const idxShares = findCol(['sharebalance', 'share', 'shares', 'shares added', 'sharesadd', 'शेअर्स', 'हिस्से']);
        const idxLoanAmount = findCol(['loanprincipal', 'loan principal', 'loan amount', 'principal', 'loan', 'loanamou', 'कर्ज रक्कम', 'कर्ज']);
        const idxLoanType = findCol(['loantype', 'loan type', 'type', 'प्रकार']);
        const idxFarmerTypeRule = findCol(['farmertyperule', 'farmer type', 'rule', 'applied rule', 'नियम']);

        if (idxMemberNo === -1) {
          showToast("Import अपयशी: 'MemberNo' कॉलम सापडला नाही.", 'warning');
          if (e.target) e.target.value = '';
          return;
        }

        const draftRows: BulkDisbursementDraftRow[] = [];
        for (let i = headerRowIndex + 1; i < rows.length; i++) {
          const values = rows[i].map(v => String(v ?? '').trim());
          if (values.length < 2) continue;

          const memberNo = values[idxMemberNo];
          if (!memberNo) continue;

          const land = idxLand !== -1 ? values[idxLand] : '0.00';
          const sharesAdded = idxShares !== -1 ? parseNumberSafe(values[idxShares]) : 0;
          const loanAmount = idxLoanAmount !== -1 ? parseNumberSafe(values[idxLoanAmount]) : 0;

          let farmerTypeRule = '';
          if (idxFarmerTypeRule !== -1 && values[idxFarmerTypeRule]) {
            const val = values[idxFarmerTypeRule].toLowerCase();
            if (val.includes('small') || val.includes('लघु')) farmerTypeRule = 'Small Farmer';
            else if (val.includes('large') || val.includes('big') || val.includes('मोठे')) farmerTypeRule = 'Large Farmer';
          }

          let loanTypeRaw = idxLoanType !== -1 ? values[idxLoanType] : 'Short Term';
          const loanType: 'Short Term' | 'Medium Term' =
            loanTypeRaw.toLowerCase().includes('medium') || loanTypeRaw.toLowerCase().includes('m.t')
              ? 'Medium Term'
              : 'Short Term';

          draftRows.push({
            id: `temp-${i}-${Date.now()}`,
            realId: '',
            memberNo,
            name: '',
            landArea: land,
            shareAmount: sharesAdded,
            loanAmount,
            loanType,
            farmerTypeRule,
            activeLoanAmt: 0,
            error: ''
          });
        }

        setBulkDisburseList(validateBulkImportDisbursements(draftRows, members));
        setShowBulkDisburseModal(true);

      } catch (err) {
        console.error(err);
        showToast('Excel फाईल वाचताना त्रुटी आली.', 'error');
      } finally {
        if (e.target) e.target.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const revalidateBulkDisbursements = () => {
    setBulkDisburseList(prev => validateBulkImportDisbursements(prev as BulkDisbursementDraftRow[], members));
  };

  const handleBulkRowChange = (id: string, field: string, value: any) => {
    setBulkDisburseList(prev => {
      const updatedList = (prev as BulkDisbursementDraftRow[]).map(row =>
        row.id === id ? { ...row, [field]: value } : row
      );
      return validateBulkImportDisbursements(updatedList, members);
    });
  };

  const handleBulkRowDelete = (id: string) => {
    setBulkDisburseList(prev => validateBulkImportDisbursements(prev.filter(row => row.id !== id), members));
  };

  const handleBulkDisburseSubmit = () => {
    const validated = validateBulkImportDisbursements(bulkDisburseList, members);
    setBulkDisburseList(validated);
    const hasErrors = validated.some(r => r.error);
    if (hasErrors) {
      showToast('कृपया सर्व लाल त्रुटी / दुबार नोंदी दुरुस्त करा किंवा काढा.', 'warning');
      return;
    }

    setImportSource('excel');
    setShowLoanImportModeModal(true);
  };

  const executeBulkDisburse = (mode: 'Cash' | 'Bank', bankId: string) => {
    const validated = validateBulkImportDisbursements(bulkDisburseList, members);
    if (validated.some(r => r.error)) {
      setBulkDisburseList(validated);
      showToast('यादीत अद्याप त्रुटी आहेत — कृपया आधी त्या दुरुस्त करा.', 'warning');
      return;
    }

    let count = 0;
    validated.forEach((row, idx) => {
      if (!row.realId || !Number.isFinite(Number(row.loanAmount)) || Number(row.loanAmount) <= 0) return;

      const customData = {
        shareAmount: Number(row.shareAmount) || 0,
        loanAmount: Number(row.loanAmount),
        date: bulkDate || format(new Date(), 'yyyy-MM-dd'),
        loanType: row.loanType,
        landArea: row.landArea,
        farmerTypeRule: row.farmerTypeRule
      };

      const saved = handleSaveDisbursement(row.realId, customData, mode === 'Bank' ? bankId : undefined, idx);
      if (saved) count++;
    });

    if (count > 0) {
      showToast(
        `${count} सभासदांचे Excel कर्ज वाटप यशस्वीरित्या पूर्ण झाले! (${mode === 'Bank' ? 'बँक खात्यातून वजा' : 'रोख मधून वजा'})`,
        'success',
        'कर्ज वाटप पूर्ण'
      );
    } else {
      showToast('वाटप करण्यासाठी वैध नोंदी आढळल्या नाहीत.', 'warning');
    }
    setShowLoanImportModeModal(false);
    setShowBulkDisburseModal(false);
    setBulkDisburseList([]);
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        // Convert to JSON with headers as keys
        const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];
        if (rows.length === 0) return;

        const headers = (rows[0] as string[]).map(h => String(h || '').trim().toLowerCase());
        const findCol = (possibleNames: string[]) => headers.findIndex(h => possibleNames.includes(h));

        const idxMemberNo = findCol(['memberno', 'member no', 'no', 'id', 'no.']);
        const idxName = findCol(['name', 'membername', 'full name', 'fullname', 'member name']);
        const idxNameEn = findCol(['nameen', 'name en', 'english name', 'englishname', 'member name english', 'name in english']);
        if (idxMemberNo === -1) {
          alert(`Import Failed: Could not find 'MemberNo' column.`);
          if (e.target) e.target.value = ''; return;
        }
        const idxGender = findCol(['gender', 'sex']);
        const idxDesignation = findCol(['designation', 'role', 'post', 'pad']);
        const idxVillage = findCol(['village', 'city', 'address']);
        const idxVillageEn = findCol(['villageen', 'village en', 'english village', 'englishvillage', 'village in english']);
        const idxMembershipDate = findCol(['membershipdate', 'reg date', 'joining date']);
        const idxMobile = findCol(['mobile', 'phone', 'contact']);
        const idxCategory = findCol(['category', 'caste']);
        const idxDOB = findCol(['dob', 'date of birth', 'birthdate']);
        const idxAadhar = findCol(['aadhar', 'uid']);
        const idxFarmerId = findCol(['farmerid', 'farmer id', 'kisan id', 'farmer no']);
        const idxPaddyFarmerId = findCol(['paddyfarmerid', 'paddy farmer id', 'mahamandal farmer id', 'महामंडळ शेतकरी id', 'धान शेतकरी id']);
        const idxOriginalLoanPrin = findCol(['originalloanprincipal', 'original loan principal', 'original principal', 'original loan amount']);
        const idxOriginalLoanDate = findCol(['originalloandate', 'original loan date', 'original date']);
        const idxLastLoanPrin = findCol(['lastloanprincipal', 'last loan principal', 'current principal', 'remaining principal', 'loanprincipal', 'loan principal', 'loan amount', 'principal', 'loan']);
        const idxLastPaymentDate = findCol(['lastpaymentdate', 'last payment date', 'payment date', 'last payment', 'भरल्याची तारीख', 'loandate', 'loan date', 'date', 'start date']);
        const idxLoanInterest = findCol(['loaninterestdue', 'loan interest due', 'loan interest', 'interest due', 'interest', 'व्याज']);
        const idxLoanAcc = findCol(['loanaccountno', 'loan account no', 'loan acc', 'loan no']);
        const idxLoanType = findCol(['loantype', 'loan type', 'type']);
        const idxBankAcc = findCol(['bankaccountno', 'bank acc', 'bank no']);
        const idxIfsc = findCol(['ifsccode', 'ifsc code', 'ifsc', 'bank ifsc']);
        const idxLand = findCol(['landarea', 'land', 'area']);
        const idxSavings = findCol(['savingsbalance', 'savings']);
        const idxShare = findCol(['sharebalance', 'share', 'shares']);
        const idxFD = findCol(['fdbalance', 'fd']);
        const idxLedgerPageNo = findCol(['ledgerpageno', 'ledger page no', 'ledger page', 'ledgerpage', 'ledgerpageo', 'खाते पान क्र', 'खाते पान क्र.', 'खाते पान', 'खतावणी पान', 'ledger_page']);

        // Create map of existing members by Member Number for quick lookup
        const existingMembersMap = new Map<string, Member>(members.map(m => [m.memberNo, m]));

        // Track CSV internal duplicates
        const csvMemberNumbers = new Map<string, number>();

        // Statistics
        const stats = { added: 0, updated: 0, csvDuplicates: 0, total: 0 };

        const newMembers: Member[] = [];
        const updatedMembers: Member[] = [];

        for (let i = 1; i < rows.length; i++) {
          const values = rows[i].map(v => String(v ?? '').trim());
          if (values.length < 2) continue;
          const memberNo = values[idxMemberNo];
          const name = idxName !== -1 ? values[idxName] : '';
          if (!memberNo) continue;

          // Check if member already exists
          const existingMember = existingMembersMap.get(memberNo);
          if (!existingMember && !name) continue;

          stats.total++;

          // Check for CSV internal duplicates
          if (csvMemberNumbers.has(memberNo)) {
            csvMemberNumbers.set(memberNo, csvMemberNumbers.get(memberNo)! + 1);
            stats.csvDuplicates++;
            continue; // Skip duplicate rows in CSV
          }
          csvMemberNumbers.set(memberNo, 1);

          const genderVal = idxGender !== -1 ? values[idxGender] : 'Male';
          const gender = (genderVal === 'Female' || genderVal === 'Other') ? genderVal : 'Male';
          let parsedLoanType: 'Short Term' | 'Medium Term' | undefined = undefined;
          if (idxLoanType !== -1) {
            const rawType = (values[idxLoanType] || '').toLowerCase();
            if (rawType.includes('medium') || rawType.includes('m.t')) parsedLoanType = 'Medium Term';
            else if (rawType.includes('short') || rawType.includes('s.t') || rawType) parsedLoanType = 'Short Term';
          }
          const originalLoanDate = idxOriginalLoanDate !== -1 ? parseDateSafe(rows[i][idxOriginalLoanDate]) : undefined;
          const lastPaymentDate = idxLastPaymentDate !== -1 ? parseDateSafe(rows[i][idxLastPaymentDate]) : undefined;
          const membershipDate = idxMembershipDate !== -1 ? parseDateSafe(rows[i][idxMembershipDate]) : undefined;
          const dob = idxDOB !== -1 ? parseDateSafe(rows[i][idxDOB]) : undefined;
          const originalLoanPrincipal = idxOriginalLoanPrin !== -1 ? parseNumberSafe(values[idxOriginalLoanPrin]) : 0;
          const lastLoanPrincipal = idxLastLoanPrin !== -1 ? parseNumberSafe(values[idxLastLoanPrin]) : 0;

          if (existingMember) {
            // Use type assertion since we've already checked that existingMember is truthy
            const existing = existingMember as Member;

            const getNewValue = (idx: number, parseFn: (val: any) => any, existingVal: any) => {
              if (idx !== -1) {
                const cellVal = values[idx];
                if (cellVal !== undefined && cellVal !== null && cellVal.trim() !== '') {
                  return parseFn(cellVal);
                }
              }
              return existingVal;
            };

            const updatedMember: Member = {
              ...existing,
              name: (() => {
                if (idxName !== -1) {
                  const val = values[idxName];
                  if (val && val.trim() !== '') {
                    // Check if new name is English and existing name is Marathi (contains Devanagari)
                    const isEnglish = /^[A-Za-z\s.,'-]+$/.test(val);
                    const isExistingMarathi = /[\u0900-\u097F]/.test(existing.name);
                    if (isEnglish && isExistingMarathi) {
                      return existing.name; // Keep existing Marathi name
                    }
                    return val;
                  }
                }
                return existing.name;
              })() as string,
              nameEn: (() => {
                if (idxNameEn !== -1) {
                  const val = values[idxNameEn];
                  if (val && val.trim() !== '') return val;
                }
                // Smart fallback: if the Name column contains an English name, and existing name is Marathi
                if (idxName !== -1) {
                  const val = values[idxName];
                  if (val && val.trim() !== '') {
                    const isEnglish = /^[A-Za-z\s.,'-]+$/.test(val);
                    const isExistingMarathi = /[\u0900-\u097F]/.test(existing.name);
                    if (isEnglish && isExistingMarathi) {
                      return val; // Save imported English name into nameEn
                    }
                  }
                }
                return existing.nameEn;
              })() as string | undefined,
              gender: getNewValue(idxGender, v => (v === 'Female' || v === 'Other') ? v : 'Male', existing.gender) as any,
              designation: getNewValue(idxDesignation, v => v || 'शेतकरी', existing.designation) as string,
              village: getNewValue(idxVillage, v => v, existing.village) as string,
              villageEn: getNewValue(idxVillageEn, v => v, existing.villageEn) as string | undefined,
              membershipDate: getNewValue(idxMembershipDate, () => membershipDate, existing.membershipDate) as string | undefined,
              mobile: getNewValue(idxMobile, v => v, existing.mobile) as string,
              category: getNewValue(idxCategory, v => v || 'OPEN', existing.category) as any,
              dob: getNewValue(idxDOB, () => dob, existing.dob) as string,
              aadhar: getNewValue(idxAadhar, v => v, existing.aadhar) as string,
              farmerId: getNewValue(idxFarmerId, v => v, existing.farmerId) as string,
              paddyFarmerId: getNewValue(idxPaddyFarmerId, v => v, existing.paddyFarmerId) as string | undefined,
              bankAccountNo: getNewValue(idxBankAcc, v => v, existing.bankAccountNo) as string,
              ifscCode: getNewValue(idxIfsc, v => String(v ?? '').trim().toUpperCase().replace(/\s+/g, ''), existing.ifscCode) as string | undefined,
              landArea: getNewValue(idxLand, v => v, existing.landArea) as string,
              loanAccountNo: getNewValue(idxLoanAcc, v => v, existing.loanAccountNo) as string,
              loanType: getNewValue(idxLoanType, () => parsedLoanType || 'Short Term', existing.loanType) as any,
              loanPrincipal: (() => {
                const valLast = idxLastLoanPrin !== -1 ? values[idxLastLoanPrin] : '';
                const valOrig = idxOriginalLoanPrin !== -1 ? values[idxOriginalLoanPrin] : '';
                if (valLast !== undefined && valLast !== null && valLast.trim() !== '') return parseNumberSafe(valLast);
                if (valOrig !== undefined && valOrig !== null && valOrig.trim() !== '') return parseNumberSafe(valOrig);
                return existing.loanPrincipal;
              })() as number,
              loanInterestDue: getNewValue(idxLoanInterest, parseNumberSafe, existing.loanInterestDue) as number,
              lastLoanCalculationDate: (() => {
                const valLast = idxLastPaymentDate !== -1 ? values[idxLastPaymentDate] : '';
                const valOrig = idxOriginalLoanDate !== -1 ? values[idxOriginalLoanDate] : '';
                if (valLast !== undefined && valLast !== null && valLast.trim() !== '') return lastPaymentDate;
                if (valOrig !== undefined && valOrig !== null && valOrig.trim() !== '') return originalLoanDate;
                return existing.lastLoanCalculationDate;
              })() as string | undefined,
              originalLoanDate: getNewValue(idxOriginalLoanDate, () => originalLoanDate, existing.originalLoanDate) as string | undefined,
              savingsBalance: getNewValue(idxSavings, parseNumberSafe, existing.savingsBalance) as number,
              shareBalance: getNewValue(idxShare, parseNumberSafe, existing.shareBalance) as number,
              fdBalance: getNewValue(idxFD, parseNumberSafe, existing.fdBalance) as number,
              ledgerPageNo: getNewValue(idxLedgerPageNo, v => v, existing.ledgerPageNo) as string | undefined,
            };
            updatedMembers.push(updatedMember);
            stats.updated++;
          } else {
            // Add new member
            const newM: Member = {
              id: Date.now().toString() + i + Math.random().toString(36).substr(2, 5),
              memberNo: memberNo, name: name,
              nameEn: idxNameEn !== -1 ? (values[idxNameEn] || '') : '',
              gender: gender as any,
              designation: idxDesignation !== -1 ? (values[idxDesignation] || 'शेतकरी') : 'शेतकरी',
              village: idxVillage !== -1 ? (values[idxVillage] || '') : '',
              villageEn: idxVillageEn !== -1 ? (values[idxVillageEn] || '') : '',
              membershipDate: membershipDate, mobile: idxMobile !== -1 ? (values[idxMobile] || '') : '',
              category: idxCategory !== -1 ? ((values[idxCategory] || 'OPEN') as any) : 'OPEN',
              dob: dob || '',
              aadhar: idxAadhar !== -1 ? (values[idxAadhar] || '') : '',
              farmerId: idxFarmerId !== -1 ? (values[idxFarmerId] || '') : '',
              paddyFarmerId: idxPaddyFarmerId !== -1 ? (values[idxPaddyFarmerId] || '') : '',
              bankAccountNo: idxBankAcc !== -1 ? (values[idxBankAcc] || '') : '',
              ifscCode: idxIfsc !== -1 && values[idxIfsc] ? String(values[idxIfsc]).trim().toUpperCase().replace(/\s+/g, '') : '',
              landArea: idxLand !== -1 ? (values[idxLand] || '') : '',
              loanAccountNo: idxLoanAcc !== -1 ? (values[idxLoanAcc] || '') : '',
              loanType: parsedLoanType || 'Short Term', farmerType: 'Small Farmer',
              loanPrincipal: lastLoanPrincipal || originalLoanPrincipal,
              lastLoanCalculationDate: lastPaymentDate || originalLoanDate, originalLoanDate: originalLoanDate,
              loanInterestDue: idxLoanInterest !== -1 ? parseNumberSafe(values[idxLoanInterest]) : 0, savingsBalance: idxSavings !== -1 ? parseNumberSafe(values[idxSavings]) : 0,
              shareBalance: idxShare !== -1 ? parseNumberSafe(values[idxShare]) : 0,
              fdBalance: idxFD !== -1 ? parseNumberSafe(values[idxFD]) : 0,
              ledgerPageNo: idxLedgerPageNo !== -1 ? values[idxLedgerPageNo] : '',
              isActive: true, photoUrl: ''
            };
            newMembers.push(newM);
            stats.added++;
          }
        }

        // Apply updates
        if (updatedMembers.length > 0) {
          const updatedMembersList = members.map(m => {
            const updated = updatedMembers.find(um => um.id === m.id);
            return updated || m;
          });
          updateMembers(updatedMembersList);
        }

        // Add new members
        if (newMembers.length > 0) {
          importMembers(newMembers);
        }

        // Show detailed summary
        if (stats.total > 0) {
          await showConfirm({
            title: 'Import Complete!',
            titleMr: 'इम्पोर्ट पूर्ण झाले!',
            message: `✅ ${stats.added} new members added${stats.updated > 0 ? `\n🔄 ${stats.updated} members updated` : ''}${stats.csvDuplicates > 0 ? `\n⚠️ ${stats.csvDuplicates} duplicate rows skipped` : ''}\n\n📈 Total ${stats.total} rows processed`,
            messageMr: `✅ ${stats.added} नवीन सभासद जोडले${stats.updated > 0 ? `\n🔄 ${stats.updated} सभासद अपडेट केले` : ''}${stats.csvDuplicates > 0 ? `\n⚠️ ${stats.csvDuplicates} डुप्लिकेट rows वगळले` : ''}\n\n📈 एकूण ${stats.total} rows processed`,
            icon: '📊',
            confirmText: 'OK',
            confirmTextMr: 'ठीक आहे',
            confirmColor: 'green'
          });
        } else {
          // Better error message with debugging info
          const debugInfo = [
            '❌ Import Failed: No valid member data found.',
            '',
            'Please check:',
            '✓ File has "MemberNo" and "Name" columns',
            '✓ At least one row with data (not just headers)',
            '✓ MemberNo and Name are not empty'
          ].join('\n');

          alert(debugInfo);
        }
      } catch (err) {
        console.error(err);
        alert("Failed to parse file. Please use a valid Excel (.xlsx) or CSV file.");
      }
      if (e.target) e.target.value = '';
    };
    reader.readAsArrayBuffer(file);
  };

  return (
    <div className="w-full min-w-0 p-3 sm:p-4 md:p-6 md:pt-1 pb-28 sm:pb-24 overflow-x-clip">
      <style>{`
        /* MOBILE ONLY: Prominent Scrollbar & Table Fixes */
        @media (max-width: 768px) {
            .mobile-scroll {
                overflow-x: scroll !important; 
                padding-bottom: 8px !important;
            }
            .mobile-scroll::-webkit-scrollbar { 
                height: 14px !important;
                display: block !important;
                -webkit-appearance: none;
            }
            .mobile-scroll::-webkit-scrollbar-track { 
                background: #cbd5e1 !important; 
                border-radius: 10px;
                border: 1px solid #94a3b8;
            }
            .mobile-scroll::-webkit-scrollbar-thumb { 
                background-color: #2563eb !important; 
                border-radius: 10px; 
                border: 2px solid #cbd5e1;
                box-shadow: 0 0 5px rgba(0,0,0,0.2);
            }
            .mobile-scroll {
                scrollbar-width: auto;
                scrollbar-color: #2563eb #cbd5e1;
                -ms-overflow-style: scrollbar;
            }
            
            /* Mobile Performance Optimizations */
            .will-change-scroll {
                will-change: scroll-position;
                -webkit-overflow-scrolling: touch;
            }
            
            /* Reduce repaints on mobile */
            table {
                transform: translateZ(0);
                backface-visibility: hidden;
            }
        }
      `}</style>
      <StickyPageHeader
        stickyOnMobile={true}
        className="-mx-3 sm:-mx-4 md:-mx-6 px-3 sm:px-4 md:px-6 py-2 sm:py-2.5 mb-2 sm:mb-3 flex flex-col md:flex-row justify-between items-start md:items-center gap-2 md:gap-3"
        scrolledClassName="bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
      >
        <div className="flex items-center justify-between gap-2 w-full md:w-auto shrink-0">
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center gap-1 p-1 sm:px-2 sm:py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 transition-colors shrink-0"
              aria-label="Back"
            >
              <ArrowLeft size={18} />
              <span className="hidden lg:inline text-sm font-medium">Back</span>
            </button>
            <h2 className="text-base sm:text-xl lg:text-2xl font-bold text-slate-800 dark:text-white whitespace-nowrap truncate">
              <span className="sm:hidden">Members</span>
              <span className="hidden sm:inline">Members Management</span>
            </h2>
          </div>

          {/* Mobile Compact Actions Row (Option 1: Single Row + Dropdown Menu) */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
            <Link
              to="/paddy-farmers"
              title="धान शेतकरी यादी"
              className="shrink-0 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[11px] font-bold flex items-center gap-1 shadow-sm"
            >
              <UserCheck size={12} />
              <span>धान</span>
              <span className="px-1 rounded-full bg-amber-200/80 dark:bg-amber-800 text-[10px] font-black leading-tight">
                {paddyFarmerCount}
              </span>
            </Link>

            <button
              onClick={() => setShowAddModal(true)}
              className="bg-blue-600 text-white px-2.5 py-1.5 rounded-lg flex items-center justify-center gap-1 hover:bg-blue-700 active:scale-95 transition shadow-sm text-xs font-semibold whitespace-nowrap"
            >
              <Plus size={14} className="shrink-0" />
              <span>जोडा</span>
            </button>

            <div className="relative" ref={mobileActionsMenuRef}>
              <button
                ref={mobileActionsButtonRef}
                type="button"
                onClick={() => {
                  if (!showMobileActionsMenu && mobileActionsButtonRef.current) {
                    const rect = mobileActionsButtonRef.current.getBoundingClientRect();
                    setMobileMenuPos({
                      top: Math.max(68, Math.min(rect.bottom + 6, window.innerHeight - 160)),
                      right: Math.max(12, window.innerWidth - rect.right),
                    });
                  }
                  setShowMobileActionsMenu(prev => !prev);
                }}
                aria-label="Excel आणि अधिक पर्याय"
                aria-expanded={showMobileActionsMenu}
                aria-haspopup="menu"
                className={`p-1.5 rounded-lg border transition shadow-sm ${
                  showMobileActionsMenu
                    ? 'bg-slate-200 dark:bg-slate-600 border-slate-300 dark:border-slate-500 text-slate-900 dark:text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <MoreVertical size={18} />
              </button>

              {showMobileActionsMenu && typeof document !== 'undefined' && createPortal(
                <>
                  <div
                    className="fixed inset-0 z-[10001] bg-slate-900/20 dark:bg-black/40 backdrop-blur-[3px] sm:hidden"
                    onClick={() => setShowMobileActionsMenu(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="menu"
                    style={{ top: mobileMenuPos.top, right: mobileMenuPos.right }}
                    className="fixed z-[10002] w-64 max-w-[calc(100vw-24px)] rounded-2xl bg-white/80 dark:bg-slate-800/80 backdrop-blur-xl backdrop-saturate-150 border border-white/70 dark:border-slate-600/60 shadow-2xl ring-1 ring-black/5 dark:ring-white/10 py-2 sm:hidden"
                  >
                    <div className="px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Excel पर्याय
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMobileActionsMenu(false);
                        handleDownloadTemplate();
                      }}
                      className="w-full px-4 py-2.5 text-left text-[15px] font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 active:bg-slate-200/80 flex items-center gap-3 whitespace-nowrap transition-colors"
                    >
                      <FileSpreadsheet size={19} className="text-slate-600 dark:text-slate-300 shrink-0" />
                      <span>Template डाउनलोड</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMobileActionsMenu(false);
                        mobileImportInputRef.current?.click();
                      }}
                      className="w-full px-4 py-2.5 text-left text-[15px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 dark:hover:bg-indigo-400/20 flex items-center gap-3 whitespace-nowrap transition-colors"
                    >
                      <Upload size={19} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>Import Excel / CSV</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMobileActionsMenu(false);
                        handleShareMembersExcel();
                      }}
                      className="w-full px-4 py-2.5 text-left text-[15px] font-medium text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 dark:hover:bg-purple-400/20 flex items-center gap-3 whitespace-nowrap transition-colors"
                    >
                      <Share2 size={19} className="text-purple-600 dark:text-purple-400 shrink-0" />
                      <span>Share Excel</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMobileActionsMenu(false);
                        handleExportMembersExcel();
                      }}
                      className="w-full px-4 py-2.5 text-left text-[15px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 dark:hover:bg-emerald-400/20 flex items-center gap-3 whitespace-nowrap transition-colors"
                    >
                      <Download size={19} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Export Excel</span>
                    </button>
                    <div className="my-1.5 border-t border-slate-200/70 dark:border-slate-600/60" />
                    <Link
                      to="/paddy-farmers"
                      role="menuitem"
                      onClick={() => setShowMobileActionsMenu(false)}
                      className="w-full px-4 py-2.5 text-left text-[15px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 dark:hover:bg-amber-400/20 flex items-center justify-between gap-2 whitespace-nowrap transition-colors"
                    >
                      <span className="flex items-center gap-3">
                        <UserCheck size={19} className="text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>धान शेतकरी यादी</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-800 text-xs font-black">
                        {paddyFarmerCount}
                      </span>
                    </Link>
                  </div>
                </>,
                document.body
              )}
            </div>

            <input
              ref={mobileImportInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportExcel}
              className="hidden"
            />
          </div>
        </div>

        {/* Tablet & Desktop Action Bar (unchanged) */}
        <div className="hidden sm:flex sm:flex-wrap md:flex-nowrap gap-1.5 w-full md:w-auto justify-end">
          <button
            onClick={() => setShowAddModal(true)}
            className="sm:order-5 bg-blue-600 text-white px-2.5 lg:px-3 py-1.5 lg:py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-blue-700 transition shadow-sm text-xs lg:text-sm font-semibold whitespace-nowrap"
          >
            <Plus size={15} className="shrink-0" />
            <span>Add Member</span>
          </button>

          <button
            onClick={handleDownloadTemplate}
            className="sm:order-1 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 lg:px-3 py-1.5 lg:py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-slate-300 dark:hover:bg-slate-600 transition text-xs lg:text-sm font-medium whitespace-nowrap"
          >
            <FileSpreadsheet size={15} className="shrink-0" />
            <span>Template</span>
          </button>

          <label className="sm:order-2 bg-indigo-600 text-white px-2.5 lg:px-3 py-1.5 lg:py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-indigo-700 transition shadow-sm cursor-pointer text-xs lg:text-sm font-medium whitespace-nowrap">
            <Upload size={15} className="shrink-0" />
            <span>Import Excel/CSV</span>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportExcel} className="hidden" />
          </label>

          <button
            onClick={handleShareMembersExcel}
            className="sm:order-3 bg-purple-600 text-white px-2.5 lg:px-3 py-1.5 lg:py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-purple-700 transition shadow-sm text-xs lg:text-sm font-medium whitespace-nowrap"
          >
            <Share2 size={15} className="shrink-0" />
            <span>Share Excel</span>
          </button>

          <button
            onClick={handleExportMembersExcel}
            className="sm:order-4 bg-emerald-600 text-white px-2.5 lg:px-3 py-1.5 lg:py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-emerald-700 transition shadow-sm text-xs lg:text-sm font-medium whitespace-nowrap"
          >
            <Download size={15} className="shrink-0" />
            <span>Export Excel</span>
          </button>
        </div>
      </StickyPageHeader>

      {/* Smart Search & Filters */}
      <div className="bg-white dark:bg-slate-800 p-2 sm:p-4 rounded-xl shadow-sm border dark:border-slate-700 mb-1.5 sm:mb-2 flex gap-2 sm:gap-3 items-center">
        <SearchInput
          placeholder="Search Name, No, Mobile..."
          value={searchInput}
          onChangeValue={setSearchInput}
          onClear={() => { setSearchInput(''); setSearch(''); }}
          containerClassName="flex-1 min-w-0"
          inputClassName="w-full pl-9 pr-8 py-2 sm:py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition"
          leftIconSize={18}
        />
        <button onClick={() => setShowFilterModal(true)} className={`p-2 sm:p-2.5 rounded-lg border flex items-center gap-2 transition hover:bg-slate-200 dark:hover:bg-slate-600 shrink-0 ${activeFiltersCount > 0 ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-300' : 'bg-slate-100 dark:bg-slate-700 border-transparent text-slate-700 dark:text-slate-300'}`}>
          <Filter size={18} /> <span className="hidden md:inline font-medium">Filters</span>
          {activeFiltersCount > 0 && <span className="bg-blue-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center">{activeFiltersCount}</span>}
        </button>
        {(searchInput || activeFiltersCount > 0) && (
          <button onClick={clearFilters} className="p-2 sm:p-2.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition shrink-0">
            <RotateCcw size={18} />
          </button>
        )}
      </div>

      {/* Filter Modal */}
      {showFilterModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={() => setShowFilterModal(false)}>
          <div className="bg-white dark:bg-slate-800 p-4 rounded-xl w-full max-w-md shadow-2xl animate-fade-in-up border dark:border-slate-700" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-2 border-b dark:border-slate-700 pb-3">
              <h3 className="font-bold text-lg text-slate-800 dark:text-white flex items-center gap-2">
                <Filter size={20} className="text-blue-600" /> Filter Members
              </h3>
              <button onClick={() => setShowFilterModal(false)} className="text-slate-400 hover:text-slate-800 dark:hover:text-white"><X size={24} /></button>
            </div>
            <div className="space-y-4">
              <div><label className="block text-sm font-bold mb-1 text-slate-700 dark:text-slate-300">Village</label>
                <select value={filterVillage} onChange={(e) => setFilterVillage(e.target.value)} className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none">
                  <option value="">All Villages</option>{uniqueVillages.map(v => <option key={v} value={v}>{v}</option>)}</select></div>
              <div><label className="block text-sm font-bold mb-1 text-slate-700 dark:text-slate-300">Category</label>
                <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none">
                  <option value="">All Categories</option><option value="OPEN">OPEN</option><option value="OBC">OBC</option><option value="SC">SC</option><option value="ST">ST</option><option value="NT">NT</option></select></div>
              <div><label className="block text-sm font-bold mb-1 text-slate-700 dark:text-slate-300">Farmer Type</label>
                <select value={filterFarmerType} onChange={(e) => setFilterFarmerType(e.target.value)} className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none">
                  <option value="">All Farmer Types</option><option value="Small Farmer">Small Farmer (लघु)</option><option value="Large Farmer">Large Farmer (मोठे)</option></select></div>
              <div><label className="block text-sm font-bold mb-1 text-slate-700 dark:text-slate-300">Status</label>
                <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none">
                  <option value="All">All Status</option><option value="Active">Active Only</option><option value="Inactive">Inactive Only</option><option value="Regular (FY)">Regular (FY) - चालू वर्षातील कर्जदार</option><option value="Defaulters">Defaulters - थकीत कर्जदार</option></select></div>
            </div>
            <div className="mt-8 flex gap-3 pt-4 border-t dark:border-slate-700">
              <button onClick={clearFilters} className="flex-1 py-2.5 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 font-medium transition">Reset</button>
              <button onClick={() => setShowFilterModal(false)} className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-bold shadow-lg transition">Apply Filters</button>
            </div>
          </div>
        </div>
      )}

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 sm:gap-4 mb-2 border-b dark:border-slate-700 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab('list')}
          className={`pb-2 sm:pb-3 px-2.5 sm:px-4 font-bold text-xs sm:text-base md:text-lg whitespace-nowrap transition border-b-2 ${activeTab === 'list' ? 'border-blue-600 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'}`}
        >
          All Members
        </button>
        <button
          onClick={() => setActiveTab('new_loan')}
          className={`pb-2 sm:pb-3 px-2.5 sm:px-4 font-bold text-xs sm:text-base md:text-lg whitespace-nowrap transition border-b-2 ${activeTab === 'new_loan' ? 'border-yellow-500 text-yellow-600 dark:text-yellow-400' : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'}`}
        >
          <span className="sm:hidden">नवीन कर्ज</span>
          <span className="hidden sm:inline">नवीन कर्ज / New Loan</span>
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`pb-2 sm:pb-3 px-2.5 sm:px-4 font-bold text-xs sm:text-base md:text-lg whitespace-nowrap transition border-b-2 ${activeTab === 'history' ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400' : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'}`}
        >
          <span className="sm:hidden">कर्ज वाटप इतिहास</span>
          <span className="hidden sm:inline">कर्ज वाटप इतिहास / History</span>
        </button>
        <Link
          to="/paddy-farmers"
          className="hidden md:flex ml-auto mb-2 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/30 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-xs sm:text-sm font-bold items-center gap-1.5 shadow-sm transition shrink-0"
        >
          <UserCheck size={15} />
          <span>धान शेतकरी यादी</span>
          <span className="px-1.5 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-800 text-[11px] font-black">
            {paddyFarmerCount}
          </span>
        </Link>
      </div>

      {/* Tabs Content */}
      {activeTab === 'list' && (
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border dark:border-slate-700 overflow-hidden min-w-0">
          {/* Top Count & Page Size Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-2.5 bg-slate-50/80 dark:bg-slate-900/60 border-b dark:border-slate-700 text-xs">
            <div className="text-slate-600 dark:text-slate-300 font-medium">
              {filteredMembers.length > 0 ? (
                <>
                  एकूण <span className="font-bold text-slate-900 dark:text-white">{filteredMembers.length}</span> पैकी{' '}
                  <span className="font-bold text-blue-600 dark:text-blue-400">
                    {((safeCurrentPage - 1) * effectiveItemsPerPage) + 1}–{Math.min(safeCurrentPage * effectiveItemsPerPage, filteredMembers.length)}
                  </span>
                </>
              ) : (
                <span>० सभासद</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <label htmlFor="members-page-size" className="text-slate-500 dark:text-slate-400 font-medium">
                एका पेजवर:
              </label>
              <select
                id="members-page-size"
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value={25}>२५</option>
                <option value={50}>५०</option>
                <option value={100}>१००</option>
                <option value={0}>सर्व ({filteredMembers.length})</option>
              </select>
            </div>
          </div>

          {/* Mobile Compact List (Daily Transaction Entry style) */}
          <div className="sm:hidden divide-y divide-slate-100 dark:divide-slate-700/70">
            {paginatedMembers.length === 0 ? (
              <div className="p-8 text-center text-slate-500 dark:text-slate-400">No members found.</div>
            ) : paginatedMembers.map((member) => {
              const hasLoan = member.loanPrincipal > 0;
              const isOverdue = hasLoan && Boolean(member.originalLoanDate && member.originalLoanDate < oneYearAgoStr);
              const isCurrent = hasLoan && (!member.originalLoanDate || member.originalLoanDate >= oneYearAgoStr);
              const initial = (member.name || '').trim().charAt(0);

              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-blue-50/60 dark:hover:bg-blue-900/20 active:bg-blue-50 dark:active:bg-blue-900/30 transition-colors"
                >
                  <Link
                    to={`/members/${member.id}`}
                    className="flex items-center gap-3 min-w-0 flex-1 group"
                  >
                    <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-base text-slate-600 dark:text-slate-200 shrink-0 overflow-hidden group-hover:bg-blue-600 group-hover:text-white transition-colors">
                      {member.photoUrl ? (
                        <img src={member.photoUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                      ) : initial ? (
                        <span>{initial}</span>
                      ) : (
                        <User size={18} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`font-bold text-[15px] leading-snug break-words ${member.isActive ? 'text-slate-800 dark:text-white' : 'text-slate-400 dark:text-slate-500 italic'}`}>
                          {member.name}{!member.isActive ? ' (Inactive)' : ''}
                        </span>
                        {member.isSuccessor && (
                          <span className="px-1.5 py-0.5 bg-red-500 text-white text-[9px] font-bold rounded shrink-0">
                            वारस
                          </span>
                        )}
                        {isOverdue && (
                          <span className="px-1.5 py-0.5 text-[9px] font-extrabold bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-400 rounded-md border border-red-200 dark:border-red-900 shrink-0">
                            थकीत कर्ज (Overdue)
                          </span>
                        )}
                        {isCurrent && (
                          <span className="px-1.5 py-0.5 text-[9px] font-extrabold bg-green-100 text-green-600 dark:bg-green-950/40 dark:text-green-400 rounded-md border border-green-200 dark:border-green-900 shrink-0">
                            चालू कर्ज (Current)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        #{member.memberNo} | {member.village}
                      </p>
                    </div>
                  </Link>
                  {isAdminUser ? (
                    <button
                      type="button"
                      onClick={() => initiateDelete(member.id)}
                      aria-label={`${member.name} डिलीट करा`}
                      className="text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 p-2 rounded-lg transition shrink-0"
                    >
                      <Trash2 size={17} />
                    </button>
                  ) : (
                    <Link
                      to={`/members/${member.id}`}
                      aria-label={`${member.name} तपशील पहा`}
                      className="p-2 text-slate-300 dark:text-slate-600 shrink-0"
                    >
                      <ChevronRight size={18} />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>

          <div ref={listScrollRef} className="hidden sm:block overflow-x-auto overflow-y-auto max-h-[68vh] will-change-scroll">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 shadow-sm">
                <tr>
                  <th className="px-2 py-2.5 sm:p-4 text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-300 whitespace-nowrap bg-slate-50 dark:bg-slate-700 border-b dark:border-slate-600 w-12 sm:w-auto">{resolveColumnLabel('No.', settings.columnLabelOverrides)}</th>
                  <th className="px-2 py-2.5 sm:p-4 text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-300 whitespace-nowrap bg-slate-50 dark:bg-slate-700 border-b dark:border-slate-600">{resolveColumnLabel('Name', settings.columnLabelOverrides)}</th>
                  <th className="px-2 py-2.5 sm:p-4 text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-300 whitespace-nowrap bg-slate-50 dark:bg-slate-700 border-b dark:border-slate-600">{resolveColumnLabel('Village', settings.columnLabelOverrides)}</th>
                  <th className="hidden md:table-cell p-4 text-sm font-semibold text-slate-500 dark:text-slate-300 whitespace-nowrap bg-slate-50 dark:bg-slate-700 border-b dark:border-slate-600">{resolveColumnLabel('Designation', settings.columnLabelOverrides)}</th>
                  <th className="hidden md:table-cell p-4 text-sm font-semibold text-slate-500 dark:text-slate-300 whitespace-nowrap bg-slate-50 dark:bg-slate-700 border-b dark:border-slate-600">{resolveColumnLabel('Category', settings.columnLabelOverrides)}</th>
                  <th className="hidden md:table-cell p-4 text-sm font-semibold text-slate-500 dark:text-slate-300 whitespace-nowrap bg-slate-50 dark:bg-slate-700 border-b dark:border-slate-600">{resolveColumnLabel('Farmer Type', settings.columnLabelOverrides)}</th>
                  <th className="px-2 py-2.5 sm:p-4 text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-300 text-right whitespace-nowrap bg-slate-50 dark:bg-slate-700 border-b dark:border-slate-600 w-11 sm:w-auto">{resolveColumnLabel('Actions', settings.columnLabelOverrides)}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedMembers.length === 0 ? (
                  <tr><td colSpan={7} className="p-8 text-center text-slate-500 dark:text-slate-400">No members found.</td></tr>
                ) : paginatedMembers.map((member) => (
                  <tr key={member.id} className="border-b dark:border-slate-700 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-700/50">
                    <td className="px-2 py-2.5 sm:p-4 text-xs sm:text-sm font-mono font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">#{member.memberNo}</td>
                    <td className="px-2 py-2.5 sm:p-4 font-medium min-w-0 md:whitespace-nowrap">
                      <Link to={`/members/${member.id}`} className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-2 sm:gap-3">
                        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 overflow-hidden bg-slate-100 dark:bg-slate-700">
                          {member.photoUrl ? <img src={member.photoUrl} alt="" loading="lazy" className="w-full h-full object-cover" /> : <User size={14} className="text-slate-400" />}
                        </div>
                        <span className={`text-[15px] sm:text-sm font-semibold sm:font-medium leading-snug break-words md:break-normal ${member.isActive ? '' : 'text-slate-400 italic'}`}>
                          {member.name} {!member.isActive && '(Inactive)'}
                        </span>
                        {member.isSuccessor && (
                          <span className="ml-1 px-1.5 py-0.5 bg-red-500 text-white text-[10px] font-bold rounded shrink-0">
                            वारस
                          </span>
                        )}
                      </Link>
                    </td>
                    <td className="px-2 py-2.5 sm:p-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 whitespace-nowrap">{member.village}</td>
                    <td className="hidden md:table-cell p-4 text-slate-600 dark:text-slate-300 whitespace-nowrap text-xs">{member.designation || 'शेतकरी'}</td>
                    <td className="hidden md:table-cell p-4 text-slate-600 dark:text-slate-300 whitespace-nowrap"><span className="px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded text-xs font-bold">{member.category}</span></td>
                    <td className="hidden md:table-cell p-4 text-slate-600 dark:text-slate-300 whitespace-nowrap text-xs">{member.farmerType || 'Small Farmer'}</td>
                    <td className="px-2 py-2.5 sm:p-4 text-right whitespace-nowrap">
                      {isAdminUser ? (
                        <button onClick={() => initiateDelete(member.id)} className="text-red-400 hover:text-red-600 p-1.5 sm:p-2 transition"><Trash2 size={17} /></button>
                      ) : (
                        <span className="text-[10px] text-slate-400">नोंद</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {itemsPerPage !== 0 && filteredMembers.length > effectiveItemsPerPage && (
            <div className="flex items-center justify-between gap-2 pl-3 pr-20 py-2.5 sm:pl-4 sm:pr-24 sm:py-3 bg-slate-50 dark:bg-slate-800 border-t dark:border-slate-700">
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                <span className="sm:hidden font-medium">
                  {((safeCurrentPage - 1) * effectiveItemsPerPage) + 1}–{Math.min(safeCurrentPage * effectiveItemsPerPage, filteredMembers.length)} / {filteredMembers.length}
                </span>
                <span className="hidden sm:inline">
                  Showing <span className="font-bold">{((safeCurrentPage - 1) * effectiveItemsPerPage) + 1}</span> to{' '}
                  <span className="font-bold">{Math.min(safeCurrentPage * effectiveItemsPerPage, filteredMembers.length)}</span> of{' '}
                  <span className="font-bold">{filteredMembers.length}</span> members
                </span>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={safeCurrentPage === 1}
                  className="p-1.5 sm:p-2 rounded-lg bg-white dark:bg-slate-700 border dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="px-2 sm:px-3 py-1 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300">
                  Page {safeCurrentPage} of {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={safeCurrentPage === totalPages}
                  className="p-1.5 sm:p-2 rounded-lg bg-white dark:bg-slate-700 border dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'new_loan' && (
        <div className="space-y-6">
          {/* New Loan Selection Section */}
          <div className="bg-yellow-50 dark:bg-yellow-900/10 p-4 rounded-xl border border-yellow-200 dark:border-yellow-800">
            <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-3 mb-4">
              <h3 className="font-bold text-yellow-800 dark:text-yellow-200 flex items-center gap-2">
                <div className="bg-yellow-100 dark:bg-yellow-800 p-1.5 rounded-lg"><Plus size={18} /></div> Select Members for Loan Disbursement / कर्ज वाटपासाठी सभासद निवडा
              </h3>
              <div className="flex flex-wrap gap-2 self-start lg:self-auto">
                <button 
                  onClick={handleDownloadDisbursementTemplate}
                  className="bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-2 rounded-lg flex items-center gap-2 hover:bg-slate-300 dark:hover:bg-slate-600 transition text-sm font-semibold whitespace-nowrap"
                >
                  <FileSpreadsheet size={18} /> <span>Download Template</span>
                </button>
                <label className="bg-emerald-600 text-white px-3 py-2 rounded-lg flex items-center gap-2 hover:bg-emerald-700 transition shadow-sm cursor-pointer text-sm font-semibold whitespace-nowrap">
                  <Upload size={18} /> <span>Excel Import (नवीन कर्ज)</span>
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportDisbursementExcel} className="hidden" />
                </label>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-800 rounded-lg shadow-sm border dark:border-slate-700 overflow-hidden max-h-[300px] overflow-y-auto overflow-x-auto mobile-scroll">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-700 shadow-sm">
                  <tr>
                    <th className="p-3 w-10">
                      <input 
                        type="checkbox"
                        onChange={(e) => {
                          if (e.target.checked) {
                            const selectableIds = filteredMembers
                              .filter(m => (m.loanPrincipal || 0) <= 0 && (m.loanInterestDue || 0) <= 0)
                              .map(m => m.id);
                            setSelectedMemberIds(selectableIds);
                          }
                          else setSelectedMemberIds([]);
                        }}
                        checked={filteredMembers.length > 0 && selectedMemberIds.length === filteredMembers.filter(m => (m.loanPrincipal || 0) <= 0 && (m.loanInterestDue || 0) <= 0).length}
                      />
                    </th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium">No.</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium">Name</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium">Village</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium">Current Loan</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMembers.map(m => {
                    const isSelected = selectedMemberIds.includes(m.id);
                    const isDisbursed = disbursedLog.has(m.id);
                    const hasOutstanding = (m.loanPrincipal || 0) > 0 || (m.loanInterestDue || 0) > 0;
                    return (
                      <tr 
                        key={m.id} 
                        className={`border-b dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer ${isSelected ? 'bg-blue-50 dark:bg-blue-900/20' : ''} ${hasOutstanding ? 'opacity-75 bg-slate-50/20' : ''}`}
                        onClick={() => handleToggleMemberSelection(m.id)}
                      >
                        <td className="p-3" onClick={e => e.stopPropagation()}>
                          <input 
                            type="checkbox" 
                            checked={isSelected} 
                            disabled={hasOutstanding}
                            onChange={() => handleToggleMemberSelection(m.id)} 
                            className={hasOutstanding ? 'cursor-not-allowed opacity-50' : ''}
                          />
                        </td>
                        <td className={`p-3 ${isDisbursed ? 'text-emerald-600 font-bold' : 'text-slate-600 dark:text-slate-300'}`}>{m.memberNo}</td>
                        <td className={`p-3 font-medium ${isDisbursed ? 'text-emerald-600' : 'text-slate-800 dark:text-slate-200'} ${hasOutstanding ? 'text-slate-500' : ''}`}>
                          {m.name} {isDisbursed && '(Disbursed)'}
                        </td>
                        <td className="p-3 text-slate-500 dark:text-slate-400">{m.village}</td>
                        <td className="p-3">
                          {hasOutstanding ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 px-2 py-0.5 rounded border border-red-100 dark:border-red-900/40">
                              <AlertTriangle size={12} /> ₹{m.loanPrincipal.toLocaleString()} (कर्ज बाकी)
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-sm text-slate-500 mt-2 text-right">{selectedMemberIds.length} members selected</p>
          </div>

          {/* Quick Post-Disbursement Export Bar (Visible after Bulk Save clears selectedMemberIds) */}
          {selectedMemberIds.length === 0 && disbursedLog.size > 0 && (
            <div className="bg-emerald-50 dark:bg-emerald-900/20 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-200">
                ✓ या सत्रात {disbursedLog.size} सभासदांचे कर्ज वाटप जतन केले आहे — यादी एक्सपोर्ट किंवा शेअर करा:
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleExportDisbursedList}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-sm"
                >
                  <FileSpreadsheet size={15} /> Export List
                </button>
                <button
                  onClick={handleShareDisbursedList}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-sm"
                >
                  <Share2 size={15} /> Share
                </button>
              </div>
            </div>
          )}

          {/* Disbursement Form Area */}
          {selectedMemberIds.length > 0 && (
            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-lg border border-indigo-100 dark:border-slate-700">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-2 border-b dark:border-slate-700 pb-3">
                <div>
                  <h3 className="font-bold text-xl text-slate-800 dark:text-white">Loan Disbursement Details</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Define amounts and dates for selected borrowers</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button 
                    onClick={handleBulkSaveDisbursements} 
                    className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition shadow-sm active:scale-95"
                  >
                    <Plus size={16} /> Disburse Selected / एकत्रित वाटप
                  </button>
                  <button 
                    onClick={handleExportDisbursedList} 
                    className="bg-emerald-100 text-emerald-700 hover:bg-emerald-200 px-3 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition"
                  >
                    <FileSpreadsheet size={16} /> Export List
                  </button>
                  <button 
                    onClick={handleShareDisbursedList} 
                    className="bg-indigo-100 text-indigo-700 hover:bg-indigo-200 px-3 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition"
                  >
                    <Share2 size={16} /> Share
                  </button>
                </div>
              </div>

              {/* Bulk Settings Panel */}
              <div className="bg-slate-50 dark:bg-slate-900/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 mb-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Set Date for All / सर्वांसाठी एकच तारीख:</label>
                  <input 
                    type="date" 
                    value={bulkDate} 
                    onChange={e => handleBulkDateChange(e.target.value)} 
                    className="w-full p-2 border rounded-lg bg-white dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-blue-500 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-white" 
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Set Loan Amount for All / सर्वांसाठी एकत्रित मुद्दल (₹):</label>
                  <input 
                    type="number" 
                    value={bulkAmount} 
                    onChange={e => handleBulkAmountChange(e.target.value ? parseFloat(e.target.value) : '')} 
                    placeholder="Principal Amount" 
                    className="w-full p-2 border rounded-lg bg-white dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-blue-500 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-white" 
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Set Loan Type for All / सर्वांसाठी कर्ज प्रकार:</label>
                  <select 
                    value={bulkType} 
                    onChange={e => handleBulkTypeChange(e.target.value)} 
                    className="w-full p-2 border rounded-lg bg-white dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-blue-500 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-white"
                  >
                    <option>Short Term</option>
                    <option>Medium Term</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="text-slate-500 dark:text-slate-400 text-sm border-b dark:border-slate-700">
                      <th className="pb-3 pl-2">Name</th>
                      <th className="pb-3 w-28">Land (एकर)</th>
                      <th className="pb-3 w-32">Shares (+)</th>
                      <th className="pb-3 w-40">Loan Amount (₹)</th>
                      <th className="pb-3 w-36">Date</th>
                      <th className="pb-3 w-36">Type</th>
                      <th className="pb-3 w-32">Farmer Rule</th>
                      <th className="pb-3 w-24">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700">
                    {selectedMemberIds.map(id => {
                      const member = members.find(m => m.id === id);
                      if (!member) return null;
                      const data = disbursementData[id] || {
                        shareAmount: 0,
                        loanAmount: bulkAmount || Math.max(0, member.loanPrincipal || 0),
                        date: bulkDate || format(new Date(), 'yyyy-MM-dd'),
                        loanType: bulkType || member.loanType || 'Short Term'
                      };
                      const ratePerAcre = settings.nclRatePerAcre || 32000;
                      const maxLimit = calculateMaxCropLoanLimit(data.landArea ?? member.landArea, ratePerAcre);
                      const isSaved = disbursedLog.has(id);

                      return (
                        <tr key={id} className={`group ${isSaved ? 'bg-emerald-50/50 dark:bg-emerald-900/10' : ''}`}>
                          <td className={`py-3 pl-2 font-medium ${isSaved ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-200'}`}>
                            {member.name}
                            <div className="text-xs text-slate-400 font-normal">#{member.memberNo} | A/C: {member.loanAccountNo || 'N/A'} | Cur shares: ₹{member.shareBalance}</div>
                          </td>
                          <td className="py-3 pr-2 w-28">
                            <input 
                              type="text"
                              value={data.landArea ?? member.landArea ?? ''}
                              onChange={e => handleDisbursementChange(id, 'landArea', e.target.value)}
                              className="w-full p-2 border rounded bg-slate-50 dark:bg-slate-700 outline-none focus:ring-2 focus:ring-blue-500 text-center text-sm font-bold text-slate-800 dark:text-white"
                            />
                          </td>
                          <td className="py-3 pr-2">
                            <input 
                              type="number"
                              value={data.shareAmount || ''}
                              placeholder="0"
                              onChange={e => handleDisbursementChange(id, 'shareAmount', e.target.value === '' ? 0 : (parseFloat(e.target.value) || 0))}
                              className="w-full p-2 border rounded bg-slate-50 dark:bg-slate-700 outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 dark:text-white"
                            />
                          </td>
                          <td className="py-3 pr-2">
                            <input 
                              type="number"
                              value={data.loanAmount || ''}
                              placeholder="Principal"
                              onChange={e => handleDisbursementChange(id, 'loanAmount', e.target.value === '' ? 0 : (parseFloat(e.target.value) || 0))}
                              className={`w-full p-2 border rounded bg-slate-50 dark:bg-slate-700 outline-none focus:ring-2 focus:ring-blue-500 font-bold ${maxLimit > 0 && data.loanAmount > maxLimit ? 'border-red-500 focus:ring-red-500 text-red-600 dark:text-red-400' : 'text-slate-800 dark:text-white'}`}
                            />
                            <div className="text-[9px] mt-1 font-bold text-slate-400 dark:text-slate-500 flex flex-col gap-0.5">
                              <span>मर्यादा: ₹{maxLimit.toLocaleString()}</span>
                              {maxLimit > 0 && data.loanAmount > maxLimit && (
                                <span className="text-red-500 animate-pulse">⚠️ मर्यादा ओलांडली</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 pr-2">
                            <input 
                              type="date"
                              value={data.date}
                              onChange={e => handleDisbursementChange(id, 'date', e.target.value)}
                              className="w-full p-2 border rounded bg-slate-50 dark:bg-slate-700 outline-none focus:ring-2 focus:ring-blue-500 text-sm text-slate-800 dark:text-white"
                            />
                          </td>
                          <td className="py-3 pr-2">
                            <select 
                              value={data.loanType} 
                              onChange={e => handleDisbursementChange(id, 'loanType', e.target.value)}
                              className="w-full p-2 border rounded bg-slate-50 dark:bg-slate-700 outline-none focus:ring-2 focus:ring-blue-500 text-sm text-slate-800 dark:text-white"
                            >
                              <option>Short Term</option>
                              <option>Medium Term</option>
                            </select>
                          </td>
                          <td className="py-3 pr-2">
                            <select 
                              value={data.farmerTypeRule || ''} 
                              onChange={e => handleDisbursementChange(id, 'farmerTypeRule', e.target.value)}
                              className="w-full p-2 border rounded bg-slate-50 dark:bg-slate-700 outline-none focus:ring-2 focus:ring-amber-500 text-xs text-amber-700 dark:text-amber-400 font-semibold"
                            >
                              <option value="">(Default / मूळ)</option>
                              <option value="Small Farmer">लघु कृषक</option>
                              <option value="Large Farmer">मोठे कृषक</option>
                            </select>
                          </td>
                          <td className="py-3">
                            <button
                              type="button"
                              disabled={isSaved}
                              onClick={() => handleSingleDisburseClick(id)}
                              className={`px-4 py-2 rounded-lg text-sm font-bold shadow-sm transition ${isSaved ? 'bg-emerald-600 text-white opacity-80 cursor-default' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
                            >
                              {isSaved ? 'Saved ✓' : 'Save'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="mt-6 pt-4 border-t dark:border-slate-700 flex justify-end">
                  <button onClick={() => setSelectedMemberIds([])} className="text-red-500 hover:text-red-700 text-sm font-medium px-4">Clear Selection</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-6 animate-fade-in">
          {/* Filter & Summary Header */}
          <div className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border dark:border-slate-700 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">कालावधी प्रकार:</span>
                <select
                  value={historyFilterType}
                  onChange={e => setHistoryFilterType(e.target.value as HistoryFilterType)}
                  className="p-2 border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="date">विशिष्ट तारीख (Single Date)</option>
                  <option value="current_fy">चालू आर्थिक वर्ष (Current FY)</option>
                  <option value="previous_fy">मागील आर्थिक वर्ष (Previous FY)</option>
                  <option value="custom">तारीख कालावधी निवडा (Custom Range)</option>
                </select>
              </div>
              {historyFilterType === 'date' && (
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-700 dark:text-slate-300">तारीख / Date:</span>
                  <input
                    type="date"
                    value={historyDate}
                    onChange={e => setHistoryDate(e.target.value)}
                    className="p-2 border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
              {historyFilterType === 'custom' && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={historyCustomStart}
                    onChange={e => setHistoryCustomStart(e.target.value)}
                    className="p-2 border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white"
                  />
                  <span className="text-xs font-bold text-slate-500">ते</span>
                  <input
                    type="date"
                    value={historyCustomEnd}
                    onChange={e => setHistoryCustomEnd(e.target.value)}
                    className="p-2 border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white"
                  />
                </div>
              )}
              <SearchInput
                placeholder="नाव, क्र., गाव शोधा..."
                value={historySearch}
                onChangeValue={setHistorySearch}
                inputClassName="pl-8 pr-8 py-2 border rounded-lg bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                leftIconSize={15}
                leftIconClassName="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
            </div>
            <div className="flex gap-2">
              <button 
                onClick={() => setShowHistoryStatement(!showHistoryStatement)}
                className={`px-3.5 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition shadow-sm ${showHistoryStatement ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-inner' : 'bg-amber-100 text-amber-700 hover:bg-amber-200'}`}
              >
                <FileText size={16} /> {showHistoryStatement ? 'गोषवारा बंद करा' : 'गोषवारा पहा (Statement)'}
              </button>
              <button 
                onClick={handleExportHistoryList} 
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition shadow-sm"
              >
                <Download size={16} /> Export Excel
              </button>
              <button 
                onClick={handleShareHistoryList} 
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition shadow-sm"
              >
                <Share2 size={16} /> Share History
              </button>
            </div>
          </div>

          {/* Kharif Crop Loan Disbursement Statement (खरीप पीक कर्ज वाटप स्टेटमेंट) */}
          {showHistoryStatement && (
            <div className="bg-white dark:bg-slate-800 p-6 rounded-xl border dark:border-slate-700 shadow-lg space-y-6 animate-fade-in-up">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b pb-4 dark:border-slate-700 gap-4">
                <div className="text-center sm:text-left flex-1">
                  <h2 className="text-xl font-bold text-slate-800 dark:text-white uppercase tracking-wide">
                    {settings.societyName || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं. १४२५'}
                  </h2>
                  <h3 className="text-lg font-bold text-slate-700 dark:text-slate-300 mt-1">
                    खरीप पीक कर्ज वाटप स्टेटमेंट (गोषवारा)
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 font-bold">
                    {historyBounds.subtitleText}
                  </p>
                </div>
                <div className="flex justify-center sm:justify-end">
                  <button
                    onClick={handleExportStatementExcel}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 transition shadow-sm border border-emerald-500 hover:border-emerald-600 active:scale-95"
                  >
                    <FileSpreadsheet size={16} /> गोषवारा Excel Export
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-center border-collapse border border-slate-300 dark:border-slate-700 text-sm">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">
                      <th className="p-2.5 border border-slate-300 dark:border-slate-600 w-16">अ. क्र.</th>
                      <th className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4">कर्ज वाटप तपशिल</th>
                      <th className="p-2.5 border border-slate-300 dark:border-slate-600 w-24">सभासद</th>
                      <th className="p-2.5 border border-slate-300 dark:border-slate-600 w-32">क्षेत्र (एकर)</th>
                      <th className="p-2.5 border border-slate-300 dark:border-slate-600 w-36">कर्ज रक्कम (₹)</th>
                      <th className="p-2.5 border border-slate-300 dark:border-slate-600 w-36">हिस्से रक्कम (₹)</th>
                      <th className="p-2.5 border border-slate-300 dark:border-slate-600 w-36">देय रक्कम (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Section 1: Farmer Types */}
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-bold">१</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4">मोठे कृषक</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.largeFarmer.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.largeFarmer.land.toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.largeFarmer.loan.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.largeFarmer.shares.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold text-emerald-600 dark:text-emerald-400">₹{historyStatement.largeFarmer.net.toLocaleString()}</td>
                    </tr>
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-bold">२</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4">लघु कृषक</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.smallFarmer.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.smallFarmer.land.toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.smallFarmer.loan.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.smallFarmer.shares.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold text-emerald-600 dark:text-emerald-400">₹{historyStatement.smallFarmer.net.toLocaleString()}</td>
                    </tr>
                    <tr className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-800 dark:text-white border-t-2">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600"></td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4 font-black">एकूण</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600">{historyStatement.largeFarmer.count + historyStatement.smallFarmer.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600">{(historyStatement.largeFarmer.land + historyStatement.smallFarmer.land).toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4">₹{(historyStatement.largeFarmer.loan + historyStatement.smallFarmer.loan).toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4">₹{(historyStatement.largeFarmer.shares + historyStatement.smallFarmer.shares).toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 text-emerald-600 dark:text-emerald-400">₹{(historyStatement.largeFarmer.net + historyStatement.smallFarmer.net).toLocaleString()}</td>
                    </tr>

                    {/* Spacer Row */}
                    <tr className="bg-slate-100 dark:bg-slate-900/40"><td colSpan={7} className="h-4 p-0"></td></tr>

                    {/* Section 2: Caste Categories */}
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-bold">३</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4">ST</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.st.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.st.land.toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.st.loan.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.st.shares.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold text-emerald-600 dark:text-emerald-400">₹{historyStatement.st.net.toLocaleString()}</td>
                    </tr>
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-bold">४</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4">SC</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.sc.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.sc.land.toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.sc.loan.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.sc.shares.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold text-emerald-600 dark:text-emerald-400">₹{historyStatement.sc.net.toLocaleString()}</td>
                    </tr>
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-bold">५</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4">गैर आदि.</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.nonTribal.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.nonTribal.land.toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.nonTribal.loan.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.nonTribal.shares.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold text-emerald-600 dark:text-emerald-400">₹{historyStatement.nonTribal.net.toLocaleString()}</td>
                    </tr>
                    <tr className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-800 dark:text-white border-t-2">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600"></td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4 font-black">एकूण</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600">{historyStatement.st.count + historyStatement.sc.count + historyStatement.nonTribal.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600">{(historyStatement.st.land + historyStatement.sc.land + historyStatement.nonTribal.land).toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4">₹{(historyStatement.st.loan + historyStatement.sc.loan + historyStatement.nonTribal.loan).toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4">₹{(historyStatement.st.shares + historyStatement.sc.shares + historyStatement.nonTribal.shares).toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 text-emerald-600 dark:text-emerald-400">₹{(historyStatement.st.net + historyStatement.sc.net + historyStatement.nonTribal.net).toLocaleString()}</td>
                    </tr>

                    {/* Spacer Row */}
                    <tr className="bg-slate-100 dark:bg-slate-900/40"><td colSpan={7} className="h-4 p-0"></td></tr>

                    {/* Section 3: Women Members */}
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-bold">६</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4 font-bold">महिला सभासद</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.female.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.female.land.toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.female.loan.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.female.shares.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold text-emerald-600 dark:text-emerald-400">₹{historyStatement.female.net.toLocaleString()}</td>
                    </tr>

                    {/* Spacer Row */}
                    <tr className="bg-slate-100 dark:bg-slate-900/40"><td colSpan={7} className="h-4 p-0"></td></tr>

                    {/* Section 4: Membership Status */}
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-bold">७</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4">चालू सभासद</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.regular.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.regular.land.toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.regular.loan.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.regular.shares.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold text-emerald-600 dark:text-emerald-400">₹{historyStatement.regular.net.toLocaleString()}</td>
                    </tr>
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-bold">८</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4">थकीत/खंडित सभासद</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.defaulter.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.defaulter.land.toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.defaulter.loan.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.defaulter.shares.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold text-emerald-600 dark:text-emerald-400">₹{historyStatement.defaulter.net.toLocaleString()}</td>
                    </tr>
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-bold">९</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4">नवीन सभासद</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.newMember.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 font-medium">{historyStatement.newMember.land.toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.newMember.loan.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold">₹{historyStatement.newMember.shares.toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 font-semibold text-emerald-600 dark:text-emerald-400">₹{historyStatement.newMember.net.toLocaleString()}</td>
                    </tr>
                    <tr className="bg-slate-50 dark:bg-slate-900 font-bold text-slate-800 dark:text-white border-t-2">
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600"></td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-left pl-4 font-black">एकूण</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600">{historyStatement.regular.count + historyStatement.defaulter.count + historyStatement.newMember.count}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600">{(historyStatement.regular.land + historyStatement.defaulter.land + historyStatement.newMember.land).toFixed(2)}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4">₹{(historyStatement.regular.loan + historyStatement.defaulter.loan + historyStatement.newMember.loan).toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4">₹{(historyStatement.regular.shares + historyStatement.defaulter.shares + historyStatement.newMember.shares).toLocaleString()}</td>
                      <td className="p-2.5 border border-slate-300 dark:border-slate-600 text-right pr-4 text-emerald-600 dark:text-emerald-400">₹{(historyStatement.regular.net + historyStatement.defaulter.net + historyStatement.newMember.net).toLocaleString()}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Disbursement Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-gradient-to-br from-blue-50 to-blue-100/50 dark:from-slate-800 dark:to-slate-800/80 p-4 rounded-xl border border-blue-100 dark:border-slate-700 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">एकूण लाभार्थी सभासद</p>
                <p className="text-2xl font-black text-blue-900 dark:text-white mt-1">{historyTotals.count} सभासद</p>
              </div>
              <div className="bg-blue-500/10 text-blue-600 dark:text-blue-400 p-2.5 rounded-lg">
                <User size={24} />
              </div>
            </div>
            <div className="bg-gradient-to-br from-emerald-50 to-emerald-100/50 dark:from-slate-800 dark:to-slate-800/80 p-4 rounded-xl border border-emerald-100 dark:border-slate-700 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">एकूण वितरित कर्ज रक्कम</p>
                <p className="text-2xl font-black text-emerald-900 dark:text-white mt-1">₹{historyTotals.loan.toLocaleString()}</p>
              </div>
              <div className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 p-2.5 rounded-lg">
                <FileText size={24} />
              </div>
            </div>
            <div className="bg-gradient-to-br from-indigo-50 to-indigo-100/50 dark:from-slate-800 dark:to-slate-800/80 p-4 rounded-xl border border-indigo-100 dark:border-slate-700 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider">एकूण शेअर्स जमा</p>
                <p className="text-2xl font-black text-indigo-900 dark:text-white mt-1">₹{historyTotals.shares.toLocaleString()}</p>
              </div>
              <div className="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 p-2.5 rounded-lg">
                <Plus size={24} />
              </div>
            </div>
          </div>

          {/* History Details Table */}
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border dark:border-slate-700 overflow-hidden">
            <div className="overflow-x-auto overflow-y-auto max-h-[50vh] will-change-scroll mobile-scroll">
              <table className="w-full text-left border-collapse min-w-[700px]">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-700 shadow-sm">
                  <tr>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium">Member No</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium">Name</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium">Village</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium text-blue-600 dark:text-blue-400">Loan Account No</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium text-right">Shares Added</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium text-right">Principal Disbursed</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium">Date</th>
                    <th className="p-3 text-slate-600 dark:text-slate-300 font-medium">Loan Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-slate-700">
                  {disbursementsOnHistoryDate.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-500 dark:text-slate-400 font-medium">
                        {historyFilterType === 'date'
                          ? `निवडलेल्या तारखेला (${historyDate}) कोणतेही कर्ज वाटप सापडले नाही.`
                          : `${historyBounds.subtitleText} मध्ये कोणतेही कर्ज वाटप सापडले नाही.`}
                      </td>
                    </tr>
                  ) : disbursementsOnHistoryDate.map((item) => {
                    const m = item.memberId ? membersMap.get(item.memberId) : undefined;
                    if (!m) return null;

                    return (
                      <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                        <td className="p-3 font-semibold text-slate-600 dark:text-slate-300">#{m.memberNo}</td>
                        <td className="p-3 font-medium text-slate-800 dark:text-white">
                          <Link to={`/members/${m.id}`} className="text-blue-600 dark:text-blue-400 hover:underline">
                            {m.name}
                          </Link>
                          {item.isLegacy && <span className="text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-500 ml-2 px-1.5 py-0.5 rounded">Legacy</span>}
                        </td>
                        <td className="p-3 text-slate-500 dark:text-slate-400">{m.village}</td>
                        <td className="p-3 font-bold text-blue-600 dark:text-blue-400">{m.loanAccountNo || 'N/A'}</td>
                        <td className="p-3 text-right text-indigo-600 dark:text-indigo-400 font-bold">₹{(item.sharesAdded || 0).toLocaleString()}</td>
                        <td className="p-3 text-right text-emerald-600 dark:text-emerald-400 font-black">₹{item.amount.toLocaleString()}</td>
                        <td className="p-3 text-slate-500 dark:text-slate-400">{item.date}</td>
                        <td className="p-3 text-slate-600 dark:text-slate-300 font-medium">
                          <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-xs">
                            {item.loanType}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Member Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[200] p-2.5 sm:p-4 backdrop-blur-sm">
          {/* Scanning Overlay Visual Indicator */}
          {isScanning && (
            <div className="fixed inset-0 bg-black/70 z-[210] flex flex-col items-center justify-center backdrop-blur-md">
              <style>{`
                @keyframes scan-laser {
                  0%, 100% { top: 0%; }
                  50% { top: 100%; }
                }
              `}</style>
              <div className="relative w-80 h-96 border-4 border-dashed border-emerald-500 rounded-3xl overflow-hidden flex items-center justify-center bg-slate-900/60 shadow-2xl">
                {/* Laser line */}
                <div 
                  className="absolute w-full h-1 bg-emerald-500 shadow-[0_0_15px_#10b981,0_0_30px_#10b981]" 
                  style={{ animation: 'scan-laser 2s ease-in-out infinite', top: '0%' }}
                />
                
                {/* Corners */}
                <div className="absolute top-4 left-4 w-8 h-8 border-t-4 border-l-4 border-emerald-500 rounded-tl-lg" />
                <div className="absolute top-4 right-4 w-8 h-8 border-t-4 border-r-4 border-emerald-500 rounded-tr-lg" />
                <div className="absolute bottom-4 left-4 w-8 h-8 border-b-4 border-l-4 border-emerald-500 rounded-bl-lg" />
                <div className="absolute bottom-4 right-4 w-8 h-8 border-b-4 border-r-4 border-emerald-500 rounded-br-lg" />

                <div className="text-center z-10 px-6">
                  <ScanLine size={48} className="text-emerald-400 mx-auto animate-pulse" />
                  <p className="text-emerald-400 font-black text-sm uppercase tracking-wider mt-4">AI OCR Scanning...</p>
                  <p className="text-slate-300 text-[10px] mt-1 font-medium">Extracting Aadhar & 7/12 records</p>
                </div>
              </div>
            </div>
          )}
          <form
            onSubmit={handleAddSubmit}
            className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl border dark:border-slate-700 overflow-hidden"
          >
            {/* Sticky Header */}
            <div className="shrink-0 p-3.5 sm:p-4 border-b dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 flex justify-between items-center">
              <div>
                <h3 className="text-base sm:text-xl font-bold text-slate-800 dark:text-white">नवीन सभासद जोडा (Add New Member)</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">* असलेली माहिती भरणे आवश्यक आहे</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setAddFormError('');
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                <X size={22} />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
              <div className="p-3 sm:p-3.5 bg-indigo-50 dark:bg-indigo-900/20 rounded-xl border border-indigo-200 dark:border-indigo-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                <div>
                  <h4 className="font-bold text-xs sm:text-sm text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <ScanLine size={16} /> Auto-Fill with AI Scan
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">आधार / ओळखपत्राचा फोटो अपलोड करून नाव, आधार व जन्मतारीख भरा.</p>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                  <label className={`flex-1 sm:flex-initial justify-center bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 px-3 py-1.5 rounded-lg cursor-pointer hover:bg-indigo-50 dark:hover:bg-slate-600 transition flex items-center gap-1.5 text-xs sm:text-sm font-medium ${isScanning ? 'opacity-50 pointer-events-none' : ''}`}>
                    <Upload size={15} /> Upload<input type="file" accept="image/*" className="hidden" onChange={handleScanID} disabled={isScanning} />
                  </label>
                  <label className={`flex-1 sm:flex-initial justify-center bg-indigo-600 text-white px-3 py-1.5 rounded-lg cursor-pointer hover:bg-indigo-700 transition flex items-center gap-1.5 text-xs sm:text-sm font-medium ${isScanning ? 'opacity-70 pointer-events-none' : ''}`}>
                    {isScanning ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />} {isScanning ? 'Scanning...' : 'Camera'}
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleScanID} disabled={isScanning} />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs sm:text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300">Member Photo (सभासद फोटो)</label>
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 bg-slate-100 dark:bg-slate-700 rounded-full flex items-center justify-center overflow-hidden border dark:border-slate-600 shrink-0">
                      {newMember.photoUrl ? <img src={newMember.photoUrl} alt="Preview" className="w-full h-full object-cover" /> : <ImageIcon className="text-slate-400" size={22} />}
                    </div>
                    <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-blue-700 dark:text-white border border-blue-200 dark:border-slate-600 text-xs sm:text-sm font-semibold cursor-pointer transition">
                        <Upload size={14} /> फोटो निवडा
                        <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                      </label>
                      {newMember.photoUrl && (
                        <button
                          type="button"
                          onClick={() => setNewMember({ ...newMember, photoUrl: '' })}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/30 dark:text-red-300 transition"
                        >
                          फोटो काढा
                        </button>
                      )}
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 w-full">मोठे फोटो आपोआप कॉम्प्रेस होऊन सेव्ह होतात.</p>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Full Name * (मराठीत)</label>
                  <input required type="text" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.name || ''} onChange={e => setNewMember({ ...newMember, name: e.target.value })} placeholder="उदा. रामदास सोपान मडावी" />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Full Name in English (इंग्रजीत)</label>
                  <input type="text" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.nameEn || ''} onChange={e => setNewMember({ ...newMember, nameEn: e.target.value })} placeholder="उदा. Ramdas Sopan Madavi" />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Member No * (सभासद क्र.)</label>
                  <input required type="text" className={`w-full p-2 border rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm ${isDuplicateMemberNo ? 'border-red-500 focus:ring-red-500' : 'dark:border-slate-600'}`} value={newMember.memberNo || ''} onChange={e => setNewMember({ ...newMember, memberNo: e.target.value })} placeholder="उदा. 1426" />
                  {newMember.memberNo && isDuplicateMemberNo && (
                    <div className="flex items-center gap-1 text-red-500 text-xs mt-1 font-medium animate-pulse">
                      <AlertTriangle size={12} /> हा सभासद क्रमांक आधीच अस्तित्वात आहे!
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Membership Date (सभासद दिनांक)</label>
                  <input type="date" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm [color-scheme:light] dark:[color-scheme:dark]" value={newMember.membershipDate || ''} onChange={e => setNewMember({ ...newMember, membershipDate: e.target.value })} />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Gender * (लिंग)</label>
                  <select className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.gender || 'Male'} onChange={e => setNewMember({ ...newMember, gender: e.target.value as any })}>
                    <option value="Male">Male (पुरुष)</option>
                    <option value="Female">Female (स्त्री)</option>
                    <option value="Other">Other (इतर)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Designation (हुद्दा / व्यवसाय)</label>
                  <input type="text" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.designation ?? ''} onChange={e => setNewMember({ ...newMember, designation: e.target.value })} placeholder="शेतकरी" />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Village * (गाव मराठीत)</label>
                  <VillagePickerInput
                    value={newMember.village || ''}
                    onChange={val => setNewMember({ ...newMember, village: val })}
                    villages={uniqueVillages}
                    placeholder="गावाचे नाव निवडा किंवा लिहा"
                    inputClassName="w-full p-2 pr-8 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm"
                    showQuickChips={uniqueVillages.length > 0}
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Village in English (इंग्रजीत)</label>
                  <input type="text" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.villageEn || ''} onChange={e => setNewMember({ ...newMember, villageEn: e.target.value })} placeholder="उदा. Ilada" />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Mobile (१० अंकी मोबाईल)</label>
                  <input type="tel" inputMode="numeric" maxLength={10} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.mobile || ''} onChange={e => setNewMember({ ...newMember, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="उदा. 9876543210" />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Date of Birth (जन्मतारीख)</label>
                  <input type="date" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm [color-scheme:light] dark:[color-scheme:dark]" value={newMember.dob || ''} onChange={e => setNewMember({ ...newMember, dob: e.target.value })} />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Category (प्रवर्ग)</label>
                  <select className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.category || 'OPEN'} onChange={e => setNewMember({ ...newMember, category: e.target.value as any })}>
                    <option value="OPEN">OPEN</option>
                    <option value="OBC">OBC</option>
                    <option value="SC">SC</option>
                    <option value="ST">ST</option>
                    <option value="NT">NT</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Farmer Type (कृषक प्रकार)</label>
                  <select className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.farmerType || 'Small Farmer'} onChange={e => setNewMember({ ...newMember, farmerType: e.target.value as any })}>
                    <option value="Small Farmer">Small Farmer (लघु कृषक)</option>
                    <option value="Large Farmer">Large Farmer (मोठे कृषक)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Aadhar No (१२ अंकी आधार क्र.)</label>
                  <input type="text" inputMode="numeric" maxLength={12} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm font-mono" value={newMember.aadhar || ''} onChange={e => setNewMember({ ...newMember, aadhar: e.target.value.replace(/\D/g, '').slice(0, 12) })} placeholder="12 अंकी आधार क्रमांक" />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Farmer ID (शेतकरी आयडी)</label>
                  <input type="text" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.farmerId || ''} onChange={e => setNewMember({ ...newMember, farmerId: e.target.value })} placeholder="किमान १२ अंकी Farmer ID" />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Bank Acc No (बँक खाते क्र.)</label>
                  <input type="text" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.bankAccountNo || ''} onChange={e => setNewMember({ ...newMember, bankAccountNo: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">IFSC Code (बँक IFSC)</label>
                  <input type="text" maxLength={11} placeholder="e.g. SBIN0001234" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm font-mono uppercase" value={newMember.ifscCode || ''} onChange={e => setNewMember({ ...newMember, ifscCode: e.target.value.toUpperCase().replace(/\s+/g, '') })} />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Loan Acc No (कर्ज खाते क्र.)</label>
                  <input type="text" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.loanAccountNo || ''} onChange={e => setNewMember({ ...newMember, loanAccountNo: e.target.value })} />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Loan Type (कर्ज प्रकार)</label>
                  <select className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.loanType || 'Short Term'} onChange={e => setNewMember({ ...newMember, loanType: e.target.value as any })}>
                    <option value="Short Term">Short Term (अल्पमुदत पीक कर्ज)</option>
                    <option value="Medium Term">Medium Term (मध्यम मुदत कर्ज)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Land Area (एकर / Acres)</label>
                  <input type="number" step="0.01" min="0" inputMode="decimal" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.landArea || ''} onChange={e => setNewMember({ ...newMember, landArea: e.target.value })} placeholder="उदा. 2.50" />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Ledger Page No (खतावणी पान क्र.)</label>
                  <input type="text" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" value={newMember.ledgerPageNo || ''} onChange={e => setNewMember({ ...newMember, ledgerPageNo: e.target.value })} placeholder="ऐच्छिक" />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Successor (वारस)</label>
                  <div className="flex items-center h-10">
                    <input
                      type="checkbox"
                      id="newIsSuccessor"
                      className="w-5 h-5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-600 dark:bg-slate-700"
                      checked={newMember.isSuccessor || false}
                      onChange={e => setNewMember({ ...newMember, isSuccessor: e.target.checked })}
                    />
                    <label htmlFor="newIsSuccessor" className="ml-2 text-sm text-slate-700 dark:text-slate-300 font-medium cursor-pointer">वारस आहे (Successor)</label>
                  </div>
                </div>
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="shrink-0 p-3.5 sm:p-4 border-t dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 space-y-2.5">
              {addFormError && (
                <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-2">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>{addFormError}</span>
                </div>
              )}
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setAddFormError('');
                  }}
                  className="flex-1 py-2.5 border dark:border-slate-600 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-sm transition"
                >
                  रद्द करा (Cancel)
                </button>
                <button
                  type="submit"
                  disabled={isDuplicateMemberNo}
                  className={`flex-1 py-2.5 rounded-xl font-bold text-white text-sm transition shadow-sm ${isDuplicateMemberNo ? 'bg-slate-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}
                >
                  {isDuplicateMemberNo ? 'क्रमांक तपासा' : 'सभासद जतन करा (Save)'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {/* Bulk Disburse Review Modal */}
      {showBulkDisburseModal && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-[200] backdrop-blur-sm p-4 md:pl-64 animate-fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-xl w-full max-w-5xl shadow-2xl border border-slate-100 dark:border-slate-700 flex flex-col max-h-[90vh] overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b dark:border-slate-700 flex justify-between items-center bg-slate-50 dark:bg-slate-800/50 rounded-t-xl">
              <div>
                <h3 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                  <FileSpreadsheet className="text-emerald-600" size={24} />
                  Excel Disbursement Review / कर्ज वाटप तपासणी
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Verify the imported members and loan details. Cells are editable if needed.
                </p>
              </div>
              <button 
                onClick={() => { setShowBulkDisburseModal(false); setBulkDisburseList([]); }} 
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400"
              >
                <X size={20} />
              </button>
            </div>

            {/* Table / Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 bg-yellow-50/50 dark:bg-slate-700/30 p-3 rounded-lg border border-yellow-100 dark:border-slate-700">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    Disbursement Date / कर्ज वाटप दिनांक:
                  </span>
                  <input 
                    type="date" 
                    className="p-1.5 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-yellow-500 outline-none font-semibold"
                    value={bulkDate} 
                    onChange={(e) => setBulkDate(e.target.value)}
                  />
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  * This date will apply to all disbursement transactions. / हा दिनांक सर्व कर्ज वाटप व्यवहारांना लागू होईल.
                </div>
              </div>

              {bulkDisburseList.some(r => r.error) && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 rounded-lg text-sm border border-amber-200 dark:border-amber-900/40 flex items-center gap-2 font-medium">
                  <AlertTriangle size={18} className="shrink-0" />
                  <span>
                    Some members have active loans or are missing in system. Please resolve their warnings or remove them to submit.
                  </span>
                </div>
              )}

              <div className="border dark:border-slate-700 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[800px]">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-700/50 text-slate-600 dark:text-slate-300 border-b dark:border-slate-700 font-semibold text-sm">
                      <th className="p-3">Member No</th>
                      <th className="p-3">Name</th>
                      <th className="p-3">Land (एकर / Acres)</th>
                      <th className="p-3">Shares Added (₹)</th>
                      <th className="p-3">Loan Amount (₹)</th>
                      <th className="p-3">Loan Type</th>
                      <th className="p-3">Farmer Rule</th>
                      <th className="p-3 text-red-600">Active Loan (₹)</th>
                      <th className="p-3">Status / Errors</th>
                      <th className="p-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {bulkDisburseList.map(row => (
                      <tr 
                        key={row.id} 
                        className={`hover:bg-slate-50/50 dark:hover:bg-slate-700/20 text-slate-800 dark:text-slate-200 text-sm ${row.error ? 'bg-red-50/20 dark:bg-red-950/5' : ''}`}
                      >
                        <td className="p-2">
                          <input 
                            type="text" 
                            className="w-20 p-1 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-center font-bold"
                            value={row.memberNo} 
                            onChange={(e) => handleBulkRowChange(row.id, 'memberNo', e.target.value)}
                          />
                        </td>
                        <td className="p-2 font-medium">
                          {row.name || <span className="text-slate-400 italic">Unknown</span>}
                        </td>
                        <td className="p-2">
                          <input 
                            type="text" 
                            className="w-20 p-1 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-center"
                            value={row.landArea} 
                            onChange={(e) => handleBulkRowChange(row.id, 'landArea', e.target.value)}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            className="w-24 p-1 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-right"
                            value={row.shareAmount}
                            onChange={(e) => handleBulkRowChange(row.id, 'shareAmount', e.target.value === '' ? 0 : (Number(e.target.value) || 0))}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            className="w-28 p-1 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-right font-semibold"
                            value={row.loanAmount}
                            onChange={(e) => handleBulkRowChange(row.id, 'loanAmount', e.target.value === '' ? 0 : (Number(e.target.value) || 0))}
                          />
                        </td>
                        <td className="p-2">
                          <select 
                            className="p-1 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white"
                            value={row.loanType}
                            onChange={(e) => handleBulkRowChange(row.id, 'loanType', e.target.value)}
                          >
                            <option value="Short Term">Short Term</option>
                            <option value="Medium Term">Medium Term</option>
                          </select>
                        </td>
                        <td className="p-2">
                          <select 
                            className="p-1 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-xs text-amber-700 dark:text-amber-400 font-semibold"
                            value={row.farmerTypeRule || ''}
                            onChange={(e) => handleBulkRowChange(row.id, 'farmerTypeRule', e.target.value)}
                          >
                            <option value="">(Default / मूळ)</option>
                            <option value="Small Farmer">लघु कृषक</option>
                            <option value="Large Farmer">मोठे कृषक</option>
                          </select>
                        </td>
                        <td className="p-2 text-right font-semibold text-red-600">
                          {row.activeLoanAmt > 0 ? `₹${row.activeLoanAmt.toLocaleString()}` : '-'}
                        </td>
                        <td className="p-2">
                          {row.error ? (
                            <span className="text-red-500 font-medium text-xs bg-red-50 dark:bg-red-950/30 px-2 py-1 rounded border border-red-100 dark:border-red-900/40 inline-block">
                              {row.error}
                            </span>
                          ) : (
                            <span className="text-emerald-600 font-medium text-xs bg-emerald-50 dark:bg-emerald-950/30 px-2 py-1 rounded border border-emerald-100 dark:border-emerald-900/40 inline-block">
                              Ready to disburse
                            </span>
                          )}
                        </td>
                        <td className="p-2 text-center">
                          <button 
                            onClick={() => handleBulkRowDelete(row.id)} 
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition"
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t dark:border-slate-700 flex justify-between items-center bg-slate-50 dark:bg-slate-800/50 rounded-b-xl">
              <button 
                onClick={revalidateBulkDisbursements} 
                className="px-4 py-2 border dark:border-slate-600 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition font-semibold text-sm flex items-center gap-1.5"
              >
                <RotateCcw size={16} />
                Re-validate / पुन्हा तपासा
              </button>

              <div className="flex gap-3">
                <button 
                  onClick={() => { setShowBulkDisburseModal(false); setBulkDisburseList([]); }} 
                  className="px-4 py-2 border dark:border-slate-600 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition text-sm"
                >
                  Cancel / रद्द करा
                </button>
                <button 
                  onClick={handleBulkDisburseSubmit} 
                  disabled={bulkDisburseList.length === 0 || bulkDisburseList.some(r => r.error)} 
                  className={`px-5 py-2 rounded-lg text-white font-bold transition text-sm ${bulkDisburseList.length === 0 || bulkDisburseList.some(r => r.error) ? 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed text-slate-500' : 'bg-emerald-600 hover:bg-emerald-700 shadow'}`}
                >
                  Submit / सबमिट करा
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Loan Import Mode Selection Modal */}
      {showLoanImportModeModal && (
        <div className="fixed inset-0 bg-black/60 z-[210] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 border dark:border-slate-700 animate-fade-in-up">
            <h3 className="font-bold text-lg mb-2 text-slate-800 dark:text-white flex items-center gap-2">
              <Upload className="text-blue-600" size={20} /> कर्ज वाटप व्यवहार माध्यम निवडा (Select Disbursement Account)
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Excel मधून नवीन कर्ज वाटप करताना रक्कम रोख (Cash in Hand) मधून वजा करायची आहे की बँकेतून वजा करायची आहे हे निवडा.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-2">व्यवहार माध्यम (Disbursement Mode)</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="radio"
                      name="loanImportPaymentMode"
                      value="Cash"
                      checked={loanImportPaymentMode === 'Cash'}
                      onChange={() => setLoanImportPaymentMode('Cash')}
                      className="accent-blue-600"
                    />
                    रोख (Cash in Hand)
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="radio"
                      name="loanImportPaymentMode"
                      value="Bank"
                      checked={loanImportPaymentMode === 'Bank'}
                      onChange={() => setLoanImportPaymentMode('Bank')}
                      className="accent-blue-600"
                    />
                    बँक व्यवहार (Bank Account)
                  </label>
                </div>
              </div>

              {loanImportPaymentMode === 'Bank' && (
                <div className="animate-fade-in">
                  <label className="block text-xs font-bold text-slate-500 mb-1">बँक खाते निवडा (Select Bank)</label>
                  <select
                    value={loanImportSelectedBankId}
                    onChange={e => setLoanImportSelectedBankId(e.target.value)}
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
                  setShowLoanImportModeModal(false);
                }}
                className="px-4 py-2 border dark:border-slate-600 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 text-xs font-bold transition"
              >
                रद्द करा (Cancel)
              </button>
              <button
                type="button"
                onClick={() => {
                  if (importSource === 'manual') {
                    executeManualBulkDisburse(loanImportPaymentMode, loanImportSelectedBankId);
                  } else if (importSource === 'single') {
                    executeSingleDisburse(loanImportPaymentMode, loanImportSelectedBankId);
                  } else {
                    executeBulkDisburse(loanImportPaymentMode, loanImportSelectedBankId);
                  }
                }}
                disabled={loanImportPaymentMode === 'Bank' && !loanImportSelectedBankId}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-xs font-bold transition shadow-md"
              >
                वाटप पूर्ण करा (Confirm Disbursement)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-[80] backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-xl p-3 w-full max-w-sm m-4 shadow-2xl border border-red-100 dark:border-red-900">
            <div className="text-center mb-2"><div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-4 text-red-600"><AlertTriangle size={32} /></div><h3 className="text-xl font-bold text-slate-800 dark:text-white">Confirm Deletion</h3><p className="text-slate-500 dark:text-slate-400 mt-2 text-sm">Enter Security PIN to delete this member.</p></div>
            <div className="space-y-4"><input type="password" autoFocus className="w-full p-3 text-center text-2xl tracking-widest border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-red-500 outline-none" placeholder="PIN" maxLength={4} value={deletePin} onChange={e => setDeletePin(e.target.value)} />{deleteError && <p className="text-red-500 text-center text-sm font-medium">{deleteError}</p>}
              <div className="flex gap-3"><button onClick={() => setShowDeleteModal(false)} className="flex-1 py-2 border dark:border-slate-600 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700">Cancel</button><button onClick={confirmDelete} className="flex-1 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-bold">Delete</button></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Members;

