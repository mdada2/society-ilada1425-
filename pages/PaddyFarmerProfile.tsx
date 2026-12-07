import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  CreditCard,
  Edit,
  Link2,
  MapPin,
  Phone,
  Plus,
  ShoppingBag,
  Trash2,
  UserCheck,
  Users
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { PaddyFarmerProfile as PaddyFarmerProfileType, PaddyTokenRecord } from '../types';
import {
  buildUpdatedMemberFromPatch,
  computeSatbaraTotals,
  formatHaRDisplay,
  getLocalizedText
} from '../utils/paddySatbara';
import { useScrollRestoration } from '../utils/useScrollRestoration';
import { formatFarmerGender, formatPaddyDate } from '../utils/paddyTokenUtils';
import PaddyTokenModal, { PaddyTokenMemberPatch } from '../components/PaddyTokenModal';
import PaddySatbaraModal, { PaddySatbaraModalTarget } from '../components/PaddySatbaraModal';
import PaddyFarmerProfileModal, { PaddyFarmerEditTarget } from '../components/PaddyFarmerProfileModal';

const normKey = (v?: string) =>
  String(v || '')
    .trim()
    .toLowerCase();

const fmtDate = (iso?: string) => {
  if (!iso) return '-';
  try {
    return format(new Date(iso), 'dd-MM-yyyy');
  } catch {
    return iso;
  }
};

