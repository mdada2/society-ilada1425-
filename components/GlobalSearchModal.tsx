import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Member, PaddySatbaraEntry, TransactionType, AccountType } from '../types';
import { calculateLoanInterest } from '../utils/loanCalculator';
import { computeSatbaraTotals, formatHaRDisplay, getLocalizedText } from '../utils/paddySatbara';
import { format } from 'date-fns';
import {
  Search, X, Users, UserCheck, ArrowRight, IndianRupee, Calculator, FileText,
  ShoppingBag, Truck, Package, Landmark, Handshake, Receipt, Wrench,
  Settings, LayoutDashboard, Phone, MessageCircle, History, Trash2,
  PlusCircle, ArrowDownLeft, Sparkles, Command, Sprout, Table2
} from 'lucide-react';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface QuickNavItem {
  id: string;
  title: string;
  subtitle: string;
  path: string;
  keywords: string;
  icon: React.ReactNode;
  badge?: string;
}

const RECENT_SEARCHES_KEY = 'recent_member_searches';

const QUICK_NAV_ITEMS: QuickNavItem[] = [
  {
    id: 'nav-dashboard',
    title: 'डॅशबोर्ड (Dashboard)',
    subtitle: 'संस्थेचा एकूण आर्थिक आढावा व चार्ट',
    path: '/',
    keywords: 'dashboard home mukhya आढावा डॅशबोर्ड मुख्य पान',
    icon: <LayoutDashboard size={18} className="text-blue-500" />
  },
  {
    id: 'nav-members',
    title: 'सभासद व्यवस्थापन (Members)',
    subtitle: 'सर्व सभासद यादी, नवीन सभासद, कर्ज वाटप',
    path: '/members',
    keywords: 'members sabhasad list new loan सभासद यादी नवीन कर्ज',
    icon: <Users size={18} className="text-emerald-500" />
  },
  {
    id: 'nav-paddy-farmers',
    title: 'धान शेतकरी व टोकन ट्रॅकर (Paddy Farmers)',
    subtitle: 'शेतकरीनिहाय गोषवारा, ७/१२ प्रोफाईल व टोकन पेमेंट',
    path: '/paddy-farmers',
    keywords: 'paddy farmer shetkari list profile token non member बिगर सभासद शेतकरी यादी प्रोफाईल गोषवारा टोकन',
    icon: <UserCheck size={18} className="text-amber-500" />,
    badge: 'Farmers'
  },
  {
    id: 'nav-transactions',
    title: 'दैनंदिन व्यवहार (Transactions)',
    subtitle: 'जमा-नावे, कर्ज वसुली, बचत व पावती PDF',
    path: '/transactions',
    keywords: 'transactions vasuli receipt jama nave व्यवहार वसुली पावती जमा नावे',
    icon: <IndianRupee size={18} className="text-indigo-500" />
  },
  {
    id: 'nav-paddy',
    title: 'धान खरेदी (Paddy Purchase)',
    subtitle: 'हंगामानुसार धान खरेदी, पोते, वजन व शेअर मेसेज',
    path: '/paddy-purchase',
    keywords: 'paddy purchase dhan kharedi online धान खरेदी पोते वजन',
    icon: <ShoppingBag size={18} className="text-amber-500" />
  },
  {
    id: 'nav-dispatch',
    title: 'धान पाठवणी / मिल (Dispatch)',
    subtitle: 'DO, ट्रक वाहतूक व मिल डिलिव्हरी नोंदी',
    path: '/dispatch',
    keywords: 'dispatch truck mill do धान पाठवणी मिल ट्रक',
    icon: <Truck size={18} className="text-orange-500" />
  },
  {
    id: 'nav-inventory',
    title: 'स्टॉक / बारदाणा एंट्री (Inventory)',
    subtitle: 'नवीन व जुने बारदाणा स्टॉक दुरुस्ती',
    path: '/inventory-entry',
    keywords: 'inventory gunny bags bardana स्टॉक बारदाणा',
    icon: <Package size={18} className="text-teal-500" />
  },
  {
    id: 'nav-ncl',
    title: 'NCL कर्ज मर्यादा (NCL Manager)',
    subtitle: 'जमीन क्षेत्रानुसार पीक कर्ज मर्यादा तक्ता',
    path: '/ncl',
    keywords: 'ncl normal credit limit karj maryada पीक कर्ज मर्यादा जमीन',
    icon: <FileText size={18} className="text-purple-500" />
  },
  {
    id: 'nav-calculator',
    title: 'व्याज गणक (Loan Calculators)',
    subtitle: 'सोसायटी कर्ज, ३% अनुदान व दरमहा शेकडा व्याज',
    path: '/loan-calculator',
    keywords: 'calculator interest monthly shekda व्याज गणक शेकडा दरमहा',
    icon: <Calculator size={18} className="text-cyan-500" />
  },
  {
    id: 'nav-expenses',
    title: 'खर्च व पगार (Expenses & Salary)',
    subtitle: 'कार्यालयीन खर्च व कर्मचारी पगार पत्रक',
    path: '/expenses',
    keywords: 'expenses salary pagar kharch खर्च पगार',
    icon: <Receipt size={18} className="text-rose-500" />
  },
  {
    id: 'nav-bank',
    title: 'बँक व ऑडिट (Bank & Audit)',
    subtitle: 'बँक खाते पासबुक व ऑडिट टिप्पण्या',
    path: '/bank-audit',
    keywords: 'bank audit passbook बँक पासबुक ऑडिट',
    icon: <Landmark size={18} className="text-violet-500" />
  },
  {
    id: 'nav-meetings',
    title: 'मीटिंग्ज व ठराव (Meetings)',
    subtitle: 'वार्षिक व मासिक सभा, ठराव नोंदी',
    path: '/meetings',
    keywords: 'meetings agm tharav सभा मीटिंग ठराव',
    icon: <Handshake size={18} className="text-sky-500" />
  },
  {
    id: 'nav-custom-registers',
    title: 'कस्टम नोंदवही व टेबल्स',
    subtitle: 'नवीन सानुकूल टेबल्स, रकाने व नोंदवह्या बनवा आणि Excel काढा',
    path: '/custom-registers',
    keywords: 'custom register table column नोंदवही टेबल रकाना excel',
    icon: <Table2 size={18} className="text-indigo-500" />
  },
  {
    id: 'nav-tools',
    title: 'साधने (Tools)',
    subtitle: 'व्याज सिम्युलेटर, डेटा क्लीनअप व एक्सल टूल्स',
    path: '/tools',
    keywords: 'tools simulator cleanup excel साधने टूल',
    icon: <Wrench size={18} className="text-slate-500" />
  },
  {
    id: 'nav-settings',
    title: 'सेटिंग्ज व बॅकअप (Settings)',
    subtitle: 'PIN, आर्थिक वर्ष, व्याज दर व गुगल ड्राइव्ह बॅकअप',
    path: '/settings',
    keywords: 'settings backup drive pin theme सेटिंग्ज बॅकअप',
    icon: <Settings size={18} className="text-slate-500" />
  },
  // Direct Report Links
  {
    id: 'rep-overdue',
    title: 'थकीत वसुली अहवाल (Overdue Recoveries)',
    subtitle: 'अहवाल > कर्ज > थकीत वसुली यादी व WhatsApp स्मरण',
    path: '/reports/loan/Overdue Recoveries',
    keywords: 'report overdue thakit vasuli थकीत वसुली अहवाल',
    icon: <FileText size={18} className="text-red-500" />,
    badge: 'Report'
  },
  {
    id: 'rep-npa',
    title: 'एनपीए यादी (NPA List)',
    subtitle: 'अहवाल > कर्ज > ३ वर्षांवरील थकीत NPA सभासद',
    path: '/reports/loan/NPA List',
    keywords: 'report npa एनपीए थकबाकी अहवाल',
    icon: <FileText size={18} className="text-red-600" />,
    badge: 'Report'
  },
  {
    id: 'rep-outstanding',
    title: 'बाकी कर्ज यादी (All Outstanding)',
    subtitle: 'अहवाल > कर्ज > सर्व सक्रिय कर्जदार मुद्दल व व्याज',
    path: '/reports/loan/All Outstanding',
    keywords: 'report outstanding loan baki karj बाकी कर्ज अहवाल',
    icon: <FileText size={18} className="text-amber-600" />,
    badge: 'Report'
  },
  {
    id: 'rep-crop',
    title: '७/१२ व ८-अ पीक पेरा अहवाल (Crop-wise 7/12)',
    subtitle: 'अहवाल > कर्ज > जमीन क्षेत्र व पीक पेरा तपशील',
    path: `/reports/loan/${encodeURIComponent('Crop-wise 7/12')}`,
    keywords: 'report 7/12 8a crop pik pera ७/१२ पीक पेरा अहवाल',
    icon: <FileText size={18} className="text-green-600" />,
    badge: 'Report'
  },
  {
    id: 'rep-voter',
    title: 'पात्र मतदार यादी (Voter List)',
    subtitle: 'अहवाल > सभासद > निवडणूक पात्र/अपात्र मतदार',
    path: '/reports/membership/Voter List',
    keywords: 'report voter election matdar पात्र मतदार यादी',
    icon: <FileText size={18} className="text-emerald-600" />,
    badge: 'Report'
  },
  {
    id: 'rep-dividend',
    title: 'लाभांश वाटप पत्रक (Dividend Distribution)',
    subtitle: 'अहवाल > सभासद > शेअर्सनुसार लाभांश गणना',
    path: '/reports/membership/Dividend Distribution',
    keywords: 'report dividend labhansh share लाभांश वाटप अहवाल',
    icon: <FileText size={18} className="text-blue-600" />,
    badge: 'Report'
  },
  {
    id: 'rep-kyc',
    title: 'KYC व कागदपत्रे अहवाल (KYC & Docs)',
    subtitle: 'अहवाल > सभासद > अपूर्ण आधार, बँक व मोबाईल यादी',
    path: '/reports/membership/KYC & Documents',
    keywords: 'report kyc aadhar bank mobile documents कागदपत्रे आधार',
    icon: <FileText size={18} className="text-purple-600" />,
    badge: 'Report'
  },
  {
    id: 'rep-incentive',
    title: 'डॉ. पंजाबराव देशमुख ३% व्याज अनुदान',
    subtitle: 'अहवाल > शासकीय योजना > ३% व्याज परतावा यादी',
    path: '/reports/schemes/Dr. P. Deshmukh Incentive',
    keywords: 'report incentive 3% panjabrao deshmukh ३% अनुदान परतावा',
    icon: <FileText size={18} className="text-green-500" />,
    badge: 'Report'
  },
  {
    id: 'page-paddy-billing',
    title: 'धान कमिशन व संस्था बिले (Paddy Commission & Bills)',
    subtitle: 'संस्थेचे कमिशन, हमाली, वाहतूक, गोदाम भाडे व MSP दर सेटिंग',
    path: '/paddy-billing',
    keywords: 'paddy commission hamali transport godown bills msp कमिशन हमाली वाहतूक बिल',
    icon: <Receipt size={18} className="text-emerald-600" />,
    badge: 'Paddy'
  }
];

