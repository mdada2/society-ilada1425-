import React, { useEffect, useMemo, useRef, useState } from 'react';
import XLSXStyle from 'xlsx-js-style';
import StickyPageHeader from '../components/StickyPageHeader';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Receipt,
  Users,
  Plus,
  Edit,
  Trash2,
  Save,
  X,
  FileSpreadsheet,
  ArrowLeft,
  Settings2
} from 'lucide-react';
import SearchInput from '../components/SearchInput';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { PaddyCommissionConfig, PaddySocietyBill } from '../types';
import { useScrollRestoration } from '../utils/useScrollRestoration';
import { buildGenericStyledSheet, saveWorkbookBlob } from '../utils/reportExcelBuilders';
import { resolveColumnLabel } from '../utils/columnLabels';
import { parseNumericInput as parseNum } from '../utils/paddySatbara';
import { formatPaddyDate as fmtDate } from '../utils/paddyTokenUtils';

const BILL_TYPE_LABELS: Record<PaddySocietyBill['billType'], string> = {
  Commission: 'संस्था कमिशन (Commission)',
  Hamali: 'हमाली / तोलई (Hamali)',
  Transport: 'वाहतूक बिल (Transport)',
  GodownRent: 'गोदाम भाडे (Godown Rent)',
  Combined: 'एकत्रित बिल (Combined)',
  Other: 'इतर (Other)'
};