const PaddyFarmerProfile: React.FC = () => {
  const { season: rawSeason, farmerKey: rawKey } = useParams<{ season: string; farmerKey: string }>();
  const navigate = useNavigate();
  const {
    members,
    paddySeasons,
    paddyCommissionConfigs,
    paddyFarmerProfiles,
    paddyTokens,
    savePaddyFarmerProfile,
    updateFarmerProfileAndTokens,
    deletePaddyFarmerProfile,
    addPaddyToken,
    updatePaddyToken,
    deletePaddyToken,
    updateMember,
    settings
  } = useApp();

  const decodedSeason = rawSeason ? decodeURIComponent(rawSeason) : '';
  const decodedKey = rawKey ? decodeURIComponent(rawKey) : '';
  const lang = settings.memberNameLanguage || 'mr';
  const { showConfirm, showToast } = useDialog();

  useScrollRestoration(`paddyFarmer_scroll_${decodedSeason}_${decodedKey}`);

  const [showTokenModal, setShowTokenModal] = useState(false);
  const [editingToken, setEditingToken] = useState<PaddyTokenRecord | null>(null);
  const [satbaraTarget, setSatbaraTarget] = useState<PaddySatbaraModalTarget | null>(null);
  const [editTarget, setEditTarget] = useState<PaddyFarmerEditTarget | null>(null);

  const profile = useMemo(() => {
    const k = normKey(decodedKey);
    return (
      paddyFarmerProfiles.find(
        p =>
          (!decodedSeason || p.season === decodedSeason) &&
          (normKey(p.paddyFarmerId) === k || normKey(p.name) === k)
      ) || null
    );
  }, [paddyFarmerProfiles, decodedSeason, decodedKey]);

  const farmerTokens = useMemo(() => {
    const k = normKey(decodedKey);
    return paddyTokens
      .filter(
        t =>
          (!decodedSeason || t.season === decodedSeason) &&
          (normKey(t.paddyFarmerId) === k || normKey(t.farmerName) === k)
      )
      .sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.timestamp - a.timestamp);
  }, [paddyTokens, decodedSeason, decodedKey]);

  const resolvedFarmer = useMemo(() => {
    if (!profile && farmerTokens.length === 0) return null;
    const firstToken = farmerTokens[0];
    const season = profile?.season || firstToken?.season || decodedSeason;
    const paddyFarmerId = profile?.paddyFarmerId || firstToken?.paddyFarmerId || decodedKey;
    const memberId = profile?.memberId || farmerTokens.find(t => t.memberId)?.memberId;
    const linkedMember = memberId ? members.find(m => m.id === memberId) : undefined;
    const memberNo = profile?.memberNo || linkedMember?.memberNo || farmerTokens.find(t => t.memberNo)?.memberNo;

    const name = profile?.name || firstToken?.farmerName || decodedKey;
    const nameEn =
      profile?.nameEn ||
      farmerTokens.find(t => t.farmerNameEn)?.farmerNameEn ||
      linkedMember?.nameEn ||
      (lang === 'en' ? linkedMember?.name : undefined);
    const village = profile?.village || firstToken?.village || 'इळदा';
    const gender =
      profile?.gender ||
      farmerTokens.find(t => t.gender)?.gender ||
      linkedMember?.gender;
    const dob =
      profile?.dob ||
      farmerTokens.find(t => t.dob)?.dob ||
      linkedMember?.dob;
    const villageEn =
      profile?.villageEn ||
      linkedMember?.villageEn ||
      (lang === 'en' ? linkedMember?.village : undefined);

    const govtFarmerId =
      profile?.govtFarmerId ||
      farmerTokens.find(t => t.govtFarmerId)?.govtFarmerId ||
      linkedMember?.farmerId;
    const mobile =
      profile?.mobile ||
      farmerTokens.find(t => t.mobile)?.mobile ||
      linkedMember?.mobile;
    const aadhar =
      profile?.aadhar ||
      farmerTokens.find(t => t.aadhar)?.aadhar ||
      linkedMember?.aadhar;
    const bankAccountNo =
      profile?.bankAccountNo ||
      farmerTokens.find(t => t.bankAccountNo)?.bankAccountNo ||
      linkedMember?.bankAccountNo;
    const ifscCode =
      profile?.ifscCode ||
      farmerTokens.find(t => t.ifscCode)?.ifscCode ||
      linkedMember?.ifscCode;

    const isTribal =
      profile?.isTribal !== undefined
        ? profile.isTribal
        : firstToken?.isTribal !== undefined
        ? firstToken.isTribal
        : linkedMember
        ? linkedMember.category === 'ST'
        : undefined;
    const farmerCategory =
      profile?.farmerCategory ||
      firstToken?.farmerCategory ||
      (isTribal === true ? 'आदिवासी (ST)' : isTribal === false ? 'गैर-आदिवासी' : undefined);

    const satbaraList = profile?.satbaraList || [];
    const totals = computeSatbaraTotals(satbaraList);
    const totalBags = farmerTokens.reduce((s, t) => s + (Number(t.bags) || 0), 0);
    const totalWeightQtl = farmerTokens.reduce((s, t) => s + (Number(t.weightQtl) || 0), 0);
    const totalGross = farmerTokens.reduce((s, t) => s + (Number(t.grossAmount) || 0), 0);
    const totalPaid = farmerTokens.reduce((s, t) => s + (Number(t.paidAmount) || 0), 0);
    const pending = Math.max(0, totalGross - totalPaid);

    const limitPerHa =
      paddyCommissionConfigs.find(c => c.season === season)?.paddyLimitQtlPerHa ?? 40;
    const maxQtl =
      limitPerHa > 0 && totals.totalPaddyAreaHa > 0
        ? Number((totals.totalPaddyAreaHa * limitPerHa).toFixed(2))
        : 0;

    return {
      profileId: profile?.id || `pprof_${season}_${paddyFarmerId}`,
      hasStoredProfile: Boolean(profile),
      season,
      paddyFarmerId,
      govtFarmerId,
      memberId,
      memberNo,
      linkedMember,
      name,
      nameEn,
      village,
      villageEn,
      gender,
      dob,
      mobile,
      aadhar,
      bankAccountNo,
      ifscCode,
      isTribal,
      farmerCategory,
      satbaraList,
      satbaraTotals: totals,
      totalBags,
      totalWeightQtl,
      totalGross,
      totalPaid,
      pending,
      limitPerHa,
      maxQtl
    };
  }, [profile, farmerTokens, members, paddyCommissionConfigs, decodedSeason, decodedKey, lang]);

  if (!resolvedFarmer) {
    return (
      <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-4">
        <button
          type="button"
          onClick={() => navigate('/paddy-farmers')}
          className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600"
        >
          <ArrowLeft size={18} /> परत जा
        </button>
        <div className="p-8 bg-white dark:bg-slate-800 rounded-2xl border dark:border-slate-700 text-center space-y-2">
          <p className="text-lg font-bold text-slate-700 dark:text-slate-200">
            शेतकरी प्रोफाईल आढळले नाही
          </p>
          <p className="text-xs text-slate-500">
            Farmer ID: {decodedKey || '-'} (हंगाम: {decodedSeason || '-'})
          </p>
        </div>
      </div>
    );
  }

  const displayName = getLocalizedText(lang, resolvedFarmer.name, resolvedFarmer.nameEn);
  const secondaryName =
    lang === 'en'
      ? resolvedFarmer.name && resolvedFarmer.name !== displayName
        ? resolvedFarmer.name
        : ''
      : resolvedFarmer.nameEn && resolvedFarmer.nameEn !== displayName
      ? resolvedFarmer.nameEn
      : '';
  const displayVillage = getLocalizedText(lang, resolvedFarmer.village, resolvedFarmer.villageEn);
  const isOverLimit = resolvedFarmer.maxQtl > 0 && resolvedFarmer.totalWeightQtl > resolvedFarmer.maxQtl;

  const openEditModal = () => {
    setEditTarget({
      profileId: resolvedFarmer.profileId,
      season: resolvedFarmer.season,
      paddyFarmerId: resolvedFarmer.paddyFarmerId,
      govtFarmerId: resolvedFarmer.govtFarmerId,
      memberId: resolvedFarmer.memberId,
      memberNo: resolvedFarmer.memberNo,
      name: resolvedFarmer.name,
      nameEn: resolvedFarmer.nameEn,
      village: resolvedFarmer.village,
      villageEn: resolvedFarmer.villageEn,
      gender: resolvedFarmer.gender,
      dob: resolvedFarmer.dob,
      mobile: resolvedFarmer.mobile,
      aadhar: resolvedFarmer.aadhar,
      bankAccountNo: resolvedFarmer.bankAccountNo,
      ifscCode: resolvedFarmer.ifscCode,
      isTribal: resolvedFarmer.isTribal,
      farmerCategory: resolvedFarmer.farmerCategory,
      satbaraList: resolvedFarmer.satbaraList,
      tokenCount: farmerTokens.length
    });
  };

  const openSatbara = () => {
    setSatbaraTarget({
      profileId: resolvedFarmer.profileId,
      season: resolvedFarmer.season,
      paddyFarmerId: resolvedFarmer.paddyFarmerId,
      memberId: resolvedFarmer.memberId,
      memberNo: resolvedFarmer.memberNo,
      name: resolvedFarmer.name,
      nameEn: resolvedFarmer.nameEn,
      village: resolvedFarmer.village,
      gender: resolvedFarmer.gender,
      dob: resolvedFarmer.dob,
      mobile: resolvedFarmer.mobile,
      bankAccountNo: resolvedFarmer.bankAccountNo,
      ifscCode: resolvedFarmer.ifscCode,
      govtFarmerId: resolvedFarmer.govtFarmerId,
      isTribal: resolvedFarmer.isTribal,
      farmerCategory: resolvedFarmer.farmerCategory,
      soldQtl: resolvedFarmer.totalWeightQtl,
      satbaraList: resolvedFarmer.satbaraList
    });
  };

  const handleSaveProfileEdit = (
    updatedProfile: PaddyFarmerProfileType,
    options: { previousPaddyFarmerId: string; memberPatch?: PaddyTokenMemberPatch }
  ) => {
    updateFarmerProfileAndTokens(updatedProfile, options.previousPaddyFarmerId);
    if (options.memberPatch) {
      const targetM = members.find(m => m.id === options.memberPatch!.memberId);
      if (targetM) {
        const patched = buildUpdatedMemberFromPatch(targetM, options.memberPatch);
        if (patched) updateMember(patched);
      }
    }
    setEditTarget(null);
    showToast(`शेतकरी माहिती जतन झाली (${updatedProfile.name})`, 'success', 'प्रोफाईल अपडेट');
    if (normKey(updatedProfile.paddyFarmerId) !== normKey(decodedKey)) {
      navigate(
        `/paddy-farmer/${encodeURIComponent(updatedProfile.season)}/${encodeURIComponent(updatedProfile.paddyFarmerId)}`,
        { replace: true }
      );
    }
  };

  const handleSaveSatbara = (updatedProfile: PaddyFarmerProfileType) => {
    savePaddyFarmerProfile(updatedProfile);
    setSatbaraTarget(null);
    showToast('७/१२ गट व आराजी नोंद जतन झाली!', 'success', '७/१२ जतन');
  };

  const handleDeleteProfile = async () => {
    if (farmerTokens.length > 0) {
      showToast('या शेतकऱ्याच्या नावावर टोकन नोंदी आहेत. प्रथम टोकन काढा.', 'warning');
      return;
    }
    if (!resolvedFarmer.hasStoredProfile) return;
    const confirmed = await showConfirm({
      title: 'Delete Farmer Profile',
      titleMr: 'शेतकरी प्रोफाईल काढून टाका',
      message: 'Remove this non-member farmer profile permanently?',
      messageMr: `शेतकरी "${resolvedFarmer.name}" (${resolvedFarmer.paddyFarmerId}) यांची प्रोफाईल नोंद काढायची का?`,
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
    deletePaddyFarmerProfile(resolvedFarmer.profileId);
    showToast('शेतकरी प्रोफाईल काढून टाकले!', 'success', 'डिलीट पूर्ण');
    navigate('/paddy-farmers');
  };

  const handleSaveToken = (payload: PaddyTokenRecord, memberPatch?: PaddyTokenMemberPatch) => {
    const isEdit = Boolean(editingToken);
    if (isEdit) updatePaddyToken(payload);
    else addPaddyToken(payload);

    if (memberPatch) {
      const targetM = members.find(m => m.id === memberPatch.memberId);
      if (targetM) {
        const patched = buildUpdatedMemberFromPatch(targetM, memberPatch);
        if (patched) updateMember(patched);
      }
    }
    setShowTokenModal(false);
    setEditingToken(null);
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

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto w-full pb-28 space-y-5">
      {/* Top Action Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() =>
            window.history.length > 1
              ? navigate(-1)
              : navigate('/paddy-farmers')
          }
          className="flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition"
        >
          <ArrowLeft size={18} /> परत जा (Back)
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingToken(null);
              setShowTokenModal(true);
            }}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm transition"
          >
            <Plus size={15} /> नवीन टोकन नोंद
          </button>
          <button
            type="button"
            onClick={openSatbara}
            className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm transition"
          >
            <MapPin size={15} /> {resolvedFarmer.satbaraList.length > 0 ? `७/१२ सुधारा (${resolvedFarmer.satbaraList.length})` : '+ ७/१२ जोडा'}
          </button>
          <button
            type="button"
            onClick={openEditModal}
            className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/40 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-bold flex items-center gap-1.5 border border-amber-300 dark:border-amber-700 transition"
          >
            <Edit size={15} /> माहिती सुधारा / लिंक करा
          </button>
          {farmerTokens.length === 0 && resolvedFarmer.hasStoredProfile && (
            <button
              type="button"
              onClick={handleDeleteProfile}
              className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 text-xs sm:text-sm font-bold flex items-center gap-1.5 border border-red-200 dark:border-red-800 transition"
            >
              <Trash2 size={15} /> प्रोफाईल काढा
            </button>
          )}
        </div>
      </div>

      {/* Distinct Non-Member Profile Header Card */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border-2 border-amber-200 dark:border-amber-800/70 overflow-hidden">
        <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-indigo-500/10 dark:from-amber-900/30 dark:via-slate-800 dark:to-indigo-900/20 px-4 sm:px-6 py-4 border-b border-amber-100 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-amber-100 dark:bg-amber-900/50 border-2 border-amber-300 dark:border-amber-700 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0 shadow-sm">
              <Users size={28} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white truncate">
                  {displayName}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                  {resolvedFarmer.linkedMember ? `लिंक सभासद #${resolvedFarmer.memberNo}` : 'बिगर-सभासद धान शेतकरी'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300">
                  हंगाम {resolvedFarmer.season}
                </span>
                {resolvedFarmer.isTribal === true && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">
                    आदिवासी (ST)
                  </span>
                )}
                {resolvedFarmer.isTribal === false && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">
                    गैर-आदिवासी
                  </span>
                )}
              </div>
              {secondaryName && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
                  {secondaryName}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <MapPin size={13} className="text-amber-600" /> {displayVillage}
                </span>
                {resolvedFarmer.mobile && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone size={13} className="text-emerald-600" /> {resolvedFarmer.mobile}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="shrink-0">
            {resolvedFarmer.linkedMember ? (
              <button
                type="button"
                onClick={() => navigate(`/members/${resolvedFarmer.linkedMember!.id}`)}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
              >
                <BadgeCheck size={15} /> संस्थेचे सभासद प्रोफाईल पहा (#{resolvedFarmer.memberNo})
              </button>
            ) : (
              <button
                type="button"
                onClick={openEditModal}
                className="px-3.5 py-2 rounded-xl border border-dashed border-indigo-400 dark:border-indigo-600 bg-white/80 dark:bg-slate-900/60 hover:bg-indigo-50 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center gap-1.5 transition"
              >
                <Link2 size={15} /> संस्थेच्या सभासदाशी लिंक करा
              </button>
            )}
          </div>
        </div>

        {/* Farmer KYC & Registration Details Grid */}
        <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900">
            <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase block">महामंडळ Farmer ID</span>
            <span className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 block break-all">
              {resolvedFarmer.paddyFarmerId}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900">
            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase block">७/१२ AgriStack ID</span>
            <span className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 block break-all">
              {resolvedFarmer.govtFarmerId || 'नोंद नाही'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">गाव (Village)</span>
            <span className="font-bold text-slate-900 dark:text-white mt-0.5 block">{displayVillage}</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">लिंग (Gender)</span>
            <span className="font-bold text-slate-900 dark:text-white mt-0.5 block">
              {resolvedFarmer.gender ? formatFarmerGender(resolvedFarmer.gender, 'full') : 'नोंद नाही'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">जन्मतारीख (DOB)</span>
            <span className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 block">
              {resolvedFarmer.dob ? formatPaddyDate(resolvedFarmer.dob) : 'नोंद नाही'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">मोबाईल क्र.</span>
            <span className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 block">
              {resolvedFarmer.mobile || 'नोंद नाही'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">आधार नंबर</span>
            <span className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 block">
              {resolvedFarmer.aadhar || 'नोंद नाही'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-500 uppercase block flex items-center gap-1">
              <CreditCard size={11} /> बँक खाते क्र. &amp; IFSC
            </span>
            <span className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 block break-all">
              {resolvedFarmer.bankAccountNo || 'नोंद नाही'}
            </span>
            <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5 block">
              IFSC: {resolvedFarmer.ifscCode || 'नोंद नाही'}
            </span>
          </div>
        </div>
      </div>

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-teal-50 dark:bg-teal-950/30 p-4 rounded-2xl border border-teal-200 dark:border-teal-800 shadow-sm">
          <div className="text-[11px] font-bold text-teal-700 dark:text-teal-400 uppercase">७/१२ गट व धान आराजी</div>
          <div className="text-lg font-black text-teal-900 dark:text-teal-200 mt-1">
            {resolvedFarmer.satbaraList.length} गट • {formatHaRDisplay(resolvedFarmer.satbaraTotals.totalPaddyAreaHa)}
          </div>
          <div className="text-[11px] text-teal-700 dark:text-teal-300 mt-0.5">
            {resolvedFarmer.maxQtl > 0
              ? `मर्यादा: ${resolvedFarmer.maxQtl.toFixed(2)} Qtl`
              : '७/१२ आराजी जोडून मर्यादा पहा'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="text-[11px] font-bold text-slate-500 uppercase">एकूण खरेदी ({farmerTokens.length} टोकन)</div>
          <div className={`text-lg font-black mt-1 ${isOverLimit ? 'text-red-600 dark:text-red-400' : 'text-slate-800 dark:text-white'}`}>
            {resolvedFarmer.totalWeightQtl.toFixed(2)} <span className="text-xs font-semibold">Qtl</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {resolvedFarmer.totalBags.toLocaleString()} पोती
            {resolvedFarmer.maxQtl > 0 && (
              <span className={isOverLimit ? ' text-red-600 font-bold' : ''}>
                {' '}• {isOverLimit
                  ? `जास्त: +${(resolvedFarmer.totalWeightQtl - resolvedFarmer.maxQtl).toFixed(2)}`
                  : `शिल्लक: ${Math.max(0, resolvedFarmer.maxQtl - resolvedFarmer.totalWeightQtl).toFixed(2)} Qtl`}
              </span>
            )}
          </div>
        </div>

        <div className="bg-emerald-50 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-sm">
          <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">एकूण देय व जमा</div>
          <div className="text-lg font-black text-emerald-800 dark:text-emerald-300 mt-1 font-mono">
            ₹{resolvedFarmer.totalPaid.toLocaleString()}
          </div>
          <div className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5 font-mono">
            एकूण देय: ₹{resolvedFarmer.totalGross.toLocaleString()}
          </div>
        </div>

        <div className="bg-amber-50 dark:bg-amber-950/30 p-4 rounded-2xl border border-amber-200 dark:border-amber-800 shadow-sm">
          <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">पेमेंट बाकी (Pending)</div>
          <div className="text-lg font-black text-amber-800 dark:text-amber-300 mt-1 font-mono">
            ₹{resolvedFarmer.pending.toLocaleString()}
          </div>
          <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
            {resolvedFarmer.pending <= 0 && resolvedFarmer.totalGross > 0 ? 'पूर्ण पेमेंट जमा' : 'प्रलंबित / येणे बाकी'}
          </div>
        </div>
      </div>

      {/* Section 1: 7/12 Land Parcels */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 border-b dark:border-slate-700 bg-teal-50/60 dark:bg-teal-950/20 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-base text-slate-800 dark:text-white flex items-center gap-2">
              <MapPin size={17} className="text-teal-600" /> शेतकरी अनेक ७/१२ गट व हेक्टर.आर आराजी
            </h2>
            <p className="text-xs text-slate-500">
              एकूण जमीन: {formatHaRDisplay(resolvedFarmer.satbaraTotals.totalLandAreaHa)} • धान आराजी: {formatHaRDisplay(resolvedFarmer.satbaraTotals.totalPaddyAreaHa)}
            </p>
          </div>
          <button
            type="button"
            onClick={openSatbara}
            className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Edit size={13} /> {resolvedFarmer.satbaraList.length > 0 ? '७/१२ सुधारा / जोडा' : '+ ७/१२ जोडा'}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2.5">#</th>
                <th className="px-4 py-2.5">गाव / शिवार</th>
                <th className="px-4 py-2.5">खाते क्र.</th>
                <th className="px-4 py-2.5">गट / सर्व्हे क्र.</th>
                <th className="px-4 py-2.5 text-right">एकूण जमीन (Ha.R)</th>
                <th className="px-4 py-2.5 text-right">धान आराजी (Ha.R)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {resolvedFarmer.satbaraList.map((s, idx) => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40">
                  <td className="px-4 py-2.5 text-xs text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-200">
                    {s.village || displayVillage}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs">{s.khataNo || '-'}</td>
                  <td className="px-4 py-2.5 font-mono font-bold text-teal-700 dark:text-teal-300">{s.gutNo || '-'}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{Number(s.totalAreaHa || 0).toFixed(2)} Ha</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {Number(s.paddyAreaHa || 0).toFixed(2)} Ha
                  </td>
                </tr>
              ))}
              {resolvedFarmer.satbaraList.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-xs text-slate-400">
                    सध्या कोणतीही ७/१२ नोंद नाही. वरील &quot;+ ७/१२ जोडा&quot; बटणावर क्लिक करून गट व हेक्टर आराजी जोडा.
                  </td>
                </tr>
              )}
            </tbody>
            {resolvedFarmer.satbaraList.length > 0 && (
              <tfoot className="bg-teal-50/70 dark:bg-teal-950/30 font-bold text-xs border-t dark:border-slate-700">
                <tr>
                  <td colSpan={4} className="px-4 py-2.5 text-right text-slate-700 dark:text-slate-200">
                    एकूण बेरीज ({resolvedFarmer.satbaraList.length} गट):
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">
                    {resolvedFarmer.satbaraTotals.totalLandAreaHa.toFixed(2)} Ha
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-300">
                    {resolvedFarmer.satbaraTotals.totalPaddyAreaHa.toFixed(2)} Ha
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Section 2: Paddy Token & Payment History */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 border-b dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base text-slate-800 dark:text-white flex items-center gap-2">
            <ShoppingBag size={17} className="text-blue-600" /> धान खरेदी टोकन व पेमेंट नोंदी ({farmerTokens.length})
          </h2>
          <button
            type="button"
            onClick={() => {
              setEditingToken(null);
              setShowTokenModal(true);
            }}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Plus size={14} /> + टोकन नोंद
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-3 py-2.5">दिनांक / टोकन क्र.</th>
                <th className="px-3 py-2.5">धान प्रकार</th>
                <th className="px-3 py-2.5 text-right">पोती / वजन (Qtl)</th>
                <th className="px-3 py-2.5 text-right">दर (₹)</th>
                <th className="px-3 py-2.5 text-right">एकूण देय (₹)</th>
                <th className="px-3 py-2.5 text-right">जमा (₹)</th>
                <th className="px-3 py-2.5 text-right">बाकी (₹)</th>
                <th className="px-3 py-2.5 text-center">स्थिती</th>
                <th className="px-3 py-2.5 text-right">कृती</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {farmerTokens.map(t => {
                const tokPending = Math.max(0, t.grossAmount - t.paidAmount);
                return (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="font-mono font-bold text-xs text-slate-800 dark:text-white">{t.tokenNumber}</div>
                      <div className="text-[11px] text-slate-500">{fmtDate(t.purchaseDate)}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">{t.paddyVariety || '-'}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <span className="font-bold">{t.weightQtl.toFixed(2)} Qtl</span>
                      <span className="text-xs text-slate-500 ml-1">({t.bags})</span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs">₹{t.ratePerQtl.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">₹{t.grossAmount.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-600 font-bold">₹{t.paidAmount.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-amber-600 font-bold">₹{tokPending.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          t.paymentStatus === 'Paid'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : t.paymentStatus === 'Partial'
                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}
                      >
                        {t.paymentStatus === 'Paid' && <CheckCircle2 size={11} />}
                        {t.paymentStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {t.paymentStatus !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => handleMarkTokenPaid(t)}
                            className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded text-[11px] font-bold"
                          >
                            जमा करा
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingToken(t);
                            setShowTokenModal(true);
                          }}
                          className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded"
                          title="टोकन Edit करा"
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const confirmed = await showConfirm({
                              title: 'Delete Token Entry',
                              titleMr: 'टोकन नोंद काढून टाका',
                              message: 'Are you sure you want to delete this token entry?',
                              messageMr: `टोकन क्र. ${t.tokenNumber} (${t.bags} पोती) ही नोंद काढायची का?`,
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
                          }}
                          className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                          title="टोकन काढा"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {farmerTokens.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-xs text-slate-400">
                    अद्याप या हंगामात टोकन नोंद नाही. वरील &quot;+ टोकन नोंद&quot; वापरून नोंद करा.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      <PaddyTokenModal
        isOpen={showTokenModal}
        onClose={() => {
          setShowTokenModal(false);
          setEditingToken(null);
        }}
        editingToken={editingToken}
        prefillFarmer={{
          season: resolvedFarmer.season,
          paddyFarmerId: resolvedFarmer.paddyFarmerId,
          govtFarmerId: resolvedFarmer.govtFarmerId,
          memberId: resolvedFarmer.memberId,
          memberNo: resolvedFarmer.memberNo,
          farmerName: resolvedFarmer.name,
          farmerNameEn: resolvedFarmer.nameEn,
          village: resolvedFarmer.village,
          villageEn: resolvedFarmer.villageEn,
          gender: resolvedFarmer.gender,
          dob: resolvedFarmer.dob,
          mobile: resolvedFarmer.mobile,
          aadhar: resolvedFarmer.aadhar,
          bankAccountNo: resolvedFarmer.bankAccountNo,
          ifscCode: resolvedFarmer.ifscCode,
          isTribal: resolvedFarmer.isTribal
        }}
        defaultSeasonCode={resolvedFarmer.season}
        paddySeasons={paddySeasons}
        paddyCommissionConfigs={paddyCommissionConfigs}
        paddyFarmerProfiles={paddyFarmerProfiles}
        paddyTokens={paddyTokens}
        members={members}
        defaultSettingsMspCommon={settings.paddySettings?.mspCommonPerQtl}
        defaultSettingsMspGradeA={settings.paddySettings?.mspGradeAPerQtl}
        defaultBagWeightQtl={settings.paddySettings?.bagWeightQtl}
        onSave={handleSaveToken}
      />

      <PaddySatbaraModal
        target={satbaraTarget}
        limitPerHa={resolvedFarmer.limitPerHa}
        onClose={() => setSatbaraTarget(null)}
        onSave={handleSaveSatbara}
      />

      <PaddyFarmerProfileModal
        target={editTarget}
        members={members}
        paddyFarmerProfiles={paddyFarmerProfiles}
        paddyTokens={paddyTokens}
        onClose={() => setEditTarget(null)}
        onSave={handleSaveProfileEdit}
        onDelete={handleDeleteProfile}
      />
    </div>
  );
};

export default PaddyFarmerProfile;
