import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import StickyPageHeader from '../components/StickyPageHeader';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle,
  Edit,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  Landmark,
  LandmarkIcon,
  Plus,
  Printer,
  Save,
  Scale,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import SearchInput from '../components/SearchInput';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { AuditNote, SocietyBank, Transaction, TransactionType } from '../types';
import {
  buildBankPassbook,
  computeBankOverviewSummary,
  computeEnhancedTrialBalance,
  exportAuditNotesExcel,
  exportBankStatementExcel,
  exportTrialBalanceExcel,
  formatAuditDate,
  formatInrCurrency,
} from '../utils/bankAuditUtils';
import type { SalaryNumeralStyle } from '../utils/salaryStatementUtils';

const BankAudit: React.FC = () => {
  const {
    societyBanks,
    auditNotes,
    addSocietyBank,
    updateSocietyBank,
    deleteSocietyBank,
    addAuditNote,
    updateAuditNote,
    deleteAuditNote,
    transactions,
    addTransaction,
    members,
    staffSalaries,
    paddySocietyBills,
    settings,
  } = useApp();
  const { showConfirm, showToast } = useDialog();

  const numeralStyle: SalaryNumeralStyle =
    settings.appNumeralLanguage === 'en' ? 'en' : 'mr';
  const todayIso = format(new Date(), 'yyyy-MM-dd');

  // Tabs
  const [activeTab, setActiveTab] = useState<'banks' | 'trial' | 'audit'>('banks');

  // Banks Filter & Search
  const [bankTypeFilter, setBankTypeFilter] = useState<'All' | 'Savings' | 'Current' | 'KCC'>('All');
  const [bankSearch, setBankSearch] = useState('');

  // Modal States
  const [showBankModal, setShowBankModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);

  // Statement Modal State
  const [selectedBankIdForStatement, setSelectedBankIdForStatement] = useState<string | null>(null);
  const [stmtFromDate, setStmtFromDate] = useState('');
  const [stmtToDate, setStmtToDate] = useState('');
  const [stmtSearch, setStmtSearch] = useState('');
  const [stmtSortOrder, setStmtSortOrder] = useState<'asc' | 'desc'>('desc');

  // Print target state (A4 print without modal scroll clipping)
  const [printMode, setPrintMode] = useState<'statement' | 'trial' | 'audit' | null>(null);

  // Bank Form States
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [bankName, setBankName] = useState('');
  const [accNo, setAccNo] = useState('');
  const [accType, setAccType] = useState<'Current' | 'Savings' | 'KCC'>('Savings');
  const [initialBalance, setInitialBalance] = useState<number | ''>('');
  const [branchName, setBranchName] = useState('');
  const [ifscCode, setIfscCode] = useState('');

  // Audit Form States
  const [editingAuditNoteId, setEditingAuditNoteId] = useState<string | null>(null);
  const [auditDate, setAuditDate] = useState(todayIso);
  const [auditYear, setAuditYear] = useState('2025-26');
  const [auditGrade, setAuditGrade] = useState<'अ' | 'ब' | 'क' | 'सामान्य'>('सामान्य');
  const [auditSubject, setAuditSubject] = useState('');
  const [auditDesc, setAuditDesc] = useState('');
  const [auditStatus, setAuditStatus] = useState<'Pending' | 'Resolved'>('Pending');
  const [auditComplianceDate, setAuditComplianceDate] = useState('');
  const [auditComplianceRemarks, setAuditComplianceRemarks] = useState('');
  const [auditStatusFilter, setAuditStatusFilter] = useState<'All' | 'Pending' | 'Resolved'>('All');

  // Transfer Form States
  const [transferMode, setTransferMode] = useState<'cash_to_bank' | 'bank_to_cash' | 'bank_to_bank'>('cash_to_bank');
  const [transferBankId, setTransferBankId] = useState('');
  const [transferDestBankId, setTransferDestBankId] = useState('');
  const [transferDate, setTransferDate] = useState(todayIso);
  const [transferAmount, setTransferAmount] = useState<number | ''>('');
  const [transferDetails, setTransferDetails] = useState('');

  // Trial Balance Controls
  const [trialAsOfDate, setTrialAsOfDate] = useState(todayIso);
  const [includeInterestReceivable, setIncludeInterestReceivable] = useState(false);

  // Overview Summary
  const bankOverview = useMemo(
    () => computeBankOverviewSummary({ societyBanks, transactions }),
    [societyBanks, transactions]
  );

  // Filtered Bank Cards
  const filteredBanks = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    return societyBanks.filter((b) => {
      if (bankTypeFilter !== 'All' && b.accountType !== bankTypeFilter) return false;
      if (q) {
        const hay = `${b.bankName} ${b.accountNo} ${b.branchName || ''} ${b.accountType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [societyBanks, bankTypeFilter, bankSearch]);

  // Keep live selected bank synced from context
  const selectedBankForStatement = useMemo(
    () => societyBanks.find((b) => b.id === selectedBankIdForStatement) || null,
    [societyBanks, selectedBankIdForStatement]
  );

  const bankPassbook = useMemo(() => {
    if (!selectedBankForStatement) return null;
    return buildBankPassbook({
      bank: selectedBankForStatement,
      transactions,
      fromDate: stmtFromDate || undefined,
      toDate: stmtToDate || undefined,
      searchQuery: stmtSearch,
      sortOrder: stmtSortOrder,
    });
  }, [selectedBankForStatement, transactions, stmtFromDate, stmtToDate, stmtSearch, stmtSortOrder]);

  // Enhanced Trial Balance & Income-Expenditure
  const trialBalance = useMemo(
    () =>
      computeEnhancedTrialBalance({
        members,
        societyBanks,
        transactions,
        staffSalaries,
        paddySocietyBills,
        fyStart: settings.financialYearStart,
        fyEnd: settings.financialYearEnd,
        asOfDate: trialAsOfDate,
        includeBookedInterestInAssets: includeInterestReceivable,
      }),
    [
      members,
      societyBanks,
      transactions,
      staffSalaries,
      paddySocietyBills,
      settings.financialYearStart,
      settings.financialYearEnd,
      trialAsOfDate,
      includeInterestReceivable,
    ]
  );

  // Filtered Audit Notes
  const filteredAuditNotes = useMemo(() => {
    return auditNotes
      .filter((n) => (auditStatusFilter === 'All' ? true : n.status === auditStatusFilter))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [auditNotes, auditStatusFilter]);

  const triggerA4Print = (mode: 'statement' | 'trial' | 'audit') => {
    setPrintMode(mode);
    setTimeout(() => {
      window.print();
    }, 80);
  };

  // Bank Handlers
  const handleOpenAddBank = () => {
    setEditingBankId(null);
    setBankName('');
    setAccNo('');
    setAccType('Savings');
    setInitialBalance('');
    setBranchName('');
    setIfscCode('');
    setShowBankModal(true);
  };

  const handleOpenEditBank = (bank: SocietyBank) => {
    setEditingBankId(bank.id);
    setBankName(bank.bankName);
    setAccNo(bank.accountNo);
    setAccType(bank.accountType);
    setInitialBalance(bank.balance);
    setBranchName(bank.branchName || '');
    setIfscCode(bank.ifscCode || '');
    setShowBankModal(true);
  };

  const handleSaveBank = (e: React.FormEvent) => {
    e.preventDefault();
    const balanceValue = initialBalance === '' ? 0 : Number(initialBalance);
    const payload: SocietyBank = {
      id: editingBankId || Date.now().toString(),
      bankName: bankName.trim(),
      accountNo: accNo.trim(),
      accountType: accType,
      balance: balanceValue,
      branchName: branchName.trim() || undefined,
      ifscCode: ifscCode.trim().toUpperCase() || undefined,
    };

    if (editingBankId) {
      updateSocietyBank(payload);
      showToast('बँक खात्याचा तपशील अपडेट केला!', 'success');
    } else {
      addSocietyBank(payload);
      showToast('नवीन बँक खाते जोडले!', 'success');
    }
    setShowBankModal(false);
  };

  const handleDeleteBank = async (bank: SocietyBank) => {
    const confirmed = await showConfirm({
      title: 'Delete Bank Account?',
      titleMr: 'बँक खाते काढायचे?',
      message: `${bank.bankName} (Acc: ${bank.accountNo}) will be deleted permanently.`,
      messageMr: `${bank.bankName} (खाते क्र. ${bank.accountNo}) कायमचे काढले जाईल.`,
      icon: '🗑️',
      confirmText: 'Delete',
      confirmTextMr: 'काढा',
      confirmColor: 'red',
      requirePin: settings.securityPin || '1234',
      pinLabelMr: 'बँक खाते काढण्यासाठी Security PIN टाका',
    });
    if (!confirmed) return;
    deleteSocietyBank(bank.id);
    if (selectedBankIdForStatement === bank.id) {
      setSelectedBankIdForStatement(null);
    }
    showToast('बँक खाते काढले.', 'success');
  };

  // Transfer Handler (Cash <-> Bank & Bank <-> Bank with Date)
  const handleOpenTransfer = () => {
    setTransferMode('cash_to_bank');
    setTransferBankId(societyBanks[0]?.id || '');
    setTransferDestBankId(societyBanks[1]?.id || '');
    setTransferDate(todayIso);
    setTransferAmount('');
    setTransferDetails('');
    setShowTransferModal(true);
  };

  const handleBankTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(transferAmount || 0);
    if (!transferBankId || amt <= 0) {
      showToast('कृपया योग्य बँक व रक्कम टाका.', 'warning');
      return;
    }

    const baseTs = Date.now();
    const chosenDate = transferDate || todayIso;

    if (transferMode === 'bank_to_bank') {
      if (!transferDestBankId || transferDestBankId === transferBankId) {
        showToast('कृपया दोन वेगळी बँक खाती निवडा.', 'warning');
        return;
      }
      const srcBank = societyBanks.find((b) => b.id === transferBankId);
      const dstBank = societyBanks.find((b) => b.id === transferDestBankId);
      const customNote = transferDetails.trim();

      const debitTxn: Transaction = {
        id: `${baseTs}_bt_out`,
        date: chosenDate,
        memberId: null,
        accountType: 'BankTransfer',
        type: TransactionType.DEBIT,
        bankId: transferBankId,
        amount: amt,
        details: customNote || `ट्रान्सफर → ${dstBank?.bankName || ''} (${dstBank?.accountNo || ''})`,
        timestamp: baseTs,
        isInternalBankTransfer: true,
      };
      const creditTxn: Transaction = {
        id: `${baseTs}_bt_in`,
        date: chosenDate,
        memberId: null,
        accountType: 'BankTransfer',
        type: TransactionType.CREDIT,
        bankId: transferDestBankId,
        amount: amt,
        details: customNote || `ट्रान्सफर ← ${srcBank?.bankName || ''} (${srcBank?.accountNo || ''})`,
        timestamp: baseTs + 1,
        isInternalBankTransfer: true,
      };

      addTransaction(debitTxn);
      addTransaction(creditTxn);
      showToast('बँक ते बँक ट्रान्सफर यशस्वी!', 'success');
    } else {
      const txnType =
        transferMode === 'cash_to_bank' ? TransactionType.CREDIT : TransactionType.DEBIT;
      const txn: Transaction = {
        id: baseTs.toString(),
        date: chosenDate,
        memberId: null,
        accountType: 'BankTransfer',
        type: txnType,
        bankId: transferBankId,
        amount: amt,
        details:
          transferDetails.trim() ||
          (txnType === TransactionType.CREDIT
            ? 'रोख बँकेत भरणा (Cash to Bank)'
            : 'बँकेतून रोख काढली (Bank to Cash)'),
        timestamp: baseTs,
      };
      addTransaction(txn);
      showToast('रोख ⇄ बँक व्यवहार यशस्वीरित्या नोंदवला!', 'success');
    }

    setShowTransferModal(false);
    setTransferAmount('');
    setTransferDetails('');
  };

  // Audit Note Handlers
  const handleOpenAddAudit = () => {
    setEditingAuditNoteId(null);
    setAuditDate(todayIso);
    setAuditYear('2025-26');
    setAuditGrade('सामान्य');
    setAuditSubject('');
    setAuditDesc('');
    setAuditStatus('Pending');
    setAuditComplianceDate('');
    setAuditComplianceRemarks('');
    setShowAuditModal(true);
  };

  const handleOpenEditAudit = (note: AuditNote) => {
    setEditingAuditNoteId(note.id);
    setAuditDate(note.date || todayIso);
    setAuditYear(note.auditYear || '2025-26');
    setAuditGrade(note.auditGrade || 'सामान्य');
    setAuditSubject(note.subject);
    setAuditDesc(note.description);
    setAuditStatus(note.status);
    setAuditComplianceDate(note.complianceDate || '');
    setAuditComplianceRemarks(note.complianceRemarks || '');
    setShowAuditModal(true);
  };

  const handleSaveAuditNote = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: AuditNote = {
      id: editingAuditNoteId || Date.now().toString(),
      date: auditDate || todayIso,
      auditYear: auditYear.trim() || undefined,
      auditGrade,
      subject: auditSubject.trim(),
      description: auditDesc.trim(),
      status: auditStatus,
      complianceDate:
        auditStatus === 'Resolved' ? auditComplianceDate || todayIso : undefined,
      complianceRemarks: auditComplianceRemarks.trim() || undefined,
    };

    if (editingAuditNoteId) {
      updateAuditNote(payload);
      showToast('ऑडिट शेरा अपडेट केला!', 'success');
    } else {
      addAuditNote(payload);
      showToast('नवीन ऑडिट शेरा जतन केला!', 'success');
    }
    setShowAuditModal(false);
  };

  const handleDeleteAuditNote = async (note: AuditNote) => {
    const confirmed = await showConfirm({
      title: 'Delete Audit Note?',
      titleMr: 'ऑडिट शेरा काढायचा?',
      message: `Remove "${note.subject}"?`,
      messageMr: `"${note.subject}" हा ऑडिट शेरा कायमचा काढायचा का?`,
      icon: '🗑️',
      confirmText: 'Delete',
      confirmTextMr: 'काढा',
      confirmColor: 'red',
      requirePin: settings.securityPin || '1234',
      pinLabelMr: 'ऑडिट शेरा काढण्यासाठी Security PIN टाका',
    });
    if (!confirmed) return;
    deleteAuditNote(note.id);
    showToast('ऑडिट शेरा काढला.', 'success');
  };

  return (
    <>
      <div className="p-4 md:p-6 pb-24 print:hidden space-y-5">
        {/* Top Header */}
        <StickyPageHeader
          className="-mx-4 md:-mx-6 px-4 md:px-6 -mt-4 md:-mt-6 pt-3 md:pt-4 pb-2.5 flex flex-col md:flex-row justify-between items-start md:items-center gap-2.5"
          scrolledClassName="bg-slate-50/75 dark:bg-slate-900/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
        >
          <div>
            <h2 className="text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
              <Landmark className="text-blue-600" /> Bank & Audit Manager
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              संस्थेची बँक खाती, रोख-बँक ट्रान्सफर, ताळेबंद आणि लेखापरीक्षण व्यवस्थापन
            </p>
          </div>
          <div className="flex flex-wrap bg-slate-200 dark:bg-slate-700 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('banks')}
              className={`px-3.5 py-2 rounded-lg text-xs md:text-sm font-bold flex items-center gap-1.5 transition ${
                activeTab === 'banks'
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <LandmarkIcon size={15} /> Banks ({societyBanks.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('trial')}
              className={`px-3.5 py-2 rounded-lg text-xs md:text-sm font-bold flex items-center gap-1.5 transition ${
                activeTab === 'trial'
                  ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Scale size={15} /> Trial Balance
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`px-3.5 py-2 rounded-lg text-xs md:text-sm font-bold flex items-center gap-1.5 transition ${
                activeTab === 'audit'
                  ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ShieldCheck size={15} /> Audit Notes ({auditNotes.filter((n) => n.status === 'Pending').length})
            </button>
          </div>
        </StickyPageHeader>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-800 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <span>बँक सकारात्मक शिल्लक</span>
              <TrendingUp size={15} className="text-blue-600" />
            </div>
            <div className="text-lg md:text-xl font-black text-blue-600 dark:text-blue-400 mt-1">
              {formatInrCurrency(bankOverview.positiveBankTotal, 'en')}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              Savings ({bankOverview.savingsCount}) • Current ({bankOverview.currentCount})
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <span>KCC उचल / बँक देणे</span>
              <TrendingDown size={15} className="text-rose-600" />
            </div>
            <div className="text-lg md:text-xl font-black text-rose-600 dark:text-rose-400 mt-1">
              {formatInrCurrency(bankOverview.kccLiabilitiesTotal, 'en')}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              KCC खाती ({bankOverview.kccCount})
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <span>हातातील रोख (Cash in Hand)</span>
              <Wallet size={15} className="text-emerald-600" />
            </div>
            <div className={`text-lg md:text-xl font-black mt-1 ${bankOverview.cashInHand >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
              {formatInrCurrency(bankOverview.cashInHand, 'en')}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">रोख व्यवहार व ट्रान्सफरनुसार</div>
          </div>

          <div className="bg-white dark:bg-slate-800 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <span>निव्वळ तरल निधी (Net)</span>
              <Scale size={15} className="text-indigo-600" />
            </div>
            <div className={`text-lg md:text-xl font-black mt-1 ${bankOverview.netLiquidBalance >= 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-600'}`}>
              {formatInrCurrency(bankOverview.netLiquidBalance, 'en')}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">बँक + रोख - KCC देणे</div>
          </div>
        </div>

        {/* TAB 1: BANKS */}
        {activeTab === 'banks' && (
          <div className="animate-fade-in space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-800 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <SearchInput
                  value={bankSearch}
                  onChangeValue={setBankSearch}
                  placeholder="बँक नाव किंवा खाते क्र. शोधा..."
                  containerClassName="flex-1 min-w-[180px] max-w-xs"
                  inputClassName="w-full pl-8 pr-8 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none"
                  leftIconSize={14}
                />
                <div className="flex gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg text-xs">
                  {(['All', 'Savings', 'Current', 'KCC'] as const).map((tp) => (
                    <button
                      key={tp}
                      type="button"
                      onClick={() => setBankTypeFilter(tp)}
                      className={`px-2.5 py-1 rounded-md font-bold transition ${
                        bankTypeFilter === tp
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {tp}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleOpenTransfer}
                  className="bg-amber-100 hover:bg-amber-200 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 px-3.5 py-2 rounded-xl flex items-center gap-1.5 font-bold text-xs shadow-sm transition"
                >
                  <ArrowLeftRight size={15} /> Cash ⇄ Bank ⇄ Bank
                </button>
                <button
                  type="button"
                  onClick={handleOpenAddBank}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-xl flex items-center gap-1.5 font-bold text-xs shadow-sm transition"
                >
                  <Plus size={15} /> Add Bank
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredBanks.map((bank) => {
                const isNegative = Number(bank.balance || 0) < 0;
                const txnCount = transactions.filter((t) => t.bankId === bank.id).length;
                return (
                  <div
                    key={bank.id}
                    onClick={() => {
                      setSelectedBankIdForStatement(bank.id);
                      setStmtFromDate('');
                      setStmtToDate('');
                      setStmtSearch('');
                    }}
                    className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 relative overflow-hidden group transition-all hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 cursor-pointer flex flex-col justify-between"
                  >
                    <div className="absolute top-3 right-3 opacity-[0.06] pointer-events-none">
                      <LandmarkIcon size={76} />
                    </div>

                    <div>
                      <div className="flex justify-between items-start mb-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            bank.accountType === 'Current'
                              ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300'
                              : bank.accountType === 'KCC'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                          }`}
                        >
                          {bank.accountType} Account
                        </span>
                        <div className="flex gap-1.5 relative z-10">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditBank(bank);
                            }}
                            className="p-1.5 bg-slate-100 dark:bg-slate-700 text-blue-600 dark:text-blue-400 rounded-lg hover:bg-blue-50 transition"
                            title="बँक तपशील सुधारा"
                          >
                            <Edit size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteBank(bank);
                            }}
                            className="p-1.5 bg-red-50 dark:bg-red-900/20 text-red-500 rounded-lg hover:bg-red-100 transition"
                            title="बँक खाते काढा"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      <h4 className="text-lg font-black text-slate-800 dark:text-white leading-snug">
                        {bank.bankName}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                        खाते क्र.: {bank.accountNo}
                        {bank.branchName ? ` • ${bank.branchName}` : ''}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t dark:border-slate-700 space-y-2">
                      <div className="flex justify-between items-baseline gap-2">
                        <span className="text-[11px] font-bold uppercase text-slate-500">
                          {isNegative ? 'उचल / देणे:' : 'शिल्लक:'}
                        </span>
                        <span
                          className={`text-xl font-black tracking-tight ${
                            isNegative
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {formatInrCurrency(bank.balance, 'en')}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                        <span>{txnCount} व्यवहार नोंदी</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 group-hover:underline">
                          <Eye size={12} /> पासबुक / स्टेटमेंट पहा
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredBanks.length === 0 && (
                <div className="col-span-full py-12 text-center bg-slate-50 dark:bg-slate-800/50 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700">
                  <LandmarkIcon size={44} className="mx-auto text-slate-300 mb-2" />
                  <p className="text-sm text-slate-500">या निकषानुसार कोणतेही बँक खाते आढळले नाही.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: TRIAL BALANCE & INCOME-EXPENDITURE */}
        {activeTab === 'trial' && (
          <div className="animate-fade-in space-y-5">
            <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 space-y-4">
              {/* Controls */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b dark:border-slate-700">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-800 dark:text-white">
                    Trial Balance (कच्चा ताळेबंद) व उत्पन्न-खर्च गोषवारा
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    दिनांक {formatAuditDate(trialAsOfDate, numeralStyle)} अखेर स्थिती
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    दिनांक:
                    <input
                      type="date"
                      value={trialAsOfDate}
                      onChange={(e) => setTrialAsOfDate(e.target.value || todayIso)}
                      className="px-2.5 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white numerals-en"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeInterestReceivable}
                      onChange={(e) => setIncludeInterestReceivable(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    येणे व्याज धरून
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      exportTrialBalanceExcel({
                        societyName: settings.societyName || '',
                        trial: trialBalance,
                        asOfDate: trialAsOfDate,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                  >
                    <FileSpreadsheet size={15} /> Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerA4Print('trial')}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                  >
                    <Printer size={15} /> Print A4
                  </button>
                </div>
              </div>

              {/* Liabilities & Assets Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-300 p-3 rounded-t-xl font-black text-xs uppercase tracking-wider border-b-2 border-rose-500">
                    देणी / भांडवल (Liabilities)
                  </h4>
                  <div className="border dark:border-slate-700 border-t-0 rounded-b-xl overflow-hidden">
                    {trialBalance.liabilities.map((item, i) => (
                      <div
                        key={i}
                        className="flex justify-between items-center p-3.5 border-b last:border-0 dark:border-slate-700 text-sm hover:bg-slate-50 dark:hover:bg-slate-700/40"
                      >
                        <span className="text-slate-700 dark:text-slate-300 font-medium">{item.name}</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {formatInrCurrency(item.amount, 'en')}
                        </span>
                      </div>
                    ))}
                    <div className="bg-slate-100 dark:bg-slate-700 p-3.5 flex justify-between font-black text-slate-800 dark:text-white text-sm">
                      <span>एकूण देणी (Total Liabilities)</span>
                      <span>{formatInrCurrency(trialBalance.totalLiab, 'en')}</span>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 p-3 rounded-t-xl font-black text-xs uppercase tracking-wider border-b-2 border-emerald-500">
                    येणी / मालमत्ता (Assets)
                  </h4>
                  <div className="border dark:border-slate-700 border-t-0 rounded-b-xl overflow-hidden">
                    {trialBalance.assets.map((item, i) => (
                      <div
                        key={i}
                        className="flex justify-between items-center p-3.5 border-b last:border-0 dark:border-slate-700 text-sm hover:bg-slate-50 dark:hover:bg-slate-700/40"
                      >
                        <span className="text-slate-700 dark:text-slate-300 font-medium">{item.name}</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {formatInrCurrency(item.amount, 'en')}
                        </span>
                      </div>
                    ))}
                    <div className="bg-slate-100 dark:bg-slate-700 p-3.5 flex justify-between font-black text-slate-800 dark:text-white text-sm">
                      <span>एकूण येणी (Total Assets)</span>
                      <span>{formatInrCurrency(trialBalance.totalAssets, 'en')}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Balance Status Banner */}
              <div
                className={`p-4 rounded-xl border-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                  trialBalance.isBalanced
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/15'
                    : 'border-amber-500 bg-amber-50 dark:bg-amber-900/15'
                }`}
              >
                <div className="flex items-center gap-3">
                  {trialBalance.isBalanced ? (
                    <CheckCircle size={32} className="text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle size={32} className="text-amber-600 shrink-0" />
                  )}
                  <div>
                    <h5 className="font-bold text-sm md:text-base text-slate-800 dark:text-white">
                      {trialBalance.isBalanced
                        ? 'Accounts Balanced (ताळेबंद जुळलेला आहे)'
                        : `ताळेबंद फरक: ${formatInrCurrency(trialBalance.difference, 'en')}`}
                    </h5>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {trialBalance.isBalanced
                        ? 'देणी आणि येणी यांची जुळवणी बरोबर आहे.'
                        : 'हा फरक नफा-तोटा शिल्लक, जुनी आरंभीची बँक शिल्लक किंवा स्टॉक मुल्यांकनामुळे असू शकतो.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Period Income & Expenditure Summary */}
              <div className="pt-2 border-t dark:border-slate-700">
                <h4 className="font-bold text-sm text-slate-800 dark:text-white mb-3">
                  आर्थिक वर्ष उत्पन्न व खर्च गोषवारा ({formatAuditDate(settings.financialYearStart, numeralStyle)} ते {formatAuditDate(trialAsOfDate, numeralStyle)})
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-900/15 border border-emerald-200 dark:border-emerald-800 space-y-1.5 text-xs">
                    <div className="font-black text-emerald-800 dark:text-emerald-300 uppercase">उत्पन्न (Income)</div>
                    {trialBalance.incomeItems.map((it, idx) => (
                      <div key={idx} className="flex justify-between gap-2">
                        <span>{it.name}</span>
                        <b className="font-mono">{formatInrCurrency(it.amount, 'en')}</b>
                      </div>
                    ))}
                    <div className="pt-1.5 border-t border-emerald-200 dark:border-emerald-800 flex justify-between font-black">
                      <span>एकूण उत्पन्न</span>
                      <span>{formatInrCurrency(trialBalance.totalIncome, 'en')}</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-rose-50/70 dark:bg-rose-900/15 border border-rose-200 dark:border-rose-800 space-y-1.5 text-xs">
                    <div className="font-black text-rose-800 dark:text-rose-300 uppercase">खर्च (Expenditure)</div>
                    {trialBalance.expenditureItems.map((it, idx) => (
                      <div key={idx} className="flex justify-between gap-2">
                        <span>{it.name}</span>
                        <b className="font-mono">{formatInrCurrency(it.amount, 'en')}</b>
                      </div>
                    ))}
                    <div className="pt-1.5 border-t border-rose-200 dark:border-rose-800 flex justify-between font-black">
                      <span>एकूण खर्च</span>
                      <span>{formatInrCurrency(trialBalance.totalExpenditure, 'en')}</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 flex flex-col justify-center">
                    <div className="text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                      निव्वळ उत्पन्न शिल्लक (Surplus / Deficit)
                    </div>
                    <div
                      className={`text-2xl font-black mt-1 ${
                        trialBalance.netSurplusOrDeficit >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatInrCurrency(trialBalance.netSurplusOrDeficit, 'en')}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">उत्पन्न वजा खर्च व पगार</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: AUDIT NOTES */}
        {activeTab === 'audit' && (
          <div className="animate-fade-in space-y-4">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white dark:bg-slate-800 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-base text-slate-800 dark:text-white mr-2">
                  Audit Checklist & Compliance Notes
                </h3>
                <div className="flex gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg text-xs">
                  {(['All', 'Pending', 'Resolved'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setAuditStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-md font-bold transition ${
                        auditStatusFilter === st
                          ? 'bg-amber-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {st === 'All' ? 'सर्व' : st === 'Pending' ? 'प्रलंबित' : 'पूर्ण'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportAuditNotesExcel({
                      societyName: settings.societyName || '',
                      auditNotes: filteredAuditNotes,
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
                >
                  <FileSpreadsheet size={15} /> Excel
                </button>
                <button
                  type="button"
                  onClick={() => triggerA4Print('audit')}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-blue-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
                >
                  <Printer size={15} /> Print
                </button>
                <button
                  type="button"
                  onClick={handleOpenAddAudit}
                  className="bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 rounded-xl flex items-center gap-1.5 font-bold text-xs shadow-sm"
                >
                  <Plus size={15} /> नवीन शेरा
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {filteredAuditNotes.map((note) => (
                <div
                  key={note.id}
                  className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row justify-between items-start gap-4"
                >
                  <div className="flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          note.status === 'Resolved'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}
                      >
                        {note.status === 'Resolved' ? 'पूर्ण (Resolved)' : 'प्रलंबित (Pending)'}
                      </span>
                      {note.auditYear && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          वर्ष: {note.auditYear}
                        </span>
                      )}
                      {note.auditGrade && (
                        <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-900/30 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                          वर्ग: {note.auditGrade}
                        </span>
                      )}
                      <span className="text-xs text-slate-400">
                        {formatAuditDate(note.date, numeralStyle)}
                      </span>
                    </div>
                    <h4 className="font-bold text-slate-800 dark:text-white text-sm md:text-base">
                      {note.subject}
                    </h4>
                    <p className="text-xs md:text-sm text-slate-600 dark:text-slate-300">
                      {note.description}
                    </p>
                    {(note.complianceRemarks || note.complianceDate) && (
                      <div className="mt-2 p-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-xs text-emerald-800 dark:text-emerald-300">
                        <b>अनुपालन टिप्पणी:</b> {note.complianceRemarks || '-'}{' '}
                        {note.complianceDate && `(${formatAuditDate(note.complianceDate, numeralStyle)})`}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {note.status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() =>
                          updateAuditNote({
                            ...note,
                            status: 'Resolved',
                            complianceDate: todayIso,
                          })
                        }
                        className="px-2.5 py-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-300 rounded-lg text-xs font-bold flex items-center gap-1 transition"
                        title="पूर्ण (Resolved) करा"
                      >
                        <CheckCircle size={14} /> पूर्ण
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenEditAudit(note)}
                      className="p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition"
                      title="संपादित करा"
                    >
                      <Edit size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAuditNote(note)}
                      className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition"
                      title="काढा"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
              {filteredAuditNotes.length === 0 && (
                <div className="text-center py-12 bg-white dark:bg-slate-800 rounded-2xl border dark:border-slate-700 text-slate-400 text-sm italic">
                  कोणताही ऑडिट शेरा आढळला नाही.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Bank Modal */}
      {showBankModal && (
        <div className="fixed inset-0 bg-black/60 z-[80] flex items-center justify-center p-4 backdrop-blur-sm print:hidden">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 animate-fade-in-up border dark:border-slate-700">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-slate-800 dark:text-white">
                {editingBankId ? 'बँक खाते संपादित करा' : 'नवीन बँक खाते जोडा'}
              </h3>
              <button type="button" onClick={() => setShowBankModal(false)}>
                <X size={22} />
              </button>
            </div>
            <form onSubmit={handleSaveBank} className="space-y-3">
              <div>
                <label className="text-xs font-bold block mb-1">बँकेचे नाव *</label>
                <input
                  required
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                  placeholder="उदा. GDCC Bank, SBI"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold block mb-1">खाते क्रमांक *</label>
                  <input
                    required
                    value={accNo}
                    onChange={(e) => setAccNo(e.target.value)}
                    className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600 numerals-en"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">खाते प्रकार</label>
                  <select
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as any)}
                    className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                  >
                    <option value="Savings">Savings (बचत)</option>
                    <option value="Current">Current (चालू)</option>
                    <option value="KCC">KCC (कर्ज / पत मर्यादा)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold block mb-1">शाखा (ऐच्छिक)</label>
                  <input
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                    placeholder="उदा. केशोरी"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">IFSC कोड (ऐच्छिक)</label>
                  <input
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value)}
                    className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600 font-mono uppercase numerals-en"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">शिल्लक रक्कम (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={initialBalance}
                  onChange={(e) =>
                    setInitialBalance(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600 font-bold"
                  placeholder="KCC उचल असल्यास वजा (-) रक्कम टाका"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 transition"
              >
                <Save size={18} /> {editingBankId ? 'बदल जतन करा' : 'खाते जतन करा'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Cash <-> Bank <-> Bank Transfer Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 bg-black/60 z-[80] flex items-center justify-center p-4 backdrop-blur-sm print:hidden">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 animate-fade-in-up border dark:border-slate-700">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <ArrowLeftRight size={20} className="text-amber-600" /> रोख व बँक ट्रान्सफर
              </h3>
              <button type="button" onClick={() => setShowTransferModal(false)}>
                <X size={22} />
              </button>
            </div>

            <div className="p-2.5 mb-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs flex justify-between">
              <span className="text-emerald-800 dark:text-emerald-300 font-semibold">
                सध्याची हातातील रोख शिल्लक:
              </span>
              <b className="text-emerald-700 dark:text-emerald-200">
                {formatInrCurrency(bankOverview.cashInHand, 'en')}
              </b>
            </div>

            <form onSubmit={handleBankTransfer} className="space-y-3">
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setTransferMode('cash_to_bank')}
                  className={`py-2 rounded-lg transition ${
                    transferMode === 'cash_to_bank'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  रोख → बँक
                </button>
                <button
                  type="button"
                  onClick={() => setTransferMode('bank_to_cash')}
                  className={`py-2 rounded-lg transition ${
                    transferMode === 'bank_to_cash'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  बँक → रोख
                </button>
                <button
                  type="button"
                  onClick={() => setTransferMode('bank_to_bank')}
                  className={`py-2 rounded-lg transition ${
                    transferMode === 'bank_to_bank'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  बँक → बँक
                </button>
              </div>

              <div>
                <label className="text-xs font-bold block mb-1">
                  {transferMode === 'bank_to_bank' ? 'कोणत्या बँकेतून (Source Bank) *' : 'बँक खाते निवडा *'}
                </label>
                <select
                  required
                  value={transferBankId}
                  onChange={(e) => setTransferBankId(e.target.value)}
                  className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                >
                  <option value="">-- निवडा --</option>
                  {societyBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bankName} ({b.accountNo}) • {formatInrCurrency(b.balance, 'en')}
                    </option>
                  ))}
                </select>
              </div>

              {transferMode === 'bank_to_bank' && (
                <div>
                  <label className="text-xs font-bold block mb-1">कोणत्या बँकेत (Destination Bank) *</label>
                  <select
                    required
                    value={transferDestBankId}
                    onChange={(e) => setTransferDestBankId(e.target.value)}
                    className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                  >
                    <option value="">-- निवडा --</option>
                    {societyBanks
                      .filter((b) => b.id !== transferBankId)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bankName} ({b.accountNo}) • {formatInrCurrency(b.balance, 'en')}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold block mb-1">दिनांक *</label>
                  <input
                    type="date"
                    required
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600 numerals-en"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">रक्कम (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={transferAmount}
                    onChange={(e) =>
                      setTransferAmount(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600 font-bold"
                    placeholder="रक्कम"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold block mb-1">तपशील / चेक नं. / UTR</label>
                <input
                  value={transferDetails}
                  onChange={(e) => setTransferDetails(e.target.value)}
                  className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                  placeholder="उदा. चेक क्र., पावती क्र., इ."
                />
              </div>

              <button
                type="submit"
                className="w-full bg-amber-600 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-amber-700 transition shadow-md"
              >
                <History size={18} /> शिल्लक अपडेट करा
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Audit Note Modal */}
      {showAuditModal && (
        <div className="fixed inset-0 bg-black/60 z-[80] flex items-center justify-center p-4 backdrop-blur-sm print:hidden">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 animate-fade-in-up border dark:border-slate-700">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-slate-800 dark:text-white">
                {editingAuditNoteId ? 'ऑडिट शेरा संपादित करा' : 'नवीन ऑडिट शेरा जोडा'}
              </h3>
              <button type="button" onClick={() => setShowAuditModal(false)}>
                <X size={22} />
              </button>
            </div>
            <form onSubmit={handleSaveAuditNote} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs font-bold block mb-1">दिनांक</label>
                  <input
                    type="date"
                    value={auditDate}
                    onChange={(e) => setAuditDate(e.target.value)}
                    className="w-full p-2 text-xs border rounded-lg dark:bg-slate-700 dark:border-slate-600 numerals-en"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">ऑडिट वर्ष</label>
                  <input
                    value={auditYear}
                    onChange={(e) => setAuditYear(e.target.value)}
                    placeholder="2025-26"
                    className="w-full p-2 text-xs border rounded-lg dark:bg-slate-700 dark:border-slate-600 numerals-en"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">वर्ग</label>
                  <select
                    value={auditGrade}
                    onChange={(e) => setAuditGrade(e.target.value as any)}
                    className="w-full p-2 text-xs border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                  >
                    <option value="सामान्य">सामान्य</option>
                    <option value="अ">अ</option>
                    <option value="ब">ब</option>
                    <option value="क">क</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">विषय (Subject) *</label>
                <input
                  required
                  value={auditSubject}
                  onChange={(e) => setAuditSubject(e.target.value)}
                  className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">तपशील (Description) *</label>
                <textarea
                  required
                  rows={3}
                  value={auditDesc}
                  onChange={(e) => setAuditDesc(e.target.value)}
                  className="w-full p-2.5 text-sm border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-bold block mb-1">स्थिती</label>
                  <select
                    value={auditStatus}
                    onChange={(e) => setAuditStatus(e.target.value as any)}
                    className="w-full p-2 text-xs border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                  >
                    <option value="Pending">प्रलंबित (Pending)</option>
                    <option value="Resolved">पूर्ण (Resolved)</option>
                  </select>
                </div>
                {auditStatus === 'Resolved' && (
                  <div>
                    <label className="text-xs font-bold block mb-1">पूर्तता दिनांक</label>
                    <input
                      type="date"
                      value={auditComplianceDate}
                      onChange={(e) => setAuditComplianceDate(e.target.value)}
                      className="w-full p-2 text-xs border rounded-lg dark:bg-slate-700 dark:border-slate-600 numerals-en"
                    />
                  </div>
                )}
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">अनुपालन टिप्पणी (ऐच्छिक)</label>
                <input
                  value={auditComplianceRemarks}
                  onChange={(e) => setAuditComplianceRemarks(e.target.value)}
                  className="w-full p-2 text-xs border rounded-lg dark:bg-slate-700 dark:border-slate-600"
                  placeholder="दुरुस्ती / पूर्तता तपशील"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 transition"
              >
                <Save size={18} /> {editingAuditNoteId ? 'बदल जतन करा' : 'शेरा जतन करा'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Enhanced Bank Statement Modal (with Date Filter, Running Balance, Excel & Full Print) */}
      {selectedBankForStatement && bankPassbook && (
        <div
          className="fixed inset-0 bg-black/60 z-[80] flex items-center justify-center p-3 md:p-5 backdrop-blur-sm print:hidden"
          onClick={() => setSelectedBankIdForStatement(null)}
        >
          <div
            className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col border dark:border-slate-700 animate-fade-in-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b dark:border-slate-700 bg-slate-50 dark:bg-slate-900 rounded-t-2xl flex justify-between items-center">
              <div>
                <h3 className="text-lg font-black text-slate-800 dark:text-white flex items-center gap-2">
                  <Landmark size={20} className="text-blue-600" /> {selectedBankForStatement.bankName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  खाते क्र.: {selectedBankForStatement.accountNo} ({selectedBankForStatement.accountType})
                  {selectedBankForStatement.branchName ? ` • ${selectedBankForStatement.branchName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBankIdForStatement(null)}
                className="p-2 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition"
              >
                <X size={20} />
              </button>
            </div>

            {/* Statement Filters & Totals */}
            <div className="p-3 bg-blue-50/70 dark:bg-blue-900/15 border-b dark:border-slate-700 space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-white dark:bg-slate-800 p-2 rounded-lg border dark:border-slate-700">
                  <div className="text-[10px] text-slate-500">आरंभीची शिल्लक</div>
                  <b className="text-slate-800 dark:text-white">{formatInrCurrency(bankPassbook.periodOpeningBalance, 'en')}</b>
                </div>
                <div className="bg-white dark:bg-slate-800 p-2 rounded-lg border dark:border-slate-700">
                  <div className="text-[10px] text-slate-500">एकूण जमा (Credit)</div>
                  <b className="text-emerald-600">{formatInrCurrency(bankPassbook.totalCredit, 'en')}</b>
                </div>
                <div className="bg-white dark:bg-slate-800 p-2 rounded-lg border dark:border-slate-700">
                  <div className="text-[10px] text-slate-500">एकूण नावे (Debit)</div>
                  <b className="text-rose-600">{formatInrCurrency(bankPassbook.totalDebit, 'en')}</b>
                </div>
                <div className="bg-white dark:bg-slate-800 p-2 rounded-lg border dark:border-slate-700">
                  <div className="text-[10px] text-slate-500">सध्याची शिल्लक</div>
                  <b className={selectedBankForStatement.balance < 0 ? 'text-rose-600' : 'text-blue-600'}>
                    {formatInrCurrency(selectedBankForStatement.balance, 'en')}
                  </b>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={stmtFromDate}
                  onChange={(e) => setStmtFromDate(e.target.value)}
                  className="px-2 py-1.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 numerals-en"
                  title="या तारखेपासून"
                />
                <span className="text-slate-400">ते</span>
                <input
                  type="date"
                  value={stmtToDate}
                  onChange={(e) => setStmtToDate(e.target.value)}
                  className="px-2 py-1.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 numerals-en"
                  title="या तारखेपर्यंत"
                />
                <SearchInput
                  value={stmtSearch}
                  onChangeValue={setStmtSearch}
                  placeholder="तपशील शोधा..."
                  containerClassName="flex-1 min-w-[140px]"
                  inputClassName="w-full pl-8 pr-8 py-1.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white outline-none"
                  leftIconSize={13}
                  leftIconClassName="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <button
                  type="button"
                  onClick={() => setStmtSortOrder((p) => (p === 'desc' ? 'asc' : 'desc'))}
                  className="px-2.5 py-1.5 rounded-lg border dark:border-slate-600 bg-white dark:bg-slate-800 font-semibold"
                >
                  {stmtSortOrder === 'desc' ? 'नवीन प्रथम ↓' : 'जुन्यापासून ↑'}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-left text-xs md:text-sm">
                <thead className="bg-slate-100 dark:bg-slate-700 sticky top-0 shadow-sm">
                  <tr>
                    <th className="p-3 font-bold text-slate-600 dark:text-slate-200">दिनांक</th>
                    <th className="p-3 font-bold text-slate-600 dark:text-slate-200">तपशील</th>
                    <th className="p-3 font-bold text-slate-600 dark:text-slate-200 text-right">नावे (Debit)</th>
                    <th className="p-3 font-bold text-slate-600 dark:text-slate-200 text-right">जमा (Credit)</th>
                    <th className="p-3 font-bold text-slate-600 dark:text-slate-200 text-right">शिल्लक (Balance)</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-slate-700">
                  {bankPassbook.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400 italic">
                        या कालावधीत कोणतेही बँक व्यवहार नाहीत.
                      </td>
                    </tr>
                  ) : (
                    bankPassbook.rows.map((row) => (
                      <tr key={row.txn.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition">
                        <td className="p-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                          {formatAuditDate(row.txn.date, numeralStyle)}
                        </td>
                        <td className="p-3 text-slate-700 dark:text-slate-200 max-w-xs">
                          {row.txn.details}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                          {row.debitAmount > 0 ? formatInrCurrency(row.debitAmount, 'en') : '-'}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {row.creditAmount > 0 ? formatInrCurrency(row.creditAmount, 'en') : '-'}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-slate-800 dark:text-white whitespace-nowrap">
                          {formatInrCurrency(row.runningBalance, 'en')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-3.5 border-t dark:border-slate-700 bg-slate-50 dark:bg-slate-900 rounded-b-2xl flex flex-wrap justify-between items-center gap-2">
              <span className="text-xs text-slate-500">एकूण नोंदी: {bankPassbook.rows.length}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportBankStatementExcel({
                      societyName: settings.societyName || '',
                      bank: selectedBankForStatement,
                      passbook: bankPassbook,
                      fromDate: stmtFromDate || undefined,
                      toDate: stmtToDate || undefined,
                    })
                  }
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg flex items-center gap-1.5 text-xs font-bold transition"
                >
                  <FileSpreadsheet size={15} /> Excel Export
                </button>
                <button
                  type="button"
                  onClick={() => triggerA4Print('statement')}
                  className="bg-slate-800 hover:bg-slate-900 dark:bg-blue-600 text-white px-3.5 py-2 rounded-lg flex items-center gap-1.5 text-xs font-bold transition"
                >
                  <Printer size={15} /> Print Full A4
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DEDICATED FULL-CONTENT A4 PRINT VIEW (NEVER CLIPS SCROLLED TABLES) */}
      <div className="hidden print:block p-6 text-black bg-white">
        {printMode === 'statement' && selectedBankForStatement && bankPassbook && (
          <div className="space-y-4">
            <div className="text-center border-b border-black pb-2">
              <h2 className="text-lg font-bold">
                {settings.societyName || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्या. ईळदा'}
              </h2>
              <p className="text-sm font-semibold">
                बँक पासबुक स्टेटमेंट — {selectedBankForStatement.bankName} ({selectedBankForStatement.accountType} • खाते क्र.: {selectedBankForStatement.accountNo})
              </p>
              <p className="text-xs">
                आरंभीची शिल्लक: {formatInrCurrency(bankPassbook.periodOpeningBalance, numeralStyle)} | अखेरची शिल्लक: {formatInrCurrency(bankPassbook.periodClosingBalance, numeralStyle)}
              </p>
            </div>
            <table className="w-full border-collapse border border-black text-xs">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-black p-1.5">अ.क्र.</th>
                  <th className="border border-black p-1.5">दिनांक</th>
                  <th className="border border-black p-1.5 text-left">तपशील</th>
                  <th className="border border-black p-1.5 text-right">नावे (Debit)</th>
                  <th className="border border-black p-1.5 text-right">जमा (Credit)</th>
                  <th className="border border-black p-1.5 text-right">शिल्लक</th>
                </tr>
              </thead>
              <tbody>
                {[...bankPassbook.rows]
                  .sort((a, b) => (a.txn.date || '').localeCompare(b.txn.date || '') || Number(a.txn.timestamp || 0) - Number(b.txn.timestamp || 0))
                  .map((r, i) => (
                    <tr key={r.txn.id}>
                      <td className="border border-black p-1.5 text-center">{i + 1}</td>
                      <td className="border border-black p-1.5 text-center">{formatAuditDate(r.txn.date, numeralStyle)}</td>
                      <td className="border border-black p-1.5">{r.txn.details}</td>
                      <td className="border border-black p-1.5 text-right">{r.debitAmount > 0 ? formatInrCurrency(r.debitAmount, numeralStyle) : '-'}</td>
                      <td className="border border-black p-1.5 text-right">{r.creditAmount > 0 ? formatInrCurrency(r.creditAmount, numeralStyle) : '-'}</td>
                      <td className="border border-black p-1.5 text-right font-bold">{formatInrCurrency(r.runningBalance, numeralStyle)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {(printMode === 'trial' || (!printMode && activeTab === 'trial')) && (
          <div className="space-y-4">
            <div className="text-center border-b border-black pb-2">
              <h2 className="text-lg font-bold">
                {settings.societyName || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्या. ईळदा'}
              </h2>
              <p className="text-sm font-semibold">
                कच्चा ताळेबंद (Trial Balance) व उत्पन्न-खर्च गोषवारा — दिनांक {formatAuditDate(trialAsOfDate, numeralStyle)} अखेर
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <table className="w-full border-collapse border border-black text-xs">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border border-black p-1.5 text-left">देणी / भांडवल (Liabilities)</th>
                    <th className="border border-black p-1.5 text-right">रक्कम (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {trialBalance.liabilities.map((x, idx) => (
                    <tr key={idx}>
                      <td className="border border-black p-1.5">{x.name}</td>
                      <td className="border border-black p-1.5 text-right">{formatInrCurrency(x.amount, numeralStyle)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold bg-gray-100">
                    <td className="border border-black p-1.5">एकूण देणी</td>
                    <td className="border border-black p-1.5 text-right">{formatInrCurrency(trialBalance.totalLiab, numeralStyle)}</td>
                  </tr>
                </tbody>
              </table>
              <table className="w-full border-collapse border border-black text-xs">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border border-black p-1.5 text-left">येणी / मालमत्ता (Assets)</th>
                    <th className="border border-black p-1.5 text-right">रक्कम (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {trialBalance.assets.map((x, idx) => (
                    <tr key={idx}>
                      <td className="border border-black p-1.5">{x.name}</td>
                      <td className="border border-black p-1.5 text-right">{formatInrCurrency(x.amount, numeralStyle)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold bg-gray-100">
                    <td className="border border-black p-1.5">एकूण येणी</td>
                    <td className="border border-black p-1.5 text-right">{formatInrCurrency(trialBalance.totalAssets, numeralStyle)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs font-bold">
              उत्पन्न: {formatInrCurrency(trialBalance.totalIncome, numeralStyle)} | खर्च व पगार: {formatInrCurrency(trialBalance.totalExpenditure, numeralStyle)} | निव्वळ शिल्लक: {formatInrCurrency(trialBalance.netSurplusOrDeficit, numeralStyle)}
            </p>
          </div>
        )}

        {printMode === 'audit' && (
          <div className="space-y-4">
            <div className="text-center border-b border-black pb-2">
              <h2 className="text-lg font-bold">
                {settings.societyName || 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्या. ईळदा'}
              </h2>
              <p className="text-sm font-semibold">लेखापरीक्षण शेरे व अनुपालन रजिस्टर</p>
            </div>
            <table className="w-full border-collapse border border-black text-xs">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-black p-1.5">अ.क्र.</th>
                  <th className="border border-black p-1.5">दिनांक</th>
                  <th className="border border-black p-1.5">वर्ष / वर्ग</th>
                  <th className="border border-black p-1.5 text-left">विषय व तपशील</th>
                  <th className="border border-black p-1.5">स्थिती</th>
                  <th className="border border-black p-1.5 text-left">अंमलबजावणी टिप्पणी</th>
                </tr>
              </thead>
              <tbody>
                {filteredAuditNotes.map((n, i) => (
                  <tr key={n.id}>
                    <td className="border border-black p-1.5 text-center">{i + 1}</td>
                    <td className="border border-black p-1.5 text-center">{formatAuditDate(n.date, numeralStyle)}</td>
                    <td className="border border-black p-1.5 text-center">{n.auditYear || '-'} / {n.auditGrade || '-'}</td>
                    <td className="border border-black p-1.5"><b>{n.subject}</b><br />{n.description}</td>
                    <td className="border border-black p-1.5 text-center">{n.status}</td>
                    <td className="border border-black p-1.5">{n.complianceRemarks || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
};

export default BankAudit;
