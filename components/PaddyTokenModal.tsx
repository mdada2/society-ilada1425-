import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';
import { AlertCircle, Save, UserCheck, X } from 'lucide-react';
import {
  Member,
  PaddyCommissionConfig,
  PaddyFarmerProfile,
  PaddySeason,
  PaddyTokenRecord
} from '../types';
import { collectUniqueVillages, formatHaRDisplay, isAsciiEnglishText, parseNumericInput } from '../utils/paddySatbara';
import VillagePickerInput from './VillagePickerInput';

export interface PaddyTokenMemberPatch {
  memberId: string;
  paddyFarmerId?: string;
  farmerId?: string;
  nameEn?: string;
  villageEn?: string;
  mobile?: string;
  aadhar?: string;
  bankAccountNo?: string;
  overwriteFarmerId?: boolean;
  overwriteKycFields?: boolean;
}

export interface PaddyTokenPrefillFarmer {
  season?: string;
  paddyFarmerId?: string;
  govtFarmerId?: string;
  memberId?: string;
  memberNo?: string;
  farmerName?: string;
  farmerNameEn?: string;
  village?: string;
  villageEn?: string;
  mobile?: string;
  aadhar?: string;
  bankAccountNo?: string;
  isTribal?: boolean;
}

export interface PaddyTokenModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingToken?: PaddyTokenRecord | null;
  lockedMember?: Member | null;
  prefillFarmer?: PaddyTokenPrefillFarmer | null;
  defaultSeasonCode: string;
  paddySeasons: PaddySeason[];
  paddyCommissionConfigs: PaddyCommissionConfig[];
  paddyFarmerProfiles: PaddyFarmerProfile[];
  paddyTokens: PaddyTokenRecord[];
  members: Member[];
  defaultSettingsMspCommon?: number;
  defaultSettingsMspGradeA?: number;
  defaultBagWeightQtl?: number;
  findMemberMatch?: (
    paddyFarmerId?: string,
    aadhar?: string,
    bankAcc?: string,
    name?: string,
    village?: string,
    govtFarmerId?: string,
    mobile?: string,
    nameEn?: string,
    villageEn?: string
  ) => Member | undefined;
  onSave: (payload: PaddyTokenRecord, memberPatch?: PaddyTokenMemberPatch) => void;
}

