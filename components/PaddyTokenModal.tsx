import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';
import {
  Lock,
  RotateCcw,
  Save,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  UserCheck,
  UserX,
  X
} from 'lucide-react';
import {
  Member,
  PaddyCommissionConfig,
  PaddyFarmerProfile,
  PaddySeason,
  PaddyTokenRecord
} from '../types';
import { useDialog } from '../context/DialogContext';
import SearchInput from './SearchInput';
import { collectUniqueVillages, formatHaRDisplay, isAsciiEnglishText, parseNumericInput } from '../utils/paddySatbara';
import VillagePickerInput from './VillagePickerInput';

export interface PaddyTokenMemberPatch {
  memberId: string;
  paddyFarmerId?: string;
  farmerId?: string;
  nameEn?: string;
  villageEn?: string;
  gender?: 'Male' | 'Female' | 'Other';
  dob?: string;
  mobile?: string;
  aadhar?: string;
  bankAccountNo?: string;
  ifscCode?: string;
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
  gender?: 'Male' | 'Female' | 'Other';
  dob?: string;
  mobile?: string;
  aadhar?: string;
  bankAccountNo?: string;
  ifscCode?: string;
  isTribal?: boolean;
  suggestedBags?: number;
  purchaseDate?: string;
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

const normTokenNo = (v?: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');

const isGradeAVariety = (v?: string) =>
  /grade[\s_-]*a|ग्रेड|अव्वल|super|fine/i.test(String(v || ''));

interface UnifiedFarmerOption {
  uid: string;
  kind: 'member' | 'non_member';
  season?: string;
  memberId?: string;
  memberNo?: string;
  paddyFarmerId?: string;
  govtFarmerId?: string;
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
  isTribal?: boolean;
  tokenCount: number;
}

const suggestNextUniqueToken = (
  seasonTokens: PaddyTokenRecord[],
  farmerTokens: PaddyTokenRecord[],
  currentInput: string,
  seasonCode: string
): string => {
  const usedSet = new Set(seasonTokens.map(t => normTokenNo(t.tokenNumber)).filter(Boolean));
  const typed = currentInput.trim();
  const seed = typed || farmerTokens[0]?.tokenNumber?.trim() || seasonTokens[0]?.tokenNumber?.trim() || '';

  if (seed) {
    const trailingMatch = seed.match(/^(.*?)(\d+)$/);
    if (trailingMatch) {
      const prefix = trailingMatch[1];
      const numStr = trailingMatch[2];
      const padLen = numStr.length;
      let startNum = parseInt(numStr, 10) + 1;

      if (!typed) {
        // When suggesting automatically, jump past highest existing token with the same prefix in the season.
        let maxMatching = startNum - 1;
        seasonTokens.forEach(t => {
          const m = String(t.tokenNumber || '').trim().match(/^(.*?)(\d+)$/);
          if (m && m[1].toLowerCase() === prefix.toLowerCase()) {
            const parsed = parseInt(m[2], 10);
            if (parsed > maxMatching) maxMatching = parsed;
          }
        });
        startNum = maxMatching + 1;
      }

      for (let i = 0; i < 5000; i++) {
        const candidate = `${prefix}${String(startNum + i).padStart(padLen, '0')}`;
        if (!usedSet.has(normTokenNo(candidate))) return candidate;
      }
    } else {
      for (let i = 2; i < 5000; i++) {
        const candidate = `${seed}-${i}`;
        if (!usedSet.has(normTokenNo(candidate))) return candidate;
      }
    }
  }

  const basePrefix = seasonCode ? `${seasonCode}-` : 'TK-';
  for (let i = 1; i < 5000; i++) {
    const candidate = `${basePrefix}${String(i).padStart(3, '0')}`;
    if (!usedSet.has(normTokenNo(candidate))) return candidate;
  }
  return `TK-${Date.now().toString().slice(-5)}`;
};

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
  const { showToast } = useDialog();
  const tokenNoInputRef = useRef<HTMLInputElement>(null);
  const activeBagWeight = defaultBagWeightQtl && defaultBagWeightQtl > 0 ? defaultBagWeightQtl : 0.40;
  const [tkSeason, setTkSeason] = useState(defaultSeasonCode);
  const [memberLookupSearch, setMemberLookupSearch] = useState('');
  const [selectedSavedFarmerTag, setSelectedSavedFarmerTag] = useState('');
  const [tkMemberId, setTkMemberId] = useState('');
  const [tkMemberNo, setTkMemberNo] = useState('');
  const [tkPaddyFarmerId, setTkPaddyFarmerId] = useState('');
  const [tkGovtFarmerId, setTkGovtFarmerId] = useState('');
  const [tkFarmerName, setTkFarmerName] = useState('');
  const [tkFarmerNameEn, setTkFarmerNameEn] = useState('');
  const [tkVillage, setTkVillage] = useState('');
  const [tkVillageEn, setTkVillageEn] = useState('');
  const [tkGender, setTkGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [tkDob, setTkDob] = useState('');
  const [tkTribalStatus, setTkTribalStatus] = useState<'tribal' | 'non_tribal' | ''>('');
  const [tkMobile, setTkMobile] = useState('');
  const [tkAadhar, setTkAadhar] = useState('');
  const [tkBankAcc, setTkBankAcc] = useState('');
  const [tkIfscCode, setTkIfscCode] = useState('');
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
      setSelectedSavedFarmerTag('');
      setTkMemberId(editingToken.memberId || editMatchedMember?.id || '');
      setTkMemberNo(editingToken.memberNo || editMatchedMember?.memberNo || '');
      setTkPaddyFarmerId(editingToken.paddyFarmerId || editMatchedMember?.paddyFarmerId || '');
      setTkGovtFarmerId(editingToken.govtFarmerId || editMatchedMember?.farmerId || '');
      setTkFarmerName(editingToken.farmerName || editMatchedMember?.name || '');
      setTkFarmerNameEn(editingToken.farmerNameEn || editMatchedMember?.nameEn || '');
      setTkVillage(editingToken.village || editMatchedMember?.village || 'इळदा');
      setTkVillageEn(editMatchedMember?.villageEn || '');
      setTkGender(editingToken.gender || editMatchedMember?.gender || '');
      setTkDob(editingToken.dob || editMatchedMember?.dob || '');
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
      setTkIfscCode(editingToken.ifscCode || editMatchedMember?.ifscCode || '');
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
    const hasPrefillDate = Boolean(
      prefillFarmer?.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(prefillFarmer.purchaseDate)
    );
    const prefillBagsCount =
      prefillFarmer?.suggestedBags && prefillFarmer.suggestedBags > 0
        ? Math.round(prefillFarmer.suggestedBags)
        : 0;
    const prefillWeightStr = prefillBagsCount > 0 ? (prefillBagsCount * activeBagWeight).toFixed(2) : '';
    const prefillGrossStr =
      prefillWeightStr && commonMsp > 0
        ? String(Math.round(Number(prefillWeightStr) * commonMsp))
        : '';

    setTkSeason(targetSeason);
    setMemberLookupSearch('');
    setSelectedSavedFarmerTag('');
    setTkTokenNo('');
    setTkPurchaseDate(hasPrefillDate ? prefillFarmer!.purchaseDate! : format(new Date(), 'yyyy-MM-dd'));
    setTkVariety('सामान्य (Common)');
    setTkBags(prefillBagsCount > 0 ? String(prefillBagsCount) : '');
    setTkWeightQtl(prefillWeightStr);
    setTkRatePerQtl(String(commonMsp));
    setTkGrossAmount(prefillGrossStr);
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
      setTkGender(lockedMember.gender || '');
      setTkDob(lockedMember.dob || '');
      setTkTribalStatus(lockedMember.category === 'ST' ? 'tribal' : 'non_tribal');
      setTkMobile(lockedMember.mobile || '');
      setTkAadhar(lockedMember.aadhar || '');
      setTkBankAcc(lockedMember.bankAccountNo || '');
      setTkIfscCode(lockedMember.ifscCode || '');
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
      setTkGender(prefillFarmer.gender || preLinkedM?.gender || '');
      setTkDob(prefillFarmer.dob || preLinkedM?.dob || '');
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
      setTkIfscCode(prefillFarmer.ifscCode || preLinkedM?.ifscCode || '');
    } else {
      setTkMemberId('');
      setTkMemberNo('');
      setTkPaddyFarmerId('');
      setTkGovtFarmerId('');
      setTkFarmerName('');
      setTkFarmerNameEn('');
      setTkVillage('इळदा');
      setTkVillageEn('');
      setTkGender('');
      setTkDob('');
      setTkTribalStatus('');
      setTkMobile('');
      setTkAadhar('');
      setTkBankAcc('');
      setTkIfscCode('');
    }
  }, [isOpen, editingToken, lockedMember, prefillFarmer, defaultSeasonCode]);

  const { commonMsp, gradeAMsp, limitPerHa } = useMemo(
    () => getSeasonRates(tkSeason),
    [tkSeason, paddyCommissionConfigs, defaultSettingsMspCommon, defaultSettingsMspGradeA]
  );

  const isFarmerLocked = Boolean(lockedMember || prefillFarmer || selectedSavedFarmerTag || editingToken);
  const canClearLockedSelection = Boolean(selectedSavedFarmerTag && !lockedMember && !prefillFarmer && !editingToken);

  const lockedFieldCls =
    'bg-slate-100/95 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 cursor-not-allowed select-all';
  const editableFieldCls = 'bg-slate-50 dark:bg-slate-900 dark:text-white border dark:border-slate-600';

  const unifiedSearchResults = useMemo((): UnifiedFarmerOption[] => {
    if (lockedMember || prefillFarmer || editingToken) return [];
    const q = normText(memberLookupSearch);
    if (!q) return [];

    const options: UnifiedFarmerOption[] = [];
    const seenMemberIds = new Set<string>();
    const seenPidKeys = new Set<string>();
    const seenNameVillage = new Set<string>();

    const countTokensForFarmer = (memberId?: string, pid?: string) =>
      paddyTokens.filter(
        t =>
          t.season === tkSeason &&
          ((memberId && t.memberId === memberId) || (pid && normText(t.paddyFarmerId) === normText(pid)))
      ).length;

    // 1. Registered Society Members
    members.forEach(m => {
      const matched =
        m.name.toLowerCase().includes(q) ||
        (m.nameEn || '').toLowerCase().includes(q) ||
        m.memberNo.toLowerCase().includes(q) ||
        (m.paddyFarmerId || '').toLowerCase().includes(q) ||
        (m.farmerId || '').toLowerCase().includes(q) ||
        (m.village || '').toLowerCase().includes(q) ||
        (m.mobile || '').includes(q);
      if (!matched) return;
      seenMemberIds.add(m.id);
      if (m.paddyFarmerId) seenPidKeys.add(normText(m.paddyFarmerId));
      seenNameVillage.add(`${normText(m.name)}_${normText(m.village)}`);
      options.push({
        uid: `m_${m.id}`,
        kind: 'member',
        memberId: m.id,
        memberNo: m.memberNo,
        paddyFarmerId: m.paddyFarmerId,
        govtFarmerId: m.farmerId,
        name: m.name,
        nameEn: m.nameEn,
        village: m.village,
        villageEn: m.villageEn,
        gender: m.gender,
        dob: m.dob,
        mobile: m.mobile,
        aadhar: m.aadhar,
        bankAccountNo: m.bankAccountNo,
        ifscCode: m.ifscCode,
        isTribal: m.category === 'ST',
        tokenCount: countTokensForFarmer(m.id, m.paddyFarmerId)
      });
    });

    // 2. Saved Non-Member Farmer Profiles (active season prioritized)
    const sortedProfiles = [...paddyFarmerProfiles].sort((a, b) => {
      if (a.season === tkSeason && b.season !== tkSeason) return -1;
      if (b.season === tkSeason && a.season !== tkSeason) return 1;
      return (b.timestamp || 0) - (a.timestamp || 0);
    });

    sortedProfiles.forEach(p => {
      if (p.memberId && seenMemberIds.has(p.memberId)) return;
      const pidNorm = normText(p.paddyFarmerId);
      const nvNorm = `${normText(p.name)}_${normText(p.village)}`;
      if (pidNorm && seenPidKeys.has(pidNorm)) return;
      if (!pidNorm && seenNameVillage.has(nvNorm)) return;

      const matched =
        p.name.toLowerCase().includes(q) ||
        (p.nameEn || '').toLowerCase().includes(q) ||
        (p.paddyFarmerId || '').toLowerCase().includes(q) ||
        (p.govtFarmerId || '').toLowerCase().includes(q) ||
        (p.village || '').toLowerCase().includes(q) ||
        (p.mobile || '').includes(q) ||
        (p.aadhar || '').includes(q);
      if (!matched) return;

      if (pidNorm) seenPidKeys.add(pidNorm);
      seenNameVillage.add(nvNorm);
      options.push({
        uid: `p_${p.id}`,
        kind: 'non_member',
        season: p.season,
        memberId: p.memberId,
        memberNo: p.memberNo,
        paddyFarmerId: p.paddyFarmerId,
        govtFarmerId: p.govtFarmerId,
        name: p.name,
        nameEn: p.nameEn,
        village: p.village,
        villageEn: p.villageEn,
        gender: p.gender,
        dob: p.dob,
        mobile: p.mobile,
        aadhar: p.aadhar,
        bankAccountNo: p.bankAccountNo,
        ifscCode: p.ifscCode,
        isTribal: p.isTribal,
        tokenCount: countTokensForFarmer(p.memberId, p.paddyFarmerId)
      });
    });

    // 3. Any saved non-member farmer present only in paddyTokens
    paddyTokens.forEach(t => {
      if (t.memberId && seenMemberIds.has(t.memberId)) return;
      const pidNorm = normText(t.paddyFarmerId);
      const nvNorm = `${normText(t.farmerName)}_${normText(t.village)}`;
      if (pidNorm && seenPidKeys.has(pidNorm)) return;
      if (!pidNorm && seenNameVillage.has(nvNorm)) return;

      const matched =
        t.farmerName.toLowerCase().includes(q) ||
        (t.farmerNameEn || '').toLowerCase().includes(q) ||
        (t.paddyFarmerId || '').toLowerCase().includes(q) ||
        (t.govtFarmerId || '').toLowerCase().includes(q) ||
        (t.village || '').toLowerCase().includes(q) ||
        (t.mobile || '').includes(q);
      if (!matched) return;

      if (pidNorm) seenPidKeys.add(pidNorm);
      seenNameVillage.add(nvNorm);
      options.push({
        uid: `tok_${t.id}`,
        kind: 'non_member',
        season: t.season,
        memberId: t.memberId,
        memberNo: t.memberNo,
        paddyFarmerId: t.paddyFarmerId,
        govtFarmerId: t.govtFarmerId,
        name: t.farmerName,
        nameEn: t.farmerNameEn,
        village: t.village,
        gender: t.gender,
        dob: t.dob,
        mobile: t.mobile,
        aadhar: t.aadhar,
        bankAccountNo: t.bankAccountNo,
        ifscCode: t.ifscCode,
        isTribal: t.isTribal,
        tokenCount: countTokensForFarmer(t.memberId, t.paddyFarmerId)
      });
    });

    return options.slice(0, 10);
  }, [members, paddyFarmerProfiles, paddyTokens, tkSeason, memberLookupSearch, lockedMember, prefillFarmer, editingToken]);

  const seasonTokensList = useMemo(
    () => paddyTokens.filter(t => t.season === tkSeason && t.id !== editingToken?.id),
    [paddyTokens, tkSeason, editingToken?.id]
  );

  const farmerSeasonTokens = useMemo(() => {
    const pid = normText(tkPaddyFarmerId);
    const cleanName = normText(tkFarmerName);
    if (!pid && !tkMemberId && !cleanName) return [];
    return seasonTokensList
      .filter(
        t =>
          (tkMemberId && t.memberId === tkMemberId) ||
          (pid && normText(t.paddyFarmerId) === pid) ||
          (isFarmerLocked && !pid && cleanName && normText(t.farmerName) === cleanName)
      )
      .sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.timestamp - a.timestamp);
  }, [seasonTokensList, tkPaddyFarmerId, tkMemberId, tkFarmerName, isFarmerLocked]);

  const activeTokenFarmerQuota = useMemo(() => {
    const pid = normText(tkPaddyFarmerId);
    const prof = paddyFarmerProfiles.find(
      p =>
        p.season === tkSeason &&
        ((pid && normText(p.paddyFarmerId) === pid) || (tkMemberId && p.memberId === tkMemberId))
    );
    const totalHa = prof?.totalPaddyAreaHa || 0;
    const satbaraCount = prof?.satbaraList?.length || 0;
    const otherSoldQtl = farmerSeasonTokens.reduce((s, t) => s + (Number(t.weightQtl) || 0), 0);
    const maxQtl = limitPerHa > 0 && totalHa > 0 ? Number((totalHa * limitPerHa).toFixed(2)) : 0;
    return {
      hasArea: totalHa > 0 || satbaraCount > 0,
      satbaraCount,
      totalHa,
      otherSoldQtl,
      maxQtl
    };
  }, [paddyFarmerProfiles, farmerSeasonTokens, tkSeason, tkPaddyFarmerId, tkMemberId, limitPerHa]);

  const duplicateTokenMatch = useMemo(() => {
    const cleanTok = normTokenNo(tkTokenNo);
    if (!cleanTok) return null;
    return seasonTokensList.find(t => normTokenNo(t.tokenNumber) === cleanTok) || null;
  }, [seasonTokensList, tkTokenNo]);

  const suggestedNextToken = useMemo(
    () => suggestNextUniqueToken(seasonTokensList, farmerSeasonTokens, tkTokenNo, tkSeason),
    [seasonTokensList, farmerSeasonTokens, tkTokenNo, tkSeason]
  );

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

  const handleSelectSearchFarmer = (opt: UnifiedFarmerOption) => {
    setTkMemberId(opt.memberId || '');
    setTkMemberNo(opt.memberNo || '');
    setTkFarmerName(opt.name);
    setTkFarmerNameEn(opt.nameEn || '');
    setTkVillage(opt.village || 'इळदा');
    setTkVillageEn(opt.villageEn || '');
    setTkGender(opt.gender || '');
    setTkDob(opt.dob || '');
    setTkTribalStatus(opt.isTribal === true ? 'tribal' : opt.isTribal === false ? 'non_tribal' : '');
    setTkMobile(opt.mobile || '');
    setTkAadhar(opt.aadhar || '');
    setTkBankAcc(opt.bankAccountNo || '');
    setTkIfscCode(opt.ifscCode || '');
    setTkPaddyFarmerId(opt.paddyFarmerId || '');
    setTkGovtFarmerId(opt.govtFarmerId || '');
    setSelectedSavedFarmerTag(
      opt.kind === 'member'
        ? `संस्था सभासद #${opt.memberNo || '-'}`
        : `जतन बिगर-सभासद शेतकरी${opt.season ? ` (${opt.season})` : ''}`
    );
    setMemberLookupSearch('');
  };

  const handleClearSavedFarmerSelection = () => {
    setSelectedSavedFarmerTag('');
    setTkMemberId('');
    setTkMemberNo('');
    setTkPaddyFarmerId('');
    setTkGovtFarmerId('');
    setTkFarmerName('');
    setTkFarmerNameEn('');
    setTkVillage('इळदा');
    setTkVillageEn('');
    setTkGender('');
    setTkDob('');
    setTkTribalStatus('');
    setTkMobile('');
    setTkAadhar('');
    setTkBankAcc('');
    setTkIfscCode('');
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
      showToast('शेतकऱ्याचे नाव आणि टोकन क्रमांक आवश्यक आहे.', 'warning', 'माहिती अपूर्ण');
      if (!tkTokenNo.trim()) tokenNoInputRef.current?.focus();
      return;
    }

    if (duplicateTokenMatch) {
      showToast(
        `टोकन क्रमांक "${tkTokenNo.trim()}" हंगाम ${tkSeason} मध्ये आधीच वापरला आहे (${duplicateTokenMatch.farmerName})! कृपया नवीन युनिक टोकन क्रमांक द्या.`,
        'error',
        'Duplicate टोकन नाही चालणार'
      );
      tokenNoInputRef.current?.focus();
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
      gender: tkGender || undefined,
      dob: tkDob.trim() || undefined,
      mobile: tkMobile.trim() || undefined,
      aadhar: tkAadhar.trim() || undefined,
      bankAccountNo: tkBankAcc.trim() || undefined,
      ifscCode: tkIfscCode.trim().toUpperCase().replace(/\s+/g, '') || undefined,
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
    if (matched && syncPaddyIdToMember && !isFarmerLocked) {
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
      const cleanIfsc = tkIfscCode.trim().toUpperCase().replace(/\s+/g, '');
      const cleanDob = tkDob.trim();
      const kycPairs = [
        ['mobile', tkMobile.trim(), matched.mobile],
        ['aadhar', tkAadhar.trim(), matched.aadhar],
        ['bankAccountNo', tkBankAcc.trim(), matched.bankAccountNo],
        ['ifscCode', cleanIfsc, matched.ifscCode],
        ['dob', cleanDob, matched.dob]
      ] as const;
      kycPairs.forEach(([field, val, existingVal]) => {
        if (!val) return;
        if (!existingVal || (overwriteContactKyc && val !== existingVal)) {
          patch[field] = val;
          if (existingVal) patch.overwriteKycFields = true;
          hasChange = true;
        }
      });
      if (tkGender && (!matched.gender || (overwriteContactKyc && tkGender !== matched.gender))) {
        patch.gender = tkGender;
        if (matched.gender) patch.overwriteKycFields = true;
        hasChange = true;
      }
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
            ) : prefillFarmer ? (
              <div className="sm:col-span-2 flex flex-col justify-center">
                <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  <Lock size={14} />
                  <span>
                    निवडलेला शेतकरी: {tkFarmerName} ({tkVillage || '-'})
                    {tkMemberNo ? ` • सभासद #${tkMemberNo}` : ' • बिगर-सभासद'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  महामंडळ ID: {tkPaddyFarmerId || '-'} {tkGovtFarmerId ? `• AgriStack ID: ${tkGovtFarmerId}` : ''}
                </div>
                {Boolean(prefillFarmer.suggestedBags && prefillFarmer.suggestedBags > 0) && (
                  <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-[10px] font-bold w-fit">
                    📋 नोटीसवरून {Math.round(prefillFarmer.suggestedBags!)} पोती व दिनांक भरले आहेत — कृपया टोकन क्र. व काटा वजन तपासा
                  </div>
                )}
              </div>
            ) : !editingToken ? (
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  आधी जतन शेतकरी शोधा — संस्थेचा सभासद किंवा बिगर-सभासद (ऐच्छिक):
                </label>
                <SearchInput
                  value={memberLookupSearch}
                  onChangeValue={setMemberLookupSearch}
                  placeholder="नाव, सभासद क्र., महामंडळ Farmer ID, ७/१२ ID किंवा मोबाईलने शोधा..."
                  inputClassName="w-full pl-8 pr-8 py-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  leftIconSize={14}
                />
                {unifiedSearchResults.length > 0 && (
                  <div className="mt-1.5 border dark:border-slate-700 rounded-lg divide-y dark:divide-slate-700 max-h-44 overflow-y-auto bg-white dark:bg-slate-800 shadow-lg">
                    {unifiedSearchResults.map(opt => (
                      <button
                        type="button"
                        key={opt.uid}
                        onClick={() => handleSelectSearchFarmer(opt)}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-blue-50 dark:hover:bg-blue-900/30 flex justify-between items-center gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 dark:text-white flex flex-wrap items-center gap-1.5">
                            {opt.kind === 'member' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300 text-[10px]">
                                <UserCheck size={10} /> सभासद #{opt.memberNo}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 text-[10px]">
                                <UserX size={10} /> बिगर-सभासद {opt.season ? `(${opt.season})` : ''}
                              </span>
                            )}
                            <span className="truncate">{opt.name} ({opt.village})</span>
                          </div>
                          {(opt.paddyFarmerId || opt.mobile || opt.govtFarmerId) && (
                            <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                              {opt.paddyFarmerId ? `महामंडळ ID: ${opt.paddyFarmerId}` : ''}
                              {opt.govtFarmerId ? ` • ७/१२ ID: ${opt.govtFarmerId}` : ''}
                              {opt.mobile ? ` • 📞 ${opt.mobile}` : ''}
                            </div>
                          )}
                        </div>
                        <span className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          opt.tokenCount === 0
                            ? 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                            : 'bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                        }`}>
                          {opt.tokenCount === 0 ? '० टोकन' : `${opt.tokenCount} टोकन`}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {canClearLockedSelection && (
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800">
                    <span className="font-bold text-indigo-800 dark:text-indigo-200 flex items-center gap-1 truncate">
                      <Lock size={12} /> {selectedSavedFarmerTag}: {tkFarmerName}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearSavedFarmerSelection}
                      className="shrink-0 inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline font-bold text-[11px]"
                    >
                      <RotateCcw size={11} /> निवड बदला
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="sm:col-span-2 flex items-center text-xs font-bold text-slate-600 dark:text-slate-300">
                <Lock size={14} className="mr-1.5 text-indigo-500" /> टोकन क्र. {editingToken.tokenNumber} मधील जतन शेतकरी माहिती
              </div>
            )}
          </div>

          {isFarmerLocked && (
            <div className="px-3 py-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <Lock size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                जतन केलेल्या शेतकऱ्याची वैयक्तिक माहिती सुरक्षिततेसाठी <b>Read-Only</b> ठेवली आहे; बदल करायचा असल्यास शेतकऱ्याच्या <b>प्रोफाईल मधून Edit</b> करा.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-1">महामंडळ Farmer ID *</label>
              <input
                type="text"
                value={tkPaddyFarmerId}
                onChange={e => !isFarmerLocked && setTkPaddyFarmerId(e.target.value)}
                readOnly={isFarmerLocked}
                placeholder="उदा. MH-PADDY-1025"
                className={`w-full p-2 border rounded-lg font-mono ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1">Govt Farmer ID (७/१२ AgriStack ID)</label>
              <input
                type="text"
                value={tkGovtFarmerId}
                onChange={e => !isFarmerLocked && setTkGovtFarmerId(e.target.value)}
                readOnly={isFarmerLocked}
                placeholder="उदा. ११/१२ अंकी AgriStack ID"
                className={`w-full p-2 border rounded-lg font-mono ${
                  isFarmerLocked
                    ? lockedFieldCls
                    : 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-slate-900 dark:text-white'
                }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">शेतकऱ्याचे नाव (मराठी) *</label>
              <input
                type="text"
                value={tkFarmerName}
                onChange={e => !isFarmerLocked && setTkFarmerName(e.target.value)}
                readOnly={isFarmerLocked}
                required
                className={`w-full p-2 border rounded-lg ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">इंग्रजी नाव (NameEn)</label>
              <input
                type="text"
                value={tkFarmerNameEn}
                onChange={e => !isFarmerLocked && setTkFarmerNameEn(e.target.value)}
                readOnly={isFarmerLocked}
                placeholder="Sujan Isar Bagderiya"
                className={`w-full p-2 border rounded-lg ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              />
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
                showQuickChips={!isFarmerLocked}
                disabled={isFarmerLocked}
                inputClassName={`w-full p-2 pr-8 border rounded-lg ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-purple-700 dark:text-purple-300 mb-1">शेतकरी प्रवर्ग (आदिवासी / गैर-आदिवासी)</label>
              <select
                value={tkTribalStatus}
                onChange={e => !isFarmerLocked && setTkTribalStatus(e.target.value as any)}
                disabled={isFarmerLocked}
                className={`w-full p-2 border rounded-lg font-bold ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              >
                <option value="">निवडा (स्वयं-ओळख / ऐच्छिक)</option>
                <option value="tribal">आदिवासी (Tribal / ST)</option>
                <option value="non_tribal">गैर-आदिवासी (Non-Tribal)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">लिंग (Gender)</label>
              <select
                value={tkGender}
                onChange={e => !isFarmerLocked && setTkGender(e.target.value as any)}
                disabled={isFarmerLocked}
                className={`w-full p-2 border rounded-lg ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              >
                <option value="">निवडा (ऐच्छिक)</option>
                <option value="Male">Male (पुरुष)</option>
                <option value="Female">Female (स्त्री)</option>
                <option value="Other">Other (इतर)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">जन्मतारीख (Date of Birth)</label>
              <input
                type="date"
                value={tkDob}
                onChange={e => !isFarmerLocked && setTkDob(e.target.value)}
                readOnly={isFarmerLocked}
                className={`w-full p-2 border rounded-lg [color-scheme:light] dark:[color-scheme:dark] ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">मोबाईल नंबर (Mobile)</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={15}
                value={tkMobile}
                onChange={e => !isFarmerLocked && setTkMobile(e.target.value)}
                readOnly={isFarmerLocked}
                placeholder="उदा. 9876543210"
                className={`w-full p-2 border rounded-lg font-mono ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">आधार नंबर (Aadhar)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={14}
                value={tkAadhar}
                onChange={e => !isFarmerLocked && setTkAadhar(e.target.value)}
                readOnly={isFarmerLocked}
                placeholder="१२ अंकी आधार क्र."
                className={`w-full p-2 border rounded-lg font-mono ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">बँक खाते क्र. (Bank A/c)</label>
              <input
                type="text"
                value={tkBankAcc}
                onChange={e => !isFarmerLocked && setTkBankAcc(e.target.value)}
                readOnly={isFarmerLocked}
                placeholder="बँक खाते क्रमांक"
                className={`w-full p-2 border rounded-lg font-mono ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">बँक IFSC कोड (IFSC Code)</label>
              <input
                type="text"
                maxLength={11}
                value={tkIfscCode}
                onChange={e => !isFarmerLocked && setTkIfscCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                readOnly={isFarmerLocked}
                placeholder="उदा. SBIN0001234"
                className={`w-full p-2 border rounded-lg font-mono uppercase ${isFarmerLocked ? lockedFieldCls : editableFieldCls}`}
              />
            </div>
          </div>

          {!editingToken && farmerSeasonTokens.length > 0 && (
            <div className="px-3 py-2 rounded-xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 text-[11px] text-teal-900 dark:text-teal-200 flex items-start gap-2">
              <ShoppingBag size={14} className="shrink-0 mt-0.5 text-teal-600 dark:text-teal-400" />
              <div>
                <b>आधीची धान विक्री ({farmerSeasonTokens.length} टोकन):</b>{' '}
                {farmerSeasonTokens.slice(0, 4).map(t => `#${t.tokenNumber} (${t.bags} पोती)`).join(', ')}
                {farmerSeasonTokens.length > 4 ? ` व इतर ${farmerSeasonTokens.length - 4}` : ''}. या विक्रीसाठी नवीन युनिक टोकन क्र. टाका.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <label className="block text-xs font-bold text-slate-500">टोकन क्रमांक *</label>
                <button
                  type="button"
                  onClick={() => setTkTokenNo(suggestedNextToken)}
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                  title={`पुढील युनिक टोकन क्र. वापरा (${suggestedNextToken})`}
                >
                  <Sparkles size={10} /> युनिक: {suggestedNextToken}
                </button>
              </div>
              <input
                ref={tokenNoInputRef}
                type="text"
                value={tkTokenNo}
                onChange={e => setTkTokenNo(e.target.value)}
                required
                placeholder="उदा. TK-2501"
                className={`w-full p-2 border rounded-lg font-mono ${
                  duplicateTokenMatch
                    ? 'border-red-500 ring-2 ring-red-200 dark:ring-red-900/50 bg-red-50/60 dark:bg-red-950/30 text-red-800 dark:text-red-200 font-bold'
                    : 'dark:border-slate-600 bg-slate-50 dark:bg-slate-900 dark:text-white'
                }`}
              />
              {duplicateTokenMatch && (
                <div className="mt-1.5 p-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-700 text-[11px] text-red-700 dark:text-red-300 space-y-1">
                  <div className="font-bold flex items-center gap-1">
                    <ShieldAlert size={13} className="shrink-0" />
                    हे टोकन आधी वापरले आहे! (Duplicate अवरोधित)
                  </div>
                  <div className="text-[10px]">
                    वापरकर्ता: <b>{duplicateTokenMatch.farmerName}</b> • {duplicateTokenMatch.purchaseDate} • {duplicateTokenMatch.bags} पोती
                  </div>
                  <button
                    type="button"
                    onClick={() => setTkTokenNo(suggestedNextToken)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold shadow-sm"
                  >
                    <Sparkles size={10} /> पुढील युनिक टोकन वापरा ({suggestedNextToken})
                  </button>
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
            !isFarmerLocked &&
            (tkGovtFarmerId.trim() ||
              tkPaddyFarmerId.trim() ||
              tkFarmerNameEn.trim() ||
              tkMobile.trim() ||
              tkAadhar.trim() ||
              tkBankAcc.trim() ||
              tkIfscCode.trim() ||
              tkGender ||
              tkDob.trim()) && (() => {
            const activeM = lockedMember || members.find(m => m.id === tkMemberId);
            const showOverwriteGovtOption =
              Boolean(activeM?.farmerId) &&
              Boolean(tkGovtFarmerId.trim()) &&
              tkGovtFarmerId.trim() !== activeM?.farmerId &&
              activeM?.farmerId !== activeM?.paddyFarmerId;
            const normIfsc = tkIfscCode.trim().toUpperCase().replace(/\s+/g, '');
            const showOverwriteKycOption = Boolean(
              activeM &&
                ((tkMobile.trim() && activeM.mobile && tkMobile.trim() !== activeM.mobile) ||
                  (tkAadhar.trim() && activeM.aadhar && tkAadhar.trim() !== activeM.aadhar) ||
                  (tkBankAcc.trim() && activeM.bankAccountNo && tkBankAcc.trim() !== activeM.bankAccountNo) ||
                  (normIfsc && activeM.ifscCode && normIfsc !== activeM.ifscCode) ||
                  (tkGender && activeM.gender && tkGender !== activeM.gender) ||
                  (tkDob.trim() && activeM.dob && tkDob.trim() !== activeM.dob))
            );
            return (
              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={syncPaddyIdToMember} onChange={e => setSyncPaddyIdToMember(e.target.checked)} className="accent-blue-600" />
                  ही माहिती (AgriStack ID, महामंडळ ID, इंग्रजी नाव, लिंग, जन्मतारीख, मोबाईल, आधार, बँक क्र., IFSC) सभासद प्रोफाईलवर रिकामा रकाना असल्यास आपोआप जतन करा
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
                    आधीची प्रोफाईल माहिती (लिंग / जन्मतारीख / मोबाईल / आधार / बँक क्र. / IFSC) नवीन माहितीसह अपडेट करा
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
