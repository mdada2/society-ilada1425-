import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import XLSXStyle from 'xlsx-js-style';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Users,
  Plus,
  Edit,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  Clock,
  AlertCircle,
  X,
  User,
  UserCheck,
  UserX,
  FileSpreadsheet,
  ArrowLeft,
  BadgeCheck,
  Receipt,
  ChevronLeft,
  ChevronRight,
  Info,
  MoreVertical
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import SearchInput from '../components/SearchInput';
import {
  Member,
  PaddyFarmerProfile,
  PaddySatbaraEntry,
  PaddyTokenRecord
} from '../types';
import { useScrollRestoration } from '../utils/useScrollRestoration';
import { buildGenericStyledSheet, saveWorkbookBlob } from '../utils/reportExcelBuilders';
import { resolveColumnLabel } from '../utils/columnLabels';
import {
  buildUpdatedMemberFromPatch,
  computeSatbaraTotals,
  getLocalizedText,
  sumHectareR
} from '../utils/paddySatbara';
import {
  createMemberMatchLookup,
  formatFarmerGender,
  formatPaddyDate as fmtDate,
  processMahamandalImportRows
} from '../utils/paddyTokenUtils';
import PaddyTokenModal, {
  PaddyTokenMemberPatch,
  PaddyTokenPrefillFarmer
} from '../components/PaddyTokenModal';
import PaddyFarmerProfileModal, {
  PaddyFarmerEditTarget
} from '../components/PaddyFarmerProfileModal';
import PaddyNoticeBoardTab from '../components/PaddyNoticeBoardTab';
import StickyPageHeader from '../components/StickyPageHeader';

type TokenSubView = 'farmers' | 'tokens' | 'notices';

