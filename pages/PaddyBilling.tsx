import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import XLSXStyle from 'xlsx-js-style';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Receipt,
  Coins,
  Truck,
  Users,
  Plus,
  Edit,
  Trash2,
  Download,
  Upload,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  Save,
  X,
  UserCheck,
  UserX,
  FileSpreadsheet,
  ArrowLeft,
  Settings2,
  BadgeCheck,
  MapPin
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  Member,
  PaddyCommissionConfig,
  PaddyFarmerProfile,
  PaddySatbaraEntry,
  PaddySocietyBill,
  PaddyTokenRecord
} from '../types';
import { buildGenericStyledSheet, saveWorkbookBlob } from '../utils/reportExcelBuilders';
import {
  computeSatbaraTotals,
  formatHaRDisplay,
  mergeSatbaraLists,
  sumHectareR
} from '../utils/paddySatbara';

type BillingMainTab = 'commission' | 'tokens';
type TokenSubView = 'tokens' | 'farmers';

const normalizeText = (v?: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const normalizeLookupKey = (v?: string) =>
  normalizeText(v)
    .replace(/ई/g, 'इ')
    .replace(/ऊ/g, 'उ')
    .replace(/ी/g, 'ि')
    .replace(/ू/g, 'ु');

const normalizeDigitsOnly = (v?: string) => String(v || '').replace(/\D/g, '');

const isAsciiEnglishText = (v?: string) => {
  const s = String(v || '').trim();
  return s.length > 0 && /^[A-Za-z][A-Za-z0-9\s.,'()/-]*$/.test(s);
};

const parseTribalStatus = (
  val: any,
  matchedMember?: Member
): { isTribal?: boolean; farmerCategory?: string } => {
  const raw = String(val ?? '').trim().toLowerCase();
  if (raw) {
    // Check explicit non-tribal markers first because "गैर-आदिवासी" contains "आदिवासी"
    if (/गैर|non[\s_-]*tribal|non[\s_-]*st|obc|sc|open|gen|general|other|no|false|0|इतर/.test(raw)) {
      return { isTribal: false, farmerCategory: 'गैर-आदिवासी' };
    }
    if (/आदि|tribal|\bst\b|scheduled\s*tribe|yes|true|1/.test(raw)) {
      return { isTribal: true, farmerCategory: 'आदिवासी (ST)' };
    }
  }
  if (matchedMember?.category) {
    const isSt = matchedMember.category === 'ST';
    return {
      isTribal: isSt,
      farmerCategory: isSt ? 'आदिवासी (ST)' : 'गैर-आदिवासी'
    };
  }
  return {};
};

const makeFallbackFarmerId = (
  member: Member | undefined,
  govtId: string,
  name: string,
  village: string,
  mobile: string
): string => {
  if (member?.paddyFarmerId) return member.paddyFarmerId;
  if (govtId) return `GOVT-${govtId}`;
  if (member?.memberNo) return `MEM-${member.memberNo}`;
  const nameKey = (normalizeLookupKey(name) || 'farmer').replace(/\s+/g, '_');
  const cleanMob = normalizeDigitsOnly(mobile);
  if (cleanMob.length >= 10) return `NM-${nameKey}-${cleanMob.slice(-6)}`;
  const villageKey = (normalizeLookupKey(village || 'इळदा') || 'village').replace(/\s+/g, '_');
  return `NM-${nameKey}_${villageKey}`;
};

const parseExcelDateToISO = (val: any): string => {
  if (val === undefined || val === null || val === '') return format(new Date(), 'yyyy-MM-dd');
  if (val instanceof Date && !isNaN(val.getTime())) return format(val, 'yyyy-MM-dd');
  if (typeof val === 'number') {
    const dt = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!isNaN(dt.getTime())) return format(dt, 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parts = s.split(/[-/.]/);
  if (parts.length === 3) {
    if (parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
    if (parts[0].length === 4) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
  }
  return format(new Date(), 'yyyy-MM-dd');
};

const parseNum = (val: any): number => {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? '').replace(/[,₹\s]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
};

const fmtDate = (iso?: string) => {
  if (!iso) return '-';
  const p = iso.split('-');
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : iso;
};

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
    members,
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
    paddyFarmerProfiles,
    upsertPaddyFarmerProfiles,
    savePaddyFarmerProfile,
    paddyTokens,
    addPaddyToken,
    updatePaddyToken,
    deletePaddyToken,
    importPaddyTokensAndProfiles,
    updateMember,
    settings,
    updateSettings
  } = useApp();

  const activeSeasonObj = getActiveSeason();
  const defaultSeasonCode =
    activeSeasonObj?.code || settings.paddySettings?.currentSeason || paddySeasons[0]?.code || '25K';

  const [selectedSeason, setSelectedSeason] = useState<string>(defaultSeasonCode);
  const [mainTab, setMainTab] = useState<BillingMainTab>('commission');

  // ---------- Phase 1: Commission, Hamali, Transport & Season MSP Billing State ----------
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

  const resolveMspForVariety = (variety?: string): number => {
    const v = String(variety || '').toLowerCase();
    if (/grade[\s_-]*a|ग्रेड|अव्वल|super|fine/.test(v)) return seasonMspGradeA;
    return seasonMspCommon;
  };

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
    const commonMsp = Number(rateDraft.mspCommonPerQtl) > 0 ? Number(rateDraft.mspCommonPerQtl) : seasonMspCommon;
    const gradeAMsp = Number(rateDraft.mspGradeAPerQtl) > 0 ? Number(rateDraft.mspGradeAPerQtl) : (commonMsp + 20);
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
      alert('कृपया बिलाची रक्कम भरा.');
      return;
    }
    const targetSeason = selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason;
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
    if (editingBillId) updatePaddySocietyBill(payload);
    else addPaddySocietyBill(payload);
    setShowBillModal(false);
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

  // ---------- Phase 2: Farmer Token & Mahamandal Farmer ID Tracker State ----------
  const [tokenView, setTokenView] = useState<TokenSubView>('tokens');
  const [tokenSearch, setTokenSearch] = useState('');
  const [tokenStatusFilter, setTokenStatusFilter] = useState<'ALL' | 'Pending' | 'Partial' | 'Paid'>('ALL');
  const [tokenLinkFilter, setTokenLinkFilter] = useState<'ALL' | 'linked' | 'non_member'>('ALL');

  const [showTokenModal, setShowTokenModal] = useState(false);
  const [editingTokenId, setEditingTokenId] = useState<string | null>(null);
  const [memberLookupSearch, setMemberLookupSearch] = useState('');
  const [tkMemberId, setTkMemberId] = useState<string>('');
  const [tkMemberNo, setTkMemberNo] = useState<string>('');
  const [tkPaddyFarmerId, setTkPaddyFarmerId] = useState('');
  const [tkFarmerName, setTkFarmerName] = useState('');
  const [tkFarmerNameEn, setTkFarmerNameEn] = useState('');
  const [tkVillage, setTkVillage] = useState('');
  const [tkVillageEn, setTkVillageEn] = useState('');
  const [tkTribalStatus, setTkTribalStatus] = useState<'tribal' | 'non_tribal' | ''>('');
  const [tkMobile, setTkMobile] = useState('');
  const [tkAadhar, setTkAadhar] = useState('');
  const [tkBankAcc, setTkBankAcc] = useState('');
  const [tkTokenNo, setTkTokenNo] = useState('');
  const [tkPurchaseDate, setTkPurchaseDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [tkVariety, setTkVariety] = useState('सामान्य (Common)');
  const [tkBags, setTkBags] = useState('');
  const [tkWeightQtl, setTkWeightQtl] = useState('');
  const [tkRatePerQtl, setTkRatePerQtl] = useState('2300');
  const [tkGrossAmount, setTkGrossAmount] = useState('');
  const [tkPaidAmount, setTkPaidAmount] = useState('0');
  const [tkPaymentDate, setTkPaymentDate] = useState('');
  const [tkUtrRef, setTkUtrRef] = useState('');
  const [tkRemarks, setTkRemarks] = useState('');
  const [syncPaddyIdToMember, setSyncPaddyIdToMember] = useState(true);

  const [showImportModal, setShowImportModal] = useState(false);
  const [saveMatchedPaddyIdToMembers, setSaveMatchedPaddyIdToMembers] = useState(true);
  const [overwriteExistingFarmerIds, setOverwriteExistingFarmerIds] = useState(false);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  // Multi-7/12 Management Modal State
  const [satbaraModalFarmer, setSatbaraModalFarmer] = useState<{
    profileId: string;
    season: string;
    paddyFarmerId: string;
    memberId?: string;
    memberNo?: string;
    name: string;
    nameEn?: string;
    village: string;
    mobile?: string;
    bankAccountNo?: string;
    govtFarmerId?: string;
    isTribal?: boolean;
    farmerCategory?: string;
    soldQtl: number;
  } | null>(null);
  const [satbaraDrafts, setSatbaraDrafts] = useState<PaddySatbaraEntry[]>([]);

  const memberMatchLookup = useMemo(() => {
    const byMemberNo = new Map<string, Member>();
    const byPaddyId = new Map<string, Member>();
    const byFarmerId = new Map<string, Member>();
    const byAadhar = new Map<string, Member>();
    const byBank = new Map<string, Member>();
    const mobileBuckets = new Map<string, Member[]>();
    const byNameVillage = new Map<string, Member>();
    const byNameVillageLoose = new Map<string, Member>();
    const nameBuckets = new Map<string, Member[]>();

    members.forEach(m => {
      if (m.memberNo) byMemberNo.set(normalizeText(m.memberNo), m);
      if (m.paddyFarmerId) byPaddyId.set(normalizeText(m.paddyFarmerId), m);
      if (m.farmerId) byFarmerId.set(normalizeText(m.farmerId), m);

      const cleanAad = normalizeDigitsOnly(m.aadhar);
      if (cleanAad.length >= 8) byAadhar.set(cleanAad, m);

      const cleanBank = normalizeDigitsOnly(m.bankAccountNo);
      if (cleanBank.length >= 6) byBank.set(cleanBank, m);

      const cleanMob = normalizeDigitsOnly(m.mobile);
      if (cleanMob.length >= 10) {
        const last10 = cleanMob.slice(-10);
        const list = mobileBuckets.get(last10) || [];
        list.push(m);
        mobileBuckets.set(last10, list);
      }

      const nameVariants = [m.name, m.nameEn].filter((v): v is string => !!v && v.trim().length > 0);
      const villageVariants = [m.village, m.villageEn].filter((v): v is string => !!v && v.trim().length > 0);

      for (const nv of nameVariants) {
        const nkLoose = normalizeLookupKey(nv);
        if (nkLoose) {
          const b = nameBuckets.get(nkLoose) || [];
          b.push(m);
          nameBuckets.set(nkLoose, b);
        }
        for (const vv of villageVariants) {
          byNameVillage.set(`${normalizeText(nv)}|${normalizeText(vv)}`, m);
          byNameVillageLoose.set(`${normalizeLookupKey(nv)}|${normalizeLookupKey(vv)}`, m);
        }
      }
    });

    const byUniqueMobile = new Map<string, Member>();
    mobileBuckets.forEach((list, k) => {
      if (list.length === 1) byUniqueMobile.set(k, list[0]);
    });

    const byUniqueName = new Map<string, Member>();
    nameBuckets.forEach((list, k) => {
      if (list.length === 1) byUniqueName.set(k, list[0]);
    });

    return {
      findMatch: (
        paddyFarmerId?: string,
        aadhar?: string,
        bankAcc?: string,
        name?: string,
        village?: string,
        govtFarmerId?: string,
        mobile?: string,
        nameEn?: string,
        villageEn?: string,
        memberNo?: string
      ): Member | undefined => {
        if (memberNo) {
          const hit = byMemberNo.get(normalizeText(memberNo));
          if (hit) return hit;
        }
        if (paddyFarmerId) {
          const key = normalizeText(paddyFarmerId);
          const hit = byPaddyId.get(key) || byFarmerId.get(key);
          if (hit) return hit;
        }
        if (govtFarmerId) {
          const key = normalizeText(govtFarmerId);
          const hit = byFarmerId.get(key) || byPaddyId.get(key);
          if (hit) return hit;
        }
        const cleanAad = normalizeDigitsOnly(aadhar);
        if (cleanAad.length >= 8) {
          const hit = byAadhar.get(cleanAad);
          if (hit) return hit;
        }
        const cleanBank = normalizeDigitsOnly(bankAcc);
        if (cleanBank.length >= 6) {
          const hit = byBank.get(cleanBank);
          if (hit) return hit;
        }
        const cleanMob = normalizeDigitsOnly(mobile);
        if (cleanMob.length >= 10) {
          const hit = byUniqueMobile.get(cleanMob.slice(-10));
          if (hit) return hit;
        }

        const nCands = [name, nameEn].filter((v): v is string => !!v && v.trim().length > 0);
        const vCands = [village, villageEn].filter((v): v is string => !!v && v.trim().length > 0);
        for (const nc of nCands) {
          for (const vc of vCands) {
            const exact = byNameVillage.get(`${normalizeText(nc)}|${normalizeText(vc)}`);
            if (exact) return exact;
          }
        }
        for (const nc of nCands) {
          for (const vc of vCands) {
            const loose = byNameVillageLoose.get(`${normalizeLookupKey(nc)}|${normalizeLookupKey(vc)}`);
            if (loose) return loose;
          }
        }
        for (const nc of nCands) {
          const uniq = byUniqueName.get(normalizeLookupKey(nc));
          if (uniq) return uniq;
        }
        return undefined;
      }
    };
  }, [members]);

  const seasonTokens = useMemo(() => {
    return paddyTokens
      .filter(t => selectedSeason === 'ALL' || t.season === selectedSeason)
      .filter(t => tokenStatusFilter === 'ALL' || t.paymentStatus === tokenStatusFilter)
      .filter(t => {
        if (tokenLinkFilter === 'linked') return !!t.memberId;
        if (tokenLinkFilter === 'non_member') return !t.memberId;
        return true;
      })
      .filter(t => {
        if (!tokenSearch.trim()) return true;
        const q = tokenSearch.trim().toLowerCase();
        return (
          t.farmerName.toLowerCase().includes(q) ||
          (t.paddyFarmerId || '').toLowerCase().includes(q) ||
          (t.tokenNumber || '').toLowerCase().includes(q) ||
          (t.village || '').toLowerCase().includes(q) ||
          (t.memberNo || '').toLowerCase().includes(q) ||
          (t.mobile || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.timestamp - a.timestamp);
  }, [paddyTokens, selectedSeason, tokenStatusFilter, tokenLinkFilter, tokenSearch]);

  const farmerAggregates = useMemo(() => {
    const memberById = new Map<string, Member>();
    members.forEach(m => memberById.set(m.id, m));

    const map = new Map<string, {
      key: string;
      profileId?: string;
      season: string;
      paddyFarmerId: string;
      memberId?: string;
      memberNo?: string;
      name: string;
      nameEn?: string;
      village: string;
      mobile?: string;
      bankAccountNo?: string;
      govtFarmerId?: string;
      isTribal?: boolean;
      farmerCategory?: string;
      satbaraList: PaddySatbaraEntry[];
      totalLandAreaHa: number;
      totalPaddyAreaHa: number;
      tokenCount: number;
      totalBags: number;
      totalWeightQtl: number;
      totalGross: number;
      totalPaid: number;
    }>();

    // Seed from registered Mahamandal profiles first (so zero-token imported profiles are visible too!)
    paddyFarmerProfiles
      .filter(p => selectedSeason === 'ALL' || p.season === selectedSeason)
      .forEach(p => {
        const key = `${p.season}_${(p.paddyFarmerId || p.name).trim().toLowerCase()}`;
        const existing = map.get(key);
        const linkedM = p.memberId ? memberById.get(p.memberId) : undefined;
        const resolvedTribal = p.isTribal !== undefined ? p.isTribal : linkedM ? linkedM.category === 'ST' : undefined;
        const satbaraList = p.satbaraList || [];
        const totals = satbaraList.length > 0 ? computeSatbaraTotals(satbaraList) : null;
        const paddyHa = totals ? totals.totalPaddyAreaHa : (Number(p.totalPaddyAreaHa) || 0);
        const landHa = totals ? totals.totalLandAreaHa : (Number(p.totalLandAreaHa) || paddyHa);
        if (!existing) {
          map.set(key, {
            key,
            profileId: p.id,
            season: p.season,
            paddyFarmerId: p.paddyFarmerId,
            memberId: p.memberId,
            memberNo: p.memberNo,
            name: p.name,
            nameEn: p.nameEn || linkedM?.nameEn,
            village: p.village,
            mobile: p.mobile,
            bankAccountNo: p.bankAccountNo,
            govtFarmerId: p.govtFarmerId || linkedM?.farmerId,
            isTribal: resolvedTribal,
            farmerCategory: p.farmerCategory || (resolvedTribal === true ? 'आदिवासी (ST)' : resolvedTribal === false ? 'गैर-आदिवासी' : undefined),
            satbaraList,
            totalLandAreaHa: landHa,
            totalPaddyAreaHa: paddyHa,
            tokenCount: 0,
            totalBags: 0,
            totalWeightQtl: 0,
            totalGross: 0,
            totalPaid: 0
          });
        }
      });

    paddyTokens
      .filter(t => selectedSeason === 'ALL' || t.season === selectedSeason)
      .forEach(t => {
        const key = `${t.season}_${(t.paddyFarmerId || t.farmerName).trim().toLowerCase()}`;
        const linkedM = t.memberId ? memberById.get(t.memberId) : undefined;
        const tokTribal = t.isTribal !== undefined ? t.isTribal : linkedM ? linkedM.category === 'ST' : undefined;
        const existing = map.get(key) || {
          key,
          season: t.season,
          paddyFarmerId: t.paddyFarmerId,
          memberId: t.memberId,
          memberNo: t.memberNo,
          name: t.farmerName,
          nameEn: t.farmerNameEn || linkedM?.nameEn,
          village: t.village,
          mobile: t.mobile,
          bankAccountNo: t.bankAccountNo,
          govtFarmerId: t.govtFarmerId || linkedM?.farmerId,
          isTribal: tokTribal,
          farmerCategory: t.farmerCategory || (tokTribal === true ? 'आदिवासी (ST)' : tokTribal === false ? 'गैर-आदिवासी' : undefined),
          satbaraList: [],
          totalLandAreaHa: 0,
          totalPaddyAreaHa: 0,
          tokenCount: 0,
          totalBags: 0,
          totalWeightQtl: 0,
          totalGross: 0,
          totalPaid: 0
        };
        existing.tokenCount += 1;
        existing.totalBags += Number(t.bags) || 0;
        existing.totalWeightQtl += Number(t.weightQtl) || 0;
        existing.totalGross += Number(t.grossAmount) || 0;
        existing.totalPaid += Number(t.paidAmount) || 0;
        if (!existing.nameEn && (t.farmerNameEn || linkedM?.nameEn)) {
          existing.nameEn = t.farmerNameEn || linkedM?.nameEn;
        }
        if (existing.isTribal === undefined && tokTribal !== undefined) {
          existing.isTribal = tokTribal;
          existing.farmerCategory = t.farmerCategory || (tokTribal ? 'आदिवासी (ST)' : 'गैर-आदिवासी');
        }
        if (!existing.memberId && t.memberId) {
          existing.memberId = t.memberId;
          existing.memberNo = t.memberNo;
        }
        map.set(key, existing);
      });

    return Array.from(map.values())
      .filter(f => {
        if (tokenLinkFilter === 'linked') return !!f.memberId;
        if (tokenLinkFilter === 'non_member') return !f.memberId;
        return true;
      })
      .filter(f => {
        if (tokenStatusFilter === 'ALL') return true;
        const pending = Math.max(0, f.totalGross - f.totalPaid);
        if (tokenStatusFilter === 'Paid') return f.totalGross > 0 && pending <= 0;
        if (tokenStatusFilter === 'Partial') return f.totalPaid > 0 && pending > 0;
        return f.totalPaid <= 0 && f.totalGross > 0;
      })
      .filter(f => {
        if (!tokenSearch.trim()) return true;
        const q = tokenSearch.trim().toLowerCase();
        return (
          f.name.toLowerCase().includes(q) ||
          (f.nameEn || '').toLowerCase().includes(q) ||
          (f.paddyFarmerId || '').toLowerCase().includes(q) ||
          (f.village || '').toLowerCase().includes(q) ||
          (f.memberNo || '').toLowerCase().includes(q) ||
          f.satbaraList.some(s => (s.gutNo || '').toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.totalWeightQtl - a.totalWeightQtl || a.name.localeCompare(b.name));
  }, [members, paddyFarmerProfiles, paddyTokens, selectedSeason, tokenLinkFilter, tokenStatusFilter, tokenSearch]);

  const openSatbaraModal = (f: (typeof farmerAggregates)[number]) => {
    setSatbaraModalFarmer({
      profileId: f.profileId || `pprof_${f.season}_${f.paddyFarmerId}`,
      season: f.season,
      paddyFarmerId: f.paddyFarmerId,
      memberId: f.memberId,
      memberNo: f.memberNo,
      name: f.name,
      nameEn: f.nameEn,
      village: f.village,
      mobile: f.mobile,
      bankAccountNo: f.bankAccountNo,
      govtFarmerId: f.govtFarmerId,
      isTribal: f.isTribal,
      farmerCategory: f.farmerCategory,
      soldQtl: f.totalWeightQtl
    });
    if (f.satbaraList.length > 0) {
      setSatbaraDrafts(f.satbaraList.map(s => ({ ...s })));
    } else {
      setSatbaraDrafts([
        {
          id: `sat_${Date.now()}_1`,
          village: f.village || 'इळदा',
          khataNo: '',
          gutNo: '',
          totalAreaHa: 0,
          paddyAreaHa: 0
        }
      ]);
    }
  };

  const handleAddSatbaraRow = () => {
    setSatbaraDrafts(prev => [
      ...prev,
      {
        id: `sat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        village: satbaraModalFarmer?.village || 'इळदा',
        khataNo: '',
        gutNo: '',
        totalAreaHa: 0,
        paddyAreaHa: 0
      }
    ]);
  };

  const handleSaveSatbaraModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!satbaraModalFarmer) return;
    const cleaned: PaddySatbaraEntry[] = satbaraDrafts
      .filter(s => (s.gutNo || '').trim() !== '' || (Number(s.paddyAreaHa) || 0) > 0 || (Number(s.totalAreaHa) || 0) > 0)
      .map((s, idx) => {
        const tot = Math.max(0, Number(s.totalAreaHa) || 0);
        const paddy = Math.max(0, Number(s.paddyAreaHa) || 0) || tot;
        return {
          id: s.id || `sat_${Date.now()}_${idx}`,
          village: (s.village || '').trim() || satbaraModalFarmer.village || 'इळदा',
          khataNo: (s.khataNo || '').trim() || undefined,
          gutNo: (s.gutNo || '').trim() || `७/१२-${idx + 1}`,
          totalAreaHa: tot > 0 ? Number(tot.toFixed(2)) : Number(paddy.toFixed(2)),
          paddyAreaHa: Number(paddy.toFixed(2))
        };
      });

    savePaddyFarmerProfile({
      id: satbaraModalFarmer.profileId,
      season: satbaraModalFarmer.season,
      paddyFarmerId: satbaraModalFarmer.paddyFarmerId,
      memberId: satbaraModalFarmer.memberId,
      memberNo: satbaraModalFarmer.memberNo,
      name: satbaraModalFarmer.name,
      nameEn: satbaraModalFarmer.nameEn,
      village: satbaraModalFarmer.village,
      mobile: satbaraModalFarmer.mobile,
      bankAccountNo: satbaraModalFarmer.bankAccountNo,
      govtFarmerId: satbaraModalFarmer.govtFarmerId,
      isTribal: satbaraModalFarmer.isTribal,
      farmerCategory: satbaraModalFarmer.farmerCategory,
      satbaraList: cleaned,
      timestamp: Date.now()
    });
    setSatbaraModalFarmer(null);
  };

  const satbaraDraftTotals = useMemo(
    () => computeSatbaraTotals(satbaraDrafts),
    [satbaraDrafts]
  );

  const activeTokenFarmerQuota = useMemo(() => {
    const targetSeason = selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason;
    const pid = normalizeText(tkPaddyFarmerId);
    const prof = paddyFarmerProfiles.find(
      p =>
        p.season === targetSeason &&
        ((pid && normalizeText(p.paddyFarmerId) === pid) ||
          (tkMemberId && p.memberId === tkMemberId))
    );
    const totalHa = prof?.totalPaddyAreaHa || 0;
    const satbaraCount = prof?.satbaraList?.length || 0;
    const otherSoldQtl = paddyTokens
      .filter(
        t =>
          t.season === targetSeason &&
          t.id !== editingTokenId &&
          ((pid && normalizeText(t.paddyFarmerId) === pid) ||
            (tkMemberId && t.memberId === tkMemberId))
      )
      .reduce((s, t) => s + (Number(t.weightQtl) || 0), 0);
    const maxQtl = seasonLimitPerHa > 0 && totalHa > 0 ? Number((totalHa * seasonLimitPerHa).toFixed(2)) : 0;
    return {
      hasArea: totalHa > 0 || satbaraCount > 0,
      satbaraCount,
      totalHa,
      otherSoldQtl,
      maxQtl
    };
  }, [paddyFarmerProfiles, paddyTokens, selectedSeason, defaultSeasonCode, tkPaddyFarmerId, tkMemberId, editingTokenId, seasonLimitPerHa]);

  const tokenSummaryKPI = useMemo(() => {
    const memberById = new Map<string, Member>();
    members.forEach(m => memberById.set(m.id, m));

    const allInSeason = paddyTokens.filter(t => selectedSeason === 'ALL' || t.season === selectedSeason);
    const profilesInSeason = paddyFarmerProfiles.filter(p => selectedSeason === 'ALL' || p.season === selectedSeason);

    const farmerTribalMap = new Map<string, boolean | undefined>();
    const setFarmerTribal = (key: string, val: boolean | undefined) => {
      if (!farmerTribalMap.has(key) || (farmerTribalMap.get(key) === undefined && val !== undefined)) {
        farmerTribalMap.set(key, val);
      }
    };

    profilesInSeason.forEach(p => {
      const linkedM = p.memberId ? memberById.get(p.memberId) : undefined;
      const val = p.isTribal !== undefined ? p.isTribal : linkedM ? linkedM.category === 'ST' : undefined;
      setFarmerTribal((p.paddyFarmerId || p.name).trim().toLowerCase(), val);
    });
    allInSeason.forEach(t => {
      const linkedM = t.memberId ? memberById.get(t.memberId) : undefined;
      const val = t.isTribal !== undefined ? t.isTribal : linkedM ? linkedM.category === 'ST' : undefined;
      setFarmerTribal((t.paddyFarmerId || t.farmerName).trim().toLowerCase(), val);
    });

    let tribalFarmerCount = 0;
    let nonTribalFarmerCount = 0;
    farmerTribalMap.forEach(v => {
      if (v === true) tribalFarmerCount++;
      else if (v === false) nonTribalFarmerCount++;
    });

    const linkedMemberIds = new Set(allInSeason.filter(t => t.memberId).map(t => t.memberId!));
    const totalBags = allInSeason.reduce((s, t) => s + (Number(t.bags) || 0), 0);
    const totalWeightQtl = allInSeason.reduce((s, t) => s + (Number(t.weightQtl) || 0), 0);
    const totalGross = allInSeason.reduce((s, t) => s + (Number(t.grossAmount) || 0), 0);
    const totalPaid = allInSeason.reduce((s, t) => s + (Number(t.paidAmount) || 0), 0);
    const totalPending = Math.max(0, totalGross - totalPaid);
    return {
      farmerCount: farmerTribalMap.size,
      tribalFarmerCount,
      nonTribalFarmerCount,
      linkedMemberCount: linkedMemberIds.size,
      tokenCount: allInSeason.length,
      totalBags,
      totalWeightQtl,
      totalGross,
      totalPaid,
      totalPending
    };
  }, [members, paddyTokens, paddyFarmerProfiles, selectedSeason]);

  const memberDropdownResults = useMemo(() => {
    const q = memberLookupSearch.trim().toLowerCase();
    if (!q) return [];
    return members
      .filter(m =>
        m.name.toLowerCase().includes(q) ||
        (m.nameEn || '').toLowerCase().includes(q) ||
        m.memberNo.toLowerCase().includes(q) ||
        (m.paddyFarmerId || '').toLowerCase().includes(q) ||
        (m.farmerId || '').toLowerCase().includes(q) ||
        (m.mobile || '').includes(q)
      )
      .slice(0, 8);
  }, [members, memberLookupSearch]);

  const handleSelectMemberForToken = (m: Member) => {
    setTkMemberId(m.id);
    setTkMemberNo(m.memberNo);
    setTkFarmerName(m.name);
    setTkFarmerNameEn(m.nameEn || '');
    setTkVillage(m.village);
    setTkVillageEn(m.villageEn || '');
    setTkTribalStatus(m.category === 'ST' ? 'tribal' : 'non_tribal');
    setTkMobile(m.mobile || '');
    setTkAadhar(m.aadhar || '');
    setTkBankAcc(m.bankAccountNo || '');
    if (m.paddyFarmerId) setTkPaddyFarmerId(m.paddyFarmerId);
    setMemberLookupSearch('');
  };

  const openNewTokenModal = () => {
    setEditingTokenId(null);
    setMemberLookupSearch('');
    setTkMemberId('');
    setTkMemberNo('');
    setTkPaddyFarmerId('');
    setTkFarmerName('');
    setTkFarmerNameEn('');
    setTkVillage('इळदा');
    setTkVillageEn('');
    setTkTribalStatus('');
    setTkMobile('');
    setTkAadhar('');
    setTkBankAcc('');
    setTkTokenNo('');
    setTkPurchaseDate(format(new Date(), 'yyyy-MM-dd'));
    setTkVariety('सामान्य (Common)');
    setTkBags('');
    setTkWeightQtl('');
    setTkRatePerQtl(String(seasonMspCommon));
    setTkGrossAmount('');
    setTkPaidAmount('0');
    setTkPaymentDate('');
    setTkUtrRef('');
    setTkRemarks('');
    setSyncPaddyIdToMember(true);
    setShowTokenModal(true);
  };

  const openEditTokenModal = (t: PaddyTokenRecord) => {
    setEditingTokenId(t.id);
    setMemberLookupSearch('');
    setTkMemberId(t.memberId || '');
    setTkMemberNo(t.memberNo || '');
    setTkPaddyFarmerId(t.paddyFarmerId);
    setTkFarmerName(t.farmerName);
    setTkFarmerNameEn(t.farmerNameEn || '');
    setTkVillage(t.village);
    setTkVillageEn('');
    setTkTribalStatus(t.isTribal === true ? 'tribal' : t.isTribal === false ? 'non_tribal' : '');
    setTkMobile(t.mobile || '');
    setTkAadhar(t.aadhar || '');
    setTkBankAcc(t.bankAccountNo || '');
    setTkTokenNo(t.tokenNumber);
    setTkPurchaseDate(t.purchaseDate);
    setTkVariety(t.paddyVariety || 'सामान्य (Common)');
    setTkBags(String(t.bags));
    setTkWeightQtl(String(t.weightQtl));
    setTkRatePerQtl(String(t.ratePerQtl));
    setTkGrossAmount(String(t.grossAmount));
    setTkPaidAmount(String(t.paidAmount));
    setTkPaymentDate(t.paymentDate || '');
    setTkUtrRef(t.utrOrRef || '');
    setTkRemarks(t.remarks || '');
    setShowTokenModal(true);
  };

  const updateWeightOrRate = (nextWeight: string, nextRate: string) => {
    setTkWeightQtl(nextWeight);
    setTkRatePerQtl(nextRate);
    const w = parseNum(nextWeight);
    const r = parseNum(nextRate);
    if (w > 0 && r > 0) {
      setTkGrossAmount(String(Math.round(w * r)));
    }
  };

  const handleSaveToken = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tkFarmerName.trim() || !tkTokenNo.trim()) {
      alert('शेतकऱ्याचे नाव आणि टोकन क्रमांक आवश्यक आहे.');
      return;
    }
    const targetSeason = selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason;
    const bags = Math.max(0, Math.round(parseNum(tkBags)));
    const weightQtl = Math.max(0, parseNum(tkWeightQtl));
    const ratePerQtl = Math.max(0, parseNum(tkRatePerQtl));
    const grossAmount = Math.max(0, Math.round(parseNum(tkGrossAmount) || weightQtl * ratePerQtl));
    const paidAmount = Math.max(0, Math.round(parseNum(tkPaidAmount)));
    const paymentStatus: PaddyTokenRecord['paymentStatus'] =
      grossAmount > 0 && paidAmount >= grossAmount ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Pending';

    // Auto-match member if not explicitly selected
    const matched = tkMemberId
      ? members.find(m => m.id === tkMemberId)
      : memberMatchLookup.findMatch(
          tkPaddyFarmerId,
          tkAadhar,
          tkBankAcc,
          tkFarmerName,
          tkVillage,
          undefined,
          tkMobile,
          tkFarmerNameEn,
          tkVillageEn
        );

    const resolvedIsTribal =
      tkTribalStatus === 'tribal'
        ? true
        : tkTribalStatus === 'non_tribal'
        ? false
        : matched
        ? matched.category === 'ST'
        : undefined;
    const resolvedCategory =
      resolvedIsTribal === true ? 'आदिवासी (ST)' : resolvedIsTribal === false ? 'गैर-आदिवासी' : undefined;
    const resolvedNameEn =
      tkFarmerNameEn.trim() || (isAsciiEnglishText(tkFarmerName) ? tkFarmerName.trim() : '') || matched?.nameEn || undefined;

    const payload: PaddyTokenRecord = {
      id: editingTokenId || `ptok_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      season: targetSeason,
      paddyFarmerId: tkPaddyFarmerId.trim() || tkTokenNo.trim(),
      govtFarmerId: matched?.farmerId || undefined,
      memberId: matched?.id || undefined,
      memberNo: matched?.memberNo || tkMemberNo || undefined,
      farmerName: tkFarmerName.trim(),
      farmerNameEn: resolvedNameEn,
      village: tkVillage.trim() || 'इळदा',
      mobile: tkMobile.trim() || undefined,
      aadhar: tkAadhar.trim() || undefined,
      bankAccountNo: tkBankAcc.trim() || undefined,
      isTribal: resolvedIsTribal,
      farmerCategory: resolvedCategory,
      tokenNumber: tkTokenNo.trim(),
      purchaseDate: tkPurchaseDate,
      paddyVariety: tkVariety.trim() || undefined,
      bags,
      weightQtl,
      ratePerQtl,
      grossAmount,
      paidAmount,
      paymentDate: paidAmount > 0 ? (tkPaymentDate || format(new Date(), 'yyyy-MM-dd')) : undefined,
      paymentStatus,
      utrOrRef: tkUtrRef.trim() || undefined,
      remarks: tkRemarks.trim() || undefined,
      timestamp: Date.now()
    };

    if (editingTokenId) updatePaddyToken(payload);
    else addPaddyToken(payload);

    if (matched && syncPaddyIdToMember) {
      const trimmedPid = tkPaddyFarmerId.trim();
      const updatedMember: Member = { ...matched };
      let changed = false;
      if (trimmedPid && !matched.paddyFarmerId) {
        updatedMember.paddyFarmerId = trimmedPid;
        changed = true;
      }
      if (trimmedPid && !matched.farmerId) {
        updatedMember.farmerId = trimmedPid;
        changed = true;
      }
      if (resolvedNameEn && !matched.nameEn) {
        updatedMember.nameEn = resolvedNameEn;
        changed = true;
      }
      if (tkVillageEn.trim() && !matched.villageEn) {
        updatedMember.villageEn = tkVillageEn.trim();
        changed = true;
      }
      if (changed) updateMember(updatedMember);
    }

    setShowTokenModal(false);
  };

  const handleMarkTokenPaid = (t: PaddyTokenRecord) => {
    updatePaddyToken({
      ...t,
      paidAmount: t.grossAmount,
      paymentDate: format(new Date(), 'yyyy-MM-dd'),
      paymentStatus: 'Paid',
      timestamp: Date.now()
    });
  };

  const handleDownloadTokenTemplate = () => {
    const headers = [
      'PaddyFarmerID',
      'GovtFarmerID',
      'FarmerName',
      'NameEn',
      'Village',
      'VillageEn',
      'TribalStatus',
      'GutNo',
      'KhataNo',
      'SatbaraVillage',
      'TotalAreaHa',
      'PaddyAreaHa',
      'Mobile',
      'Aadhar',
      'BankAccountNo',
      'TokenNo',
      'PurchaseDate',
      'Variety',
      'Bags',
      'WeightQtl',
      'RatePerQtl',
      'GrossAmount',
      'PaidAmount',
      'PaymentDate',
      'UTR',
      'Remarks'
    ];
    // Sample 1 + Sample 2 demonstrate Option 2: separate rows for multiple 7/12 extracts of the same farmer
    const sample1 = [
      'MH-PADDY-10025',
      '987654321012',
      'सुजान इसर बागडेरीया',
      'Sujan Isar Bagderiya',
      'इळदा',
      'Ilada',
      'आदिवासी',
      '124/1',
      '45',
      'इळदा',
      '1.20',
      '1.00',
      '9876543210',
      '123456789012',
      '02003020001234',
      'TK-2501',
      '15-12-2025',
      'सामान्य (Common)',
      '50',
      '20.00',
      String(seasonMspCommon),
      String(Math.round(20 * seasonMspCommon)),
      String(Math.round(20 * seasonMspCommon)),
      '22-12-2025',
      'PFMS998877',
      'DBT पूर्ण (७/१२ क्र. १)'
    ];
    const sample2 = [
      'MH-PADDY-10025',
      '987654321012',
      'सुजान इसर बागडेरीया',
      'Sujan Isar Bagderiya',
      'इळदा',
      'Ilada',
      'आदिवासी',
      '85/2',
      '18',
      'बोरगाव',
      '0.75',
      '0.65',
      '9876543210',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'दुसरा ७/१२ गट (टोकन नाही)'
    ];
    const sample3 = [
      'MH-PADDY-10026',
      '',
      'रमेश शामराव पाटील',
      'Ramesh Shamrao Patil',
      'इळदा',
      'Ilada',
      'गैर-आदिवासी',
      '42/3',
      '12',
      'इळदा',
      '0.90',
      '0.80',
      '9822001122',
      '234567890123',
      '02003020005678',
      'TK-2502',
      '15-12-2025',
      'ग्रेड-A / अव्वल (Grade-A)',
      '40',
      '16.00',
      String(seasonMspGradeA),
      String(Math.round(16 * seasonMspGradeA)),
      '0',
      '',
      '',
      'प्रलंबित'
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, sample1, sample2, sample3]);
    ws['!cols'] = [
      { wch: 18 }, { wch: 16 }, { wch: 24 }, { wch: 24 }, { wch: 14 }, { wch: 14 },
      { wch: 16 }, { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 12 }, { wch: 12 },
      { wch: 14 }, { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 14 },
      { wch: 18 }, { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 14 },
      { wch: 14 }, { wch: 14 }, { wch: 22 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Mahamandal_Tokens');
    XLSX.writeFile(wb, 'Mahamandal_Paddy_Tokens_Template.xlsx');
  };

  const handleImportMahamandalExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1 });
      if (!rows || rows.length < 2) {
        alert('Excel फाईलमध्ये डेटा रिकामा आहे.');
        e.target.value = '';
        return;
      }

      const headers = (rows[0] as any[]).map(h => String(h || '').trim().toLowerCase());
      // Exact header match first, then substring match so 'farmername' doesn't swallow 'farmernameen'
      const findCol = (candidates: string[]) => {
        for (const c of candidates) {
          const exactIdx = headers.findIndex(h => h === c);
          if (exactIdx !== -1) return exactIdx;
        }
        for (const c of candidates) {
          const partialIdx = headers.findIndex(h => h.includes(c));
          if (partialIdx !== -1) return partialIdx;
        }
        return -1;
      };

      const idxMemberNo = findCol(['memberno', 'member no', 'सभासद क्र.', 'सभासद क्र']);
      const idxPaddyId = findCol(['paddyfarmerid', 'paddy farmer id', 'mahamandal id', 'procurement id', 'किसान आयडी', 'महामंडळ id', 'mahamandal', 'महामंडळ', 'farmerid', 'farmer id', 'kisan id']);
      const idxGovtId = findCol(['govtfarmerid', 'govt farmer id', 'agristack', '७/१२ id', '7/12 id', '७/१२', '7/12']);
      const idxNameEn = findCol(['nameen', 'name (english)', 'farmernameen', 'farmer name en', 'farmer name (english)', 'english name', 'englishname', 'इंग्रजी नाव']);
      const idxName = findCol(['farmername', 'farmer name', 'शेतकऱ्याचे नाव', 'शेतकरी नाव', 'नाव (मराठी)', 'नाव', 'name']);
      const idxVillageEn = findCol(['villageen', 'village (english)', 'village en', 'english village', 'गावाचे इंग्रजी नाव']);
      const idxVillage = findCol(['village', 'गाव', 'city']);
      const idxTribal = findCol(['tribalstatus', 'tribal status', 'tribal', 'is tribal', 'istribal', 'आदिवासी', 'आदि / गैर-आदि', 'प्रवर्ग', 'caste', 'category']);
      const idxGutNo = findCol(['gutno', 'gut no', 'surveyno', 'survey no', 'gat no', 'gatno', '7/12 no', 'satbara', 'गट क्र.', 'गट क्र', 'सर्व्हे क्र', 'सातबारा']);
      const idxKhataNo = findCol(['khatano', 'khata no', '8a', '८-अ', 'खाते क्र.', 'खाते क्र', 'खाता क्र']);
      const idxSatbaraVillage = findCol(['satbaravillage', 'landvillage', 'satbara village', '७/१२ गाव', 'जमीन गाव', 'शिवार']);
      const idxTotalHa = findCol(['totalareaha', 'total area ha', 'total ha', 'total area', 'एकूण हेक्टर', 'एकूण आराजी']);
      const idxPaddyHa = findCol(['paddyareaha', 'paddy area ha', 'paddy ha', 'paddy area', 'sownarea', 'croparea', 'धान क्षेत्र', 'धान हेक्टर', 'धान आराजी', 'areaha', 'area ha', 'hectare', 'आराजी', 'हेक्टर']);
      const idxMobile = findCol(['mobile', 'phone', 'मोबाईल']);
      const idxAadhar = findCol(['aadhar', 'aadhaar', 'uid', 'आधार']);
      const idxBank = findCol(['bankaccountno', 'bank account', 'bank acc', 'बँक खाते', 'account no']);
      const idxToken = findCol(['tokenno', 'token no', 'token number', 'टोकन', 'receipt']);
      const idxDate = findCol(['purchasedate', 'purchase date', 'date', 'दिनांक', 'तारीख']);
      const idxVariety = findCol(['variety', 'grade', 'धान प्रकार', 'प्रकार']);
      const idxBags = findCol(['bags', 'पोती', 'पोते']);
      const idxWeight = findCol(['weightqtl', 'weight', 'qtl', 'quantity', 'वजन', 'क्विंटल']);
      const idxRate = findCol(['rateperqtl', 'rate', 'msp', 'दर']);
      const idxGross = findCol(['grossamount', 'gross', 'total amount', 'amount', 'रक्कम', 'देय']);
      const idxPaid = findCol(['paidamount', 'paid', 'जमा रक्कम', 'जमा']);
      const idxPayDate = findCol(['paymentdate', 'payment date', 'जमा तारीख']);
      const idxPayStatus = findCol(['paymentstatus', 'payment status', 'status', 'स्थिती']);
      const idxUtr = findCol(['utr', 'ref', 'संदर्भ']);
      const idxRemarks = findCol(['remarks', 'note', 'शेरा']);

      const effectiveNameIdx = idxName !== -1 ? idxName : idxNameEn;
      const effectiveVillageIdx = idxVillage !== -1 ? idxVillage : idxVillageEn;

      if (effectiveNameIdx === -1 && idxMemberNo === -1) {
        alert("Excel मध्ये 'FarmerName' / 'नाव' किंवा 'MemberNo' हा कॉलम सापडला नाही.");
        e.target.value = '';
        return;
      }

      const targetSeason = selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason;
      const profileMap = new Map<string, PaddyFarmerProfile>();
      const profileByPaddyIdInBatch = new Map<string, PaddyFarmerProfile>();
      const newTokens: PaddyTokenRecord[] = [];
      const memberUpdatesMap = new Map<string, {
        memberId: string;
        farmerId?: string;
        paddyFarmerId?: string;
        nameEn?: string;
        villageEn?: string;
      }>();
      let linkedCount = 0;
      let nonMemberCount = 0;
      let farmerIdFilledCount = 0;
      let nameEnFilledCount = 0;
      let tribalRowCount = 0;
      let nonTribalRowCount = 0;
      let satbaraRowCount = 0;

      for (let r = 1; r < rows.length; r++) {
        const row = rows[r] as any[];
        if (!row || row.every(c => c === undefined || c === null || String(c).trim() === '')) continue;

        const memberNoCell = idxMemberNo !== -1 ? String(row[idxMemberNo] || '').trim() : '';
        const rawNameCell = effectiveNameIdx !== -1 ? String(row[effectiveNameIdx] || '').trim() : '';

        const explicitNameEn = idxNameEn !== -1 ? String(row[idxNameEn] || '').trim() : '';
        const detectedNameEn = explicitNameEn || (isAsciiEnglishText(rawNameCell) ? rawNameCell : '');

        const rawVillage = effectiveVillageIdx !== -1 ? String(row[effectiveVillageIdx] || '').trim() : '';
        const explicitVillageEn = idxVillageEn !== -1 ? String(row[idxVillageEn] || '').trim() : '';
        const detectedVillageEn = explicitVillageEn || (isAsciiEnglishText(rawVillage) ? rawVillage : '');

        const paddyFarmerId = idxPaddyId !== -1 ? String(row[idxPaddyId] || '').trim() : '';
        const govtFarmerId = idxGovtId !== -1 ? String(row[idxGovtId] || '').trim() : '';
        const mobile = idxMobile !== -1 ? String(row[idxMobile] || '').trim() : '';
        const aadhar = idxAadhar !== -1 ? String(row[idxAadhar] || '').trim() : '';
        const bankAcc = idxBank !== -1 ? String(row[idxBank] || '').trim() : '';

        const matchedMember = memberMatchLookup.findMatch(
          paddyFarmerId,
          aadhar,
          bankAcc,
          rawNameCell,
          rawVillage,
          govtFarmerId,
          mobile,
          detectedNameEn,
          detectedVillageEn,
          memberNoCell
        );

        const prevByPid = paddyFarmerId ? profileByPaddyIdInBatch.get(normalizeText(paddyFarmerId)) : undefined;
        const storedByPid = paddyFarmerId
          ? paddyFarmerProfiles.find(p => p.season === targetSeason && normalizeText(p.paddyFarmerId) === normalizeText(paddyFarmerId))
          : undefined;
        const rawName = rawNameCell || matchedMember?.name || prevByPid?.name || storedByPid?.name || '';
        if (!rawName) continue;

        const tribalParsed = parseTribalStatus(
          idxTribal !== -1 ? row[idxTribal] : '',
          matchedMember
        );
        if (tribalParsed.isTribal === true) tribalRowCount++;
        else if (tribalParsed.isTribal === false) nonTribalRowCount++;

        if (matchedMember) {
          linkedCount++;
          if (saveMatchedPaddyIdToMembers) {
            const existingUpd: {
              memberId: string;
              farmerId?: string;
              paddyFarmerId?: string;
              nameEn?: string;
              villageEn?: string;
            } = memberUpdatesMap.get(matchedMember.id) || { memberId: matchedMember.id };
            const shouldOverwrite = overwriteExistingFarmerIds;
            const farmerIdCandidate =
              govtFarmerId ||
              (!matchedMember.farmerId || (shouldOverwrite && matchedMember.farmerId === matchedMember.paddyFarmerId)
                ? paddyFarmerId
                : '');
            let touched = memberUpdatesMap.has(matchedMember.id);

            if (paddyFarmerId && (!matchedMember.paddyFarmerId || (shouldOverwrite && paddyFarmerId !== matchedMember.paddyFarmerId)) && !existingUpd.paddyFarmerId) {
              existingUpd.paddyFarmerId = paddyFarmerId;
              touched = true;
            }
            if (farmerIdCandidate && (!matchedMember.farmerId || (shouldOverwrite && farmerIdCandidate !== matchedMember.farmerId)) && !existingUpd.farmerId) {
              existingUpd.farmerId = farmerIdCandidate;
              farmerIdFilledCount++;
              touched = true;
            }
            if (detectedNameEn && !matchedMember.nameEn && !existingUpd.nameEn) {
              existingUpd.nameEn = detectedNameEn;
              nameEnFilledCount++;
              touched = true;
            }
            if (detectedVillageEn && !matchedMember.villageEn && !existingUpd.villageEn) {
              existingUpd.villageEn = detectedVillageEn;
              touched = true;
            }
            if (touched) {
              memberUpdatesMap.set(matchedMember.id, existingUpd);
            }
          }
        } else {
          nonMemberCount++;
        }

        const displayName =
          isAsciiEnglishText(rawName) && matchedMember?.name ? matchedMember.name : rawName;
        const displayVillage =
          (isAsciiEnglishText(rawVillage) && matchedMember?.village ? matchedMember.village : rawVillage) ||
          matchedMember?.village ||
          prevByPid?.village ||
          'इळदा';
        const effectivePaddyId =
          paddyFarmerId ||
          makeFallbackFarmerId(matchedMember, govtFarmerId, displayName, displayVillage, mobile);
        const resolvedNameEn = detectedNameEn || matchedMember?.nameEn || undefined;
        const resolvedVillageEn = detectedVillageEn || matchedMember?.villageEn || undefined;
        const resolvedGovtId = govtFarmerId || matchedMember?.farmerId || undefined;

        const tokenNo = idxToken !== -1 ? String(row[idxToken] || '').trim() : '';
        const varietyStr = idxVariety !== -1 ? String(row[idxVariety] || '').trim() : '';
        const bags = idxBags !== -1 ? Math.round(parseNum(row[idxBags])) : 0;
        const weightQtl = idxWeight !== -1 ? parseNum(row[idxWeight]) : 0;
        const seasonDefaultRate = resolveMspForVariety(varietyStr);
        const parsedRate = idxRate !== -1 ? parseNum(row[idxRate]) : 0;
        const ratePerQtl = parsedRate > 0 ? parsedRate : seasonDefaultRate;
        const grossAmount =
          idxGross !== -1 && parseNum(row[idxGross]) > 0
            ? Math.round(parseNum(row[idxGross]))
            : Math.round(weightQtl * ratePerQtl);
        let paidAmount = idxPaid !== -1 ? Math.round(parseNum(row[idxPaid])) : 0;
        const rawStatusStr = idxPayStatus !== -1 ? String(row[idxPayStatus] || '').trim().toLowerCase() : '';
        if (paidAmount === 0 && grossAmount > 0 && /paid|पूर्ण|जमा|completed|done/.test(rawStatusStr)) {
          paidAmount = grossAmount;
        }
        const hasTokenData = Boolean(tokenNo || weightQtl > 0 || bags > 0 || grossAmount > 0);

        // Option 2 Multi-7/12 Parsing: collect & merge separate 7/12 rows belonging to this farmer
        const gutNo = idxGutNo !== -1 ? String(row[idxGutNo] || '').trim() : '';
        const khataNo = idxKhataNo !== -1 ? String(row[idxKhataNo] || '').trim() : '';
        const satbaraVillage =
          (idxSatbaraVillage !== -1 ? String(row[idxSatbaraVillage] || '').trim() : '') || displayVillage;
        const parsedTotalHa = idxTotalHa !== -1 ? parseNum(row[idxTotalHa]) : 0;
        const parsedPaddyHa = idxPaddyHa !== -1 ? parseNum(row[idxPaddyHa]) : 0;
        const paddyAreaHa = parsedPaddyHa > 0 ? Number(parsedPaddyHa.toFixed(2)) : Number(parsedTotalHa.toFixed(2));
        const totalAreaHa = parsedTotalHa > 0 ? Number(parsedTotalHa.toFixed(2)) : paddyAreaHa;

        const profileKey = `${targetSeason}_${effectivePaddyId.trim().toLowerCase()}`;
        const existingInMap = profileMap.get(profileKey);
        const currentSatbaraList = existingInMap?.satbaraList || [];

        let incomingSatbara: PaddySatbaraEntry[] = [];
        if (gutNo) {
          incomingSatbara = [{
            id: `sat_${Date.now()}_${r}`,
            village: satbaraVillage,
            khataNo: khataNo || undefined,
            gutNo,
            totalAreaHa,
            paddyAreaHa
          }];
          satbaraRowCount++;
        } else if (!hasTokenData && (paddyAreaHa > 0 || totalAreaHa > 0)) {
          incomingSatbara = [{
            id: `sat_${Date.now()}_${r}`,
            village: satbaraVillage,
            khataNo: khataNo || undefined,
            gutNo: `७/१२-${currentSatbaraList.length + 1}`,
            totalAreaHa,
            paddyAreaHa
          }];
          satbaraRowCount++;
        } else if (hasTokenData && (paddyAreaHa > 0 || totalAreaHa > 0) && currentSatbaraList.length === 0) {
          incomingSatbara = [{
            id: `sat_${Date.now()}_${r}`,
            village: satbaraVillage,
            khataNo: khataNo || undefined,
            gutNo: 'मुख्य ७/१२',
            totalAreaHa,
            paddyAreaHa
          }];
          satbaraRowCount++;
        }

        const mergedSatbara = mergeSatbaraLists(currentSatbaraList, incomingSatbara);
        const areaTotals = mergedSatbara.length > 0 ? computeSatbaraTotals(mergedSatbara) : null;

        const nextProfile: PaddyFarmerProfile = {
          id: existingInMap?.id || `pprof_${targetSeason}_${effectivePaddyId}`,
          season: targetSeason,
          paddyFarmerId: effectivePaddyId,
          memberId: matchedMember?.id || existingInMap?.memberId,
          memberNo: matchedMember?.memberNo || existingInMap?.memberNo,
          name: existingInMap?.name || displayName,
          nameEn: resolvedNameEn || existingInMap?.nameEn,
          village: existingInMap?.village || displayVillage,
          villageEn: resolvedVillageEn || existingInMap?.villageEn,
          isTribal: tribalParsed.isTribal !== undefined ? tribalParsed.isTribal : existingInMap?.isTribal,
          farmerCategory: tribalParsed.farmerCategory || existingInMap?.farmerCategory,
          mobile: mobile || matchedMember?.mobile || existingInMap?.mobile || undefined,
          aadhar: aadhar || existingInMap?.aadhar || undefined,
          bankAccountNo: bankAcc || matchedMember?.bankAccountNo || existingInMap?.bankAccountNo || undefined,
          govtFarmerId: resolvedGovtId || existingInMap?.govtFarmerId,
          satbaraList: mergedSatbara.length > 0 ? mergedSatbara : existingInMap?.satbaraList,
          totalPaddyAreaHa: areaTotals ? areaTotals.totalPaddyAreaHa : existingInMap?.totalPaddyAreaHa,
          totalLandAreaHa: areaTotals ? areaTotals.totalLandAreaHa : existingInMap?.totalLandAreaHa,
          registeredAcres: areaTotals ? areaTotals.registeredAcres : existingInMap?.registeredAcres,
          timestamp: Date.now()
        };

        profileMap.set(profileKey, nextProfile);
        if (paddyFarmerId) profileByPaddyIdInBatch.set(normalizeText(paddyFarmerId), nextProfile);

        // Only add a token record if token number or weight/bags/amount exist
        if (hasTokenData) {
          const paymentStatus: PaddyTokenRecord['paymentStatus'] =
            grossAmount > 0 && paidAmount >= grossAmount ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Pending';
          const purchaseDateIso = idxDate !== -1 ? parseExcelDateToISO(row[idxDate]) : format(new Date(), 'yyyy-MM-dd');

          newTokens.push({
            id: `ptok_${Date.now()}_${r}`,
            season: targetSeason,
            paddyFarmerId: effectivePaddyId,
            govtFarmerId: resolvedGovtId,
            memberId: matchedMember?.id,
            memberNo: matchedMember?.memberNo,
            farmerName: displayName,
            farmerNameEn: resolvedNameEn,
            village: displayVillage,
            mobile: mobile || matchedMember?.mobile || undefined,
            aadhar: aadhar || undefined,
            bankAccountNo: bankAcc || matchedMember?.bankAccountNo || undefined,
            isTribal: tribalParsed.isTribal,
            farmerCategory: tribalParsed.farmerCategory,
            tokenNumber: tokenNo || `AUTO-${purchaseDateIso.replace(/-/g, '')}-${r}`,
            purchaseDate: purchaseDateIso,
            paddyVariety: varietyStr || undefined,
            bags,
            weightQtl,
            ratePerQtl,
            grossAmount,
            paidAmount,
            paymentDate: paidAmount > 0 && idxPayDate !== -1 ? parseExcelDateToISO(row[idxPayDate]) : undefined,
            paymentStatus,
            utrOrRef: idxUtr !== -1 ? String(row[idxUtr] || '').trim() || undefined : undefined,
            remarks: idxRemarks !== -1 ? String(row[idxRemarks] || '').trim() || undefined : undefined,
            timestamp: Date.now()
          });
        }
      }

      const newProfiles = Array.from(profileMap.values());
      const memberUpdates = Array.from(memberUpdatesMap.values());
      importPaddyTokensAndProfiles(newProfiles, newTokens, memberUpdates, {
        overwriteExistingIds: saveMatchedPaddyIdToMembers && overwriteExistingFarmerIds
      });
      setImportSummary(
        `हंगाम ${targetSeason}: एकूण ${newProfiles.length} अद्वितीय शेतकरी प्रोफाईल्स (${satbaraRowCount} ७/१२ नोंदी) व ${newTokens.length} टोकन नोंदी इम्पोर्ट झाल्या (${linkedCount} ओळी सभासद लिंक, ${nonMemberCount} बिगर-सभासद | आदिवासी: ${tribalRowCount}, गैर-आदिवासी: ${nonTribalRowCount} | ${farmerIdFilledCount} सभासदांचे Farmer ID ${overwriteExistingFarmerIds ? 'अपडेट' : 'जतन'} व ${nameEnFilledCount} इंग्रजी नाव जतन).`
      );
    } catch (err) {
      console.error('Import failed:', err);
      alert('Excel फाईल वाचताना त्रुटी आली. कृपया फॉरमॅट तपासा.');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportTokensExcel = async () => {
    const wb = XLSXStyle.utils.book_new();

    const wsTokens = buildGenericStyledSheet({
      title: 'शेतकरीनिहाय धान खरेदी टोकन व पेमेंट ट्रॅकर',
      subtitle: `हंगाम: ${selectedSeason} | तारीख: ${format(new Date(), 'dd-MM-yyyy')}`,
      headers: [
        'अ.क्र.', 'महामंडळ Farmer ID', 'सभासद क्र.', 'शेतकऱ्याचे नाव', 'इंग्रजी नाव', 'गाव', 'प्रवर्ग (आदि/गैर-आदि)',
        'टोकन क्र.', 'खरेदी दिनांक', 'पोती', 'वजन (Qtl)', 'दर (₹)',
        'एकूण देय (₹)', 'जमा रक्कम (₹)', 'येणे बाकी (₹)', 'पेमेंट स्थिती', 'UTR / संदर्भ'
      ],
      rows: seasonTokens.map((t, idx) => [
        idx + 1,
        t.paddyFarmerId,
        t.memberNo || 'बिगर-सभासद',
        t.farmerName,
        t.farmerNameEn || '-',
        t.village,
        t.isTribal === true ? 'आदिवासी' : t.isTribal === false ? 'गैर-आदिवासी' : '-',
        t.tokenNumber,
        fmtDate(t.purchaseDate),
        t.bags,
        Number((t.weightQtl || 0).toFixed(2)),
        t.ratePerQtl,
        t.grossAmount,
        t.paidAmount,
        Math.max(0, t.grossAmount - t.paidAmount),
        t.paymentStatus === 'Paid' ? 'पूर्ण जमा (Paid)' : t.paymentStatus === 'Partial' ? 'अंशतः जमा' : 'प्रलंबित (Pending)',
        t.utrOrRef || '-'
      ]),
      totalsRow: [
        '', '', '', `एकूण (${seasonTokens.length} टोकन)`, '', '', '', '', '',
        seasonTokens.reduce((s, t) => s + t.bags, 0),
        Number(seasonTokens.reduce((s, t) => s + t.weightQtl, 0).toFixed(2)),
        '',
        seasonTokens.reduce((s, t) => s + t.grossAmount, 0),
        seasonTokens.reduce((s, t) => s + t.paidAmount, 0),
        seasonTokens.reduce((s, t) => s + Math.max(0, t.grossAmount - t.paidAmount), 0),
        '', ''
      ],
      alignments: ['center', 'center', 'center', 'left', 'left', 'center', 'center', 'center', 'center', 'right', 'right', 'right', 'right', 'right', 'right', 'center', 'center'],
      colWidths: [7, 18, 13, 24, 22, 13, 16, 14, 12, 10, 12, 10, 15, 15, 15, 16, 18]
    });

    const wsFarmers = buildGenericStyledSheet({
      title: 'महामंडळ शेतकरीनिहाय धान विक्री व ७/१२ आराजी गोषवारा',
      subtitle: `हंगाम: ${selectedSeason}`,
      headers: [
        'अ.क्र.', 'महामंडळ Farmer ID', 'प्रकार / सभासद क्र.', 'शेतकऱ्याचे नाव', 'इंग्रजी नाव', 'गाव', 'प्रवर्ग (आदि/गैर-आदि)',
        '७/१२ संख्या', 'गट क्र. तपशील', 'एकूण जमीन (Ha.R)', 'धान आराजी (Ha.R)', 'मर्यादा (Qtl)',
        'एकूण टोकन', 'एकूण पोती', 'एकूण वजन (Qtl)', 'शिल्लक मर्यादा (Qtl)', 'एकूण देय (₹)', 'जमा रक्कम (₹)', 'येणे बाकी (₹)'
      ],
      rows: farmerAggregates.map((f, idx) => {
        const limitQtl = seasonLimitPerHa > 0 && f.totalPaddyAreaHa > 0 ? Number((f.totalPaddyAreaHa * seasonLimitPerHa).toFixed(2)) : 0;
        const remQtl = limitQtl > 0 ? Number((limitQtl - f.totalWeightQtl).toFixed(2)) : 0;
        return [
          idx + 1,
          f.paddyFarmerId,
          f.memberNo ? `सभासद (${f.memberNo})` : 'बिगर-सभासद',
          f.name,
          f.nameEn || '-',
          f.village,
          f.isTribal === true ? 'आदिवासी' : f.isTribal === false ? 'गैर-आदिवासी' : '-',
          f.satbaraList.length,
          f.satbaraList.map(s => `${s.gutNo} (${s.paddyAreaHa.toFixed(2)})`).join(', ') || '-',
          f.totalLandAreaHa > 0 ? Number(f.totalLandAreaHa.toFixed(2)) : 0,
          f.totalPaddyAreaHa > 0 ? Number(f.totalPaddyAreaHa.toFixed(2)) : 0,
          limitQtl > 0 ? limitQtl : '-',
          f.tokenCount,
          f.totalBags,
          Number(f.totalWeightQtl.toFixed(2)),
          limitQtl > 0 ? remQtl : '-',
          f.totalGross,
          f.totalPaid,
          Math.max(0, f.totalGross - f.totalPaid)
        ];
      }),
      totalsRow: [
        '', '', '', `एकूण (${farmerAggregates.length} शेतकरी)`, '', '', '',
        farmerAggregates.reduce((s, f) => s + f.satbaraList.length, 0),
        '',
        sumHectareR(farmerAggregates.map(f => f.totalLandAreaHa)),
        sumHectareR(farmerAggregates.map(f => f.totalPaddyAreaHa)),
        seasonLimitPerHa > 0
          ? Number((sumHectareR(farmerAggregates.map(f => f.totalPaddyAreaHa)) * seasonLimitPerHa).toFixed(2))
          : '',
        farmerAggregates.reduce((s, f) => s + f.tokenCount, 0),
        farmerAggregates.reduce((s, f) => s + f.totalBags, 0),
        Number(farmerAggregates.reduce((s, f) => s + f.totalWeightQtl, 0).toFixed(2)),
        '',
        farmerAggregates.reduce((s, f) => s + f.totalGross, 0),
        farmerAggregates.reduce((s, f) => s + f.totalPaid, 0),
        farmerAggregates.reduce((s, f) => s + Math.max(0, f.totalGross - f.totalPaid), 0)
      ],
      alignments: ['center', 'center', 'center', 'left', 'left', 'center', 'center', 'center', 'left', 'right', 'right', 'right', 'center', 'right', 'right', 'right', 'right', 'right', 'right'],
      colWidths: [7, 20, 18, 24, 22, 14, 16, 11, 28, 15, 15, 13, 12, 12, 14, 15, 15, 15, 15]
    });

    XLSXStyle.utils.book_append_sheet(wb, wsTokens, 'Paddy_Tokens_List');
    XLSXStyle.utils.book_append_sheet(wb, wsFarmers, 'Farmer_Wise_Summary');

    const satbaraRows: Array<Array<string | number>> = [];
    farmerAggregates.forEach(f => {
      f.satbaraList.forEach(s => {
        satbaraRows.push([
          satbaraRows.length + 1,
          f.season,
          f.paddyFarmerId,
          f.name,
          s.village || f.village,
          s.khataNo || '-',
          s.gutNo,
          Number((s.totalAreaHa || s.paddyAreaHa || 0).toFixed(2)),
          Number((s.paddyAreaHa || 0).toFixed(2))
        ]);
      });
    });

    if (satbaraRows.length > 0) {
      const wsSatbara = buildGenericStyledSheet({
        title: 'शेतकरीनिहाय ७/१२ गट व हेक्टर.आर आराजी तपशील',
        subtitle: `हंगाम: ${selectedSeason} | एकूण ७/१२ नोंदी: ${satbaraRows.length}`,
        headers: [
          'अ.क्र.', 'हंगाम', 'महामंडळ Farmer ID', 'शेतकऱ्याचे नाव', '७/१२ गाव',
          'खाते क्र.', 'गट / सर्व्हे क्र.', 'एकूण जमीन (Ha.R)', 'धान आराजी (Ha.R)'
        ],
        rows: satbaraRows,
        totalsRow: [
          '', '', '', `एकूण (${satbaraRows.length} गट)`, '', '', '',
          sumHectareR(satbaraRows.map(r => Number(r[7]))),
          sumHectareR(satbaraRows.map(r => Number(r[8])))
        ],
        alignments: ['center', 'center', 'center', 'left', 'center', 'center', 'center', 'right', 'right'],
        colWidths: [7, 10, 20, 26, 15, 12, 16, 16, 16]
      });
      XLSXStyle.utils.book_append_sheet(wb, wsSatbara, 'Farmer_7_12_Details');
    }

    await saveWorkbookBlob(wb, `Paddy_Farmer_Tokens_${selectedSeason}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  };

  return (
    <div className="p-4 md:p-6 pb-24 space-y-5">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700">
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
              धान कमिशन बिल व शेतकरी टोकन ट्रॅकर
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              संस्थेचे कमिशन/हमाली/वाहतूक हिशोब व महामंडळ शेतकरी ID नुसार स्वतंत्र हंगामनिहाय टोकन पेमेंट ट्रॅकर
            </p>
          </div>
        </div>

        {/* Season Selector & Main Tabs */}
        <div className="flex flex-wrap items-center gap-3">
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

          <div className="flex p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setMainTab('commission')}
              className={`px-3.5 py-1.5 rounded-lg text-xs md:text-sm font-bold flex items-center gap-1.5 transition ${
                mainTab === 'commission'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Coins size={15} /> कमिशन व बिल हिशोब
            </button>
            <button
              onClick={() => setMainTab('tokens')}
              className={`px-3.5 py-1.5 rounded-lg text-xs md:text-sm font-bold flex items-center gap-1.5 transition ${
                mainTab === 'tokens'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Users size={15} /> शेतकरी टोकन व पेमेंट
            </button>
          </div>
        </div>
      </div>

      {/* ===================== TAB 1: MILL & COMMISSION BILLING ===================== */}
      {mainTab === 'commission' && (
        <div className="space-y-5">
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
                  येथे सेव्ह केलेला शासकीय MSP दर टोकन नोंद, Excel Import व खरेदी गणकयंत्रात आपोआप लागू होतो.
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
                <div className="relative flex-1 max-w-xs">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="बिल क्र., पार्टी किंवा तपशील शोधा..."
                    value={billSearch}
                    onChange={e => setBillSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none"
                  />
                </div>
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

            <div className="overflow-x-auto max-h-[65vh]">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">दिनांक</th>
                    <th className="px-3 py-2.5">बिल क्र.</th>
                    <th className="px-3 py-2.5">बिल प्रकार</th>
                    <th className="px-3 py-2.5">पार्टी / महामंडळ / मिल</th>
                    <th className="px-3 py-2.5 text-right">बिल रक्कम</th>
                    <th className="px-3 py-2.5 text-right">जमा रक्कम</th>
                    <th className="px-3 py-2.5 text-right">TDS/कपात</th>
                    <th className="px-3 py-2.5 text-right">बाकी</th>
                    <th className="px-3 py-2.5 text-center">स्थिती</th>
                    <th className="px-3 py-2.5 text-right">कृती</th>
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
                            {b.status === 'Received' ? 'जमा पूर्ण' : b.status === 'Partial' ? 'अंशतः' : 'प्रलंबित'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {b.status !== 'Received' && (
                              <button
                                onClick={() => handleMarkBillReceived(b)}
                                className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded text-[11px] font-bold"
                                title="पूर्ण जमा नोंदवा"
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
                              onClick={() => { if (confirm('हे बिल काढून टाकायचे का?')) deletePaddySocietyBill(b.id); }}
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
      )}

      {/* ===================== TAB 2: FARMER TOKEN & PAYMENT TRACKER ===================== */}
      {mainTab === 'tokens' && (
        <div className="space-y-5">
          {/* Info Banner clarifying Govt vs Mahamandal Farmer ID */}
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl p-3.5 text-xs text-blue-900 dark:text-blue-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <b>महामंडळ Farmer ID स्वतंत्र संरक्षण:</b> हा विभाग फक्त <b>धान खरेदीसाठी महामंडळाने दिलेला Farmer ID</b> (`paddyFarmerId`) वापरतो — आपल्या सभासद प्रोफाईलवरील <b>शासकीय ७/१२ Farmer ID</b> (`farmerId`) ला कोणताही बदल होत नाही. तसेच सर्व टोकन हंगामनिहाय स्वतंत्र Cloud फाईलमध्ये जतन होतात.
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleDownloadTokenTemplate}
                className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 rounded-lg font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 flex items-center gap-1"
              >
                <Download size={14} /> Template
              </button>
              <button
                onClick={() => { setImportSummary(null); setShowImportModal(true); }}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center gap-1 shadow-sm"
              >
                <Upload size={14} /> महामंडळ यादी / टोकन Import
              </button>
              <button
                onClick={openNewTokenModal}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold flex items-center gap-1 shadow-sm"
              >
                <Plus size={14} /> नवीन टोकन नोंद
              </button>
              <button
                onClick={handleExportTokensExcel}
                className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-bold flex items-center gap-1 shadow-sm"
              >
                <FileSpreadsheet size={14} /> Excel Export
              </button>
            </div>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
              <div className="text-[11px] font-bold text-slate-500 uppercase">शेतकरी व टोकन</div>
              <div className="text-lg font-black text-slate-800 dark:text-white mt-1">
                {tokenSummaryKPI.farmerCount} <span className="text-xs font-semibold">शेतकरी</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                टोकन: {tokenSummaryKPI.tokenCount} | सभासद लिंक: {tokenSummaryKPI.linkedMemberCount}
              </div>
              {(tokenSummaryKPI.tribalFarmerCount > 0 || tokenSummaryKPI.nonTribalFarmerCount > 0) && (
                <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                  आदि: {tokenSummaryKPI.tribalFarmerCount} | गैर-आदि: {tokenSummaryKPI.nonTribalFarmerCount}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
              <div className="text-[11px] font-bold text-slate-500 uppercase">एकूण खरेदी वजन</div>
              <div className="text-lg font-black text-slate-800 dark:text-white mt-1">
                {tokenSummaryKPI.totalWeightQtl.toFixed(2)} <span className="text-xs font-semibold">Qtl</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {tokenSummaryKPI.totalBags.toLocaleString()} पोती
              </div>
            </div>

            <div className="bg-blue-50 dark:bg-blue-950/30 p-4 rounded-xl border border-blue-200 dark:border-blue-800 shadow-sm">
              <div className="text-[11px] font-bold text-blue-700 dark:text-blue-400 uppercase">एकूण देय रक्कम</div>
              <div className="text-lg font-black text-blue-800 dark:text-blue-300 mt-1">
                ₹{tokenSummaryKPI.totalGross.toLocaleString()}
              </div>
            </div>

            <div className="bg-emerald-50 dark:bg-emerald-950/30 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 shadow-sm">
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">शेतकरी जमा (Paid)</div>
              <div className="text-lg font-black text-emerald-800 dark:text-emerald-300 mt-1">
                ₹{tokenSummaryKPI.totalPaid.toLocaleString()}
              </div>
            </div>

            <div className="bg-amber-50 dark:bg-amber-950/30 p-4 rounded-xl border border-amber-200 dark:border-amber-800 shadow-sm col-span-2 lg:col-span-1">
              <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">पेमेंट बाकी (Pending)</div>
              <div className="text-lg font-black text-amber-800 dark:text-amber-300 mt-1">
                ₹{tokenSummaryKPI.totalPending.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Filters & View Toggle */}
          <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
            <div className="p-4 border-b dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Farmer ID, नाव, टोकन क्र., सभासद क्र. शोधा..."
                    value={tokenSearch}
                    onChange={e => setTokenSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none"
                  />
                </div>
                <select
                  value={tokenStatusFilter}
                  onChange={e => setTokenStatusFilter(e.target.value as any)}
                  className="px-3 py-1.5 text-xs font-bold border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                >
                  <option value="ALL">सर्व पेमेंट स्थिती</option>
                  <option value="Pending">बाकी (Pending)</option>
                  <option value="Partial">अंशतः जमा (Partial)</option>
                  <option value="Paid">जमा पूर्ण (Paid)</option>
                </select>
                <select
                  value={tokenLinkFilter}
                  onChange={e => setTokenLinkFilter(e.target.value as any)}
                  className="px-3 py-1.5 text-xs font-bold border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                >
                  <option value="ALL">सर्व शेतकरी</option>
                  <option value="linked">संस्थेचे सभासद (Linked)</option>
                  <option value="non_member">बिगर-सभासद (Non-Member)</option>
                </select>
              </div>

              <div className="flex p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border dark:border-slate-700">
                <button
                  onClick={() => setTokenView('tokens')}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition ${
                    tokenView === 'tokens'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  टोकन नोंदी ({seasonTokens.length})
                </button>
                <button
                  onClick={() => setTokenView('farmers')}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition ${
                    tokenView === 'farmers'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  शेतकरीनिहाय गोषवारा ({farmerAggregates.length})
                </button>
              </div>
            </div>

            {tokenView === 'tokens' ? (
              <div className="overflow-x-auto max-h-[65vh]">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2.5">दिनांक / टोकन क्र.</th>
                      <th className="px-3 py-2.5">महामंडळ Farmer ID</th>
                      <th className="px-3 py-2.5">शेतकऱ्याचे नाव / गाव</th>
                      <th className="px-3 py-2.5">सभासद लिंक</th>
                      <th className="px-3 py-2.5 text-right">पोती / वजन (Qtl)</th>
                      <th className="px-3 py-2.5 text-right">एकूण देय (₹)</th>
                      <th className="px-3 py-2.5 text-right">जमा (₹)</th>
                      <th className="px-3 py-2.5 text-right">बाकी (₹)</th>
                      <th className="px-3 py-2.5 text-center">स्थिती</th>
                      <th className="px-3 py-2.5 text-right">कृती</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {seasonTokens.map(t => {
                      const pending = Math.max(0, t.grossAmount - t.paidAmount);
                      return (
                        <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40">
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="font-bold text-slate-800 dark:text-white font-mono text-xs">{t.tokenNumber}</div>
                            <div className="text-[11px] text-slate-500">{fmtDate(t.purchaseDate)}</div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                            {t.paddyFarmerId}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-800 dark:text-white">{t.farmerName}</span>
                              {t.isTribal === true && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">आदिवासी</span>
                              )}
                              {t.isTribal === false && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">गैर-आदि</span>
                              )}
                            </div>
                            {t.farmerNameEn && (
                              <div className="text-[11px] text-slate-400 font-medium">{t.farmerNameEn}</div>
                            )}
                            <div className="text-[11px] text-slate-500">{t.village}{t.mobile ? ` • ${t.mobile}` : ''}</div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {t.memberId ? (
                              <button
                                onClick={() => navigate(`/members/${t.memberId}`)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 hover:underline"
                                title="सभासद प्रोफाईल उघडा"
                              >
                                <UserCheck size={12} /> सभासद #{t.memberNo}
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                <UserX size={12} /> बिगर-सभासद
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="font-bold">{t.weightQtl.toFixed(2)} Qtl</div>
                            <div className="text-[11px] text-slate-500">{t.bags} पोती</div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold">₹{t.grossAmount.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-emerald-600 font-bold">₹{t.paidAmount.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-amber-600 font-bold">₹{pending.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              t.paymentStatus === 'Paid'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : t.paymentStatus === 'Partial'
                                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                            }`}>
                              {t.paymentStatus === 'Paid' ? <CheckCircle2 size={11} /> : t.paymentStatus === 'Partial' ? <AlertCircle size={11} /> : <Clock size={11} />}
                              {t.paymentStatus === 'Paid' ? 'Paid' : t.paymentStatus === 'Partial' ? 'Partial' : 'Pending'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {t.paymentStatus !== 'Paid' && (
                                <button
                                  onClick={() => handleMarkTokenPaid(t)}
                                  className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded text-[11px] font-bold"
                                >
                                  जमा करा
                                </button>
                              )}
                              <button
                                onClick={() => openEditTokenModal(t)}
                                className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded"
                              >
                                <Edit size={15} />
                              </button>
                              <button
                                onClick={() => { if (confirm('ही टोकन नोंद काढायची का?')) deletePaddyToken(t.id); }}
                                className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {seasonTokens.length === 0 && (
                      <tr>
                        <td colSpan={10} className="p-8 text-center text-slate-400">
                          अद्याप टोकन नोंदी नाहीत. वरील &quot;+ नवीन टोकन नोंद&quot; किंवा &quot;महामंडळ यादी Import&quot; वापरा.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[65vh]">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2.5">महामंडळ Farmer ID</th>
                      <th className="px-3 py-2.5">शेतकऱ्याचे नाव / गाव</th>
                      <th className="px-3 py-2.5">सभासद प्रोफाईल</th>
                      <th className="px-3 py-2.5">७/१२ गट व एकूण आराजी (Ha.R)</th>
                      <th className="px-3 py-2.5 text-center">टोकन</th>
                      <th className="px-3 py-2.5 text-right">एकूण पोती</th>
                      <th className="px-3 py-2.5 text-right">एकूण वजन (Qtl)</th>
                      <th className="px-3 py-2.5 text-right">एकूण देय (₹)</th>
                      <th className="px-3 py-2.5 text-right">जमा (₹)</th>
                      <th className="px-3 py-2.5 text-right">बाकी (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {farmerAggregates.map(f => {
                      const pending = Math.max(0, f.totalGross - f.totalPaid);
                      const maxQtl = seasonLimitPerHa > 0 && f.totalPaddyAreaHa > 0 ? Number((f.totalPaddyAreaHa * seasonLimitPerHa).toFixed(2)) : 0;
                      const isOverLimit = maxQtl > 0 && f.totalWeightQtl > maxQtl;
                      return (
                        <tr key={f.key} className="hover:bg-slate-50 dark:hover:bg-slate-700/40">
                          <td className="px-3 py-2.5 font-mono text-xs font-bold text-indigo-700 dark:text-indigo-300">
                            {f.paddyFarmerId}
                            {f.govtFarmerId && (
                              <div className="text-[10px] text-slate-400 font-normal">७/१२ ID: {f.govtFarmerId}</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-800 dark:text-white">{f.name}</span>
                              {f.isTribal === true && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">आदिवासी</span>
                              )}
                              {f.isTribal === false && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">गैर-आदि</span>
                              )}
                            </div>
                            {f.nameEn && (
                              <div className="text-[11px] text-slate-400 font-medium">{f.nameEn}</div>
                            )}
                            <div className="text-[11px] text-slate-500">{f.village}</div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {f.memberId ? (
                              <button
                                onClick={() => navigate(`/members/${f.memberId}`)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 hover:underline"
                              >
                                <BadgeCheck size={12} /> सभासद #{f.memberNo}
                              </button>
                            ) : (
                              <span className="text-xs text-slate-500">बिगर-सभासद</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 min-w-[200px]">
                            {f.satbaraList.length > 0 || f.totalPaddyAreaHa > 0 ? (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300">
                                    {f.satbaraList.length} ७/१२ • {f.totalPaddyAreaHa.toFixed(2)} Ha
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => openSatbaraModal(f)}
                                    className="text-[11px] text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                                  >
                                    सुधारा
                                  </button>
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]" title={f.satbaraList.map(s => `${s.gutNo} (${s.village || f.village}): ${s.paddyAreaHa.toFixed(2)} Ha`).join(', ')}>
                                  {f.satbaraList.map(s => `${s.gutNo}: ${s.paddyAreaHa.toFixed(2)}`).join(' + ')}
                                </div>
                                {maxQtl > 0 && (
                                  <div className={`text-[10px] font-bold ${isOverLimit ? 'text-red-600 dark:text-red-400' : 'text-slate-500'}`}>
                                    मर्यादा: {maxQtl.toFixed(1)} Qtl | {isOverLimit ? `जास्त: +${(f.totalWeightQtl - maxQtl).toFixed(1)}` : `शिल्लक: ${Math.max(0, maxQtl - f.totalWeightQtl).toFixed(1)}`}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openSatbaraModal(f)}
                                className="px-2.5 py-1 border border-dashed border-teal-400 dark:border-teal-700 text-teal-700 dark:text-teal-300 rounded-lg text-[11px] font-bold hover:bg-teal-50 dark:hover:bg-teal-950/30 transition"
                              >
                                + ७/१२ जोडा
                              </button>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold">{f.tokenCount}</td>
                          <td className="px-3 py-2.5 text-right font-mono">{f.totalBags.toLocaleString()}</td>
                          <td className={`px-3 py-2.5 text-right font-mono font-bold ${isOverLimit ? 'text-red-600 dark:text-red-400' : ''}`}>
                            {f.totalWeightQtl.toFixed(2)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold">₹{f.totalGross.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-emerald-600 font-bold">₹{f.totalPaid.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-amber-600 font-bold">₹{pending.toLocaleString()}</td>
                        </tr>
                      );
                    })}
                    {farmerAggregates.length === 0 && (
                      <tr>
                        <td colSpan={10} className="p-8 text-center text-slate-400">
                          शेतकरी माहिती आढळली नाही.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== MODAL: ADD/EDIT BILL ===================== */}
      {showBillModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg border dark:border-slate-700 overflow-hidden">
            <div className="p-4 bg-emerald-600 text-white flex justify-between items-center">
              <h3 className="font-bold text-lg">{editingBillId ? 'बिल संपादित करा' : 'नवीन संस्थेचे कमिशन / हमाली / वाहतूक बिल'}</h3>
              <button onClick={() => setShowBillModal(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSaveBill} className="p-5 space-y-3 text-sm">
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

      {/* ===================== MODAL: ADD/EDIT FARMER TOKEN ===================== */}
      {showTokenModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl border dark:border-slate-700 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="p-4 bg-blue-600 text-white flex justify-between items-center shrink-0">
              <h3 className="font-bold text-lg">{editingTokenId ? 'टोकन नोंद बदला' : 'नवीन शेतकरी धान खरेदी टोकन नोंद'}</h3>
              <button onClick={() => setShowTokenModal(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSaveToken} className="p-5 space-y-3 text-sm overflow-y-auto">
              {/* Optional Link to existing Society Member */}
              <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border dark:border-slate-700">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  संस्थेचा सभासद असल्यास येथे शोधा व निवडा (ऐच्छिक):
                </label>
                <input
                  type="text"
                  value={memberLookupSearch}
                  onChange={e => setMemberLookupSearch(e.target.value)}
                  placeholder="नाव, सभासद क्र., महामंडळ Farmer ID किंवा ७/१२ ID ने शोधा..."
                  className="w-full p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white"
                />
                {memberDropdownResults.length > 0 && (
                  <div className="mt-1.5 border dark:border-slate-700 rounded-lg divide-y dark:divide-slate-700 max-h-36 overflow-y-auto bg-white dark:bg-slate-800">
                    {memberDropdownResults.map(m => (
                      <button
                        type="button"
                        key={m.id}
                        onClick={() => handleSelectMemberForToken(m)}
                        className="w-full px-3 py-1.5 text-left text-xs hover:bg-blue-50 dark:hover:bg-blue-900/30 flex justify-between items-center"
                      >
                        <span className="font-bold text-slate-800 dark:text-white">#{m.memberNo} — {m.name} ({m.village})</span>
                        <span className="text-[10px] text-slate-500">
                          {m.paddyFarmerId ? `महामंडळ ID: ${m.paddyFarmerId}` : m.farmerId ? `७/१२ ID: ${m.farmerId}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {tkMemberId && (
                  <div className="mt-2 flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400 font-bold">
                    <span>लिंक केलेला सभासद: #{tkMemberNo} ({tkFarmerName})</span>
                    <button type="button" onClick={() => { setTkMemberId(''); setTkMemberNo(''); }} className="text-red-500 underline text-[11px]">लिंक काढा</button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-1">महामंडळ Farmer ID *</label>
                  <input type="text" value={tkPaddyFarmerId} onChange={e => setTkPaddyFarmerId(e.target.value)} placeholder="उदा. MH-PADDY-1025" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">शेतकऱ्याचे नाव (मराठी) *</label>
                  <input type="text" value={tkFarmerName} onChange={e => setTkFarmerName(e.target.value)} required className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">इंग्रजी नाव (NameEn)</label>
                  <input type="text" value={tkFarmerNameEn} onChange={e => setTkFarmerNameEn(e.target.value)} placeholder="Sujan Isar Bagderiya" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">गाव</label>
                  <input type="text" value={tkVillage} onChange={e => setTkVillage(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-purple-700 dark:text-purple-300 mb-1">शेतकरी प्रवर्ग (आदिवासी / गैर-आदिवासी)</label>
                  <select
                    value={tkTribalStatus}
                    onChange={e => setTkTribalStatus(e.target.value as any)}
                    className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-bold"
                  >
                    <option value="">निवडा (स्वयं-ओळख / ऐच्छिक)</option>
                    <option value="tribal">आदिवासी (Tribal / ST)</option>
                    <option value="non_tribal">गैर-आदिवासी (Non-Tribal)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">टोकन क्रमांक *</label>
                  <input type="text" value={tkTokenNo} onChange={e => setTkTokenNo(e.target.value)} required placeholder="उदा. TK-2501" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">खरेदी दिनांक</label>
                  <input type="date" value={tkPurchaseDate} onChange={e => setTkPurchaseDate(e.target.value)} required className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">धान प्रकार</label>
                  <input
                    list="paddy-variety-presets"
                    type="text"
                    value={tkVariety}
                    onChange={e => {
                      const val = e.target.value;
                      setTkVariety(val);
                      if (/grade[\s_-]*a|ग्रेड|अव्वल/i.test(val)) {
                        updateWeightOrRate(tkWeightQtl, String(seasonMspGradeA));
                      } else if (/सामान्य|common/i.test(val)) {
                        updateWeightOrRate(tkWeightQtl, String(seasonMspCommon));
                      }
                    }}
                    className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                  />
                  <datalist id="paddy-variety-presets">
                    <option value="सामान्य (Common)" />
                    <option value="ग्रेड-A / अव्वल (Grade-A)" />
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">पोती (Bags)</label>
                  <input type="number" value={tkBags} onChange={e => setTkBags(e.target.value)} min="0" required className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">वजन (Qtl)</label>
                  <input type="number" step="0.01" value={tkWeightQtl} onChange={e => updateWeightOrRate(e.target.value, tkRatePerQtl)} min="0" required className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">दर (₹/Qtl)</label>
                  <input type="number" step="0.01" value={tkRatePerQtl} onChange={e => updateWeightOrRate(tkWeightQtl, e.target.value)} min="0" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">एकूण देय (₹)</label>
                  <input type="number" value={tkGrossAmount} onChange={e => setTkGrossAmount(e.target.value)} min="0" required className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-bold" />
                </div>
              </div>

              {activeTokenFarmerQuota.hasArea && (
                <div className={`p-2.5 rounded-xl border text-xs ${
                  activeTokenFarmerQuota.maxQtl > 0 &&
                  activeTokenFarmerQuota.otherSoldQtl + parseNum(tkWeightQtl) > activeTokenFarmerQuota.maxQtl
                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300'
                    : 'bg-teal-50 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300'
                }`}>
                  <div className="font-bold flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>७/१२ नोंदी: {activeTokenFarmerQuota.satbaraCount} गट</span>
                    <span>• एकूण आराजी: {formatHaRDisplay(activeTokenFarmerQuota.totalHa)}</span>
                    {activeTokenFarmerQuota.maxQtl > 0 && (
                      <>
                        <span>• कमाल मर्यादा: {activeTokenFarmerQuota.maxQtl.toFixed(2)} Qtl</span>
                        <span>• इतर टोकन: {activeTokenFarmerQuota.otherSoldQtl.toFixed(2)} Qtl</span>
                        <span>
                          • शिल्लक: {(activeTokenFarmerQuota.maxQtl - activeTokenFarmerQuota.otherSoldQtl).toFixed(2)} Qtl
                        </span>
                      </>
                    )}
                  </div>
                  {activeTokenFarmerQuota.maxQtl > 0 &&
                    activeTokenFarmerQuota.otherSoldQtl + parseNum(tkWeightQtl) > activeTokenFarmerQuota.maxQtl && (
                      <div className="text-[11px] font-bold mt-1 text-red-600 dark:text-red-400">
                        * सूचना: या टोकननंतर एकूण विक्री ({(activeTokenFarmerQuota.otherSoldQtl + parseNum(tkWeightQtl)).toFixed(2)} Qtl) ७/१२ मर्यादेपेक्षा जास्त होत आहे.
                      </div>
                    )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">जमा रक्कम (₹)</label>
                  <input type="number" value={tkPaidAmount} onChange={e => setTkPaidAmount(e.target.value)} min="0" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">जमा दिनांक</label>
                  <input type="date" value={tkPaymentDate} onChange={e => setTkPaymentDate(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">UTR / संदर्भ क्र.</label>
                  <input type="text" value={tkUtrRef} onChange={e => setTkUtrRef(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
                </div>
              </div>

              {tkMemberId && (tkPaddyFarmerId.trim() || tkFarmerNameEn.trim()) && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pt-1">
                  <input type="checkbox" checked={syncPaddyIdToMember} onChange={e => setSyncPaddyIdToMember(e.target.checked)} className="accent-blue-600" />
                  हा महामंडळ Farmer ID व इंग्रजी नाव सभासदाच्या प्रोफाईलवर रिकामे असल्यास (`Farmer ID` / `NameEn`) जतन करा
                </label>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t dark:border-slate-700">
                <button type="button" onClick={() => setShowTokenModal(false)} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">रद्द</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold">टोकन जतन करा</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: BULK MAHAMANDAL EXCEL IMPORT ===================== */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg border dark:border-slate-700 overflow-hidden">
            <div className="p-4 bg-indigo-600 text-white flex justify-between items-center">
              <h3 className="font-bold text-lg">महामंडळ शेतकरी ID व टोकन Excel Import</h3>
              <button onClick={() => setShowImportModal(false)}><X size={20} /></button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                तुम्ही महामंडळाची <b>शेतकरी नोंदणी यादी</b> किंवा <b>खरेदी टोकन व पेमेंट यादी</b> मोजक्या माहितीसहही (किमान <b>FarmerName</b> किंवा <b>MemberNo</b>) Excel अपलोड करू शकता. आधार, बँक खाते, मोबाईल, Farmer ID, सभासद क्र. किंवा नाव+गाव (इंग्रजी/मराठी) नुसार आपोआप लिंक होईल.
                <br />
                <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300">
                  * अनेक ७/१२ गटांसाठी (`GutNo`, `TotalAreaHa`, `PaddyAreaHa`, `SatbaraVillage`): एकाच शेतकऱ्याचे वेगवेगळ्या ओळींत (टोकनशिवाय सुद्धा) गट दिल्यास ते आपोआप एकत्र होऊन एकूण हेक्टर.आर आराजीची बेरीज निघते.
                </span>
                <br />
                <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                  * Excel मध्ये `RatePerQtl` रिकामा असल्यास हंगाम {selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason} चा MSP दर (सामान्य ₹{seasonMspCommon} / ग्रेड-A ₹{seasonMspGradeA}) लागू होईल.
                </span>
              </p>
              <div className="space-y-2 bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border dark:border-slate-700">
                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveMatchedPaddyIdToMembers}
                    onChange={e => setSaveMatchedPaddyIdToMembers(e.target.checked)}
                    className="accent-indigo-600 mt-0.5"
                  />
                  <span>
                    मॅच झालेल्या सभासदांच्या प्रोफाईलवर <b>Farmer ID</b> (रकाना रिकामा असल्यास `PaddyFarmerID` / `GovtFarmerID`), <b>महामंडळ ID</b> व <b>इंग्रजी नाव (NameEn)</b> आपोआप जतन करा.
                  </span>
                </label>

                {saveMatchedPaddyIdToMembers && (
                  <label className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 pl-5 pt-2 border-t border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overwriteExistingFarmerIds}
                      onChange={e => setOverwriteExistingFarmerIds(e.target.checked)}
                      className="accent-amber-600 mt-0.5"
                    />
                    <span>
                      <b>आधीचा Farmer ID बदलून नवीन ID अपडेट करा (Overwrite Existing)</b>
                      <br />
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        * महामंडळाची साईट/प्रक्रिया बदलून नवीन `GovtFarmerID` किंवा `PaddyFarmerID` आल्यास हा पर्याय निवडा.
                      </span>
                    </span>
                  </label>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label className="w-full py-3 px-4 border-2 border-dashed border-indigo-400 rounded-xl text-center cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition font-bold text-indigo-700 dark:text-indigo-300">
                  <Upload size={18} className="inline mr-2" /> Excel फाईल निवडा (.xlsx / .csv)
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportMahamandalExcel} className="hidden" />
                </label>
              </div>

              {importSummary && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {importSummary}
                </div>
              )}

              <div className="flex justify-end pt-2 border-t dark:border-slate-700">
                <button onClick={() => setShowImportModal(false)} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">बंद करा</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL: FARMER MULTI-7/12 & HECTARE AREA ===================== */}
      {satbaraModalFarmer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl border dark:border-slate-700 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="p-4 bg-teal-600 text-white flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-bold text-lg flex items-center gap-2">
                  <MapPin size={18} /> शेतकरी अनेक ७/१२ गट व हेक्टर.आर आराजी
                </h3>
                <p className="text-xs text-teal-100">
                  {satbaraModalFarmer.name} ({satbaraModalFarmer.paddyFarmerId}) • हंगाम {satbaraModalFarmer.season}
                </p>
              </div>
              <button onClick={() => setSatbaraModalFarmer(null)}><X size={20} /></button>
            </div>

            <form onSubmit={handleSaveSatbaraModal} className="p-5 space-y-4 text-sm overflow-y-auto">
              {/* Totals Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800">
                  <div className="text-teal-700 dark:text-teal-400 font-bold">एकूण ७/१२ गट</div>
                  <div className="text-base font-black text-teal-900 dark:text-teal-200 mt-0.5">
                    {satbaraDrafts.filter(s => (s.gutNo || '').trim() !== '' || (Number(s.paddyAreaHa) || 0) > 0 || (Number(s.totalAreaHa) || 0) > 0).length}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800">
                  <div className="text-blue-700 dark:text-blue-400 font-bold">एकूण ७/१२ जमीन</div>
                  <div className="text-sm font-black text-blue-900 dark:text-blue-200 mt-0.5">
                    {formatHaRDisplay(satbaraDraftTotals.totalLandAreaHa)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-emerald-700 dark:text-emerald-400 font-bold">एकूण धान आराजी (बेरीज)</div>
                  <div className="text-sm font-black text-emerald-900 dark:text-emerald-200 mt-0.5">
                    {formatHaRDisplay(satbaraDraftTotals.totalPaddyAreaHa)}
                  </div>
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400">~ {satbaraDraftTotals.registeredAcres} एकर</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <div className="text-amber-700 dark:text-amber-400 font-bold">खरेदी मर्यादा ({seasonLimitPerHa} Qtl/Ha)</div>
                  {seasonLimitPerHa > 0 ? (
                    <>
                      <div className="text-sm font-black text-amber-900 dark:text-amber-200 mt-0.5">
                        {(satbaraDraftTotals.totalPaddyAreaHa * seasonLimitPerHa).toFixed(2)} Qtl
                      </div>
                      <div className="text-[10px] text-amber-700 dark:text-amber-400">
                        विक्री: {satbaraModalFarmer.soldQtl.toFixed(2)} Qtl
                      </div>
                    </>
                  ) : (
                    <div className="text-xs font-bold text-slate-500 mt-1">मर्यादा बंद</div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    प्रत्येक ७/१२ गट क्रमांक व हेक्टर.आर (उदा. 1 हेक्टर 20 आर साठी `1.20` टाका):
                  </span>
                  <button
                    type="button"
                    onClick={handleAddSatbaraRow}
                    className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm"
                  >
                    <Plus size={14} /> आणखी ७/१२ जोडा
                  </button>
                </div>

                <div className="space-y-2">
                  {satbaraDrafts.map((entry, idx) => (
                    <div key={entry.id} className="grid grid-cols-12 gap-2 items-end p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700">
                      <div className="col-span-6 sm:col-span-3">
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">गाव / शिवार</label>
                        <input
                          type="text"
                          value={entry.village || ''}
                          onChange={e => setSatbaraDrafts(prev => prev.map((it, i) => i === idx ? { ...it, village: e.target.value } : it))}
                          placeholder="गाव"
                          className="w-full p-1.5 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white"
                        />
                      </div>
                      <div className="col-span-6 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">खाते क्र.</label>
                        <input
                          type="text"
                          value={entry.khataNo || ''}
                          onChange={e => setSatbaraDrafts(prev => prev.map((it, i) => i === idx ? { ...it, khataNo: e.target.value } : it))}
                          placeholder="४५"
                          className="w-full p-1.5 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-teal-700 dark:text-teal-300 mb-0.5">गट / सर्व्हे क्र. *</label>
                        <input
                          type="text"
                          value={entry.gutNo}
                          onChange={e => setSatbaraDrafts(prev => prev.map((it, i) => i === idx ? { ...it, gutNo: e.target.value } : it))}
                          placeholder="124/1"
                          className="w-full p-1.5 text-xs border border-teal-300 dark:border-teal-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white font-mono font-bold"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">एकूण (Ha.R)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={entry.totalAreaHa === 0 ? '' : entry.totalAreaHa ?? ''}
                          onChange={e => {
                            const val = parseFloat(e.target.value) || 0;
                            setSatbaraDrafts(prev => prev.map((it, i) => i === idx ? { ...it, totalAreaHa: val, paddyAreaHa: it.paddyAreaHa || val } : it));
                          }}
                          placeholder="1.20"
                          className="w-full p-1.5 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white font-mono"
                        />
                      </div>
                      <div className="col-span-3 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mb-0.5">धान आराजी (Ha.R)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={entry.paddyAreaHa === 0 ? '' : entry.paddyAreaHa}
                          onChange={e => {
                            const val = parseFloat(e.target.value) || 0;
                            setSatbaraDrafts(prev => prev.map((it, i) => i === idx ? { ...it, paddyAreaHa: val } : it));
                          }}
                          placeholder="1.00"
                          className="w-full p-1.5 text-xs border border-emerald-400 dark:border-emerald-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white font-mono font-bold"
                        />
                      </div>
                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setSatbaraDrafts(prev => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg"
                          title="हा ७/१२ काढा"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {satbaraDrafts.length === 0 && (
                    <div className="p-4 text-center text-xs text-slate-400 border border-dashed rounded-xl">
                      सध्या ७/१२ नोंद नाही. वरील &quot;+ आणखी ७/१२ जोडा&quot; वर क्लिक करा.
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t dark:border-slate-700">
                <button type="button" onClick={() => setSatbaraModalFarmer(null)} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">रद्द</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center gap-1.5">
                  <Save size={15} /> ७/१२ आराजी जतन करा
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaddyBilling;
