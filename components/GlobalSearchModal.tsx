import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Member, TransactionType, AccountType } from '../types';
import { calculateLoanInterest } from '../utils/loanCalculator';
import { format } from 'date-fns';
import {
  Search, X, Users, ArrowRight, IndianRupee, Calculator, FileText,
  ShoppingBag, Truck, Package, Landmark, Handshake, Receipt, Wrench,
  Settings, LayoutDashboard, Phone, MessageCircle, History, Trash2,
  PlusCircle, ArrowDownLeft, Sparkles, Command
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
    title: 'धान कमिशन बिल व शेतकरी टोकन ट्रॅकर',
    subtitle: 'कमिशन, हमाली, वाहतूक बिल हिशोब व महामंडळ Farmer ID टोकन',
    path: '/paddy-billing',
    keywords: 'paddy commission hamali transport token farmer id billing कमिशन हमाली वाहतूक टोकन महामंडळ',
    icon: <FileText size={18} className="text-emerald-600" />,
    badge: 'Paddy'
  }
];

const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ isOpen, onClose }) => {
  const { members, settings } = useApp();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'members' | 'loans' | 'pages'>('all');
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

  // Filter & Rank Members
  const { matchedMembers, totalMatchedMembers } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || scope === 'pages') {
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

  // Filter Pages & Reports
  const matchedPages = useMemo(() => {
    if (scope === 'members' || scope === 'loans') return [];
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
    const items: Array<{ type: 'member'; member: Member } | { type: 'page'; page: QuickNavItem }> = [];
    if (query.trim() === '') {
      if (scope !== 'pages') {
        recentMembers.forEach(member => items.push({ type: 'member', member }));
      }
      if (scope !== 'members' && scope !== 'loans') {
        matchedPages.forEach(page => items.push({ type: 'page', page }));
      }
    } else {
      matchedMembers.forEach(member => items.push({ type: 'member', member }));
      matchedPages.forEach(page => items.push({ type: 'page', page }));
    }
    return items;
  }, [query, scope, recentMembers, matchedMembers, matchedPages]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, scope]);

  const openMemberProfile = (m: Member) => {
    saveRecentMember(m.id);
    onClose();
    navigate(`/members/${m.id}`);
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
              placeholder="सभासद नाव, क्र., मोबाईल, गाव, आधार किंवा पान शोधा..."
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
              {matchedMembers.length === 0 && matchedPages.length === 0 && (
                <div className="text-center py-10 space-y-2">
                  <Search size={32} className="mx-auto text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                    "{query}" साठी कोणताही निकाल आढळला नाही
                  </p>
                  <p className="text-xs text-slate-400">
                    सभासदाचे नाव, क्रमांक, मोबाईल, गाव किंवा अहवालाचे नाव तपासून पहा.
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