const PaddyFarmers: React.FC = () => {
  const navigate = useNavigate();
  const {
    members,
    paddySeasons,
    getActiveSeason,
    paddyCommissionConfigs,
    paddyFarmerProfiles,
    updateFarmerProfileAndTokens,
    deletePaddyFarmerProfile,
    paddyTokens,
    addPaddyToken,
    updatePaddyToken,
    deletePaddyToken,
    importPaddyTokensAndProfiles,
    carryForwardPaddyFarmers,
    paddyNotices,
    addPaddyNotice,
    updatePaddyNotice,
    deletePaddyNotice,
    updateMember,
    settings,
    currentAccess
  } = useApp();
  const isAdminUser = currentAccess?.isAdmin !== false;

  const { showConfirm, showToast } = useDialog();
  const activeSeasonObj = getActiveSeason();
  const defaultSeasonCode =
    activeSeasonObj?.code || settings.paddySettings?.currentSeason || paddySeasons[0]?.code || '25K';
  const farmerNameLang = settings.memberNameLanguage || 'mr';
  const colLabel = (lbl: string) => resolveColumnLabel(lbl, settings.columnLabelOverrides);
  const [searchParams, setSearchParams] = useSearchParams();
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const lastWrittenParamsRef = useRef<string | null>(null);

  const [selectedSeason, setSelectedSeason] = useState<string>(
    () => searchParams.get('season') || defaultSeasonCode
  );
  const [tokenView, setTokenView] = useState<TokenSubView>(
    () => (searchParams.get('view') === 'tokens' ? 'tokens' : searchParams.get('view') === 'notices' ? 'notices' : 'farmers')
  );
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') || '');
  const [tokenSearch, setTokenSearch] = useState(() => searchParams.get('q') || '');
  const [currentPage, setCurrentPage] = useState<number>(() => {
    const p = parseInt(searchParams.get('page') || '1', 10);
    return !isNaN(p) && p > 0 ? p : 1;
  });
  const [itemsPerPage, setItemsPerPage] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 25 : 50
  );
  const [tokenStatusFilter, setTokenStatusFilter] = useState<'ALL' | 'Pending' | 'Partial' | 'Paid' | 'ZeroTokens'>(() => {
    const val = searchParams.get('status');
    return val === 'Pending' || val === 'Partial' || val === 'Paid' || val === 'ZeroTokens' ? val : 'ALL';
  });
  const [tokenLinkFilter, setTokenLinkFilter] = useState<'ALL' | 'linked' | 'non_member'>(() => {
    const val = searchParams.get('link');
    return val === 'linked' || val === 'non_member' ? val : 'ALL';
  });

  // Mobile compact actions dropdown menu & collapsible ID protection note
  const [showMobileActionsMenu, setShowMobileActionsMenu] = useState(false);
  const [mobileMenuPos, setMobileMenuPos] = useState({ top: 116, right: 12 });
  const mobileActionsButtonRef = useRef<HTMLButtonElement>(null);
  const [showMobileIdInfo, setShowMobileIdInfo] = useState(false);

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

  // Sync state if URL query params change externally (e.g., navigation shortcut / Back button)
  useEffect(() => {
    const currentRaw = searchParams.toString();
    if (lastWrittenParamsRef.current !== null && currentRaw === lastWrittenParamsRef.current) {
      return;
    }
    lastWrittenParamsRef.current = currentRaw;
    const urlView: TokenSubView = searchParams.get('view') === 'tokens' ? 'tokens' : searchParams.get('view') === 'notices' ? 'notices' : 'farmers';
    const urlSeason = searchParams.get('season');
    setTokenView(prev => (prev !== urlView ? urlView : prev));
    if (urlSeason) {
      setSelectedSeason(prev => (prev !== urlSeason ? urlSeason : prev));
    }
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setTokenSearch(prev => {
        if (prev !== searchInput) setCurrentPage(1);
        return searchInput;
      });
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (tokenView !== 'farmers') next.set('view', tokenView);
    if (selectedSeason && selectedSeason !== defaultSeasonCode) next.set('season', selectedSeason);
    if (tokenStatusFilter !== 'ALL') next.set('status', tokenStatusFilter);
    if (tokenLinkFilter !== 'ALL') next.set('link', tokenLinkFilter);
    if (tokenSearch.trim()) next.set('q', tokenSearch);
    if (currentPage > 1) next.set('page', String(currentPage));
    const nextRaw = next.toString();
    lastWrittenParamsRef.current = nextRaw;
    if (nextRaw !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [tokenView, selectedSeason, tokenStatusFilter, tokenLinkFilter, tokenSearch, currentPage, defaultSeasonCode]);

  useScrollRestoration(`paddyFarmers_scroll_${tokenView}`, tableScrollRef, `${tokenView}_${currentPage}`);

  const seasonConfig = useMemo(() => {
    const targetSeason = selectedSeason !== 'ALL' ? selectedSeason : defaultSeasonCode;
    return paddyCommissionConfigs.find(c => c.season === targetSeason);
  }, [paddyCommissionConfigs, selectedSeason, defaultSeasonCode]);

  const seasonLimitPerHa = seasonConfig?.paddyLimitQtlPerHa ?? 40;
  const seasonMspCommon = seasonConfig?.mspCommonPerQtl || settings.paddySettings?.mspCommonPerQtl || 2300;
  const seasonMspGradeA =
    seasonConfig?.mspGradeAPerQtl || settings.paddySettings?.mspGradeAPerQtl || seasonMspCommon + 20;

  const resolveMspForVariety = (variety?: string): number => {
    const v = String(variety || '').toLowerCase();
    if (/grade[\s_-]*a|ग्रेड|अव्वल|super|fine/.test(v)) return seasonMspGradeA;
    return seasonMspCommon;
  };

  const [showTokenModal, setShowTokenModal] = useState(false);
  const [editingTokenRecord, setEditingTokenRecord] = useState<PaddyTokenRecord | null>(null);
  const [tokenPrefillFarmer, setTokenPrefillFarmer] = useState<PaddyTokenPrefillFarmer | null>(null);

  const [showImportModal, setShowImportModal] = useState(false);
  const [saveMatchedPaddyIdToMembers, setSaveMatchedPaddyIdToMembers] = useState(true);
  const [overwriteExistingFarmerIds, setOverwriteExistingFarmerIds] = useState(false);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  const otherSeasonsWithProfiles = useMemo(() => {
    if (selectedSeason === 'ALL') return [];
    const counts = new Map<string, number>();
    paddyFarmerProfiles.forEach(p => {
      if (p.season && p.season !== selectedSeason) {
        counts.set(p.season, (counts.get(p.season) || 0) + 1);
      }
    });
    return Array.from(counts.entries())
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.code.localeCompare(a.code));
  }, [paddyFarmerProfiles, selectedSeason]);

  const handleCarryForwardFromPreviousSeason = async () => {
    if (selectedSeason === 'ALL' || otherSeasonsWithProfiles.length === 0) return;
    const source = otherSeasonsWithProfiles[0];
    const confirmed = await showConfirm({
      title: 'Copy Farmers to New Season?',
      titleMr: `मागील हंगाम (${source.code}) मधून शेतकरी कॉपी करायचे?`,
      message: `Copy ${source.count} registered farmers (and 7/12 land records) into season ${selectedSeason} without tokens.`,
      messageMr: `हंगाम ${source.code} मधील ${source.count} शेतकरी व त्यांचे ७/१२ गट हंगाम ${selectedSeason} मध्ये (टोकनशिवाय) घेतले जातील. आधीच नोंद असलेले शेतकरी वगळले जातील.`,
      icon: '🌾',
      confirmText: 'Copy Farmers',
      confirmTextMr: 'शेतकरी कॉपी करा',
      confirmColor: 'green'
    });
    if (!confirmed) return;
    const added = carryForwardPaddyFarmers(source.code, selectedSeason);
    if (added > 0) {
      showToast(`हंगाम ${selectedSeason} मध्ये ${added} शेतकरी यशस्वीरित्या कॉपी झाले!`, 'success', 'हंगाम तयारी पूर्ण');
    } else {
      showToast(`हंगाम ${source.code} मधील सर्व शेतकरी आधीच ${selectedSeason} मध्ये आहेत.`, 'info');
    }
  };

  const [farmerEditTarget, setFarmerEditTarget] = useState<PaddyFarmerEditTarget | null>(null);

  const memberById = useMemo(() => {
    const map = new Map<string, Member>();
    members.forEach(m => map.set(m.id, m));
    return map;
  }, [members]);

  // Build heavy multi-key member lookup only when Add/Edit Token modal is actually opened
  const memberMatchLookup = useMemo(
    () => (showTokenModal ? createMemberMatchLookup(members) : null),
    [showTokenModal, members]
  );

  const seasonBaseTokens = useMemo(
    () =>
      paddyTokens
        .filter(t => selectedSeason === 'ALL' || t.season === selectedSeason)
        .sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.timestamp - a.timestamp),
    [paddyTokens, selectedSeason]
  );

  const seasonTokens = useMemo(() => {
    if (tokenStatusFilter === 'ZeroTokens') return [];
    const q = tokenSearch.trim().toLowerCase();
    if (tokenStatusFilter === 'ALL' && tokenLinkFilter === 'ALL' && !q) {
      return seasonBaseTokens;
    }
    return seasonBaseTokens.filter(t => {
      if (tokenStatusFilter !== 'ALL' && t.paymentStatus !== tokenStatusFilter) return false;
      if (tokenLinkFilter === 'linked' && !t.memberId) return false;
      if (tokenLinkFilter === 'non_member' && !!t.memberId) return false;
      if (!q) return true;
      return (
        t.farmerName.toLowerCase().includes(q) ||
        (t.farmerNameEn || '').toLowerCase().includes(q) ||
        (t.paddyFarmerId || '').toLowerCase().includes(q) ||
        (t.govtFarmerId || '').toLowerCase().includes(q) ||
        (t.tokenNumber || '').toLowerCase().includes(q) ||
        (t.village || '').toLowerCase().includes(q) ||
        (t.memberNo || '').toLowerCase().includes(q) ||
        (t.mobile || '').toLowerCase().includes(q) ||
        (t.bankAccountNo || '').toLowerCase().includes(q) ||
        (t.ifscCode || '').toLowerCase().includes(q)
      );
    });
  }, [seasonBaseTokens, tokenStatusFilter, tokenLinkFilter, tokenSearch]);

  const baseFarmerAggregates = useMemo(() => {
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
      villageEn?: string;
      gender?: 'Male' | 'Female' | 'Other';
      dob?: string;
      mobile?: string;
      aadhar?: string;
      bankAccountNo?: string;
      ifscCode?: string;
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
      _searchBlob: string;
    }>();

    // Seed from registered Mahamandal profiles first (so zero-token imported profiles are visible too!)
    paddyFarmerProfiles
      .filter(p => selectedSeason === 'ALL' || p.season === selectedSeason)
      .forEach(p => {
        const key = `${p.season}_${(p.paddyFarmerId || p.name).trim().toLowerCase()}`;
        if (map.has(key)) return;
        const linkedM = p.memberId ? memberById.get(p.memberId) : undefined;
        const resolvedTribal = p.isTribal !== undefined ? p.isTribal : linkedM ? linkedM.category === 'ST' : undefined;
        const satbaraList = p.satbaraList || [];
        let paddyHa = Number(p.totalPaddyAreaHa);
        let landHa = Number(p.totalLandAreaHa);
        if (satbaraList.length > 0 && (!Number.isFinite(paddyHa) || !Number.isFinite(landHa))) {
          const totals = computeSatbaraTotals(satbaraList);
          paddyHa = totals.totalPaddyAreaHa;
          landHa = totals.totalLandAreaHa;
        }
        paddyHa = Number.isFinite(paddyHa) ? paddyHa : 0;
        landHa = Number.isFinite(landHa) && landHa > 0 ? landHa : paddyHa;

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
          villageEn: p.villageEn || linkedM?.villageEn,
          gender: p.gender || linkedM?.gender,
          dob: p.dob || linkedM?.dob,
          mobile: p.mobile || linkedM?.mobile,
          aadhar: p.aadhar || linkedM?.aadhar,
          bankAccountNo: p.bankAccountNo || linkedM?.bankAccountNo,
          ifscCode: p.ifscCode || linkedM?.ifscCode,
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
          totalPaid: 0,
          _searchBlob: ''
        });
      });

    seasonBaseTokens.forEach(t => {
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
        villageEn: linkedM?.villageEn,
        gender: t.gender || linkedM?.gender,
        dob: t.dob || linkedM?.dob,
        mobile: t.mobile || linkedM?.mobile,
        aadhar: t.aadhar || linkedM?.aadhar,
        bankAccountNo: t.bankAccountNo || linkedM?.bankAccountNo,
        ifscCode: t.ifscCode || linkedM?.ifscCode,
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
        totalPaid: 0,
        _searchBlob: ''
      };
      existing.tokenCount += 1;
      existing.totalBags += Number(t.bags) || 0;
      existing.totalWeightQtl += Number(t.weightQtl) || 0;
      existing.totalGross += Number(t.grossAmount) || 0;
      existing.totalPaid += Number(t.paidAmount) || 0;
      if (!existing.nameEn && (t.farmerNameEn || linkedM?.nameEn)) {
        existing.nameEn = t.farmerNameEn || linkedM?.nameEn;
      }
      if (!existing.villageEn && linkedM?.villageEn) {
        existing.villageEn = linkedM.villageEn;
      }
      if (!existing.gender && (t.gender || linkedM?.gender)) {
        existing.gender = t.gender || linkedM?.gender;
      }
      if (!existing.dob && (t.dob || linkedM?.dob)) {
        existing.dob = t.dob || linkedM?.dob;
      }
      if (!existing.mobile && (t.mobile || linkedM?.mobile)) {
        existing.mobile = t.mobile || linkedM?.mobile;
      }
      if (!existing.aadhar && (t.aadhar || linkedM?.aadhar)) {
        existing.aadhar = t.aadhar || linkedM?.aadhar;
      }
      if (!existing.bankAccountNo && (t.bankAccountNo || linkedM?.bankAccountNo)) {
        existing.bankAccountNo = t.bankAccountNo || linkedM?.bankAccountNo;
      }
      if (!existing.ifscCode && (t.ifscCode || linkedM?.ifscCode)) {
        existing.ifscCode = t.ifscCode || linkedM?.ifscCode;
      }
      if (!existing.govtFarmerId && (t.govtFarmerId || linkedM?.farmerId)) {
        existing.govtFarmerId = t.govtFarmerId || linkedM?.farmerId;
      }
      if (existing.isTribal === undefined && tokTribal !== undefined) {
        existing.isTribal = tokTribal;
        existing.farmerCategory = t.farmerCategory || (tokTribal ? 'आदिवासी (ST)' : 'गैर-आदिवासी');
      }
      map.set(key, existing);
    });

    const list = Array.from(map.values());
    list.forEach(f => {
      const gutStr = f.satbaraList.length > 0 ? f.satbaraList.map(s => s.gutNo || '').join(' ') : '';
      f._searchBlob = `${f.name}|${f.nameEn || ''}|${f.paddyFarmerId || ''}|${f.govtFarmerId || ''}|${f.mobile || ''}|${f.bankAccountNo || ''}|${f.ifscCode || ''}|${f.village || ''}|${f.memberNo || ''}|${gutStr}`.toLowerCase();
    });

    return list.sort((a, b) => b.totalWeightQtl - a.totalWeightQtl || a.name.localeCompare(b.name));
  }, [memberById, paddyFarmerProfiles, seasonBaseTokens, selectedSeason]);

  const farmerAggregates = useMemo(() => {
    const q = tokenSearch.trim().toLowerCase();
    if (tokenLinkFilter === 'ALL' && tokenStatusFilter === 'ALL' && !q) {
      return baseFarmerAggregates;
    }
    return baseFarmerAggregates.filter(f => {
      if (tokenLinkFilter === 'linked' && !f.memberId) return false;
      if (tokenLinkFilter === 'non_member' && !!f.memberId) return false;
      if (tokenStatusFilter === 'ZeroTokens' && f.tokenCount !== 0) return false;
      if (tokenStatusFilter === 'Pending' && !(f.totalGross - f.totalPaid > 0 && f.totalPaid === 0)) return false;
      if (tokenStatusFilter === 'Partial' && !(f.totalPaid > 0 && f.totalPaid < f.totalGross)) return false;
      if (tokenStatusFilter === 'Paid' && !(f.totalGross > 0 && f.totalPaid >= f.totalGross)) return false;
      if (q && !f._searchBlob.includes(q)) return false;
      return true;
    });
  }, [baseFarmerAggregates, tokenLinkFilter, tokenStatusFilter, tokenSearch]);

  const activeListLength = tokenView === 'tokens' ? seasonTokens.length : farmerAggregates.length;
  const effectiveItemsPerPage = itemsPerPage === 0 ? Math.max(1, activeListLength) : itemsPerPage;
  const totalPages = Math.max(1, Math.ceil(activeListLength / effectiveItemsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const pageStartIdx = (safeCurrentPage - 1) * effectiveItemsPerPage;

  const paginatedTokens = useMemo(
    () => (tokenView === 'tokens' ? seasonTokens.slice(pageStartIdx, pageStartIdx + effectiveItemsPerPage) : []),
    [tokenView, seasonTokens, pageStartIdx, effectiveItemsPerPage]
  );

  const paginatedFarmers = useMemo(
    () => (tokenView === 'farmers' ? farmerAggregates.slice(pageStartIdx, pageStartIdx + effectiveItemsPerPage) : []),
    [tokenView, farmerAggregates, pageStartIdx, effectiveItemsPerPage]
  );

  const goToPage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setCurrentPage(clamped);
    tableScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openFarmerProfilePage = (season: string, paddyFarmerId: string, memberId?: string) => {
    if (memberId) {
      navigate(`/members/${memberId}?sub=paddy`);
      return;
    }
    navigate(`/paddy-farmer/${encodeURIComponent(season)}/${encodeURIComponent(paddyFarmerId)}`);
  };

  const openFarmerEditModal = (f: (typeof farmerAggregates)[number]) => {
    setFarmerEditTarget({
      profileId: f.profileId || `pprof_${f.season}_${f.paddyFarmerId}`,
      season: f.season,
      paddyFarmerId: f.paddyFarmerId,
      govtFarmerId: f.govtFarmerId,
      memberId: f.memberId,
      memberNo: f.memberNo,
      name: f.name,
      nameEn: f.nameEn,
      village: f.village,
      villageEn: f.villageEn,
      gender: f.gender,
      dob: f.dob,
      mobile: f.mobile,
      aadhar: f.aadhar,
      bankAccountNo: f.bankAccountNo,
      ifscCode: f.ifscCode,
      isTribal: f.isTribal,
      farmerCategory: f.farmerCategory,
      satbaraList: f.satbaraList,
      tokenCount: f.tokenCount
    });
  };

  const handleSaveFarmerEdit = (
    updatedProfile: PaddyFarmerProfile,
    options: { previousPaddyFarmerId: string; memberPatch?: PaddyTokenMemberPatch }
  ) => {
    updateFarmerProfileAndTokens(updatedProfile, options.previousPaddyFarmerId);
    if (options.memberPatch) {
      const targetMember = members.find(m => m.id === options.memberPatch!.memberId);
      if (targetMember) {
        const updatedMember = buildUpdatedMemberFromPatch(targetMember, options.memberPatch);
        if (updatedMember) updateMember(updatedMember);
      }
    }
    setFarmerEditTarget(null);
    showToast(`शेतकरी माहिती जतन झाली (${updatedProfile.name})`, 'success', 'शेतकरी प्रोफाईल');
  };

  const handleDeleteFarmerProfile = async (targetToDelete: PaddyFarmerEditTarget) => {
    if (targetToDelete.tokenCount > 0) {
      showToast('या शेतकऱ्याच्या नावावर टोकन नोंदी आहेत. प्रथम टोकन काढा किंवा फक्त माहिती Edit करा.', 'warning');
      return;
    }
    if (!targetToDelete.profileId) return;
    const confirmed = await showConfirm({
      title: 'Delete Farmer Profile',
      titleMr: 'शेतकरी प्रोफाईल काढून टाका',
      message: 'Remove this farmer profile record?',
      messageMr: `शेतकरी "${targetToDelete.name}" (${targetToDelete.paddyFarmerId}) यांची प्रोफाईल नोंद काढून टाकायची का?`,
      icon: '🗑️',
      confirmText: 'Delete',
      confirmTextMr: 'होय, काढा',
      cancelText: 'Cancel',
      cancelTextMr: 'रद्द करा',
      confirmColor: 'red',
      requirePin: settings.securityPin || '1234',
      pinLabelMr: 'शेतकरी प्रोफाईल काढण्यासाठी Security PIN टाका',
    });
    if (!confirmed) {
      return;
    }
    deletePaddyFarmerProfile(targetToDelete.profileId);
    setFarmerEditTarget(null);
    showToast('शेतकरी प्रोफाईल नोंद काढून टाकली!', 'success', 'डिलीट पूर्ण');
  };

  const handleDeleteToken = async (t: PaddyTokenRecord) => {
    const confirmed = await showConfirm({
      title: 'Delete Token Entry',
      titleMr: 'टोकन नोंद काढून टाका',
      message: 'Remove this farmer token record permanently?',
      messageMr: `टोकन क्र. ${t.tokenNumber} (${t.farmerName}) ही नोंद काढायची का?`,
      icon: '🗑️',
      confirmText: 'Delete',
      confirmTextMr: 'होय, काढा',
      cancelText: 'Cancel',
      cancelTextMr: 'रद्द करा',
      confirmColor: 'red',
      requirePin: settings.securityPin || '1234',
      pinLabelMr: 'टोकन नोंद काढण्यासाठी Security PIN टाका',
    });
    if (!confirmed) return;
    deletePaddyToken(t.id);
    showToast('टोकन नोंद काढून टाकली!', 'success', 'डिलीट पूर्ण');
  };

  const renderFarmerAvatar = (photoUrl: string | undefined, name: string, size: 'sm' | 'md') => {
    const initial = (name || '').trim().charAt(0);
    const sizeCls = size === 'md' ? 'w-10 h-10 text-base' : 'w-8 h-8 text-xs';
    return (
      <div
        className={`${sizeCls} rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-slate-600 dark:text-slate-200 shrink-0 overflow-hidden group-hover:bg-blue-600 group-hover:text-white transition-colors`}
      >
        {photoUrl ? (
          <img src={photoUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
        ) : initial ? (
          <span>{initial}</span>
        ) : (
          <User size={size === 'md' ? 18 : 14} />
        )}
      </div>
    );
  };

  const openNewTokenForFarmer = (f: (typeof farmerAggregates)[number]) => {
    setEditingTokenRecord(null);
    setTokenPrefillFarmer({
      season: f.season,
      paddyFarmerId: f.paddyFarmerId,
      govtFarmerId: f.govtFarmerId,
      memberId: f.memberId,
      memberNo: f.memberNo,
      farmerName: f.name,
      farmerNameEn: f.nameEn,
      village: f.village,
      villageEn: f.villageEn,
      gender: f.gender,
      dob: f.dob,
      mobile: f.mobile,
      aadhar: f.aadhar,
      bankAccountNo: f.bankAccountNo,
      ifscCode: f.ifscCode,
      isTribal: f.isTribal
    });
    setShowTokenModal(true);
  };

  const tokenSummaryKPI = useMemo(() => {
    let tribalFarmerCount = 0;
    let nonTribalFarmerCount = 0;
    baseFarmerAggregates.forEach(f => {
      if (f.isTribal === true) tribalFarmerCount++;
      else if (f.isTribal === false) nonTribalFarmerCount++;
    });

    const linkedMemberIds = new Set<string>();
    let totalBags = 0;
    let totalWeightQtl = 0;
    let totalGross = 0;
    let totalPaid = 0;
    seasonBaseTokens.forEach(t => {
      if (t.memberId) linkedMemberIds.add(t.memberId);
      totalBags += Number(t.bags) || 0;
      totalWeightQtl += Number(t.weightQtl) || 0;
      totalGross += Number(t.grossAmount) || 0;
      totalPaid += Number(t.paidAmount) || 0;
    });
    const totalPending = Math.max(0, totalGross - totalPaid);
    return {
      farmerCount: baseFarmerAggregates.length,
      tribalFarmerCount,
      nonTribalFarmerCount,
      linkedMemberCount: linkedMemberIds.size,
      tokenCount: seasonBaseTokens.length,
      totalBags,
      totalWeightQtl,
      totalGross,
      totalPaid,
      totalPending
    };
  }, [baseFarmerAggregates, seasonBaseTokens]);

  const openNewTokenModal = () => {
    setEditingTokenRecord(null);
    setTokenPrefillFarmer(null);
    setShowTokenModal(true);
  };

  const openEditTokenModal = (t: PaddyTokenRecord) => {
    setTokenPrefillFarmer(null);
    setEditingTokenRecord(t);
    setShowTokenModal(true);
  };

  const handleSaveToken = (payload: PaddyTokenRecord, memberPatch?: PaddyTokenMemberPatch) => {
    const isEdit = Boolean(editingTokenRecord);
    if (isEdit) updatePaddyToken(payload);
    else addPaddyToken(payload);

    if (memberPatch) {
      const targetMember = members.find(m => m.id === memberPatch.memberId);
      if (targetMember) {
        const updatedMember = buildUpdatedMemberFromPatch(targetMember, memberPatch);
        if (updatedMember) updateMember(updatedMember);
      }
    }

    setShowTokenModal(false);
    setEditingTokenRecord(null);
    setTokenPrefillFarmer(null);
    showToast(isEdit ? 'टोकन नोंद अपडेट झाली!' : 'नवीन टोकन नोंद जतन झाली!', 'success', 'टोकन नोंद');
  };

  const handleMarkTokenPaid = (t: PaddyTokenRecord) => {
    updatePaddyToken({
      ...t,
      paidAmount: t.grossAmount,
      paymentDate: format(new Date(), 'yyyy-MM-dd'),
      paymentStatus: 'Paid',
      timestamp: Date.now()
    });
    showToast(`टोकन #${t.tokenNumber} चे पेमेंट जमा झाले!`, 'success', 'पेमेंट जमा');
  };

  const handleDownloadTokenTemplate = () => {
    const headers = [
      'PaddyFarmerID', 'GovtFarmerID', 'FarmerName', 'NameEn', 'Village', 'VillageEn',
      'Gender', 'DOB', 'TribalStatus', 'GutNo', 'KhataNo', 'SatbaraVillage', 'TotalAreaHa', 'PaddyAreaHa',
      'Mobile', 'Aadhar', 'BankAccountNo', 'IFSCCode', 'TokenNo', 'PurchaseDate', 'Variety',
      'Bags', 'WeightQtl', 'RatePerQtl', 'GrossAmount', 'PaidAmount', 'PaymentDate', 'UTR', 'Remarks'
    ];
    const sample1 = [
      'MH-PADDY-10025', '987654321012', 'सुजान इसर बागडेरीया', 'Sujan Isar Bagderiya', 'इळदा', 'Ilada',
      'Male', '15-06-1975', 'आदिवासी', '124/1', '45', 'इळदा', '1.20', '1.00',
      '9876543210', '123456789012', '02003020001234', 'SBIN0001234', 'TK-2501', '15-12-2025', 'सामान्य (Common)',
      '50', '20.00', String(seasonMspCommon), String(Math.round(20 * seasonMspCommon)),
      String(Math.round(20 * seasonMspCommon)), '22-12-2025', 'PFMS998877', 'DBT पूर्ण (७/१२ क्र. १)'
    ];
    const sample2 = [
      'MH-PADDY-10025', '987654321012', 'सुजान इसर बागडेरीया', 'Sujan Isar Bagderiya', 'इळदा', 'Ilada',
      '', '', 'आदिवासी', '85/2', '18', 'बोरगाव', '0.75', '0.65',
      '9876543210', '', '', '', '', '', '', '', '', '', '', '', '', '', 'दुसरा ७/१२ गट (टोकन नाही)'
    ];
    const sample3 = [
      'MH-PADDY-10026', '', 'रमेश शामराव पाटील', 'Ramesh Shamrao Patil', 'इळदा', 'Ilada',
      'Male', '20-08-1982', 'गैर-आदिवासी', '42/3', '12', 'इळदा', '0.90', '0.80',
      '9822001122', '234567890123', '02003020005678', 'MAHB0000456', 'TK-2502', '15-12-2025', 'ग्रेड-A / अव्वल (Grade-A)',
      '40', '16.00', String(seasonMspGradeA), String(Math.round(16 * seasonMspGradeA)), '0', '', '', 'प्रलंबित'
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, sample1, sample2, sample3]);
    ws['!cols'] = [
      { wch: 18 }, { wch: 16 }, { wch: 24 }, { wch: 24 }, { wch: 14 }, { wch: 14 },
      { wch: 10 }, { wch: 13 }, { wch: 16 }, { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 12 }, { wch: 12 },
      { wch: 14 }, { wch: 16 }, { wch: 18 }, { wch: 14 }, { wch: 12 }, { wch: 14 },
      { wch: 18 }, { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 14 },
      { wch: 14 }, { wch: 14 }, { wch: 22 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Mahamandal_Tokens');
    XLSX.writeFile(wb, 'Mahamandal_Paddy_Tokens_Template.xlsx');
    showToast('टोकन Excel टेम्प्लेट डाउनलोड झाले!', 'success', 'डाउनलोड पूर्ण');
  };

  const handleImportMahamandalExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1 });
      const targetSeason = selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason;

      const result = processMahamandalImportRows({
        rows,
        targetSeason,
        members,
        existingProfiles: paddyFarmerProfiles,
        resolveMspForVariety,
        saveMatchedPaddyIdToMembers,
        overwriteExistingFarmerIds
      });

      if (result.error === 'EMPTY_SHEET') {
        showToast('Excel फाईलमध्ये डेटा रिकामा आहे.', 'warning');
        e.target.value = '';
        return;
      }
      if (result.error === 'MISSING_NAME_COLUMN') {
        showToast("Excel मध्ये 'FarmerName' / 'Name (English)' / 'नाव' किंवा 'MemberNo' हा कॉलम सापडला नाही.", 'warning');
        e.target.value = '';
        return;
      }

      const { newProfiles, newTokens, memberUpdates, upgradedFallbackIds, stats } = result;
      importPaddyTokensAndProfiles(newProfiles, newTokens, memberUpdates, {
        overwriteExistingIds: saveMatchedPaddyIdToMembers && overwriteExistingFarmerIds,
        upgradedFallbackIds
      });

      setImportSummary(
        `हंगाम ${targetSeason}: एकूण ${newProfiles.length} अद्वितीय शेतकरी प्रोफाईल्स (${stats.satbaraRowCount} ७/१२ नोंदी) व ${newTokens.length} टोकन नोंदी इम्पोर्ट झाल्या (${stats.linkedCount} ओळी सभासद लिंक, ${stats.nonMemberCount} बिगर-सभासद | आदिवासी: ${stats.tribalRowCount}, गैर-आदिवासी: ${stats.nonTribalRowCount} | ${stats.farmerIdFilledCount} सभासदांचे Farmer ID ${overwriteExistingFarmerIds ? 'अपडेट' : 'जतन'} व ${stats.nameEnFilledCount} इंग्रजी नाव जतन).`
      );
      showToast(
        `इम्पोर्ट पूर्ण: ${newProfiles.length} शेतकरी व ${newTokens.length} टोकन नोंदी!`,
        'success',
        'Excel Import पूर्ण'
      );
    } catch (err) {
      console.error('Import failed:', err);
      showToast('Excel फाईल वाचताना त्रुटी आली. कृपया फॉरमॅट तपासा.', 'error', 'Import त्रुटी');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportTokensExcel = async () => {
    const wb = XLSXStyle.utils.book_new();
    const aggByMemberId = new Map<string, (typeof farmerAggregates)[number]>();
    const aggByPid = new Map<string, (typeof farmerAggregates)[number]>();
    farmerAggregates.forEach(fa => {
      if (fa.memberId) aggByMemberId.set(fa.memberId, fa);
      if (fa.paddyFarmerId) aggByPid.set(fa.paddyFarmerId, fa);
    });

    const wsTokens = buildGenericStyledSheet({
      title: 'शेतकरीनिहाय धान खरेदी टोकन व पेमेंट ट्रॅकर',
      subtitle: `हंगाम: ${selectedSeason} | तारीख: ${format(new Date(), 'dd-MM-yyyy')}`,
      headers: [
        'अ.क्र.', 'महामंडळ Farmer ID', 'सभासद क्र.', 'शेतकऱ्याचे नाव', 'इंग्रजी नाव', 'गाव',
        'लिंग (Gender)', 'जन्मतारीख (DOB)', 'प्रवर्ग (आदि/गैर-आदि)',
        'बँक खाते क्र.', 'IFSC Code',
        'टोकन क्र.', 'खरेदी दिनांक', 'पोती', 'वजन (Qtl)', 'दर (₹)',
        'एकूण देय (₹)', 'जमा रक्कम (₹)', 'येणे बाकी (₹)', 'पेमेंट स्थिती', 'UTR / संदर्भ'
      ],
      rows: seasonTokens.map((t, idx) => {
        const tokAgg = (t.memberId ? aggByMemberId.get(t.memberId) : undefined) || (t.paddyFarmerId ? aggByPid.get(t.paddyFarmerId) : undefined);
        const tokLinkedM = t.memberId ? memberById.get(t.memberId) : undefined;
        const tokGender = t.gender || tokAgg?.gender || tokLinkedM?.gender;
        const tokDob = t.dob || tokAgg?.dob || tokLinkedM?.dob;
        return [
          idx + 1,
          t.paddyFarmerId,
          t.memberNo || 'बिगर-सभासद',
          t.farmerName,
          t.farmerNameEn || '-',
          t.village,
          formatFarmerGender(tokGender, 'full'),
          tokDob ? fmtDate(tokDob) : '-',
          t.isTribal === true ? 'आदिवासी' : t.isTribal === false ? 'गैर-आदिवासी' : '-',
          t.bankAccountNo || tokAgg?.bankAccountNo || tokLinkedM?.bankAccountNo || '-',
          t.ifscCode || tokAgg?.ifscCode || tokLinkedM?.ifscCode || '-',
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
        ];
      }),
      totalsRow: [
        '', '', '', `एकूण (${seasonTokens.length} टोकन)`, '', '', '', '', '', '', '', '', '',
        seasonTokens.reduce((s, t) => s + t.bags, 0),
        Number(seasonTokens.reduce((s, t) => s + t.weightQtl, 0).toFixed(2)),
        '',
        seasonTokens.reduce((s, t) => s + t.grossAmount, 0),
        seasonTokens.reduce((s, t) => s + t.paidAmount, 0),
        seasonTokens.reduce((s, t) => s + Math.max(0, t.grossAmount - t.paidAmount), 0),
        '', ''
      ],
      alignments: ['center', 'center', 'center', 'left', 'left', 'center', 'center', 'center', 'center', 'center', 'center', 'center', 'center', 'right', 'right', 'right', 'right', 'right', 'right', 'center', 'center'],
      colWidths: [7, 18, 13, 24, 22, 13, 14, 13, 16, 18, 14, 14, 12, 10, 12, 10, 15, 15, 15, 16, 18]
    });

    const wsFarmers = buildGenericStyledSheet({
      title: 'महामंडळ शेतकरीनिहाय धान विक्री व ७/१२ आराजी गोषवारा',
      subtitle: `हंगाम: ${selectedSeason}`,
      headers: [
        'अ.क्र.', 'महामंडळ Farmer ID', 'प्रकार / सभासद क्र.', 'शेतकऱ्याचे नाव', 'इंग्रजी नाव', 'गाव',
        'लिंग (Gender)', 'जन्मतारीख (DOB)', 'प्रवर्ग (आदि/गैर-आदि)',
        'बँक खाते क्र.', 'IFSC Code',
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
          formatFarmerGender(f.gender, 'full'),
          f.dob ? fmtDate(f.dob) : '-',
          f.isTribal === true ? 'आदिवासी' : f.isTribal === false ? 'गैर-आदिवासी' : '-',
          f.bankAccountNo || '-',
          f.ifscCode || '-',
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
        '', '', '', `एकूण (${farmerAggregates.length} शेतकरी)`, '', '', '', '', '', '', '',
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
      alignments: ['center', 'center', 'center', 'left', 'left', 'center', 'center', 'center', 'center', 'center', 'center', 'center', 'left', 'right', 'right', 'right', 'center', 'right', 'right', 'right', 'right', 'right', 'right'],
      colWidths: [7, 20, 18, 24, 22, 14, 14, 13, 16, 18, 14, 11, 28, 15, 15, 13, 12, 12, 14, 15, 15, 15, 15]
    });

    XLSXStyle.utils.book_append_sheet(wb, wsFarmers, 'Farmer_Wise_Summary');
    XLSXStyle.utils.book_append_sheet(wb, wsTokens, 'Paddy_Tokens_List');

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
    <>
      <div className="p-3 sm:p-4 md:p-6 pb-28 md:pb-24 space-y-3 sm:space-y-5">
        {/* Page Header */}
        <StickyPageHeader
          className="-mx-3 sm:-mx-4 md:-mx-6 px-3 sm:px-4 md:px-6 -mt-3 sm:-mt-4 md:-mt-6 py-2 sm:pt-3 sm:pb-3 md:pt-4 flex flex-row sm:flex-col md:flex-row items-center sm:items-stretch md:items-center justify-between gap-2 sm:gap-3"
          defaultClassName="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shadow-sm"
          scrolledClassName="bg-white/90 dark:bg-slate-800/90 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              onClick={() => navigate('/paddy-purchase')}
              className="p-1.5 sm:p-2 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 transition shrink-0"
              title="धान खरेदीकडे परत जा"
              aria-label="धान खरेदीकडे परत जा"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl md:text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-1.5 sm:gap-2 truncate">
                <Users className="text-amber-600 shrink-0" size={19} />
                <span className="sm:hidden truncate">धान व टोकन</span>
                <span className="hidden sm:inline">धान शेतकरी व टोकन ट्रॅकर</span>
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400">
                महामंडळ Farmer ID नुसार हंगामनिहाय शेतकरीनिहाय गोषवारा, ७/१२ प्रोफाईल व टोकन पेमेंट
              </p>
            </div>
          </div>

          {/* Mobile Compact Actions (+ टोकन + Frosted-Glass Blur ⋮ Menu) */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openNewTokenModal}
              className="bg-blue-600 hover:bg-blue-700 active:scale-95 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 shadow-sm whitespace-nowrap transition"
            >
              <Plus size={14} className="shrink-0" />
              <span>टोकन</span>
            </button>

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
              aria-label="धान आणि Excel पर्याय"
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
                  className="fixed z-[10002] w-72 max-w-[calc(100vw-24px)] rounded-2xl bg-white/80 dark:bg-slate-800/80 backdrop-blur-xl backdrop-saturate-150 border border-white/70 dark:border-slate-600/60 shadow-2xl ring-1 ring-black/5 dark:ring-white/10 py-2 sm:hidden"
                >
                  <div className="px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    धान व Excel पर्याय
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMobileActionsMenu(false);
                      handleDownloadTokenTemplate();
                    }}
                    className="w-full px-4 py-2.5 text-left text-[15px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 dark:hover:bg-blue-400/20 flex items-center gap-3 whitespace-nowrap transition-colors"
                  >
                    <Download size={19} className="text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>Template डाउनलोड</span>
                  </button>
                  {isAdminUser && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMobileActionsMenu(false);
                        setImportSummary(null);
                        setShowImportModal(true);
                      }}
                      className="w-full px-4 py-2.5 text-left text-[15px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 dark:hover:bg-indigo-400/20 flex items-center gap-3 whitespace-nowrap transition-colors"
                    >
                      <Upload size={19} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>महामंडळ यादी / टोकन Import</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMobileActionsMenu(false);
                      handleExportTokensExcel();
                    }}
                    className="w-full px-4 py-2.5 text-left text-[15px] font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-500/10 dark:hover:bg-teal-400/20 flex items-center gap-3 whitespace-nowrap transition-colors"
                  >
                    <FileSpreadsheet size={19} className="text-teal-600 dark:text-teal-400 shrink-0" />
                    <span>Excel Export</span>
                  </button>
                  {isAdminUser && selectedSeason !== 'ALL' && otherSeasonsWithProfiles.length > 0 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMobileActionsMenu(false);
                        handleCarryForwardFromPreviousSeason();
                      }}
                      className="w-full px-4 py-2.5 text-left text-[15px] font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 dark:hover:bg-amber-400/20 flex items-center gap-3 whitespace-nowrap transition-colors"
                    >
                      <Users size={19} className="text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{otherSeasonsWithProfiles[0].code} मधून शेतकरी घ्या</span>
                    </button>
                  )}
                  <div className="my-1.5 border-t border-slate-200/70 dark:border-slate-600/60" />
                  <Link
                    to="/paddy-billing"
                    role="menuitem"
                    onClick={() => setShowMobileActionsMenu(false)}
                    className="w-full px-4 py-2.5 text-left text-[15px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 dark:hover:bg-emerald-400/20 flex items-center gap-3 whitespace-nowrap transition-colors"
                  >
                    <Receipt size={19} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>कमिशन व बिले</span>
                  </Link>
                </div>
              </>,
              document.body
            )}
          </div>

          {/* Desktop / Tablet Season Selector & Billing Link (unchanged) */}
          <div className="hidden sm:flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">हंगाम:</span>
              <select
                value={selectedSeason}
                onChange={(e) => { setSelectedSeason(e.target.value); setCurrentPage(1); }}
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
              to="/paddy-billing"
              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold flex items-center gap-1.5 transition"
              title="संस्थेचे कमिशन व बिले पहा"
            >
              <Receipt size={14} /> कमिशन व बिले
            </Link>
          </div>
        </StickyPageHeader>

        {/* Mobile Non-Sticky Season Bar & Collapsible ID Protection Info */}
        <div className="sm:hidden space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0 flex items-center gap-1.5 bg-white dark:bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">हंगाम:</span>
              <select
                value={selectedSeason}
                onChange={(e) => { setSelectedSeason(e.target.value); setCurrentPage(1); }}
                aria-label="हंगाम निवडा"
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-white outline-none w-full min-w-0 truncate"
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
            <button
              type="button"
              onClick={() => setShowMobileIdInfo(prev => !prev)}
              aria-expanded={showMobileIdInfo}
              className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 shadow-sm transition ${
                showMobileIdInfo
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
              }`}
            >
              <Info size={13} />
              <span>ID माहिती</span>
            </button>
          </div>
          {showMobileIdInfo && (
            <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl p-3 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
              <b>महामंडळ Farmer ID स्वतंत्र संरक्षण:</b> हा विभाग फक्त <b>धान खरेदीसाठी महामंडळाने दिलेला Farmer ID</b> (<code className="px-1 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 font-mono text-[11px]">paddyFarmerId</code>) वापरतो — आपल्या सभासद प्रोफाईलवरील <b>शासकीय ७/१२ Farmer ID</b> (<code className="px-1 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 font-mono text-[11px]">farmerId</code>) ला कोणताही बदल होत नाही.
            </div>
          )}
        </div>

        {/* Desktop / Tablet Info Banner & Quick Actions (unchanged) */}
        <div className="hidden sm:flex bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl p-3.5 text-xs text-blue-900 dark:text-blue-200 flex-wrap items-center justify-between gap-3">
          <div>
            <b>महामंडळ Farmer ID स्वतंत्र संरक्षण:</b> हा विभाग फक्त <b>धान खरेदीसाठी महामंडळाने दिलेला Farmer ID</b> (<code className="px-1 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 font-mono text-[11px]">paddyFarmerId</code>) वापरतो — आपल्या सभासद प्रोफाईलवरील <b>शासकीय ७/१२ Farmer ID</b> (<code className="px-1 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 font-mono text-[11px]">farmerId</code>) ला कोणताही बदल होत नाही.
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleDownloadTokenTemplate}
              className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 rounded-lg font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 flex items-center gap-1"
            >
              <Download size={14} /> Template
            </button>
            {isAdminUser && (
              <button
                onClick={() => { setImportSummary(null); setShowImportModal(true); }}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center gap-1 shadow-sm"
              >
                <Upload size={14} /> महामंडळ यादी / टोकन Import
              </button>
            )}
            <button
              onClick={openNewTokenModal}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold flex items-center gap-1 shadow-sm"
            >
              <Plus size={14} /> नवीन टोकन नोंद
            </button>
            {isAdminUser && selectedSeason !== 'ALL' && otherSeasonsWithProfiles.length > 0 && (
              <button
                type="button"
                onClick={handleCarryForwardFromPreviousSeason}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold flex items-center gap-1 shadow-sm"
                title={`हंगाम ${otherSeasonsWithProfiles[0].code} मधील नोंदणीकृत शेतकरी व ७/१२ या हंगामात घ्या`}
              >
                <Users size={14} /> {otherSeasonsWithProfiles[0].code} मधून शेतकरी घ्या
              </button>
            )}
            <button
              onClick={handleExportTokensExcel}
              className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-bold flex items-center gap-1 shadow-sm"
            >
              <FileSpreadsheet size={14} /> Excel Export
            </button>
          </div>
        </div>

        {/* KPI Cards (hidden on Notices tab across desktop and mobile) */}
        {tokenView !== 'notices' && (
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
        )}

        {/* Main Card: Sub-tabs, Filters & Tables */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="p-3 sm:p-4 border-b dark:border-slate-700 flex flex-col md:flex-row-reverse md:items-center md:justify-between gap-2.5 sm:gap-3">
            {/* Sub-Tabs: single 3-column row at top on mobile; right-aligned full labels on desktop */}
            <div className="grid grid-cols-3 md:flex md:flex-wrap p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border dark:border-slate-700 gap-1 md:gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => { setTokenView('farmers'); setCurrentPage(1); }}
                className={`px-1.5 sm:px-3 py-1.5 md:py-1 text-[11px] sm:text-xs font-bold rounded-lg md:rounded-md transition whitespace-nowrap flex items-center justify-center gap-0.5 sm:gap-1 ${
                  tokenView === 'farmers'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <span className="sm:hidden">शेतकरी</span>
                <span className="hidden sm:inline">शेतकरीनिहाय गोषवारा</span>
                <span className={`text-[10px] sm:text-xs ${tokenView === 'farmers' ? 'opacity-85' : 'opacity-70'}`}>
                  ({farmerAggregates.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => { setTokenView('tokens'); setCurrentPage(1); }}
                className={`px-1.5 sm:px-3 py-1.5 md:py-1 text-[11px] sm:text-xs font-bold rounded-lg md:rounded-md transition whitespace-nowrap flex items-center justify-center gap-0.5 sm:gap-1 ${
                  tokenView === 'tokens'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <span className="sm:hidden">टोकन</span>
                <span className="hidden sm:inline">टोकन नोंदी</span>
                <span className={`text-[10px] sm:text-xs ${tokenView === 'tokens' ? 'opacity-85' : 'opacity-70'}`}>
                  ({seasonTokens.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => { setTokenView('notices'); setCurrentPage(1); }}
                className={`px-1.5 sm:px-3 py-1.5 md:py-1 text-[11px] sm:text-xs font-bold rounded-lg md:rounded-md transition whitespace-nowrap flex items-center justify-center gap-0.5 sm:gap-1 ${
                  tokenView === 'notices'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                }`}
              >
                <span className="sm:hidden">नोटीस</span>
                <span className="hidden sm:inline">नोटीस व दैनिक यादी</span>
                <span className={`text-[10px] sm:text-xs ${tokenView === 'notices' ? 'opacity-90' : 'opacity-75'}`}>
                  ({paddyNotices.length})
                </span>
              </button>
            </div>

            {tokenView !== 'notices' ? (
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 flex-1 min-w-0">
                <SearchInput
                  placeholder="नाव, Farmer ID, टोकन क्र. शोधा..."
                  value={searchInput}
                  onChangeValue={setSearchInput}
                  onClear={() => { setSearchInput(''); setTokenSearch(''); setCurrentPage(1); }}
                  containerClassName="w-full sm:flex-1 sm:min-w-[200px] sm:max-w-xs"
                  inputClassName="w-full pl-8 pr-8 py-2 sm:py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30"
                  leftIconSize={14}
                />
                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
                  <select
                    value={tokenStatusFilter}
                    onChange={e => {
                      const nextStatus = e.target.value as 'ALL' | 'Pending' | 'Partial' | 'Paid' | 'ZeroTokens';
                      setTokenStatusFilter(nextStatus);
                      if (nextStatus === 'ZeroTokens') setTokenView('farmers');
                      setCurrentPage(1);
                    }}
                    className="w-full sm:w-auto min-w-0 px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-bold border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white truncate"
                  >
                    <option value="ALL">सर्व पेमेंट स्थिती</option>
                    <option value="Pending">बाकी (Pending)</option>
                    <option value="Partial">अंशतः जमा (Partial)</option>
                    <option value="Paid">जमा पूर्ण (Paid)</option>
                    <option value="ZeroTokens">टोकन बाकी (० टोकन)</option>
                  </select>
                  <select
                    value={tokenLinkFilter}
                    onChange={e => { setTokenLinkFilter(e.target.value as any); setCurrentPage(1); }}
                    className="w-full sm:w-auto min-w-0 px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-bold border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white truncate"
                  >
                    <option value="ALL">सर्व शेतकरी</option>
                    <option value="linked">संस्थेचे सभासद (Linked)</option>
                    <option value="non_member">बिगर-सभासद (Non-Member)</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                📢 दैनिक गावनिहाय शेतकरी नोटीस व खरेदी वेळापत्रक नोटीस बिल्डर
              </div>
            )}
          </div>

          {tokenView === 'notices' ? (
            <div className="p-4">
              <PaddyNoticeBoardTab
                selectedSeason={selectedSeason}
                seasonName={paddySeasons.find(s => s.code === selectedSeason)?.name || selectedSeason}
                bagWeightQtl={settings.paddySettings?.bagWeightQtl || 0.4}
                seasonLimitPerHa={seasonLimitPerHa}
                profiles={paddyFarmerProfiles}
                tokens={paddyTokens}
                members={members}
                notices={paddyNotices}
                societyName={settings.societyName}
                isAdminUser={isAdminUser}
                onAddNotice={addPaddyNotice}
                onUpdateNotice={updatePaddyNotice}
                onDeleteNotice={deletePaddyNotice}
                onQuickCreateToken={(f) => {
                  const matchedProfile = paddyFarmerProfiles.find(
                    p =>
                      (selectedSeason === 'ALL' || p.season === selectedSeason) &&
                      String(p.paddyFarmerId || '').trim().toUpperCase() ===
                        String(f.paddyFarmerId || '').trim().toUpperCase()
                  );
                  setEditingTokenRecord(null);
                  setTokenPrefillFarmer({
                    season: selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason,
                    paddyFarmerId: f.paddyFarmerId,
                    govtFarmerId: matchedProfile?.govtFarmerId,
                    memberId: matchedProfile?.memberId,
                    memberNo: matchedProfile?.memberNo,
                    farmerName: f.farmerName,
                    farmerNameEn: matchedProfile?.nameEn,
                    village: f.village,
                    villageEn: matchedProfile?.villageEn,
                    gender: matchedProfile?.gender,
                    dob: matchedProfile?.dob,
                    mobile: matchedProfile?.mobile,
                    aadhar: matchedProfile?.aadhar,
                    bankAccountNo: matchedProfile?.bankAccountNo,
                    ifscCode: matchedProfile?.ifscCode,
                    isTribal: matchedProfile?.isTribal,
                    suggestedBags: f.bags,
                    purchaseDate: f.noticeDate
                  });
                  setShowTokenModal(true);
                }}
              />
            </div>
          ) : tokenView === 'tokens' ? (
            <>
              {/* Mobile Compact List (Members-page style with Farmer ID below name) */}
              <div className="sm:hidden divide-y divide-slate-100 dark:divide-slate-700/70">
                {paginatedTokens.map(t => {
                  const pending = Math.max(0, t.grossAmount - t.paidAmount);
                  const tokMember = t.memberId ? memberById.get(t.memberId) : undefined;
                  const tokDisplayName = getLocalizedText(
                    farmerNameLang,
                    t.farmerName,
                    t.farmerNameEn || tokMember?.nameEn || (farmerNameLang === 'en' ? tokMember?.name : '')
                  );
                  const tokDisplayVillage = getLocalizedText(
                    farmerNameLang,
                    t.village,
                    tokMember?.villageEn || (farmerNameLang === 'en' ? tokMember?.village : '')
                  );
                  return (
                    <div key={t.id} className="px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => openFarmerProfilePage(t.season, t.paddyFarmerId || t.farmerName, t.memberId)}
                          className="shrink-0 group mt-0.5"
                          aria-label={`${tokDisplayName} प्रोफाईल उघडा`}
                        >
                          {renderFarmerAvatar(tokMember?.photoUrl, tokDisplayName, 'md')}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => openFarmerProfilePage(t.season, t.paddyFarmerId || t.farmerName, t.memberId)}
                              className="font-bold text-[15px] text-slate-800 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 leading-snug break-words text-left min-w-0"
                            >
                              {tokDisplayName}
                            </button>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                t.paymentStatus === 'Paid'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                  : t.paymentStatus === 'Partial'
                                  ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                                  : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                              }`}
                            >
                              {t.paymentStatus === 'Paid' ? <CheckCircle2 size={10} /> : t.paymentStatus === 'Partial' ? <AlertCircle size={10} /> : <Clock size={10} />}
                              {t.paymentStatus === 'Paid' ? 'Paid' : t.paymentStatus === 'Partial' ? 'Partial' : 'Pending'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 text-[11px] leading-tight">
                            {t.paddyFarmerId && (
                              <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                                {t.paddyFarmerId}
                              </span>
                            )}
                            {tokDisplayVillage && (
                              <span className="text-slate-500 dark:text-slate-400">
                                {t.paddyFarmerId ? `| ${tokDisplayVillage}` : tokDisplayVillage}
                              </span>
                            )}
                            {t.isTribal === true && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">आदिवासी</span>
                            )}
                            {t.isTribal === false && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">गैर-आदि</span>
                            )}
                          </div>

                          {t.govtFarmerId && (
                            <div className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mt-0.5">
                              AgriStack: {t.govtFarmerId}
                            </div>
                          )}

                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{t.tokenNumber}</span>
                            {' • '}
                            {fmtDate(t.purchaseDate)}
                            {' • '}
                            {t.bags} पोती ({t.weightQtl.toFixed(2)} Qtl)
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="font-mono font-bold text-slate-800 dark:text-white">₹{t.grossAmount.toLocaleString()}</span>
                              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">जमा ₹{t.paidAmount.toLocaleString()}</span>
                              {pending > 0 && (
                                <span className="font-mono text-amber-600 dark:text-amber-400 font-semibold">बाकी ₹{pending.toLocaleString()}</span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {t.memberId ? (
                                <button
                                  type="button"
                                  onClick={() => navigate(`/members/${t.memberId}?sub=paddy`)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                                >
                                  <UserCheck size={10} /> #{t.memberNo}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openFarmerProfilePage(t.season, t.paddyFarmerId || t.farmerName)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800"
                                >
                                  <UserX size={10} /> बिगर
                                </button>
                              )}
                              {isAdminUser && t.paymentStatus !== 'Paid' && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkTokenPaid(t)}
                                  className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded text-[10px] font-bold"
                                >
                                  जमा करा
                                </button>
                              )}
                              {isAdminUser && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditTokenModal(t)}
                                    className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded"
                                    aria-label="टोकन Edit करा"
                                  >
                                    <Edit size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteToken(t)}
                                    className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                                    aria-label="टोकन Delete करा"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {seasonTokens.length === 0 && (
                  <div className="p-8 text-center text-slate-400 text-sm">
                    अद्याप टोकन नोंदी नाहीत. वरील &quot;+ नवीन टोकन नोंद&quot; किंवा &quot;महामंडळ यादी Import&quot; वापरा.
                  </div>
                )}
              </div>

              {/* Desktop / Tablet Table (Farmer ID merged below name -> 9 columns) */}
              <div ref={tableScrollRef} className="hidden sm:block overflow-x-auto max-h-[65vh]">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2.5">{colLabel('दिनांक / टोकन क्र.')}</th>
                      <th className="px-3 py-2.5">{colLabel('शेतकऱ्याचे नाव / गाव')}</th>
                      <th className="px-3 py-2.5">{colLabel('सभासद लिंक')}</th>
                      <th className="px-3 py-2.5 text-right">{colLabel('पोती / वजन (Qtl)')}</th>
                      <th className="px-3 py-2.5 text-right">{colLabel('एकूण देय (₹)')}</th>
                      <th className="px-3 py-2.5 text-right">{colLabel('जमा (₹)')}</th>
                      <th className="px-3 py-2.5 text-right">{colLabel('बाकी (₹)')}</th>
                      <th className="px-3 py-2.5 text-center">{colLabel('स्थिती')}</th>
                      <th className="px-3 py-2.5 text-right">{colLabel('कृती')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {paginatedTokens.map(t => {
                      const pending = Math.max(0, t.grossAmount - t.paidAmount);
                      const tokMember = t.memberId ? memberById.get(t.memberId) : undefined;
                      const tokDisplayName = getLocalizedText(
                        farmerNameLang,
                        t.farmerName,
                        t.farmerNameEn || tokMember?.nameEn || (farmerNameLang === 'en' ? tokMember?.name : '')
                      );
                      const tokDisplayVillage = getLocalizedText(
                        farmerNameLang,
                        t.village,
                        tokMember?.villageEn || (farmerNameLang === 'en' ? tokMember?.village : '')
                      );
                      return (
                        <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40">
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="font-bold text-slate-800 dark:text-white font-mono text-xs">{t.tokenNumber}</div>
                            <div className="text-[11px] text-slate-500">{fmtDate(t.purchaseDate)}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-start gap-2.5">
                              <button
                                type="button"
                                onClick={() => openFarmerProfilePage(t.season, t.paddyFarmerId || t.farmerName, t.memberId)}
                                className="shrink-0 group mt-0.5"
                                title={t.memberId ? 'सभासद प्रोफाईल उघडा' : 'बिगर-सभासद शेतकरी प्रोफाईल उघडा'}
                              >
                                {renderFarmerAvatar(tokMember?.photoUrl, tokDisplayName, 'sm')}
                              </button>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openFarmerProfilePage(t.season, t.paddyFarmerId || t.farmerName, t.memberId)}
                                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline text-left leading-snug"
                                    title={t.memberId ? 'सभासद प्रोफाईल उघडा' : 'बिगर-सभासद शेतकरी प्रोफाईल उघडा'}
                                  >
                                    {tokDisplayName}
                                  </button>
                                  {t.isTribal === true && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">आदिवासी</span>
                                  )}
                                  {t.isTribal === false && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">गैर-आदि</span>
                                  )}
                                </div>
                                {(t.paddyFarmerId || t.govtFarmerId) && (
                                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono leading-tight mt-0.5">
                                    {t.paddyFarmerId && (
                                      <span className="font-semibold text-indigo-700 dark:text-indigo-300">{t.paddyFarmerId}</span>
                                    )}
                                    {t.govtFarmerId && (
                                      <span className="text-[10px] text-slate-400 font-normal">AgriStack: {t.govtFarmerId}</span>
                                    )}
                                  </div>
                                )}
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {tokDisplayVillage}
                                  {(t.gender || tokMember?.gender) ? ` • ${formatFarmerGender(t.gender || tokMember?.gender)}` : ''}
                                  {(t.dob || tokMember?.dob) ? ` • जन्म: ${fmtDate(t.dob || tokMember?.dob)}` : ''}
                                  {t.mobile ? ` • ${t.mobile}` : ''}
                                  {t.ifscCode ? ` • IFSC: ${t.ifscCode}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {t.memberId ? (
                              <button
                                onClick={() => navigate(`/members/${t.memberId}?sub=paddy`)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 hover:underline"
                                title="सभासद प्रोफाईल उघडा"
                              >
                                <UserCheck size={12} /> सभासद #{t.memberNo}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openFarmerProfilePage(t.season, t.paddyFarmerId || t.farmerName)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800 hover:bg-amber-100 transition"
                                title="बिगर-सभासद शेतकरी प्रोफाईल उघडा"
                              >
                                <UserX size={12} /> बिगर-सभासद
                              </button>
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
                              {isAdminUser && t.paymentStatus !== 'Paid' && (
                                <button
                                  onClick={() => handleMarkTokenPaid(t)}
                                  className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded text-[11px] font-bold"
                                >
                                  जमा करा
                                </button>
                              )}
                              {isAdminUser && (
                                <>
                                  <button
                                    onClick={() => openEditTokenModal(t)}
                                    className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded"
                                  >
                                    <Edit size={15} />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteToken(t)}
                                    className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {seasonTokens.length === 0 && (
                      <tr>
                        <td colSpan={9} className="p-8 text-center text-slate-400">
                          अद्याप टोकन नोंदी नाहीत. वरील &quot;+ नवीन टोकन नोंद&quot; किंवा &quot;महामंडळ यादी Import&quot; वापरा.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              {/* Mobile Compact List (Members-page style with Farmer ID below name) */}
              <div className="sm:hidden divide-y divide-slate-100 dark:divide-slate-700/70">
                {paginatedFarmers.map(f => {
                  const pending = Math.max(0, f.totalGross - f.totalPaid);
                  const maxQtl = seasonLimitPerHa > 0 && f.totalPaddyAreaHa > 0 ? Number((f.totalPaddyAreaHa * seasonLimitPerHa).toFixed(2)) : 0;
                  const isOverLimit = maxQtl > 0 && f.totalWeightQtl > maxQtl;
                  const linkedM = f.memberId ? memberById.get(f.memberId) : undefined;
                  const farmerDisplayName = getLocalizedText(
                    farmerNameLang,
                    f.name,
                    f.nameEn || (farmerNameLang === 'en' ? linkedM?.name : '')
                  );
                  const farmerDisplayVillage = getLocalizedText(
                    farmerNameLang,
                    f.village,
                    f.villageEn || (farmerNameLang === 'en' ? linkedM?.village : '')
                  );
                  return (
                    <div key={f.key} className="px-3 py-2.5 hover:bg-blue-50/50 dark:hover:bg-blue-900/20 transition-colors">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => openFarmerProfilePage(f.season, f.paddyFarmerId, f.memberId)}
                          className="shrink-0 group mt-0.5"
                          aria-label={`${farmerDisplayName} प्रोफाईल उघडा`}
                        >
                          {renderFarmerAvatar(linkedM?.photoUrl, farmerDisplayName, 'md')}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => openFarmerProfilePage(f.season, f.paddyFarmerId, f.memberId)}
                              className="font-bold text-[15px] text-slate-800 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 leading-snug break-words text-left min-w-0"
                            >
                              {farmerDisplayName}
                            </button>
                            {f.memberId ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/members/${f.memberId}?sub=paddy`)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 shrink-0"
                              >
                                <BadgeCheck size={10} /> #{f.memberNo}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openFarmerProfilePage(f.season, f.paddyFarmerId)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 shrink-0"
                              >
                                <UserX size={10} /> बिगर
                              </button>
                            )}
                          </div>

                          <div className="text-[11px] leading-tight mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            {f.paddyFarmerId && (
                              <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                                {f.paddyFarmerId}
                              </span>
                            )}
                            {farmerDisplayVillage && (
                              <span className="text-slate-500 dark:text-slate-400">
                                {f.paddyFarmerId ? `| ${farmerDisplayVillage}` : farmerDisplayVillage}
                              </span>
                            )}
                            {f.mobile && (
                              <span className="text-slate-400 dark:text-slate-500 font-mono">
                                • {f.mobile}
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>टोकन: <b>{f.tokenCount}</b></span>
                            <span>पोती: <b className="font-mono">{f.totalBags.toLocaleString()}</b></span>
                            <span className={isOverLimit ? 'text-red-600 dark:text-red-400 font-bold' : ''}>
                              वजन: <b className="font-mono">{f.totalWeightQtl.toFixed(2)} Qtl</b>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono">
                              <span className="font-bold text-slate-800 dark:text-white">₹{f.totalGross.toLocaleString()}</span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">जमा ₹{f.totalPaid.toLocaleString()}</span>
                              {pending > 0 && (
                                <span className="text-amber-600 dark:text-amber-400 font-semibold">बाकी ₹{pending.toLocaleString()}</span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openNewTokenForFarmer(f)}
                                className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded text-[10px] font-bold flex items-center gap-0.5"
                              >
                                <Plus size={11} /> टोकन
                              </button>
                              {isAdminUser && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openFarmerEditModal(f)}
                                    className="p-1.5 text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-900/30 rounded"
                                    aria-label="शेतकरी माहिती Edit करा"
                                  >
                                    <Edit size={14} />
                                  </button>
                                  {f.tokenCount === 0 && f.profileId && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteFarmerProfile({
                                        profileId: f.profileId,
                                        season: f.season,
                                        paddyFarmerId: f.paddyFarmerId,
                                        name: f.name,
                                        village: f.village,
                                        satbaraList: f.satbaraList,
                                        tokenCount: f.tokenCount
                                      })}
                                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                                      aria-label="शेतकरी नोंद Delete करा"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {farmerAggregates.length === 0 && (
                  <div className="p-8 text-center text-slate-400 text-sm">
                    शेतकरी माहिती आढळली नाही.
                  </div>
                )}
              </div>

              {/* Desktop / Tablet Table (Farmer ID merged below name -> 11 columns) */}
              <div ref={tableScrollRef} className="hidden sm:block overflow-x-auto max-h-[65vh]">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2.5 whitespace-nowrap">{colLabel('शेतकऱ्याचे नाव')}</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">{colLabel('गांव')}</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">{colLabel('मोबाईल क्र.')}</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">{colLabel('सभासद प्रोफाईल')}</th>
                      <th className="px-3 py-2.5 text-center whitespace-nowrap">{colLabel('टोकन')}</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">{colLabel('एकूण पोती')}</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">{colLabel('एकूण वजन (Qtl)')}</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">{colLabel('एकूण देय (₹)')}</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">{colLabel('जमा (₹)')}</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">{colLabel('बाकी (₹)')}</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">{colLabel('कृती')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {paginatedFarmers.map(f => {
                      const pending = Math.max(0, f.totalGross - f.totalPaid);
                      const maxQtl = seasonLimitPerHa > 0 && f.totalPaddyAreaHa > 0 ? Number((f.totalPaddyAreaHa * seasonLimitPerHa).toFixed(2)) : 0;
                      const isOverLimit = maxQtl > 0 && f.totalWeightQtl > maxQtl;
                      const linkedM = f.memberId ? memberById.get(f.memberId) : undefined;
                      const farmerDisplayName = getLocalizedText(
                        farmerNameLang,
                        f.name,
                        f.nameEn || (farmerNameLang === 'en' ? linkedM?.name : '')
                      );
                      const farmerDisplayVillage = getLocalizedText(
                        farmerNameLang,
                        f.village,
                        f.villageEn || (farmerNameLang === 'en' ? linkedM?.village : '')
                      );
                      return (
                        <tr key={f.key} className="hover:bg-slate-50 dark:hover:bg-slate-700/40">
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <button
                                type="button"
                                onClick={() => openFarmerProfilePage(f.season, f.paddyFarmerId, f.memberId)}
                                className="shrink-0 group"
                                title={f.memberId ? 'सभासद प्रोफाईल उघडा' : 'बिगर-सभासद शेतकरी प्रोफाईल उघडा'}
                              >
                                {renderFarmerAvatar(linkedM?.photoUrl, farmerDisplayName, 'sm')}
                              </button>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openFarmerProfilePage(f.season, f.paddyFarmerId, f.memberId)}
                                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline text-left leading-snug block"
                                  title={f.memberId ? 'सभासद प्रोफाईल उघडा' : 'बिगर-सभासद शेतकरी प्रोफाईल उघडा'}
                                >
                                  {farmerDisplayName}
                                </button>
                                {f.paddyFarmerId && (
                                  <div className="font-mono text-[11px] font-medium text-indigo-700 dark:text-indigo-300 leading-tight mt-0.5">
                                    {f.paddyFarmerId}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {farmerDisplayVillage || '-'}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {f.mobile || '-'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {f.memberId ? (
                              <button
                                onClick={() => navigate(`/members/${f.memberId}?sub=paddy`)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 hover:underline"
                                title="सभासद प्रोफाईल उघडा"
                              >
                                <BadgeCheck size={12} /> सभासद #{f.memberNo}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openFarmerProfilePage(f.season, f.paddyFarmerId)}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition"
                                title="बिगर-सभासद शेतकरी प्रोफाईल उघडा"
                              >
                                <UserX size={11} /> बिगर-सभासद
                              </button>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold">{f.tokenCount}</td>
                          <td className="px-3 py-2.5 text-right font-mono">{f.totalBags.toLocaleString()}</td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-bold whitespace-nowrap ${
                              isOverLimit ? 'text-red-600 dark:text-red-400' : ''
                            }`}
                            title={isOverLimit ? `७/१२ मर्यादा (${maxQtl.toFixed(1)} Qtl) पेक्षा जास्त` : undefined}
                          >
                            {f.totalWeightQtl.toFixed(2)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold whitespace-nowrap">₹{f.totalGross.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-emerald-600 font-bold whitespace-nowrap">₹{f.totalPaid.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-amber-600 font-bold whitespace-nowrap">₹{pending.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openNewTokenForFarmer(f)}
                                className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded text-[11px] font-bold flex items-center gap-0.5"
                                title="या शेतकऱ्याची नवीन टोकन नोंद करा"
                              >
                                <Plus size={12} /> टोकन
                              </button>
                              {isAdminUser && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openFarmerEditModal(f)}
                                    className="p-1.5 text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-900/30 rounded"
                                    title="शेतकरी माहिती Edit / सभासद लिंक करा"
                                  >
                                    <Edit size={15} />
                                  </button>
                                  {f.tokenCount === 0 && f.profileId && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteFarmerProfile({
                                        profileId: f.profileId,
                                        season: f.season,
                                        paddyFarmerId: f.paddyFarmerId,
                                        name: f.name,
                                        village: f.village,
                                        satbaraList: f.satbaraList,
                                        tokenCount: f.tokenCount
                                      })}
                                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                                      title="ही ०-टोकन शेतकरी नोंद काढून टाका"
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {farmerAggregates.length === 0 && (
                      <tr>
                        <td colSpan={11} className="p-8 text-center text-slate-400">
                          शेतकरी माहिती आढळली नाही.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tokenView !== 'notices' && activeListLength > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pl-3 pr-20 py-2.5 sm:pl-4 sm:pr-24 sm:py-3 bg-slate-50 dark:bg-slate-800/80 border-t dark:border-slate-700">
              <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  <b>{pageStartIdx + 1}</b>–<b>{Math.min(pageStartIdx + effectiveItemsPerPage, activeListLength)}</b> /{' '}
                  <b>{activeListLength}</b> {tokenView === 'tokens' ? 'टोकन' : 'शेतकरी'}
                </span>
                <select
                  value={itemsPerPage}
                  onChange={e => {
                    setItemsPerPage(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  aria-label="प्रति पान नोंदी"
                  className="px-2 py-1 text-xs font-bold border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 dark:text-white"
                >
                  <option value={25}>25 / पान</option>
                  <option value={50}>50 / पान</option>
                  <option value={100}>100 / पान</option>
                  <option value={200}>200 / पान</option>
                  <option value={0}>सर्व ({activeListLength})</option>
                </select>
              </div>
              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => goToPage(safeCurrentPage - 1)}
                    disabled={safeCurrentPage === 1}
                    className="p-1.5 rounded-lg bg-white dark:bg-slate-700 border dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-600 disabled:opacity-40 disabled:cursor-not-allowed transition"
                    aria-label="मागील पान"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                    पान {safeCurrentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => goToPage(safeCurrentPage + 1)}
                    disabled={safeCurrentPage === totalPages}
                    className="p-1.5 rounded-lg bg-white dark:bg-slate-700 border dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-600 disabled:opacity-40 disabled:cursor-not-allowed transition"
                    aria-label="पुढील पान"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ===================== MODAL: ADD/EDIT FARMER TOKEN ===================== */}
      {showTokenModal && (
        <PaddyTokenModal
          isOpen={showTokenModal}
          onClose={() => { setShowTokenModal(false); setEditingTokenRecord(null); setTokenPrefillFarmer(null); }}
          editingToken={editingTokenRecord}
          prefillFarmer={tokenPrefillFarmer}
          defaultSeasonCode={selectedSeason === 'ALL' ? defaultSeasonCode : selectedSeason}
          paddySeasons={paddySeasons}
          paddyCommissionConfigs={paddyCommissionConfigs}
          paddyFarmerProfiles={paddyFarmerProfiles}
          paddyTokens={paddyTokens}
          members={members}
          defaultSettingsMspCommon={settings.paddySettings?.mspCommonPerQtl}
          defaultSettingsMspGradeA={settings.paddySettings?.mspGradeAPerQtl}
          defaultBagWeightQtl={settings.paddySettings?.bagWeightQtl}
          findMemberMatch={memberMatchLookup?.findMatch}
          onSave={handleSaveToken}
        />
      )}

      {/* ===================== MODAL: BULK MAHAMANDAL EXCEL IMPORT ===================== */}
      {showImportModal && (
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
            <div className="px-4 py-3 sm:p-4 bg-indigo-600 text-white flex justify-between items-center gap-2 shrink-0">
              <h3 className="font-bold text-base sm:text-lg leading-snug">महामंडळ शेतकरी ID व टोकन Excel Import</h3>
              <button type="button" onClick={() => setShowImportModal(false)} className="p-1 rounded-lg hover:bg-white/15 shrink-0" aria-label="बंद करा"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4 text-sm">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                तुम्ही महामंडळाची <b>शेतकरी नोंदणी यादी</b> किंवा <b>खरेदी टोकन व पेमेंट यादी</b> मोजक्या माहितीसहही (किमान <b>FarmerName</b>, <b>Name (English)</b> किंवा <b>MemberNo</b>) Excel अपलोड करू शकता. <b>महामंडळ Farmer ID, आधार कार्ड, Govt Farmer ID (७/१२)</b>, बँक खाते, सभासद क्र. किंवा नाव+गाव (इंग्रजी/मराठी) नुसार युनिक ओळख व लिंकिंग होईल — एकाच कुटुंबातील शेअर मोबाईल नंबरमुळे दोन शेतकऱ्यांची प्रोफाईल मिक्स होणार नाही.
                <br />
                <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                  * बिगर-सभासद व फक्त इंग्रजी नावाने असलेल्या शेतकऱ्यांचीही स्वतंत्र प्रोफाईल तयार होते.
                </span>
                <br />
                <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300">
                  * अनेक ७/१२ गटांसाठी (`GutNo`, `TotalAreaHa`, `PaddyAreaHa`, `SatbaraVillage`): एकाच शेतकऱ्याचे वेगवेगळ्या ओळींत (टोकनशिवाय सुद्धा) गट दिल्यास ते आपोआप एकत्र होऊन एकूण हेक्टर.आर आराजीची बेरीज निघते.
                </span>
              </p>

              <div className="space-y-2 p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border dark:border-slate-700">
                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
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

      {/* ===================== MODAL: EDIT FARMER PROFILE & LINK MEMBER ===================== */}
      {farmerEditTarget && (
        <PaddyFarmerProfileModal
          target={farmerEditTarget}
          members={members}
          paddyFarmerProfiles={paddyFarmerProfiles}
          paddyTokens={paddyTokens}
          onClose={() => setFarmerEditTarget(null)}
          onSave={handleSaveFarmerEdit}
          onDelete={handleDeleteFarmerProfile}
        />
      )}
    </>
  );
};

export default PaddyFarmers;
