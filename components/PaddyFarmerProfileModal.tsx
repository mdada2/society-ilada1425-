import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Link2, Save, Trash2, UserCheck, UserX, X } from 'lucide-react';
import {
  Member,
  PaddyFarmerProfile,
  PaddySatbaraEntry,
  PaddyTokenRecord
} from '../types';
import { collectUniqueVillages, isAsciiEnglishText } from '../utils/paddySatbara';
import { PaddyTokenMemberPatch } from './PaddyTokenModal';
import VillagePickerInput from './VillagePickerInput';
import SearchInput from './SearchInput';

export interface PaddyFarmerEditTarget {
  profileId?: string;
  season: string;
  paddyFarmerId: string;
  govtFarmerId?: string;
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
  isTribal?: boolean;
  farmerCategory?: string;
  satbaraList: PaddySatbaraEntry[];
  tokenCount: number;
}

export interface PaddyFarmerProfileModalProps {
  target: PaddyFarmerEditTarget | null;
  members: Member[];
  paddyFarmerProfiles: PaddyFarmerProfile[];
  paddyTokens: PaddyTokenRecord[];
  onClose: () => void;
  onSave: (
    updatedProfile: PaddyFarmerProfile,
    options: { previousPaddyFarmerId: string; memberPatch?: PaddyTokenMemberPatch }
  ) => void;
  onDelete?: (target: PaddyFarmerEditTarget) => void;
}