const PaddyBilling: React.FC = () => {
  const navigate = useNavigate();
  const {
    paddySeasons,
    getActiveSeason,
    paddyPurchases,
    dispatches,
    paddyDOs,
    paddyCommissionConfigs,
    upsertPaddyCommissionConfig,
    paddySocietyBills,
    addPaddySocietyBill,
    updatePaddySocietyBill,
    deletePaddySocietyBill,
    settings,
    updateSettings
  } = useApp();

  const { showConfirm, showToast } = useDialog();
  const activeSeasonObj = getActiveSeason();
  const defaultSeasonCode =
    activeSeasonObj?.code || settings.paddySettings?.currentSeason || paddySeasons[0]?.code || '25K';
  const colLabel = (lbl: string) => resolveColumnLabel(lbl, settings.columnLabelOverrides);
  const [searchParams, setSearchParams] = useSearchParams();
  const tableScrollRef = useRef<HTMLDivElement>(null);

  // Backward compatibility: forward legacy /paddy-billing?tab=tokens URLs to standalone /paddy-farmers page
  useEffect(() => {
    if (searchParams.get('tab') === 'tokens') {
      const next = new URLSearchParams(searchParams);
      next.delete('tab');
      const qs = next.toString();
      navigate(qs ? `/paddy-farmers?${qs}` : '/paddy-farmers', { replace: true });
    }
  }, [searchParams, navigate]);

  const [selectedSeason, setSelectedSeason] = useState<string>(
    () => searchParams.get('season') || defaultSeasonCode
  );

  useEffect(() => {
    if (searchParams.get('tab') === 'tokens') return;
    const next = new URLSearchParams();
    if (selectedSeason && selectedSeason !== defaultSeasonCode) next.set('season', selectedSeason);
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [selectedSeason, defaultSeasonCode]);

  useScrollRestoration('paddyBilling_commission_scroll', tableScrollRef, selectedSeason);

  const currentConfig: PaddyCommissionConfig = useMemo(() => {
    const existing = paddyCommissionConfigs.find(c => c.season === selectedSeason);
    const defaultCommon = settings.paddySettings?.mspCommonPerQtl || 2300;
    const defaultGradeA = settings.paddySettings?.mspGradeAPerQtl || (defaultCommon + 20);
    return (
      existing
        ? {
            ...existing,
            mspCommonPerQtl: existing.mspCommonPerQtl ?? defaultCommon,
            mspGradeAPerQtl: existing.mspGradeAPerQtl ?? defaultGradeA,
            paddyLimitQtlPerHa: existing.paddyLimitQtlPerHa ?? 40
          }
        : {
            season: selectedSeason,
            mspCommonPerQtl: defaultCommon,
            mspGradeAPerQtl: defaultGradeA,
            paddyLimitQtlPerHa: 40,
            commissionPerQtl: 31,
            hamaliMode: 'per_bag',
            hamaliRate: 8,
            transportPerQtl: 0,
            godownRentPerQtl: 0,
            otherPerQtl: 0
          }
    );
  }, [paddyCommissionConfigs, selectedSeason, settings.paddySettings]);

  const seasonLimitPerHa = useMemo(() => {
    const targetCfg =
      selectedSeason !== 'ALL'
        ? currentConfig
        : paddyCommissionConfigs.find(c => c.season === defaultSeasonCode);
    return targetCfg?.paddyLimitQtlPerHa ?? 40;
  }, [selectedSeason, currentConfig, paddyCommissionConfigs, defaultSeasonCode]);

  const seasonMspCommon = useMemo(() => {
    const targetCfg =
      selectedSeason !== 'ALL'
        ? currentConfig
        : paddyCommissionConfigs.find(c => c.season === defaultSeasonCode);
    return targetCfg?.mspCommonPerQtl || settings.paddySettings?.mspCommonPerQtl || 2300;
  }, [selectedSeason, currentConfig, paddyCommissionConfigs, defaultSeasonCode, settings.paddySettings]);

  const seasonMspGradeA = useMemo(() => {
    const targetCfg =
      selectedSeason !== 'ALL'
        ? currentConfig
        : paddyCommissionConfigs.find(c => c.season === defaultSeasonCode);
    return targetCfg?.mspGradeAPerQtl || settings.paddySettings?.mspGradeAPerQtl || (seasonMspCommon + 20);
  }, [selectedSeason, currentConfig, paddyCommissionConfigs, defaultSeasonCode, settings.paddySettings, seasonMspCommon]);

  const [editingRates, setEditingRates] = useState<boolean>(false);
  const [rateDraft, setRateDraft] = useState<PaddyCommissionConfig>(currentConfig);

  const openRateEditor = () => {
    setRateDraft({
      ...currentConfig,
      mspCommonPerQtl: currentConfig.mspCommonPerQtl ?? seasonMspCommon,
      mspGradeAPerQtl: currentConfig.mspGradeAPerQtl ?? seasonMspGradeA,
      paddyLimitQtlPerHa: currentConfig.paddyLimitQtlPerHa ?? seasonLimitPerHa
    });
    setEditingRates(true);
  };

  const handleSaveRates = (e: React.FormEvent) => {
    e.preventDefault();
    const commonMsp = Number(rateDraft.mspCommonPerQtl) > 0 ? Math.round(Number(rateDraft.mspCommonPerQtl)) : seasonMspCommon;
    const gradeAMsp = Number(rateDraft.mspGradeAPerQtl) > 0 ? Math.round(Number(rateDraft.mspGradeAPerQtl)) : (commonMsp + 20);
    const limitPerHa = rateDraft.paddyLimitQtlPerHa !== undefined ? Math.max(0, Number(rateDraft.paddyLimitQtlPerHa) || 0) : 40;
    upsertPaddyCommissionConfig({
      ...rateDraft,
      mspCommonPerQtl: commonMsp,
      mspGradeAPerQtl: gradeAMsp,
      paddyLimitQtlPerHa: limitPerHa,
      season: selectedSeason,
      updatedAt: Date.now()
    });
    if (selectedSeason === defaultSeasonCode) {
      updateSettings({
        paddySettings: {
          ...settings.paddySettings,
          godownCapacity: settings.paddySettings?.godownCapacity || 10000,
          shedCapacity: settings.paddySettings?.shedCapacity || 5000,
          mspCommonPerQtl: commonMsp,
          mspGradeAPerQtl: gradeAMsp
        }
      });
    }
    setEditingRates(false);
    showToast('हंगामाचे दर व मर्यादा जतन झाल्या!', 'success', 'दर अपडेट');
  };

  const [showBillModal, setShowBillModal] = useState(false);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [billDate, setBillDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [billNumber, setBillNumber] = useState('');
  const [billType, setBillType] = useState<PaddySocietyBill['billType']>('Commission');
  const [partyName, setPartyName] = useState('महाराष्ट्र राज्य सहकारी मार्केटिंग फेडरेशन / महामंडळ');
  const [claimedAmount, setClaimedAmount] = useState('');
  const [receivedAmount, setReceivedAmount] = useState('0');
  const [tdsOrDeduction, setTdsOrDeduction] = useState('0');
  const [receivedDate, setReceivedDate] = useState('');
  const [billRemarks, setBillRemarks] = useState('');
  const [billSearch, setBillSearch] = useState('');
  const [billStatusFilter, setBillStatusFilter] = useState<'ALL' | 'Pending' | 'Partial' | 'Received'>('ALL');

  const seasonPurchaseStats = useMemo(() => {
    const seasonRows =
      selectedSeason === 'ALL'
        ? paddyPurchases
        : paddyPurchases.filter(p => p.season === selectedSeason);
    const seasonDisp =
      selectedSeason === 'ALL'
        ? dispatches
        : dispatches.filter(d => d.season === selectedSeason);

    const purchaseBags = seasonRows.reduce(
      (s, r) => s + (Number(r.godownBags) || 0) + (Number(r.shedBags) || 0) + (Number(r.openBags) || 0),
      0
    );
    const purchaseWeight = seasonRows.reduce(
      (s, r) => s + (Number(r.godownWeight) || 0) + (Number(r.shedWeight) || 0) + (Number(r.openWeight) || 0),
      0
    );
    const dispatchBags = seasonDisp.reduce((s, d) => s + (Number(d.bags) || 0), 0);
    const dispatchWeight = seasonDisp.reduce((s, d) => s + (Number(d.weight) || 0), 0);

    return { purchaseBags, purchaseWeight, dispatchBags, dispatchWeight };
  }, [paddyPurchases, dispatches, selectedSeason]);

  const entitlementStats = useMemo(() => {
    const { purchaseBags, purchaseWeight, dispatchWeight } = seasonPurchaseStats;
    const earnedCommission = Math.round(purchaseWeight * (currentConfig.commissionPerQtl || 0));
    const hamaliUnits = currentConfig.hamaliMode === 'per_bag' ? purchaseBags : purchaseWeight;
    const earnedHamali = Math.round(hamaliUnits * (currentConfig.hamaliRate || 0));
    const earnedTransport = Math.round(dispatchWeight * (currentConfig.transportPerQtl || 0));
    const earnedGodown = Math.round(purchaseWeight * (currentConfig.godownRentPerQtl || 0));
    const earnedOther = Math.round(purchaseWeight * (currentConfig.otherPerQtl || 0));
    const totalEntitled = earnedCommission + earnedHamali + earnedTransport + earnedGodown + earnedOther;
    return {
      earnedCommission,
      earnedHamali,
      earnedTransport,
      earnedGodown,
      earnedOther,
      totalEntitled
    };
  }, [seasonPurchaseStats, currentConfig]);

  const seasonBills = useMemo(() => {
    return paddySocietyBills
      .filter(b => selectedSeason === 'ALL' || b.season === selectedSeason)
      .filter(b => billStatusFilter === 'ALL' || b.status === billStatusFilter)
      .filter(b => {
        if (!billSearch.trim()) return true;
        const q = billSearch.trim().toLowerCase();
        return (
          (b.billNumber || '').toLowerCase().includes(q) ||
          b.partyName.toLowerCase().includes(q) ||
          BILL_TYPE_LABELS[b.billType].toLowerCase().includes(q) ||
          (b.remarks || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.billDate || '').localeCompare(a.billDate || '') || b.timestamp - a.timestamp);
  }, [paddySocietyBills, selectedSeason, billStatusFilter, billSearch]);

  const billTotals = useMemo(() => {
    const allSeasonBills = paddySocietyBills.filter(
      b => selectedSeason === 'ALL' || b.season === selectedSeason
    );
    const totalClaimed = allSeasonBills.reduce((s, b) => s + (Number(b.claimedAmount) || 0), 0);
    const totalReceived = allSeasonBills.reduce((s, b) => s + (Number(b.receivedAmount) || 0), 0);
    const totalTds = allSeasonBills.reduce((s, b) => s + (Number(b.tdsOrDeduction) || 0), 0);
    const pendingByBills = Math.max(0, totalClaimed - totalReceived - totalTds);
    const pendingByEntitled = Math.max(0, entitlementStats.totalEntitled - totalReceived - totalTds);
    return { totalClaimed, totalReceived, totalTds, pendingByBills, pendingByEntitled };
  }, [paddySocietyBills, selectedSeason, entitlementStats.totalEntitled]);

  const knownParties = useMemo(() => {
    const set = new Set<string>(['महाराष्ट्र राज्य सहकारी मार्केटिंग फेडरेशन / महामंडळ']);
    paddyDOs.forEach(d => { if (d.millName) set.add(d.millName); });
    dispatches.forEach(d => { if (d.millName) set.add(d.millName); });
    return Array.from(set);
  }, [paddyDOs, dispatches]);

  const openNewBillModal = (prefillType?: PaddySocietyBill['billType'], prefillAmount?: number) => {
    setEditingBillId(null);
    setBillDate(format(new Date(), 'yyyy-MM-dd'));
    setBillNumber('');
    setBillType(prefillType || 'Commission');
    setPartyName('महाराष्ट्र राज्य सहकारी मार्केटिंग फेडरेशन / महामंडळ');
    setClaimedAmount(prefillAmount && prefillAmount > 0 ? String(prefillAmount) : '');
    setReceivedAmount('0');
    setTdsOrDeduction('0');
    setReceivedDate('');
    setBillRemarks('');
    setShowBillModal(true);
  };

  const openEditBillModal = (b: PaddySocietyBill) => {
    setEditingBillId(b.id);
    setBillDate(b.billDate);
    setBillNumber(b.billNumber || '');
    setBillType(b.billType);
    setPartyName(b.partyName);
    setClaimedAmount(String(b.claimedAmount));
    setReceivedAmount(String(b.receivedAmount));
    setTdsOrDeduction(String(b.tdsOrDeduction || 0));
    setReceivedDate(b.receivedDate || '');
    setBillRemarks(b.remarks || '');
    setShowBillModal(true);
  };

  const computeBillStatus = (claimed: number, received: number, tds: number): PaddySocietyBill['status'] => {
    if (claimed > 0 && received + tds >= claimed) return 'Received';
    if (received > 0) return 'Partial';
    return 'Pending';
  };

  const handleSaveBill = (e: React.FormEvent) => {
    e.preventDefault();
    const claimed = Math.max(0, parseNum(claimedAmount));
    const received = Math.max(0, parseNum(receivedAmount));
    const tds = Math.max(0, parseNum(tdsOrDeduction));
    if (claimed <= 0) {
      showToast('कृपया बिलाची रक्कम भरा.', 'warning');
      return;
    }
    const targetSeason = selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason;
    const isEdit = Boolean(editingBillId);
    const payload: PaddySocietyBill = {
      id: editingBillId || `pbill_${Date.now()}`,
      season: targetSeason,
      billDate,
      billNumber: billNumber.trim() || undefined,
      billType,
      partyName: partyName.trim() || 'महामंडळ',
      claimedAmount: claimed,
      receivedAmount: received,
      tdsOrDeduction: tds,
      receivedDate: received > 0 ? (receivedDate || format(new Date(), 'yyyy-MM-dd')) : undefined,
      status: computeBillStatus(claimed, received, tds),
      remarks: billRemarks.trim() || undefined,
      timestamp: Date.now()
    };
    if (isEdit) updatePaddySocietyBill(payload);
    else addPaddySocietyBill(payload);
    setShowBillModal(false);
    showToast(isEdit ? 'संस्था बिल अपडेट झाले!' : 'नवीन संस्था बिल नोंद जतन झाली!', 'success', 'बिल नोंद');
  };

  const handleMarkBillReceived = (b: PaddySocietyBill) => {
    const settledAmount = Math.max(0, b.claimedAmount - (b.tdsOrDeduction || 0));
    updatePaddySocietyBill({
      ...b,
      receivedAmount: settledAmount,
      receivedDate: format(new Date(), 'yyyy-MM-dd'),
      status: 'Received',
      timestamp: Date.now()
    });
    showToast(`बिल ${b.billNumber ? `#${b.billNumber} ` : ''}ची रक्कम जमा झाली!`, 'success', 'बिल जमा');
  };

  const handleExportCommissionExcel = async () => {
    const wb = XLSXStyle.utils.book_new();
    const wsSummary = buildGenericStyledSheet({
      title: 'संस्था कमिशन, हमाली व वाहतूक बिल हिशोब (गोषवारा)',
      subtitle: `हंगाम: ${selectedSeason} | तारीख: ${format(new Date(), 'dd-MM-yyyy')}`,
      headers: ['बाब (Particulars)', 'आधार (Unit/Qty)', 'दर (Rate ₹)', 'अंदाजित देय हक्क (₹)'],
      rows: [
        ['संस्था कमिशन (Commission)', `${seasonPurchaseStats.purchaseWeight.toFixed(2)} Qtl`, currentConfig.commissionPerQtl, entitlementStats.earnedCommission],
        [
          `हमाली / तोलई (${currentConfig.hamaliMode === 'per_bag' ? 'प्रति पोते' : 'प्रति क्विंटल'})`,
          currentConfig.hamaliMode === 'per_bag' ? `${seasonPurchaseStats.purchaseBags} Bags` : `${seasonPurchaseStats.purchaseWeight.toFixed(2)} Qtl`,
          currentConfig.hamaliRate,
          entitlementStats.earnedHamali
        ],
        ['वाहतूक बिल (Transport - Dispatch वर)', `${seasonPurchaseStats.dispatchWeight.toFixed(2)} Qtl`, currentConfig.transportPerQtl, entitlementStats.earnedTransport],
        ['गोदाम भाडे (Godown Rent)', `${seasonPurchaseStats.purchaseWeight.toFixed(2)} Qtl`, currentConfig.godownRentPerQtl || 0, entitlementStats.earnedGodown],
        ['इतर अनुषांगिक खर्च (Other)', `${seasonPurchaseStats.purchaseWeight.toFixed(2)} Qtl`, currentConfig.otherPerQtl || 0, entitlementStats.earnedOther],
        ['--- प्रत्यक्ष जमा व येणे बाकी ---', '', '', ''],
        ['एकूण बिल सादर केलेली रक्कम (Claimed)', `${seasonBills.length} बिले`, '', billTotals.totalClaimed],
        ['प्रत्यक्ष प्राप्त रक्कम (Received)', '', '', billTotals.totalReceived],
        ['कपात / TDS (Deduction)', '', '', billTotals.totalTds],
        ['येणे बाकी (बिलाप्रमाणे)', '', '', billTotals.pendingByBills]
      ],
      totalsRow: ['अंदाजित देय हक्काप्रमाणे शिल्लक येणे', '', '', billTotals.pendingByEntitled],
      alignments: ['left', 'center', 'right', 'right'],
      colWidths: [38, 22, 16, 22]
    });

    const wsLedger = buildGenericStyledSheet({
      title: 'संस्थेचे कमिशन / हमाली / वाहतूक बिले नोंदवही',
      subtitle: `हंगाम: ${selectedSeason}`,
      headers: ['अ.क्र.', 'दिनांक', 'बिल क्र.', 'प्रकार', 'पार्टी / महामंडळ / मिल', 'बिल रक्कम (₹)', 'जमा रक्कम (₹)', 'TDS/कपात (₹)', 'येणे बाकी (₹)', 'स्थिती', 'जमा दिनांक', 'शेरा'],
      rows: seasonBills.map((b, idx) => [
        idx + 1,
        fmtDate(b.billDate),
        b.billNumber || '-',
        BILL_TYPE_LABELS[b.billType],
        b.partyName,
        b.claimedAmount,
        b.receivedAmount,
        b.tdsOrDeduction || 0,
        Math.max(0, b.claimedAmount - b.receivedAmount - (b.tdsOrDeduction || 0)),
        b.status === 'Received' ? 'जमा (Received)' : b.status === 'Partial' ? 'अंशतः जमा' : 'प्रलंबित (Pending)',
        fmtDate(b.receivedDate),
        b.remarks || ''
      ]),
      totalsRow: [
        '', '', '', '', 'एकूण',
        billTotals.totalClaimed,
        billTotals.totalReceived,
        billTotals.totalTds,
        billTotals.pendingByBills,
        '', '', ''
      ],
      alignments: ['center', 'center', 'center', 'left', 'left', 'right', 'right', 'right', 'right', 'center', 'center', 'left'],
      colWidths: [7, 12, 12, 24, 30, 15, 15, 14, 15, 15, 13, 22]
    });

    XLSXStyle.utils.book_append_sheet(wb, wsSummary, 'Billing_Summary');
    XLSXStyle.utils.book_append_sheet(wb, wsLedger, 'Bills_Ledger');
    await saveWorkbookBlob(wb, `Society_Paddy_Billing_${selectedSeason}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  };

  return (
    <>
      <div className="p-4 md:p-6 pb-24 space-y-5">
        {/* Page Header */}
        <StickyPageHeader
          className="-mx-4 md:-mx-6 px-4 md:px-6 -mt-4 md:-mt-6 pt-3 md:pt-4 pb-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
          defaultClassName="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shadow-sm"
          scrolledClassName="bg-white/75 dark:bg-slate-800/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/paddy-purchase')}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 transition"
              title="धान खरेदीकडे परत जा"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <Receipt className="text-emerald-600" />
                धान कमिशन व संस्था बिले
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                संस्थेचे कमिशन, हमाली, वाहतूक व गोदाम भाडे हिशोब तसेच हंगामनिहाय MSP व ७/१२ मर्यादा दर
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">हंगाम:</span>
              <select
                value={selectedSeason}
                onChange={(e) => setSelectedSeason(e.target.value)}
                className="bg-transparent text-sm font-bold text-slate-800 dark:text-white outline-none"
              >
                {paddySeasons.map(s => (
                  <option key={s.id} value={s.code} className="bg-white dark:bg-slate-800">
                    {s.name} ({s.code})
                  </option>
                ))}
                {!paddySeasons.some(s => s.code === defaultSeasonCode) && (
                  <option value={defaultSeasonCode} className="bg-white dark:bg-slate-800">
                    {defaultSeasonCode}
                  </option>
                )}
                <option value="ALL" className="bg-white dark:bg-slate-800">सर्व हंगाम (All)</option>
              </select>
            </div>

            <Link
              to="/paddy-farmers"
              className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/30 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-bold flex items-center gap-1.5 transition"
              title="शेतकरीनिहाय गोषवारा व टोकन पहा"
            >
              <Users size={14} /> शेतकरी व टोकन
            </Link>
          </div>
        </StickyPageHeader>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="text-[11px] font-bold text-slate-500 uppercase">खरेदी व Dispatch आधार</div>
            <div className="text-lg font-black text-slate-800 dark:text-white mt-1">
              {seasonPurchaseStats.purchaseWeight.toFixed(2)} <span className="text-xs font-semibold">Qtl</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {seasonPurchaseStats.purchaseBags.toLocaleString()} पोती | वाहतूक: {seasonPurchaseStats.dispatchWeight.toFixed(2)} Qtl
            </div>
          </div>

          <div className="bg-emerald-50 dark:bg-emerald-950/30 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 shadow-sm">
            <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">अंदाजित एकूण हक्क</div>
            <div className="text-lg font-black text-emerald-800 dark:text-emerald-300 mt-1">
              ₹{entitlementStats.totalEntitled.toLocaleString()}
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
              कमिशन: ₹{entitlementStats.earnedCommission.toLocaleString()} | हमाली: ₹{entitlementStats.earnedHamali.toLocaleString()}
            </div>
          </div>

          <div className="bg-blue-50 dark:bg-blue-950/30 p-4 rounded-xl border border-blue-200 dark:border-blue-800 shadow-sm">
            <div className="text-[11px] font-bold text-blue-700 dark:text-blue-400 uppercase">सादर बिले (Claimed)</div>
            <div className="text-lg font-black text-blue-800 dark:text-blue-300 mt-1">
              ₹{billTotals.totalClaimed.toLocaleString()}
            </div>
            <div className="text-[11px] text-blue-600 dark:text-blue-400 mt-0.5">
              वाहतूक + भाडे: ₹{(entitlementStats.earnedTransport + entitlementStats.earnedGodown).toLocaleString()}
            </div>
          </div>

          <div className="bg-teal-50 dark:bg-teal-950/30 p-4 rounded-xl border border-teal-200 dark:border-teal-800 shadow-sm">
            <div className="text-[11px] font-bold text-teal-700 dark:text-teal-400 uppercase">प्रत्यक्ष जमा (Received)</div>
            <div className="text-lg font-black text-teal-800 dark:text-teal-300 mt-1">
              ₹{billTotals.totalReceived.toLocaleString()}
            </div>
            <div className="text-[11px] text-teal-600 dark:text-teal-400 mt-0.5">
              कपात/TDS: ₹{billTotals.totalTds.toLocaleString()}
            </div>
          </div>

          <div className="bg-amber-50 dark:bg-amber-950/30 p-4 rounded-xl border border-amber-200 dark:border-amber-800 shadow-sm col-span-2 lg:col-span-1">
            <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">येणे बाकी (Pending)</div>
            <div className="text-lg font-black text-amber-800 dark:text-amber-300 mt-1">
              ₹{billTotals.pendingByBills.toLocaleString()}
            </div>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
              हक्काप्रमाणे: ₹{billTotals.pendingByEntitled.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Season Rate Config Panel */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <Settings2 size={16} className="text-emerald-600" />
                हंगाम {selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason} - कमिशन, हमाली, वाहतूक व MSP धान दर सेटिंग
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                येथे सेव्ह केलेला शासकीय MSP दर व मर्यादा टोकन नोंद, Excel Import व खरेदी गणकयंत्रात आपोआप लागू होतो.
              </p>
            </div>
            {selectedSeason !== 'ALL' && (
              <button
                onClick={() => (editingRates ? setEditingRates(false) : openRateEditor())}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 transition"
              >
                {editingRates ? 'रद्द करा' : 'दर बदला (Edit Rates / MSP)'}
              </button>
            )}
          </div>

          {editingRates ? (
            <form onSubmit={handleSaveRates} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t dark:border-slate-700">
              <div>
                <label className="block text-[11px] font-bold text-amber-700 dark:text-amber-400 mb-1">सामान्य MSP दर (₹/Qtl)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={rateDraft.mspCommonPerQtl ?? seasonMspCommon}
                  onChange={e => setRateDraft({ ...rateDraft, mspCommonPerQtl: parseNum(e.target.value) })}
                  className="w-full p-2 text-sm border border-amber-300 dark:border-amber-700 rounded-lg bg-amber-50 dark:bg-slate-900 dark:text-white font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-amber-700 dark:text-amber-400 mb-1">ग्रेड-A MSP दर (₹/Qtl)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={rateDraft.mspGradeAPerQtl ?? seasonMspGradeA}
                  onChange={e => setRateDraft({ ...rateDraft, mspGradeAPerQtl: parseNum(e.target.value) })}
                  className="w-full p-2 text-sm border border-amber-300 dark:border-amber-700 rounded-lg bg-amber-50 dark:bg-slate-900 dark:text-white font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">कमिशन (₹/Qtl)</label>
                <input
                  type="number"
                  step="0.01"
                  value={rateDraft.commissionPerQtl}
                  onChange={e => setRateDraft({ ...rateDraft, commissionPerQtl: parseNum(e.target.value) })}
                  className="w-full p-2 text-sm border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">हमाली आधार</label>
                <select
                  value={rateDraft.hamaliMode}
                  onChange={e => setRateDraft({ ...rateDraft, hamaliMode: e.target.value as 'per_bag' | 'per_qtl' })}
                  className="w-full p-2 text-sm border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                >
                  <option value="per_bag">प्रति पोते (Per Bag)</option>
                  <option value="per_qtl">प्रति क्विंटल (Per Qtl)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">हमाली दर (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={rateDraft.hamaliRate}
                  onChange={e => setRateDraft({ ...rateDraft, hamaliRate: parseNum(e.target.value) })}
                  className="w-full p-2 text-sm border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">वाहतूक (₹/Qtl)</label>
                <input
                  type="number"
                  step="0.01"
                  value={rateDraft.transportPerQtl}
                  onChange={e => setRateDraft({ ...rateDraft, transportPerQtl: parseNum(e.target.value) })}
                  className="w-full p-2 text-sm border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">गोदाम / इतर (₹/Qtl)</label>
                <input
                  type="number"
                  step="0.01"
                  value={rateDraft.godownRentPerQtl || 0}
                  onChange={e => setRateDraft({ ...rateDraft, godownRentPerQtl: parseNum(e.target.value) })}
                  className="w-full p-2 text-sm border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-indigo-700 dark:text-indigo-400 mb-1">खरेदी मर्यादा (Qtl / Ha)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={rateDraft.paddyLimitQtlPerHa ?? 40}
                  onChange={e => setRateDraft({ ...rateDraft, paddyLimitQtlPerHa: parseNum(e.target.value) })}
                  className="w-full p-2 text-sm border border-indigo-300 dark:border-indigo-700 rounded-lg bg-indigo-50 dark:bg-slate-900 dark:text-white font-bold"
                />
              </div>
              <div className="flex items-end md:col-span-4 justify-end">
                <button
                  type="submit"
                  className="py-2 px-5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Save size={16} /> जतन करा
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex justify-between items-center">
                <span className="text-amber-800 dark:text-amber-300 font-semibold">MSP दर</span>
                <span className="font-bold text-amber-900 dark:text-amber-200">₹{seasonMspCommon} / ₹{seasonMspGradeA}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 flex justify-between items-center">
                <span className="text-indigo-700 dark:text-indigo-300 font-semibold">७/१२ मर्यादा</span>
                <span className="font-bold text-indigo-900 dark:text-indigo-200">{seasonLimitPerHa > 0 ? `${seasonLimitPerHa} Qtl/Ha` : 'मर्यादा नाही'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 flex justify-between items-center">
                <span className="text-slate-500">कमिशन (₹{currentConfig.commissionPerQtl}/Qtl)</span>
                <span className="font-bold text-slate-800 dark:text-white">₹{entitlementStats.earnedCommission.toLocaleString()}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 flex justify-between items-center">
                <span className="text-slate-500">हमाली (₹{currentConfig.hamaliRate}/{currentConfig.hamaliMode === 'per_bag' ? 'Bag' : 'Qtl'})</span>
                <span className="font-bold text-slate-800 dark:text-white">₹{entitlementStats.earnedHamali.toLocaleString()}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 flex justify-between items-center">
                <span className="text-slate-500">वाहतूक (₹{currentConfig.transportPerQtl}/Qtl)</span>
                <span className="font-bold text-slate-800 dark:text-white">₹{entitlementStats.earnedTransport.toLocaleString()}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 flex justify-between items-center col-span-2 sm:col-span-1">
                <span className="text-slate-500">गोदाम/इतर (₹{currentConfig.godownRentPerQtl || 0}/Qtl)</span>
                <span className="font-bold text-slate-800 dark:text-white">₹{(entitlementStats.earnedGodown + entitlementStats.earnedOther).toLocaleString()}</span>
              </div>
            </div>
          )}
        </div>

        {/* Bills Actions & Ledger */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="p-4 border-b dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <SearchInput
                placeholder="बिल क्र., पार्टी किंवा तपशील शोधा..."
                value={billSearch}
                onChangeValue={setBillSearch}
                containerClassName="flex-1 max-w-xs"
                inputClassName="w-full pl-8 pr-8 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none"
                leftIconSize={14}
              />
              <select
                value={billStatusFilter}
                onChange={e => setBillStatusFilter(e.target.value as any)}
                className="px-3 py-1.5 text-xs font-bold border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
              >
                <option value="ALL">सर्व स्थिती (All)</option>
                <option value="Pending">प्रलंबित (Pending)</option>
                <option value="Partial">अंशतः जमा (Partial)</option>
                <option value="Received">जमा पूर्ण (Received)</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => openNewBillModal('Commission', entitlementStats.earnedCommission)}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Plus size={15} /> नवीन बिल नोंद (Add Bill)
              </button>
              <button
                onClick={handleExportCommissionExcel}
                className="px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <FileSpreadsheet size={15} /> Excel Export
              </button>
            </div>
          </div>

          <div ref={tableScrollRef} className="overflow-x-auto max-h-[65vh]">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5">{colLabel('दिनांक')}</th>
                  <th className="px-3 py-2.5">{colLabel('बिल क्र.')}</th>
                  <th className="px-3 py-2.5">{colLabel('बिल प्रकार')}</th>
                  <th className="px-3 py-2.5">{colLabel('पार्टी / महामंडळ / मिल')}</th>
                  <th className="px-3 py-2.5 text-right">{colLabel('बिल रक्कम')}</th>
                  <th className="px-3 py-2.5 text-right">{colLabel('जमा रक्कम')}</th>
                  <th className="px-3 py-2.5 text-right">{colLabel('TDS/कपात')}</th>
                  <th className="px-3 py-2.5 text-right">{colLabel('बाकी')}</th>
                  <th className="px-3 py-2.5 text-center">{colLabel('स्थिती')}</th>
                  <th className="px-3 py-2.5 text-right">{colLabel('कृती')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {seasonBills.map(b => {
                  const balance = Math.max(0, b.claimedAmount - b.receivedAmount - (b.tdsOrDeduction || 0));
                  return (
                    <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40">
                      <td className="px-3 py-2.5 whitespace-nowrap">{fmtDate(b.billDate)}</td>
                      <td className="px-3 py-2.5 font-mono text-xs">{b.billNumber || '-'}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-medium">{BILL_TYPE_LABELS[b.billType]}</td>
                      <td className="px-3 py-2.5">{b.partyName}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">₹{b.claimedAmount.toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-emerald-600 font-bold">₹{b.receivedAmount.toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-500">₹{(b.tdsOrDeduction || 0).toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-amber-600 font-bold">₹{balance.toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          b.status === 'Received'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : b.status === 'Partial'
                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}>
                          {b.status === 'Received' ? 'जमा पूर्ण' : b.status === 'Partial' ? 'अंशतः जमा' : 'प्रलंबित'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {b.status !== 'Received' && (
                            <button
                              onClick={() => handleMarkBillReceived(b)}
                              className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded text-[11px] font-bold"
                              title="पूर्ण जमा म्हणून नोंदवा"
                            >
                              जमा करा
                            </button>
                          )}
                          <button
                            onClick={() => openEditBillModal(b)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded"
                            title="Edit"
                          >
                            <Edit size={15} />
                          </button>
                          <button
                            onClick={async () => {
                              const confirmed = await showConfirm({
                                title: 'Delete Society Bill',
                                titleMr: 'बिल नोंद काढून टाका',
                                message: 'Are you sure you want to delete this bill record?',
                                messageMr: `हे बिल ${b.billNumber ? `(#${b.billNumber}) ` : ''}काढून टाकायचे का?`,
                                icon: '🗑️',
                                confirmText: 'Delete',
                                confirmTextMr: 'होय, काढा',
                                cancelText: 'Cancel',
                                cancelTextMr: 'रद्द करा',
                                confirmColor: 'red',
                                requirePin: settings.securityPin || '1234',
                                pinLabelMr: 'संस्था बिल काढण्यासाठी Security PIN टाका',
                              });
                              if (!confirmed) return;
                              deletePaddySocietyBill(b.id);
                              showToast('संस्था बिल नोंद काढून टाकली!', 'success', 'डिलीट पूर्ण');
                            }}
                            className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                            title="Delete"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {seasonBills.length === 0 && (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-slate-400">
                      या हंगामासाठी अद्याप कोणतीही बिल नोंद नाही. वरील &quot;+ नवीन बिल नोंद&quot; बटणावर क्लिक करा.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ===================== MODAL: ADD/EDIT BILL ===================== */}
      {showBillModal && (
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
            <div className="px-4 py-3 sm:p-4 bg-emerald-600 text-white flex justify-between items-center gap-2 shrink-0">
              <h3 className="font-bold text-base sm:text-lg leading-snug">{editingBillId ? 'बिल संपादित करा' : 'नवीन संस्थेचे कमिशन / हमाली / वाहतूक बिल'}</h3>
              <button type="button" onClick={() => setShowBillModal(false)} className="p-1 rounded-lg hover:bg-white/15 shrink-0" aria-label="बंद करा"><X size={20} /></button>
            </div>
            <form onSubmit={handleSaveBill} className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">बिल दिनांक</label>
                  <input type="date" value={billDate} onChange={e => setBillDate(e.target.value)} required className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">बिल क्रमांक</label>
                  <input type="text" value={billNumber} onChange={e => setBillNumber(e.target.value)} placeholder="उदा. BILL-01" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">बिल प्रकार</label>
                  <select value={billType} onChange={e => setBillType(e.target.value as any)} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white">
                    {Object.entries(BILL_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">पार्टी / महामंडळ / मिल</label>
                  <input list="party-suggestions" type="text" value={partyName} onChange={e => setPartyName(e.target.value)} required className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                  <datalist id="party-suggestions">
                    {knownParties.map(p => <option key={p} value={p} />)}
                  </datalist>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">बिल रक्कम (₹)</label>
                  <input type="number" value={claimedAmount} onChange={e => setClaimedAmount(e.target.value)} required min="1" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">जमा रक्कम (₹)</label>
                  <input type="number" value={receivedAmount} onChange={e => setReceivedAmount(e.target.value)} min="0" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">TDS / कपात (₹)</label>
                  <input type="number" value={tdsOrDeduction} onChange={e => setTdsOrDeduction(e.target.value)} min="0" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">जमा दिनांक (असल्यास)</label>
                  <input type="date" value={receivedDate} onChange={e => setReceivedDate(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">शेरा / तपशील</label>
                  <input type="text" value={billRemarks} onChange={e => setBillRemarks(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t dark:border-slate-700">
                <button type="button" onClick={() => setShowBillModal(false)} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">रद्द</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold">जतन करा</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default PaddyBilling;