const normText = (v?: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const isGradeAVariety = (v?: string) =>
  /grade[\s_-]*a|ग्रेड|अव्वल|super|fine/i.test(String(v || ''));

const PaddyTokenModal: React.FC<PaddyTokenModalProps> = ({
  isOpen,
  onClose,
  editingToken,
  lockedMember,
  prefillFarmer,
  defaultSeasonCode,
  paddySeasons,
  paddyCommissionConfigs,
  paddyFarmerProfiles,
  paddyTokens,
  members,
  defaultSettingsMspCommon,
  defaultSettingsMspGradeA,
  defaultBagWeightQtl,
  findMemberMatch,
  onSave
}) => {
  const activeBagWeight = defaultBagWeightQtl && defaultBagWeightQtl > 0 ? defaultBagWeightQtl : 0.40;
  const [tkSeason, setTkSeason] = useState(defaultSeasonCode);
  const [memberLookupSearch, setMemberLookupSearch] = useState('');
  const [tkMemberId, setTkMemberId] = useState('');
  const [tkMemberNo, setTkMemberNo] = useState('');
  const [tkPaddyFarmerId, setTkPaddyFarmerId] = useState('');
  const [tkGovtFarmerId, setTkGovtFarmerId] = useState('');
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
  const [overwriteGovtFarmerId, setOverwriteGovtFarmerId] = useState(false);
  const [overwriteContactKyc, setOverwriteContactKyc] = useState(false);
  const [autoWeightFromBags, setAutoWeightFromBags] = useState(true);

  const getSeasonRates = (seasonCode: string) => {
    const cfg = paddyCommissionConfigs.find(c => c.season === seasonCode);
    const commonMsp = cfg?.mspCommonPerQtl || defaultSettingsMspCommon || 2300;
    const gradeAMsp = cfg?.mspGradeAPerQtl || defaultSettingsMspGradeA || (commonMsp + 20);
    const limitPerHa = cfg?.paddyLimitQtlPerHa ?? 40;
    return { commonMsp, gradeAMsp, limitPerHa };
  };

  useEffect(() => {
    if (!isOpen) return;

    if (editingToken) {
      const editMatchedMember =
        lockedMember || (editingToken.memberId ? members.find(m => m.id === editingToken.memberId) : undefined);
      setTkSeason(editingToken.season || defaultSeasonCode);
      setMemberLookupSearch('');
      setTkMemberId(editingToken.memberId || editMatchedMember?.id || '');
      setTkMemberNo(editingToken.memberNo || editMatchedMember?.memberNo || '');
      setTkPaddyFarmerId(editingToken.paddyFarmerId || editMatchedMember?.paddyFarmerId || '');
      setTkGovtFarmerId(editingToken.govtFarmerId || editMatchedMember?.farmerId || '');
      setTkFarmerName(editingToken.farmerName || editMatchedMember?.name || '');
      setTkFarmerNameEn(editingToken.farmerNameEn || editMatchedMember?.nameEn || '');
      setTkVillage(editingToken.village || editMatchedMember?.village || 'इळदा');
      setTkVillageEn(editMatchedMember?.villageEn || '');
      setTkTribalStatus(
        editingToken.isTribal === true
          ? 'tribal'
          : editingToken.isTribal === false
          ? 'non_tribal'
          : editMatchedMember
          ? editMatchedMember.category === 'ST'
            ? 'tribal'
            : 'non_tribal'
          : ''
      );
      setTkMobile(editingToken.mobile || editMatchedMember?.mobile || '');
      setTkAadhar(editingToken.aadhar || editMatchedMember?.aadhar || '');
      setTkBankAcc(editingToken.bankAccountNo || editMatchedMember?.bankAccountNo || '');
      setTkTokenNo(editingToken.tokenNumber || '');
      setTkPurchaseDate(editingToken.purchaseDate || format(new Date(), 'yyyy-MM-dd'));
      setTkVariety(editingToken.paddyVariety || 'सामान्य (Common)');
      setTkBags(String(editingToken.bags ?? ''));
      setTkWeightQtl(String(editingToken.weightQtl ?? ''));
      setTkRatePerQtl(String(editingToken.ratePerQtl ?? '2300'));
      setTkGrossAmount(String(editingToken.grossAmount ?? ''));
      setTkPaidAmount(String(editingToken.paidAmount ?? '0'));
      setTkPaymentDate(editingToken.paymentDate || '');
      setTkUtrRef(editingToken.utrOrRef || '');
      setTkRemarks(editingToken.remarks || '');
      setSyncPaddyIdToMember(true);
      setOverwriteGovtFarmerId(false);
      setOverwriteContactKyc(false);
      const expectedW = (editingToken.bags || 0) * activeBagWeight;
      setAutoWeightFromBags(!editingToken.bags || !editingToken.weightQtl || Math.abs(editingToken.weightQtl - expectedW) < 0.02);
      return;
    }

    const targetSeason = prefillFarmer?.season || defaultSeasonCode;
    const { commonMsp } = getSeasonRates(targetSeason);
    setTkSeason(targetSeason);
    setMemberLookupSearch('');
    setTkTokenNo('');
    setTkPurchaseDate(format(new Date(), 'yyyy-MM-dd'));
    setTkVariety('सामान्य (Common)');
    setTkBags('');
    setTkWeightQtl('');
    setTkRatePerQtl(String(commonMsp));
    setTkGrossAmount('');
    setTkPaidAmount('0');
    setTkPaymentDate('');
    setTkUtrRef('');
    setTkRemarks('');
    setSyncPaddyIdToMember(true);
    setOverwriteGovtFarmerId(false);
    setOverwriteContactKyc(false);
    setAutoWeightFromBags(true);

    if (lockedMember) {
      const matchedProfile = paddyFarmerProfiles.find(
        p => p.season === targetSeason && p.memberId === lockedMember.id
      );
      setTkMemberId(lockedMember.id);
      setTkMemberNo(lockedMember.memberNo);
      setTkPaddyFarmerId(lockedMember.paddyFarmerId || matchedProfile?.paddyFarmerId || '');
      setTkGovtFarmerId(lockedMember.farmerId || matchedProfile?.govtFarmerId || '');
      setTkFarmerName(lockedMember.name);
      setTkFarmerNameEn(lockedMember.nameEn || '');
      setTkVillage(lockedMember.village || 'इळदा');
      setTkVillageEn(lockedMember.villageEn || '');
      setTkTribalStatus(lockedMember.category === 'ST' ? 'tribal' : 'non_tribal');
      setTkMobile(lockedMember.mobile || '');
      setTkAadhar(lockedMember.aadhar || '');
      setTkBankAcc(lockedMember.bankAccountNo || '');
    } else if (prefillFarmer) {
      const preLinkedM = prefillFarmer.memberId
        ? members.find(m => m.id === prefillFarmer.memberId)
        : undefined;
      setTkMemberId(preLinkedM?.id || prefillFarmer.memberId || '');
      setTkMemberNo(preLinkedM?.memberNo || prefillFarmer.memberNo || '');
      setTkPaddyFarmerId(prefillFarmer.paddyFarmerId || preLinkedM?.paddyFarmerId || '');
      setTkGovtFarmerId(prefillFarmer.govtFarmerId || preLinkedM?.farmerId || '');
      setTkFarmerName(prefillFarmer.farmerName || preLinkedM?.name || '');
      setTkFarmerNameEn(prefillFarmer.farmerNameEn || preLinkedM?.nameEn || '');
      setTkVillage(prefillFarmer.village || preLinkedM?.village || 'इळदा');
      setTkVillageEn(prefillFarmer.villageEn || preLinkedM?.villageEn || '');
      const resolvedPrefillTribal =
        prefillFarmer.isTribal !== undefined
          ? prefillFarmer.isTribal
          : preLinkedM
          ? preLinkedM.category === 'ST'
          : undefined;
      setTkTribalStatus(
        resolvedPrefillTribal === true ? 'tribal' : resolvedPrefillTribal === false ? 'non_tribal' : ''
      );
      setTkMobile(prefillFarmer.mobile || preLinkedM?.mobile || '');
      setTkAadhar(prefillFarmer.aadhar || preLinkedM?.aadhar || '');
      setTkBankAcc(prefillFarmer.bankAccountNo || preLinkedM?.bankAccountNo || '');
    } else {
      setTkMemberId('');
      setTkMemberNo('');
      setTkPaddyFarmerId('');
      setTkGovtFarmerId('');
      setTkFarmerName('');
      setTkFarmerNameEn('');
      setTkVillage('इळदा');
      setTkVillageEn('');
      setTkTribalStatus('');
      setTkMobile('');
      setTkAadhar('');
      setTkBankAcc('');
    }
  }, [isOpen, editingToken, lockedMember, prefillFarmer, defaultSeasonCode]);

  const { commonMsp, gradeAMsp, limitPerHa } = useMemo(
    () => getSeasonRates(tkSeason),
    [tkSeason, paddyCommissionConfigs, defaultSettingsMspCommon, defaultSettingsMspGradeA]
  );

  const memberDropdownResults = useMemo(() => {
    if (lockedMember) return [];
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
  }, [members, memberLookupSearch, lockedMember]);

  const activeTokenFarmerQuota = useMemo(() => {
    const pid = normText(tkPaddyFarmerId);
    const prof = paddyFarmerProfiles.find(
      p =>
        p.season === tkSeason &&
        ((pid && normText(p.paddyFarmerId) === pid) || (tkMemberId && p.memberId === tkMemberId))
    );
    const totalHa = prof?.totalPaddyAreaHa || 0;
    const satbaraCount = prof?.satbaraList?.length || 0;
    const otherSoldQtl = paddyTokens
      .filter(
        t =>
          t.season === tkSeason &&
          t.id !== editingToken?.id &&
          ((pid && normText(t.paddyFarmerId) === pid) || (tkMemberId && t.memberId === tkMemberId))
      )
      .reduce((s, t) => s + (Number(t.weightQtl) || 0), 0);
    const maxQtl = limitPerHa > 0 && totalHa > 0 ? Number((totalHa * limitPerHa).toFixed(2)) : 0;
    return {
      hasArea: totalHa > 0 || satbaraCount > 0,
      satbaraCount,
      totalHa,
      otherSoldQtl,
      maxQtl
    };
  }, [paddyFarmerProfiles, paddyTokens, tkSeason, tkPaddyFarmerId, tkMemberId, editingToken?.id, limitPerHa]);

  const duplicateTokenMatch = useMemo(() => {
    const cleanTok = normText(tkTokenNo);
    if (!cleanTok) return null;
    return paddyTokens.find(
      t =>
        t.season === tkSeason &&
        t.id !== editingToken?.id &&
        normText(t.tokenNumber) === cleanTok
    ) || null;
  }, [paddyTokens, tkSeason, tkTokenNo, editingToken?.id]);

  const villageSuggestions = useMemo(
    () => collectUniqueVillages(members, paddyFarmerProfiles, paddyTokens, ['इळदा', lockedMember?.village]),
    [members, paddyFarmerProfiles, paddyTokens, lockedMember?.village]
  );

  if (!isOpen) return null;

  const updateWeightOrRate = (nextWeight: string, nextRate: string) => {
    setTkWeightQtl(nextWeight);
    setTkRatePerQtl(nextRate);
    const w = parseNumericInput(nextWeight);
    const r = parseNumericInput(nextRate);
    if (w > 0 && r > 0) {
      setTkGrossAmount(String(Math.round(w * r)));
    } else if (nextWeight.trim() === '' || nextRate.trim() === '') {
      setTkGrossAmount('');
    } else {
      setTkGrossAmount('0');
    }
  };

  const handleBagsChange = (val: string, forceAuto = autoWeightFromBags) => {
    setTkBags(val);
    if (!forceAuto) return;
    if (val.trim() === '') {
      updateWeightOrRate('', tkRatePerQtl);
      return;
    }
    const bagsNum = Math.max(0, parseNumericInput(val));
    const nextWeight = (bagsNum * activeBagWeight).toFixed(2);
    updateWeightOrRate(nextWeight, tkRatePerQtl);
  };

  const handleSelectMember = (m: Member) => {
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
    if (m.farmerId) setTkGovtFarmerId(m.farmerId);
    setMemberLookupSearch('');
  };

  const handleSeasonChange = (nextSeason: string) => {
    const prevRates = getSeasonRates(tkSeason);
    const nextRates = getSeasonRates(nextSeason);
    setTkSeason(nextSeason);
    const currentRateNum = parseNumericInput(tkRatePerQtl);
    if (currentRateNum === prevRates.commonMsp || currentRateNum === prevRates.gradeAMsp) {
      const nextRate = isGradeAVariety(tkVariety) ? nextRates.gradeAMsp : nextRates.commonMsp;
      updateWeightOrRate(tkWeightQtl, String(nextRate));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tkFarmerName.trim() || !tkTokenNo.trim()) {
      alert('शेतकऱ्याचे नाव आणि टोकन क्रमांक आवश्यक आहे.');
      return;
    }

    const bags = Math.max(0, Math.round(parseNumericInput(tkBags)));
    const weightQtl = Math.max(0, parseNumericInput(tkWeightQtl));
    const ratePerQtl = Math.max(0, parseNumericInput(tkRatePerQtl));
    const grossAmount = Math.max(0, Math.round(parseNumericInput(tkGrossAmount) || weightQtl * ratePerQtl));
    const paidAmount = Math.max(0, Math.round(parseNumericInput(tkPaidAmount)));
    const paymentStatus: PaddyTokenRecord['paymentStatus'] =
      grossAmount > 0 && paidAmount >= grossAmount ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Pending';

    const matched = lockedMember
      ? lockedMember
      : tkMemberId
      ? members.find(m => m.id === tkMemberId)
      : findMemberMatch?.(
          tkPaddyFarmerId,
          tkAadhar,
          tkBankAcc,
          tkFarmerName,
          tkVillage,
          tkGovtFarmerId,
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
    const trimmedGovtId = tkGovtFarmerId.trim();
    const resolvedGovtId = trimmedGovtId || matched?.farmerId || editingToken?.govtFarmerId || undefined;

    const payload: PaddyTokenRecord = {
      id: editingToken?.id || `ptok_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      season: tkSeason || defaultSeasonCode,
      paddyFarmerId: tkPaddyFarmerId.trim() || tkTokenNo.trim(),
      govtFarmerId: resolvedGovtId,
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

    let memberPatch: PaddyTokenMemberPatch | undefined;
    if (matched && syncPaddyIdToMember) {
      const trimmedPid = tkPaddyFarmerId.trim();
      const patch: PaddyTokenMemberPatch = { memberId: matched.id };
      let hasChange = false;
      if (trimmedPid && !matched.paddyFarmerId) {
        patch.paddyFarmerId = trimmedPid;
        hasChange = true;
      }
      const farmerIdToSync = trimmedGovtId || trimmedPid;
      const shouldOverwriteFarmerId =
        Boolean(trimmedGovtId) &&
        Boolean(matched.farmerId) &&
        trimmedGovtId !== matched.farmerId &&
        (overwriteGovtFarmerId || matched.farmerId === matched.paddyFarmerId);

      if (farmerIdToSync && (!matched.farmerId || shouldOverwriteFarmerId)) {
        patch.farmerId = farmerIdToSync;
        if (shouldOverwriteFarmerId) patch.overwriteFarmerId = true;
        hasChange = true;
      }
      if (resolvedNameEn && !matched.nameEn) {
        patch.nameEn = resolvedNameEn;
        hasChange = true;
      }
      if (tkVillageEn.trim() && !matched.villageEn) {
        patch.villageEn = tkVillageEn.trim();
        hasChange = true;
      }
      const kycPairs = [
        ['mobile', tkMobile.trim(), matched.mobile],
        ['aadhar', tkAadhar.trim(), matched.aadhar],
        ['bankAccountNo', tkBankAcc.trim(), matched.bankAccountNo]
      ] as const;
      kycPairs.forEach(([field, val, existingVal]) => {
        if (!val) return;
        if (!existingVal || (overwriteContactKyc && val !== existingVal)) {
          patch[field] = val;
          if (existingVal) patch.overwriteKycFields = true;
          hasChange = true;
        }
      });
      if (hasChange) memberPatch = patch;
    }

    onSave(payload, memberPatch);
  };

  const modalNode = (
    <div className="fixed inset-0 z-[120] !mt-0 bg-black/60 backdrop-blur-sm flex justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
        <div className="px-4 py-3 sm:p-4 bg-blue-600 text-white flex justify-between items-center gap-2 shrink-0">
          <h3 className="font-bold text-base sm:text-lg leading-snug">
            {editingToken ? 'टोकन नोंद बदला' : 'नवीन शेतकरी धान खरेदी टोकन नोंद'}
          </h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/15 shrink-0" aria-label="बंद करा">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 text-sm">
          {/* Season Selector + Linked Member Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border dark:border-slate-700">
            <div>
              <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">खरेदी हंगाम (Season) *</label>
              <select
                value={tkSeason}
                onChange={e => handleSeasonChange(e.target.value)}
                className="w-full p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white font-bold"
              >
                {paddySeasons.map(s => (
                  <option key={s.id} value={s.code}>{s.code} — {s.name}</option>
                ))}
                {!paddySeasons.some(s => s.code === tkSeason) && (
                  <option value={tkSeason}>{tkSeason}</option>
                )}
              </select>
            </div>

            {lockedMember ? (
              <div className="sm:col-span-2 flex flex-col justify-center">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <UserCheck size={15} />
                  <span>सभासद: #{lockedMember.memberNo} — {lockedMember.name} ({lockedMember.village})</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  ७/१२ ID: {lockedMember.farmerId || 'नाही'} • प्रवर्ग: {lockedMember.category === 'ST' ? 'आदिवासी (ST)' : `${lockedMember.category} (गैर-आदि)`}
                </div>
              </div>
            ) : (
              <div className="sm:col-span-2">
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
                        onClick={() => handleSelectMember(m)}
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
                  <div className="mt-1.5 flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400 font-bold">
                    <span>लिंक केलेला सभासद: #{tkMemberNo} ({tkFarmerName})</span>
                    <button type="button" onClick={() => { setTkMemberId(''); setTkMemberNo(''); }} className="text-red-500 underline text-[11px]">लिंक काढा</button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-1">महामंडळ Farmer ID *</label>
              <input type="text" value={tkPaddyFarmerId} onChange={e => setTkPaddyFarmerId(e.target.value)} placeholder="उदा. MH-PADDY-1025" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono" />
            </div>
            <div>
              <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1">Govt Farmer ID (७/१२ AgriStack ID)</label>
              <input type="text" value={tkGovtFarmerId} onChange={e => setTkGovtFarmerId(e.target.value)} placeholder="उदा. ११/१२ अंकी AgriStack ID" className="w-full p-2 border border-emerald-300 dark:border-emerald-700 rounded-lg bg-emerald-50/40 dark:bg-slate-900 dark:text-white font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              <label className="block text-xs font-bold text-slate-500 mb-1">गाव (निवडा किंवा टाईप करा)</label>
              <VillagePickerInput
                value={tkVillage}
                onChange={setTkVillage}
                villages={villageSuggestions}
                placeholder="गाव निवडा किंवा नवीन टाईप करा"
                showQuickChips
              />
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
              <label className="block text-xs font-bold text-slate-500 mb-1">मोबाईल नंबर (Mobile)</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={15}
                value={tkMobile}
                onChange={e => setTkMobile(e.target.value)}
                placeholder="उदा. 9876543210"
                className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">आधार नंबर (Aadhar)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={14}
                value={tkAadhar}
                onChange={e => setTkAadhar(e.target.value)}
                placeholder="१२ अंकी आधार क्र."
                className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">बँक खाते क्र. (Bank A/c)</label>
              <input
                type="text"
                value={tkBankAcc}
                onChange={e => setTkBankAcc(e.target.value)}
                placeholder="बँक खाते क्रमांक"
                className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">टोकन क्रमांक *</label>
              <input type="text" value={tkTokenNo} onChange={e => setTkTokenNo(e.target.value)} required placeholder="उदा. TK-2501" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono" />
              {duplicateTokenMatch && (
                <div className="mt-1 text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                  <AlertCircle size={12} /> हंगाम {tkSeason} मध्ये हा टोकन क्र. आधीच आहे!
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">खरेदी दिनांक</label>
              <input type="date" value={tkPurchaseDate} onChange={e => setTkPurchaseDate(e.target.value)} required className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">धान प्रकार</label>
              <input
                list="shared-paddy-variety-presets"
                type="text"
                value={tkVariety}
                onChange={e => {
                  const val = e.target.value;
                  setTkVariety(val);
                  if (isGradeAVariety(val)) {
                    updateWeightOrRate(tkWeightQtl, String(gradeAMsp));
                  } else if (/सामान्य|common/i.test(val)) {
                    updateWeightOrRate(tkWeightQtl, String(commonMsp));
                  }
                }}
                className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
              />
              <datalist id="shared-paddy-variety-presets">
                <option value="सामान्य (Common)" />
                <option value="ग्रेड-A / अव्वल (Grade-A)" />
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">पोती (Bags)</label>
              <input type="number" value={tkBags} onChange={e => handleBagsChange(e.target.value)} min="0" required placeholder="उदा. 10" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white" />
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

          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-[11px]">
            <label className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer">
              <input
                type="checkbox"
                checked={autoWeightFromBags}
                onChange={e => {
                  const checked = e.target.checked;
                  setAutoWeightFromBags(checked);
                  if (checked && tkBags.trim() !== '') {
                    handleBagsChange(tkBags, true);
                  }
                }}
                className="accent-emerald-600"
              />
              पोती × {activeBagWeight.toFixed(2)} Qtl ({Math.round(activeBagWeight * 100)} Kg/पोते) नुसार वजन व एकूण देय आपोआप मोजा
            </label>
            <span className="text-slate-500 dark:text-slate-400">
              चिल्लर वजन असल्यास वजन (Qtl) स्वतंत्रपणे बदलता येते
            </span>
          </div>

          {activeTokenFarmerQuota.hasArea && (
            <div className={`p-2.5 rounded-xl border text-xs ${
              activeTokenFarmerQuota.maxQtl > 0 &&
              activeTokenFarmerQuota.otherSoldQtl + parseNumericInput(tkWeightQtl) > activeTokenFarmerQuota.maxQtl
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
                activeTokenFarmerQuota.otherSoldQtl + parseNumericInput(tkWeightQtl) > activeTokenFarmerQuota.maxQtl && (
                  <div className="text-[11px] font-bold mt-1 text-red-600 dark:text-red-400">
                    * सूचना: या टोकननंतर एकूण विक्री ({(activeTokenFarmerQuota.otherSoldQtl + parseNumericInput(tkWeightQtl)).toFixed(2)} Qtl) ७/१२ मर्यादेपेक्षा जास्त होत आहे.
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

          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">शेरा / टीप (Remarks - ऐच्छिक)</label>
            <input
              type="text"
              value={tkRemarks}
              onChange={e => setTkRemarks(e.target.value)}
              placeholder="उदा. विशेष शेरा किंवा पेमेंट संदर्भ टीप..."
              className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
            />
          </div>

          {(tkMemberId || lockedMember) &&
            (tkGovtFarmerId.trim() ||
              tkPaddyFarmerId.trim() ||
              tkFarmerNameEn.trim() ||
              tkMobile.trim() ||
              tkAadhar.trim() ||
              tkBankAcc.trim()) && (() => {
            const activeM = lockedMember || members.find(m => m.id === tkMemberId);
            const showOverwriteGovtOption =
              Boolean(activeM?.farmerId) &&
              Boolean(tkGovtFarmerId.trim()) &&
              tkGovtFarmerId.trim() !== activeM?.farmerId &&
              activeM?.farmerId !== activeM?.paddyFarmerId;
            const showOverwriteKycOption = Boolean(
              activeM &&
                ((tkMobile.trim() && activeM.mobile && tkMobile.trim() !== activeM.mobile) ||
                  (tkAadhar.trim() && activeM.aadhar && tkAadhar.trim() !== activeM.aadhar) ||
                  (tkBankAcc.trim() && activeM.bankAccountNo && tkBankAcc.trim() !== activeM.bankAccountNo))
            );
            return (
              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={syncPaddyIdToMember} onChange={e => setSyncPaddyIdToMember(e.target.checked)} className="accent-blue-600" />
                  ही माहिती (AgriStack ID, महामंडळ ID, इंग्रजी नाव, मोबाईल, आधार, बँक क्र.) सभासद प्रोफाईलवर रिकामा रकाना असल्यास आपोआप जतन करा
                </label>
                {syncPaddyIdToMember && showOverwriteGovtOption && (
                  <label className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 pl-5 cursor-pointer font-bold">
                    <input type="checkbox" checked={overwriteGovtFarmerId} onChange={e => setOverwriteGovtFarmerId(e.target.checked)} className="accent-amber-600" />
                    आधीचा Govt Farmer ID ({activeM?.farmerId}) बदलून नवीन AgriStack ID अपडेट करा
                  </label>
                )}
                {syncPaddyIdToMember && showOverwriteKycOption && (
                  <label className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 pl-5 cursor-pointer font-bold">
                    <input type="checkbox" checked={overwriteContactKyc} onChange={e => setOverwriteContactKyc(e.target.checked)} className="accent-amber-600" />
                    आधीची प्रोफाईल माहिती (मोबाईल / आधार / बँक क्र.) नवीन माहितीसह अपडेट करा
                  </label>
                )}
              </div>
            );
          })()}

          </div>

          <div className="shrink-0 px-4 sm:px-5 py-3 bg-white dark:bg-slate-800 border-t dark:border-slate-700 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm">रद्द</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center gap-1.5">
              <Save size={15} /> टोकन जतन करा
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};

export default PaddyTokenModal;