const normText = (v?: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const PaddyFarmerProfileModal: React.FC<PaddyFarmerProfileModalProps> = ({
  target,
  members,
  paddyFarmerProfiles,
  paddyTokens,
  onClose,
  onSave,
  onDelete
}) => {
  const [memberSearch, setMemberSearch] = useState('');
  const [memberId, setMemberId] = useState('');
  const [memberNo, setMemberNo] = useState('');
  const [paddyFarmerId, setPaddyFarmerId] = useState('');
  const [govtFarmerId, setGovtFarmerId] = useState('');
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [village, setVillage] = useState('इळदा');
  const [villageEn, setVillageEn] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [dob, setDob] = useState('');
  const [tribalStatus, setTribalStatus] = useState<'tribal' | 'non_tribal' | ''>('');
  const [mobile, setMobile] = useState('');
  const [aadhar, setAadhar] = useState('');
  const [bankAccountNo, setBankAccountNo] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [syncToMember, setSyncToMember] = useState(true);
  const [overwriteGovtFarmerId, setOverwriteGovtFarmerId] = useState(false);
  const [overwriteContactKyc, setOverwriteContactKyc] = useState(false);

  useEffect(() => {
    if (!target) return;
    const linked = target.memberId ? members.find(m => m.id === target.memberId) : undefined;
    setMemberSearch('');
    setMemberId(target.memberId || linked?.id || '');
    setMemberNo(target.memberNo || linked?.memberNo || '');
    setPaddyFarmerId(target.paddyFarmerId || '');
    setGovtFarmerId(target.govtFarmerId || linked?.farmerId || '');
    setName(target.name || linked?.name || '');
    setNameEn(target.nameEn || linked?.nameEn || '');
    setVillage(target.village || linked?.village || 'इळदा');
    setVillageEn(target.villageEn || linked?.villageEn || '');
    setGender(target.gender || linked?.gender || '');
    setDob(target.dob || linked?.dob || '');
    setTribalStatus(
      target.isTribal === true
        ? 'tribal'
        : target.isTribal === false
        ? 'non_tribal'
        : linked
        ? linked.category === 'ST'
          ? 'tribal'
          : 'non_tribal'
        : ''
    );
    setMobile(target.mobile || linked?.mobile || '');
    setAadhar(target.aadhar || linked?.aadhar || '');
    setBankAccountNo(target.bankAccountNo || linked?.bankAccountNo || '');
    setIfscCode(target.ifscCode || linked?.ifscCode || '');
    setSyncToMember(true);
    setOverwriteGovtFarmerId(false);
    setOverwriteContactKyc(false);
  }, [target, members]);

  const linkedMember = useMemo(
    () => (memberId ? members.find(m => m.id === memberId) : undefined),
    [members, memberId]
  );

  const memberDropdownResults = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return [];
    return members
      .filter(
        m =>
          m.name.toLowerCase().includes(q) ||
          (m.nameEn || '').toLowerCase().includes(q) ||
          m.memberNo.toLowerCase().includes(q) ||
          (m.paddyFarmerId || '').toLowerCase().includes(q) ||
          (m.farmerId || '').toLowerCase().includes(q) ||
          (m.mobile || '').includes(q) ||
          (m.aadhar || '').includes(q)
      )
      .slice(0, 8);
  }, [members, memberSearch]);

  const villageSuggestions = useMemo(
    () => collectUniqueVillages(members, paddyFarmerProfiles, paddyTokens, ['इळदा', target?.village]),
    [members, paddyFarmerProfiles, paddyTokens, target?.village]
  );

  const duplicateFarmerId = useMemo(() => {
    if (!target) return null;
    const cleanNew = normText(paddyFarmerId);
    const cleanOld = normText(target.paddyFarmerId);
    if (!cleanNew || cleanNew === cleanOld) return null;
    return (
      paddyFarmerProfiles.find(
        p =>
          p.season === target.season &&
          p.id !== target.profileId &&
          normText(p.paddyFarmerId) === cleanNew
      ) || null
    );
  }, [target, paddyFarmerId, paddyFarmerProfiles]);

  if (!target) return null;

  const handleSelectMember = (m: Member) => {
    setMemberId(m.id);
    setMemberNo(m.memberNo);
    setName(prev => prev.trim() || m.name);
    setNameEn(prev => prev.trim() || m.nameEn || '');
    setVillage(prev => prev.trim() || m.village || 'इळदा');
    setVillageEn(prev => prev.trim() || m.villageEn || '');
    setGender(prev => prev || m.gender || '');
    setDob(prev => prev.trim() || m.dob || '');
    setTribalStatus(prev => prev || (m.category === 'ST' ? 'tribal' : 'non_tribal'));
    setMobile(prev => prev.trim() || m.mobile || '');
    setAadhar(prev => prev.trim() || m.aadhar || '');
    setBankAccountNo(prev => prev.trim() || m.bankAccountNo || '');
    setIfscCode(prev => prev.trim() || m.ifscCode || '');
    setPaddyFarmerId(prev => prev.trim() || m.paddyFarmerId || '');
    setGovtFarmerId(prev => prev.trim() || m.farmerId || '');
    setMemberSearch('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPid = paddyFarmerId.trim();
    if (!cleanName || !cleanPid) {
      alert('महामंडळ Farmer ID आणि शेतकऱ्याचे नाव आवश्यक आहे.');
      return;
    }

    const matched = memberId ? members.find(m => m.id === memberId) : undefined;
    const resolvedIsTribal =
      tribalStatus === 'tribal'
        ? true
        : tribalStatus === 'non_tribal'
        ? false
        : matched
        ? matched.category === 'ST'
          ? true
          : false
        : undefined;
    const resolvedCategory =
      resolvedIsTribal === true
        ? 'आदिवासी (ST)'
        : resolvedIsTribal === false
        ? 'गैर-आदिवासी'
        : undefined;
    const resolvedNameEn =
      nameEn.trim() ||
      (isAsciiEnglishText(cleanName) ? cleanName : '') ||
      matched?.nameEn ||
      undefined;
    const trimmedGovtId = govtFarmerId.trim();
    const resolvedGovtId = trimmedGovtId || matched?.farmerId || undefined;

    const updatedProfile: PaddyFarmerProfile = {
      id: target.profileId || `pprof_${target.season}_${cleanPid}`,
      season: target.season,
      paddyFarmerId: cleanPid,
      govtFarmerId: resolvedGovtId,
      memberId: matched?.id || undefined,
      memberNo: matched?.memberNo || undefined,
      name: cleanName,
      nameEn: resolvedNameEn,
      village: village.trim() || 'इळदा',
      villageEn: villageEn.trim() || matched?.villageEn || undefined,
      gender: gender || undefined,
      dob: dob.trim() || undefined,
      mobile: mobile.trim() || undefined,
      aadhar: aadhar.trim() || undefined,
      bankAccountNo: bankAccountNo.trim() || undefined,
      ifscCode: ifscCode.trim().toUpperCase().replace(/\s+/g, '') || undefined,
      isTribal: resolvedIsTribal,
      farmerCategory: resolvedCategory,
      satbaraList: target.satbaraList || [],
      timestamp: Date.now()
    };

    let memberPatch: PaddyTokenMemberPatch | undefined;
    if (matched && syncToMember) {
      const patch: PaddyTokenMemberPatch = { memberId: matched.id };
      let hasChange = false;
      if (cleanPid && !matched.paddyFarmerId) {
        patch.paddyFarmerId = cleanPid;
        hasChange = true;
      }
      const farmerIdToSync = trimmedGovtId || cleanPid;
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
      if (villageEn.trim() && !matched.villageEn) {
        patch.villageEn = villageEn.trim();
        hasChange = true;
      }
      const cleanIfsc = ifscCode.trim().toUpperCase().replace(/\s+/g, '');
      const cleanDob = dob.trim();
      const kycPairs = [
        ['mobile', mobile.trim(), matched.mobile],
        ['aadhar', aadhar.trim(), matched.aadhar],
        ['bankAccountNo', bankAccountNo.trim(), matched.bankAccountNo],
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
      if (gender && (!matched.gender || (overwriteContactKyc && gender !== matched.gender))) {
        patch.gender = gender;
        if (matched.gender) patch.overwriteKycFields = true;
        hasChange = true;
      }
      if (hasChange) memberPatch = patch;
    }

    onSave(updatedProfile, { previousPaddyFarmerId: target.paddyFarmerId, memberPatch });
    onClose();
  };

  const showOverwriteGovtOption = Boolean(
    linkedMember?.farmerId &&
      govtFarmerId.trim() &&
      govtFarmerId.trim() !== linkedMember.farmerId &&
      linkedMember.farmerId !== linkedMember.paddyFarmerId
  );

  const normalizedIfscInput = ifscCode.trim().toUpperCase().replace(/\s+/g, '');
  const showOverwriteKycOption = Boolean(
    linkedMember &&
      ((mobile.trim() && linkedMember.mobile && mobile.trim() !== linkedMember.mobile) ||
        (aadhar.trim() && linkedMember.aadhar && aadhar.trim() !== linkedMember.aadhar) ||
        (bankAccountNo.trim() &&
          linkedMember.bankAccountNo &&
          bankAccountNo.trim() !== linkedMember.bankAccountNo) ||
        (normalizedIfscInput &&
          linkedMember.ifscCode &&
          normalizedIfscInput !== linkedMember.ifscCode) ||
        (gender && linkedMember.gender && gender !== linkedMember.gender) ||
        (dob.trim() && linkedMember.dob && dob.trim() !== linkedMember.dob))
  );

  const modalNode = (
    <div className="fixed inset-0 z-[120] !mt-0 bg-black/60 backdrop-blur-sm flex justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
        <div className="px-4 py-3 sm:p-4 bg-indigo-600 text-white flex justify-between items-center gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="font-bold text-base sm:text-lg leading-snug">
              शेतकरी माहिती सुधारा / सभासद लिंक करा
            </h3>
            <p className="text-xs text-indigo-100 truncate">
              हंगाम {target.season} • {target.tokenCount} टोकन • {target.satbaraList.length} ७/१२ गट
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/15 shrink-0"
            aria-label="बंद करा"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 text-sm">
            {/* Society Member Link Section */}
            <div className="p-3 rounded-xl border dark:border-slate-700 bg-slate-50 dark:bg-slate-900 space-y-2">
              {linkedMember ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <UserCheck size={15} />
                    <span>
                      लिंक केलेला सभासद: #{linkedMember.memberNo} — {linkedMember.name} ({linkedMember.village})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMemberId('');
                      setMemberNo('');
                    }}
                    className="text-[11px] font-bold text-red-600 dark:text-red-400 hover:underline flex items-center gap-1"
                  >
                    <UserX size={13} /> लिंक काढा (बिगर-सभासद करा)
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <Link2 size={14} /> सध्या बिगर-सभासद — संस्थेचा सभासद असल्यास येथे शोधून लिंक करा (ऐच्छिक):
                  </label>
                  <SearchInput
                    value={memberSearch}
                    onChangeValue={setMemberSearch}
                    placeholder="नाव, सभासद क्र., महामंडळ Farmer ID, ७/१२ ID किंवा मोबाईलने शोधा..."
                    inputClassName="w-full pl-8 pr-8 py-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                    leftIconSize={14}
                  />
                  {memberDropdownResults.length > 0 && (
                    <div className="border dark:border-slate-700 rounded-lg divide-y dark:divide-slate-700 max-h-36 overflow-y-auto bg-white dark:bg-slate-800">
                      {memberDropdownResults.map(m => (
                        <button
                          type="button"
                          key={m.id}
                          onClick={() => handleSelectMember(m)}
                          className="w-full px-3 py-1.5 text-left text-xs hover:bg-indigo-50 dark:hover:bg-indigo-900/30 flex justify-between items-center gap-2"
                        >
                          <span className="font-bold text-slate-800 dark:text-white">
                            #{m.memberNo} — {m.name} ({m.village})
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {m.mobile || m.farmerId || m.paddyFarmerId || ''}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-1">
                  महामंडळ Farmer ID *
                </label>
                <input
                  type="text"
                  value={paddyFarmerId}
                  onChange={e => setPaddyFarmerId(e.target.value)}
                  required
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono"
                />
                {duplicateFarmerId && (
                  <div className="mt-1 text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                    <AlertCircle size={12} /> हा ID हंगाम {target.season} मध्ये आधीच ({duplicateFarmerId.name}) आहे!
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                  Govt Farmer ID (७/१२ AgriStack ID)
                </label>
                <input
                  type="text"
                  value={govtFarmerId}
                  onChange={e => setGovtFarmerId(e.target.value)}
                  placeholder="उदा. ११/१२ अंकी AgriStack ID"
                  className="w-full p-2 border border-emerald-300 dark:border-emerald-700 rounded-lg bg-emerald-50/40 dark:bg-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">शेतकऱ्याचे नाव (मराठी) *</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  required
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">इंग्रजी नाव (NameEn)</label>
                <input
                  type="text"
                  value={nameEn}
                  onChange={e => setNameEn(e.target.value)}
                  placeholder="Farmer Name in English"
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">गाव (निवडा किंवा टाईप करा)</label>
                <VillagePickerInput
                  value={village}
                  onChange={setVillage}
                  villages={villageSuggestions}
                  placeholder="गाव निवडा किंवा नवीन टाईप करा"
                  showQuickChips
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-purple-700 dark:text-purple-300 mb-1">
                  शेतकरी प्रवर्ग (आदिवासी / गैर-आदिवासी)
                </label>
                <select
                  value={tribalStatus}
                  onChange={e => setTribalStatus(e.target.value as any)}
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-bold"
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
                  value={gender}
                  onChange={e => setGender(e.target.value as any)}
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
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
                  value={dob}
                  onChange={e => setDob(e.target.value)}
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">मोबाईल नंबर (Mobile)</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={15}
                  value={mobile}
                  onChange={e => setMobile(e.target.value)}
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
                  value={aadhar}
                  onChange={e => setAadhar(e.target.value)}
                  placeholder="१२ अंकी आधार क्र."
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">बँक खाते क्र. (Bank A/c)</label>
                <input
                  type="text"
                  value={bankAccountNo}
                  onChange={e => setBankAccountNo(e.target.value)}
                  placeholder="बँक खाते क्रमांक"
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">बँक IFSC कोड (IFSC Code)</label>
                <input
                  type="text"
                  maxLength={11}
                  value={ifscCode}
                  onChange={e => setIfscCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                  placeholder="उदा. SBIN0001234"
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-mono uppercase"
                />
              </div>
            </div>

            {linkedMember && (
              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncToMember}
                    onChange={e => setSyncToMember(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  ही माहिती (AgriStack ID, महामंडळ ID, इंग्रजी नाव, लिंग, जन्मतारीख, मोबाईल, आधार, बँक क्र., IFSC) सभासद #{linkedMember.memberNo} च्या प्रोफाईलवर रिकामा असल्यास आपोआप जतन करा
                </label>
                {syncToMember && showOverwriteGovtOption && (
                  <label className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 pl-5 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={overwriteGovtFarmerId}
                      onChange={e => setOverwriteGovtFarmerId(e.target.checked)}
                      className="accent-amber-600"
                    />
                    आधीचा Govt Farmer ID ({linkedMember.farmerId}) बदलून नवीन AgriStack ID अपडेट करा
                  </label>
                )}
                {syncToMember && showOverwriteKycOption && (
                  <label className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 pl-5 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={overwriteContactKyc}
                      onChange={e => setOverwriteContactKyc(e.target.checked)}
                      className="accent-amber-600"
                    />
                    आधीची प्रोफाईल माहिती (लिंग / जन्मतारीख / मोबाईल / आधार / बँक क्र. / IFSC) नवीन माहितीसह अपडेट करा
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="shrink-0 px-4 sm:px-5 py-3 bg-white dark:bg-slate-800 border-t dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
            <div>
              {onDelete && target.tokenCount === 0 && target.profileId && (
                <button
                  type="button"
                  onClick={() => onDelete(target)}
                  className="px-3 py-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-300 font-bold text-xs sm:text-sm flex items-center gap-1.5"
                >
                  <Trash2 size={14} /> प्रोफाईल काढा
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm"
              >
                रद्द
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm flex items-center gap-1.5"
              >
                <Save size={15} /> माहिती जतन करा
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};

export default PaddyFarmerProfileModal;