interface SearchPaddyFarmerItem {
  key: string;
  season: string;
  paddyFarmerId: string;
  govtFarmerId?: string;
  memberId?: string;
  memberNo?: string;
  name: string;
  nameEn?: string;
  displayName: string;
  secondaryName: string;
  village: string;
  villageEn?: string;
  displayVillage: string;
  mobile: string;
  aadhar?: string;
  satbaraList: PaddySatbaraEntry[];
  totalAreaHa: number;
  isTribal?: boolean;
  tokenCount: number;
  totalWeightQtl: number;
  pendingAmount: number;
}

const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ isOpen, onClose }) => {
  const { members, settings, paddyFarmerProfiles, paddyTokens, paddySeasons } = useApp();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'members' | 'paddy' | 'loans' | 'pages'>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(RECENT_SEARCHES_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Reset & autofocus on open
  useEffect(() => {
    if (isOpen) {
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    } else {
      setQuery('');
    }
  }, [isOpen]);

  const saveRecentMember = (memberId: string) => {
    setRecentIds(prev => {
      const updated = [memberId, ...prev.filter(id => id !== memberId)].slice(0, 6);
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
      } catch { /* ignore storage errors */ }
      return updated;
    });
  };

  const clearRecentMembers = () => {
    setRecentIds([]);
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch { /* ignore */ }
  };

  // Compute live interest only for visible/selected member cards (keeps search 60fps for 1400+ members)
  const getMemberLiveLoan = (m: Member) => {
    const safePrincipal = Math.max(0, Number(m.loanPrincipal) || 0);
    if (safePrincipal <= 0) {
      return { principal: 0, interest: 0, totalDue: 0 };
    }
    const lastDate = m.lastLoanCalculationDate || '2022-04-01';
    const today = format(new Date(), 'yyyy-MM-dd');
    const { interest } = calculateLoanInterest(
      safePrincipal,
      lastDate,
      today,
      settings.financialYearStart,
      settings.financialYearEnd,
      true,
      m.originalLoanDate,
      settings.firstYearInterestRate || 6,
      settings.subsequentYearInterestRate || 12,
      m.loanInterestDue || 0
    );
    const totalInt = Math.max(0, Number(m.loanInterestDue) || 0) + interest;
    return {
      principal: safePrincipal,
      interest: totalInt,
      totalDue: safePrincipal + totalInt
    };
  };

  // Build unified index of Paddy Farmers (both profile records and token-only farmers)
  const allPaddyFarmers = useMemo(() => {
    const lang = settings.memberNameLanguage || 'mr';
    const memberById = new Map<string, Member>();
    members.forEach(m => memberById.set(m.id, m));
    const fallbackSeason = settings.paddySettings?.currentSeason || paddySeasons[0]?.code || '25K';
    const grouped = new Map<string, SearchPaddyFarmerItem>();

    const ensureEntry = (rawSeason: string, rawPid: string, rawName: string): SearchPaddyFarmerItem => {
      const season = rawSeason || fallbackSeason;
      const pid = (rawPid || rawName || '').trim();
      const mapKey = `${season}__${pid.toLowerCase()}`;
      let existing = grouped.get(mapKey);
      if (!existing) {
        existing = {
          key: mapKey,
          season,
          paddyFarmerId: pid,
          name: rawName || pid,
          displayName: rawName || pid,
          secondaryName: '',
          village: '',
          displayVillage: '',
          mobile: '',
          satbaraList: [],
          totalAreaHa: 0,
          tokenCount: 0,
          totalWeightQtl: 0,
          pendingAmount: 0
        };
        grouped.set(mapKey, existing);
      }
      return existing;
    };

    paddyFarmerProfiles.forEach(p => {
      const linked = p.memberId ? memberById.get(p.memberId) : undefined;
      const item = ensureEntry(p.season, p.paddyFarmerId, p.name);
      item.govtFarmerId = p.govtFarmerId || linked?.farmerId || item.govtFarmerId;
      item.memberId = p.memberId || item.memberId;
      item.memberNo = p.memberNo || linked?.memberNo || item.memberNo;
      item.name = p.name || linked?.name || item.name;
      item.nameEn = p.nameEn || linked?.nameEn || item.nameEn;
      item.village = p.village || linked?.village || item.village;
      item.villageEn = p.villageEn || linked?.villageEn || item.villageEn;
      item.mobile = p.mobile || linked?.mobile || item.mobile;
      item.aadhar = p.aadhar || linked?.aadhar || item.aadhar;
      item.isTribal = p.isTribal !== undefined ? p.isTribal : (linked ? linked.category === 'ST' : item.isTribal);
      if (p.satbaraList && p.satbaraList.length > 0) {
        item.satbaraList = p.satbaraList;
      }
    });

    paddyTokens.forEach(t => {
      const linked = t.memberId ? memberById.get(t.memberId) : undefined;
      const item = ensureEntry(t.season, t.paddyFarmerId || t.farmerName, t.farmerName);
      item.govtFarmerId = item.govtFarmerId || linked?.farmerId;
      item.memberId = item.memberId || t.memberId;
      item.memberNo = item.memberNo || t.memberNo || linked?.memberNo;
      if (!item.name || item.name === item.paddyFarmerId) item.name = t.farmerName || linked?.name || item.name;
      item.nameEn = item.nameEn || t.farmerNameEn || linked?.nameEn;
      item.village = item.village || t.village || linked?.village || '';
      item.villageEn = item.villageEn || t.villageEn || linked?.villageEn;
      item.mobile = item.mobile || t.mobile || linked?.mobile || '';
      item.aadhar = item.aadhar || t.aadhar || linked?.aadhar;
      if (item.isTribal === undefined) {
        item.isTribal = t.isTribal !== undefined ? t.isTribal : (linked ? linked.category === 'ST' : undefined);
      }
      item.tokenCount += 1;
      item.totalWeightQtl += Number(t.weightQtl) || 0;
      item.pendingAmount += Math.max(0, (Number(t.grossAmount) || 0) - (Number(t.paidAmount) || 0));
    });

    return Array.from(grouped.values())
      .map(item => {
        const totals = computeSatbaraTotals(item.satbaraList);
        const totalAreaHa = totals.totalPaddyAreaHa > 0 ? totals.totalPaddyAreaHa : totals.totalLandAreaHa;
        const displayName = getLocalizedText(lang, item.name, item.nameEn);
        const secondaryName =
          lang === 'en'
            ? item.name && item.name !== displayName ? item.name : ''
            : item.nameEn && item.nameEn !== displayName ? item.nameEn : '';
        const displayVillage = getLocalizedText(lang, item.village, item.villageEn);
        return { ...item, totalAreaHa, displayName, secondaryName, displayVillage };
      })
      .sort((a, b) => {
        // Non-member or active token weight first, then alphabetical
        const memberDiff = Number(Boolean(a.memberId)) - Number(Boolean(b.memberId));
        if (memberDiff !== 0) return memberDiff;
        return b.totalWeightQtl - a.totalWeightQtl || a.displayName.localeCompare(b.displayName);
      });
  }, [paddyFarmerProfiles, paddyTokens, members, settings.memberNameLanguage, settings.paddySettings?.currentSeason, paddySeasons]);

  // Filter & Rank Members
  const { matchedMembers, totalMatchedMembers } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || scope === 'pages' || scope === 'paddy') {
      return { matchedMembers: [] as Member[], totalMatchedMembers: 0 };
    }

    const pool = scope === 'loans' ? members.filter(m => m.loanPrincipal > 0) : members;

    const scored: { member: Member; score: number }[] = [];
    for (const m of pool) {
      const mNo = (m.memberNo || '').toLowerCase();
      const name = (m.name || '').toLowerCase();
      const nameEn = (m.nameEn || '').toLowerCase();
      const village = (m.village || '').toLowerCase();
      const villageEn = (m.villageEn || '').toLowerCase();
      const mobile = (m.mobile || '').toLowerCase();
      const aadhar = (m.aadhar || '').toLowerCase();
      const loanAcc = (m.loanAccountNo || '').toLowerCase();
      const bankAcc = (m.bankAccountNo || '').toLowerCase();
      const farmerId = (m.farmerId || '').toLowerCase();
      const paddyFarmerId = (m.paddyFarmerId || '').toLowerCase();

      let score = 0;
      if (mNo === q) score = 100;
      else if (mNo.startsWith(q)) score = 80;
      else if (name.startsWith(q) || nameEn.startsWith(q)) score = 75;
      else if (mobile === q) score = 70;
      else if (name.includes(q) || nameEn.includes(q)) score = 50;
      else if (mNo.includes(q)) score = 45;
      else if (mobile.includes(q)) score = 40;
      else if (village.includes(q) || villageEn.includes(q)) score = 30;
      else if (aadhar.includes(q) || loanAcc.includes(q) || bankAcc.includes(q) || farmerId.includes(q) || paddyFarmerId.includes(q)) score = 20;

      if (score > 0) {
        if (m.isActive) score += 5;
        scored.push({ member: m, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return {
      matchedMembers: scored.slice(0, 15).map(s => s.member),
      totalMatchedMembers: scored.length
    };
  }, [query, scope, members]);

  // Filter & Rank Paddy Farmers
  const { matchedPaddyFarmers, totalMatchedPaddyFarmers } = useMemo(() => {
    if (scope === 'members' || scope === 'loans' || scope === 'pages') {
      return { matchedPaddyFarmers: [] as SearchPaddyFarmerItem[], totalMatchedPaddyFarmers: 0 };
    }
    const q = query.trim().toLowerCase();
    if (!q) {
      if (scope === 'paddy') {
        return {
          matchedPaddyFarmers: allPaddyFarmers.slice(0, 12),
          totalMatchedPaddyFarmers: allPaddyFarmers.length
        };
      }
      return { matchedPaddyFarmers: [] as SearchPaddyFarmerItem[], totalMatchedPaddyFarmers: 0 };
    }

    const scored: { farmer: SearchPaddyFarmerItem; score: number }[] = [];
    for (const f of allPaddyFarmers) {
      const pid = (f.paddyFarmerId || '').toLowerCase();
      const gid = (f.govtFarmerId || '').toLowerCase();
      const name = (f.name || '').toLowerCase();
      const nameEn = (f.nameEn || '').toLowerCase();
      const village = (f.village || '').toLowerCase();
      const villageEn = (f.villageEn || '').toLowerCase();
      const mobile = (f.mobile || '').toLowerCase();
      const memberNo = (f.memberNo || '').toLowerCase();
      const gutMatch = f.satbaraList.some(s => (s.gutNo || '').toLowerCase().includes(q));

      let score = 0;
      if (pid === q || gid === q || mobile === q) score = 100;
      else if (pid.endsWith(q) || name.startsWith(q) || nameEn.startsWith(q)) score = 80;
      else if (name.includes(q) || nameEn.includes(q)) score = 60;
      else if (pid.includes(q) || gid.includes(q)) score = 50;
      else if (mobile.includes(q) || memberNo.includes(q)) score = 40;
      else if (village.includes(q) || villageEn.includes(q) || gutMatch) score = 30;
      else if ((f.aadhar || '').toLowerCase().includes(q) || f.season.toLowerCase() === q) score = 20;

      if (score > 0) {
        if (!f.memberId) score += 3; // Slight boost for direct non-member farmer profile access
        scored.push({ farmer: f, score });
      }
    }

    scored.sort((a, b) => b.score - a.score || b.farmer.totalWeightQtl - a.farmer.totalWeightQtl);
    return {
      matchedPaddyFarmers: scored.slice(0, 15).map(s => s.farmer),
      totalMatchedPaddyFarmers: scored.length
    };
  }, [query, scope, allPaddyFarmers]);

  // Filter Pages & Reports
  const matchedPages = useMemo(() => {
    if (scope === 'members' || scope === 'loans' || scope === 'paddy') return [];
    const q = query.trim().toLowerCase();
    if (!q) {
      return QUICK_NAV_ITEMS.slice(0, 6);
    }
    return QUICK_NAV_ITEMS.filter(item =>
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.keywords.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [query, scope]);

  // Recent Members resolved from IDs
  const recentMembers = useMemo(() => {
    if (query.trim() !== '') return [];
    const memberMap = new Map(members.map(m => [m.id, m]));
    return recentIds
      .map(id => memberMap.get(id))
      .filter((m): m is Member => Boolean(m) && (scope !== 'loans' || m.loanPrincipal > 0));
  }, [query, recentIds, members, scope]);

  // Flat navigable list for keyboard arrow + Enter navigation
  const selectableItems = useMemo(() => {
    const items: Array<
      | { type: 'member'; member: Member }
      | { type: 'paddy'; farmer: SearchPaddyFarmerItem }
      | { type: 'page'; page: QuickNavItem }
    > = [];
    if (query.trim() === '') {
      if (scope === 'paddy') {
        matchedPaddyFarmers.forEach(farmer => items.push({ type: 'paddy', farmer }));
      } else {
        if (scope !== 'pages') {
          recentMembers.forEach(member => items.push({ type: 'member', member }));
        }
        if (scope !== 'members' && scope !== 'loans') {
          matchedPages.forEach(page => items.push({ type: 'page', page }));
        }
      }
    } else {
      matchedMembers.forEach(member => items.push({ type: 'member', member }));
      matchedPaddyFarmers.forEach(farmer => items.push({ type: 'paddy', farmer }));
      matchedPages.forEach(page => items.push({ type: 'page', page }));
    }
    return items;
  }, [query, scope, recentMembers, matchedMembers, matchedPaddyFarmers, matchedPages]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, scope]);

  const openMemberProfile = (m: Member) => {
    saveRecentMember(m.id);
    onClose();
    navigate(`/members/${m.id}`);
  };

  const openPaddyFarmerProfile = (f: SearchPaddyFarmerItem) => {
    onClose();
    if (f.memberId) {
      navigate(`/members/${f.memberId}?sub=paddy`);
      return;
    }
    navigate(`/paddy-farmer/${encodeURIComponent(f.season)}/${encodeURIComponent(f.paddyFarmerId)}`);
  };

  const openMemberTransaction = (
    e: React.MouseEvent,
    m: Member,
    txType: TransactionType,
    accType: AccountType
  ) => {
    e.stopPropagation();
    saveRecentMember(m.id);
    onClose();
    navigate('/transactions', {
      state: { memberId: m.id, type: txType, accountType: accType }
    });
  };

  const openPage = (page: QuickNavItem) => {
    onClose();
    navigate(page.path);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (selectableItems.length > 0 ? (prev + 1) % selectableItems.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (selectableItems.length > 0 ? (prev - 1 + selectableItems.length) % selectableItems.length : 0));
    } else if (e.key === 'Enter' && selectableItems[selectedIndex]) {
      e.preventDefault();
      const target = selectableItems[selectedIndex];
      if (target.type === 'member') openMemberProfile(target.member);
      else if (target.type === 'paddy') openPaddyFarmerProfile(target.farmer);
      else openPage(target.page);
    }
  };

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-search-idx="${selectedIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  const renderMemberRow = (m: Member, idx: number) => {
    const isSelected = selectedIndex === idx;
    const loanInfo = getMemberLiveLoan(m);
    const cleanPhone = (m.mobile || '').replace(/\D/g, '');
    const hasValidPhone = cleanPhone.length >= 10;

    return (
      <div
        key={m.id}
        data-search-idx={idx}
        onClick={() => openMemberProfile(m)}
        onMouseEnter={() => setSelectedIndex(idx)}
        className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col gap-2 ${
          isSelected
            ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-400 dark:border-blue-600 shadow-sm'
            : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-slate-600'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
              m.isActive
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300'
                : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400'
            }`}>
              #{m.memberNo}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-bold text-sm sm:text-base text-slate-800 dark:text-white truncate">
                  {m.name}
                </span>
                {!m.isActive && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300 font-bold">
                    निष्क्रिय
                  </span>
                )}
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                  {m.category}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                गाव: <span className="font-semibold text-slate-700 dark:text-slate-300">{m.village}</span>
                {m.mobile && <> • 📞 {m.mobile}</>}
                {m.nameEn && <> • {m.nameEn}</>}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            {loanInfo.principal > 0 ? (
              <div>
                <span className="text-xs font-black text-red-600 dark:text-red-400 block">
                  कर्ज: ₹{loanInfo.principal.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block">
                  व्याज: ₹{loanInfo.interest.toLocaleString('en-IN')} | एकूण: ₹{loanInfo.totalDue.toLocaleString('en-IN')}
                </span>
              </div>
            ) : (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                कर्ज निरंक
              </span>
            )}
          </div>
        </div>

        {/* Bottom Stats + Quick Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/70">
          <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>शेअर्स: <strong className="text-slate-700 dark:text-slate-200">₹{(m.shareBalance || 0).toLocaleString('en-IN')}</strong></span>
            <span>बचत: <strong className="text-slate-700 dark:text-slate-200">₹{(m.savingsBalance || 0).toLocaleString('en-IN')}</strong></span>
            {m.fdBalance > 0 && (
              <span>FD: <strong className="text-slate-700 dark:text-slate-200">₹{m.fdBalance.toLocaleString('en-IN')}</strong></span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={(e) => openMemberTransaction(
                e,
                m,
                TransactionType.CREDIT,
                loanInfo.principal > 0 ? AccountType.LOAN : AccountType.SAVINGS
              )}
              className="px-2 py-1 rounded-md text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800 flex items-center gap-1 transition"
              title={loanInfo.principal > 0 ? 'कर्ज वसुली / भरणा करा' : 'बचत जमा करा'}
            >
              <ArrowDownLeft size={12} /> {loanInfo.principal > 0 ? 'वसुली' : 'जमा'}
            </button>

            <button
              type="button"
              onClick={(e) => openMemberTransaction(e, m, TransactionType.DEBIT, AccountType.LOAN)}
              className="px-2 py-1 rounded-md text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800 flex items-center gap-1 transition"
              title="कर्ज वाटप / उचल करा"
            >
              <PlusCircle size={12} /> कर्ज
            </button>

            {hasValidPhone && (
              <>
                <a
                  href={`tel:${cleanPhone.slice(-10)}`}
                  onClick={(e) => e.stopPropagation()}
                  className="p-1.5 rounded-md bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 dark:bg-slate-700 dark:text-slate-300 transition"
                  title="कॉल करा"
                >
                  <Phone size={12} />
                </a>
                <a
                  href={`https://wa.me/91${cleanPhone.slice(-10)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="p-1.5 rounded-md bg-green-50 hover:bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400 transition"
                  title="WhatsApp मेसेज"
                >
                  <MessageCircle size={12} />
                </a>
              </>
            )}

            <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 flex items-center gap-0.5 pl-1">
              खाते <ArrowRight size={12} />
            </span>
          </div>
        </div>
      </div>
    );
  };

  const renderPaddyFarmerRow = (f: SearchPaddyFarmerItem, idx: number) => {
    const isSelected = selectedIndex === idx;
    const cleanPhone = (f.mobile || '').replace(/\D/g, '');
    const hasValidPhone = cleanPhone.length >= 10;

    return (
      <div
        key={f.key}
        data-search-idx={idx}
        onClick={() => openPaddyFarmerProfile(f)}
        onMouseEnter={() => setSelectedIndex(idx)}
        className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col gap-2 ${
          isSelected
            ? 'bg-amber-50 dark:bg-amber-900/25 border-amber-400 dark:border-amber-600 shadow-sm'
            : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:border-amber-300 dark:hover:border-amber-600'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                f.memberId
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'
              }`}
            >
              {f.memberId ? `#${f.memberNo || 'स'}` : <Sprout size={18} />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-bold text-sm sm:text-base text-slate-800 dark:text-white truncate">
                  {f.displayName}
                </span>
                {f.memberId ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 font-bold">
                    सभासद #{f.memberNo}
                  </span>
                ) : (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-bold">
                    बिगर-सभासद
                  </span>
                )}
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 font-bold">
                  {f.season}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">{f.paddyFarmerId}</span>
                {f.displayVillage && <> • गाव: <strong className="text-slate-700 dark:text-slate-300">{f.displayVillage}</strong></>}
                {f.mobile && <> • 📞 {f.mobile}</>}
                {f.secondaryName && <> • {f.secondaryName}</>}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="text-xs font-black text-slate-800 dark:text-white block">
              {f.tokenCount} टोकन • {f.totalWeightQtl.toFixed(2)} Qtl
            </span>
            {f.pendingAmount > 0 ? (
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block">
                बाकी: ₹{f.pendingAmount.toLocaleString('en-IN')}
              </span>
            ) : (
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block">
                {f.satbaraList.length > 0 ? `७/१२: ${formatHaRDisplay(f.totalAreaHa)} Ha` : 'प्रोफाईल नोंद'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/70">
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            {f.satbaraList.length > 0 && (
              <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300 font-bold">
                {f.satbaraList.length} ७/१२ • {formatHaRDisplay(f.totalAreaHa)} Ha
              </span>
            )}
            {f.govtFarmerId && f.govtFarmerId !== f.paddyFarmerId && (
              <span className="font-mono">Govt ID: {f.govtFarmerId}</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 ml-auto">
            {hasValidPhone && (
              <>
                <a
                  href={`tel:${cleanPhone.slice(-10)}`}
                  onClick={(e) => e.stopPropagation()}
                  className="p-1.5 rounded-md bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 dark:bg-slate-700 dark:text-slate-300 transition"
                  title="कॉल करा"
                >
                  <Phone size={12} />
                </a>
                <a
                  href={`https://wa.me/91${cleanPhone.slice(-10)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="p-1.5 rounded-md bg-green-50 hover:bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400 transition"
                  title="WhatsApp मेसेज"
                >
                  <MessageCircle size={12} />
                </a>
              </>
            )}
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-0.5 pl-1">
              प्रोफाईल <ArrowRight size={12} />
            </span>
          </div>
        </div>
      </div>
    );
  };

  let runningIdx = 0;

  return (
    <div
      className="fixed inset-0 z-[10050] bg-black/60 backdrop-blur-sm flex items-start justify-center p-2 sm:p-4 pt-4 sm:pt-14 animate-fade-in print:hidden"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Search Input */}
        <div className="p-3 sm:p-4 border-b dark:border-slate-700 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-800 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-blue-500">
            <Search size={20} className="text-blue-600 dark:text-blue-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="सभासद, धान शेतकरी नाव, Farmer ID, गाव, मोबाईल किंवा पान शोधा..."
              className="flex-1 bg-transparent text-slate-900 dark:text-white placeholder-slate-400 text-sm sm:text-base font-medium outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => { setQuery(''); inputRef.current?.focus(); }}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-full"
                title="साफ करा"
              >
                <X size={16} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-1 text-xs font-bold text-slate-500 hover:text-red-500 bg-white dark:bg-slate-700 rounded-lg border dark:border-slate-600"
            >
              Esc
            </button>
          </div>

          {/* Scope Tabs */}
          <div className="flex gap-1.5 mt-2.5 overflow-x-auto pb-0.5">
            {[
              { id: 'all', label: 'सर्व (All)' },
              { id: 'members', label: `सभासद (${members.length})` },
              { id: 'paddy', label: `धान शेतकरी (${allPaddyFarmers.length})` },
              { id: 'loans', label: `कर्जदार (${members.filter(m => m.loanPrincipal > 0).length})` },
              { id: 'pages', label: 'पाने व अहवाल' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id as any)}
                className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition ${
                  scope === tab.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Results Body */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 bg-slate-50 dark:bg-slate-950/60">
          {query.trim() === '' ? (
            scope === 'paddy' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                    <UserCheck size={13} /> धान शेतकरी ({allPaddyFarmers.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate('/paddy-farmers');
                    }}
                    className="text-xs font-bold text-amber-700 dark:text-amber-300 hover:underline flex items-center gap-1"
                  >
                    पूर्ण शेतकरी गोषवारा पहा <ArrowRight size={12} />
                  </button>
                </div>
                {matchedPaddyFarmers.length > 0 ? (
                  <div className="space-y-2">
                    {matchedPaddyFarmers.map(f => renderPaddyFarmerRow(f, runningIdx++))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-400 text-sm">
                    अद्याप धान शेतकरी नोंदी आढळल्या नाहीत.
                  </div>
                )}
              </div>
            ) : (
            <>
              {/* Recent Searches */}
              {scope !== 'pages' && recentMembers.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <History size={13} /> अलीकडे पाहिलेले सभासद
                    </h4>
                    <button
                      type="button"
                      onClick={clearRecentMembers}
                      className="text-[11px] font-semibold text-slate-400 hover:text-red-500 flex items-center gap-1"
                    >
                      <Trash2 size={11} /> साफ करा
                    </button>
                  </div>
                  <div className="space-y-2">
                    {recentMembers.map(m => renderMemberRow(m, runningIdx++))}
                  </div>
                </div>
              )}

              {/* Quick Navigation Shortcuts */}
              {scope !== 'members' && scope !== 'loans' && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1 flex items-center gap-1.5">
                    <Sparkles size={13} className="text-amber-500" /> झटपट पाने व अहवाल (Quick Shortcuts)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {matchedPages.map(page => {
                      const idx = runningIdx++;
                      const isSelected = selectedIndex === idx;
                      return (
                        <button
                          key={page.id}
                          type="button"
                          data-search-idx={idx}
                          onClick={() => openPage(page)}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={`p-2.5 rounded-xl border text-left flex items-center gap-3 transition ${
                            isSelected
                              ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-400 dark:border-blue-600'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-blue-300'
                          }`}
                        >
                          <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-700/70 shrink-0">
                            {page.icon}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-white truncate">
                              {page.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {page.subtitle}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {scope === 'members' && recentMembers.length === 0 && (
                <div className="text-center py-8 text-slate-400 text-sm">
                  शोधण्यासाठी सभासदाचे नाव, क्र., गाव किंवा मोबाईल टाईप करा...
                </div>
              )}
              {scope === 'loans' && recentMembers.length === 0 && (
                <div className="text-center py-8 text-slate-400 text-sm">
                  कर्जदार सभासद शोधण्यासाठी नाव, क्र. किंवा गाव टाईप करा...
                </div>
              )}
            </>
            )
          ) : (
            <>
              {/* Matched Members Section */}
              {matchedMembers.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Users size={13} className="text-blue-500" /> जुळणारे सभासद ({totalMatchedMembers})
                    </h4>
                    {totalMatchedMembers > 15 && (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                        पहिले १५ दाखवले आहेत — अधिक अचूक नाव/क्र. टाका
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {matchedMembers.map(m => renderMemberRow(m, runningIdx++))}
                  </div>
                </div>
              )}

              {/* Matched Paddy Farmers Section */}
              {matchedPaddyFarmers.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                      <UserCheck size={13} className="text-amber-500" /> जुळणारे धान शेतकरी ({totalMatchedPaddyFarmers})
                    </h4>
                    {totalMatchedPaddyFarmers > 15 && (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                        पहिले १५ दाखवले आहेत
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {matchedPaddyFarmers.map(f => renderPaddyFarmerRow(f, runningIdx++))}
                  </div>
                </div>
              )}

              {/* Matched Pages / Reports Section */}
              {matchedPages.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1 flex items-center gap-1.5">
                    <FileText size={13} className="text-emerald-500" /> पाने आणि अहवाल ({matchedPages.length})
                  </h4>
                  <div className="space-y-1.5">
                    {matchedPages.map(page => {
                      const idx = runningIdx++;
                      const isSelected = selectedIndex === idx;
                      return (
                        <button
                          key={page.id}
                          type="button"
                          data-search-idx={idx}
                          onClick={() => openPage(page)}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition ${
                            isSelected
                              ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-400 dark:border-blue-600'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-blue-300'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-700/70 shrink-0">
                              {page.icon}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-slate-800 dark:text-white truncate">{page.title}</span>
                                {page.badge && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 font-bold">
                                    {page.badge}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{page.subtitle}</p>
                            </div>
                          </div>
                          <ArrowRight size={15} className="text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Empty Search Result */}
              {matchedMembers.length === 0 && matchedPaddyFarmers.length === 0 && matchedPages.length === 0 && (
                <div className="text-center py-10 space-y-2">
                  <Search size={32} className="mx-auto text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                    "{query}" साठी कोणताही निकाल आढळला नाही
                  </p>
                  <p className="text-xs text-slate-400">
                    सभासद किंवा धान शेतकऱ्याचे नाव, Farmer ID, मोबाईल, गाव तपासून पहा.
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Tips */}
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-t dark:border-slate-700 flex items-center justify-between text-[11px] text-slate-400">
          <div className="hidden sm:flex items-center gap-3">
            <span><kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded border dark:border-slate-700 font-bold">↑↓</kbd> निवडा</span>
            <span><kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded border dark:border-slate-700 font-bold">Enter</kbd> उघडा</span>
            <span><kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded border dark:border-slate-700 font-bold">Esc</kbd> बंद करा</span>
          </div>
          <span className="flex items-center gap-1 ml-auto">
            <Command size={11} /> शॉर्टकट: <strong className="text-slate-500 dark:text-slate-300">Ctrl + K</strong> किंवा <strong className="text-slate-500 dark:text-slate-300">/</strong>
          </span>
        </div>
      </div>
    </div>
  );
};

export default GlobalSearchModal;
