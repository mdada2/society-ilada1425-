import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Plus, Save, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PaddyFarmerProfile, PaddySatbaraEntry } from '../types';
import { collectUniqueVillages, computeSatbaraTotals, formatHaRDisplay } from '../utils/paddySatbara';
import VillagePickerInput from './VillagePickerInput';

export interface PaddySatbaraModalTarget {
  profileId: string;
  season: string;
  paddyFarmerId: string;
  memberId?: string;
  memberNo?: string;
  name: string;
  nameEn?: string;
  village: string;
  gender?: 'Male' | 'Female' | 'Other';
  dob?: string;
  mobile?: string;
  bankAccountNo?: string;
  ifscCode?: string;
  govtFarmerId?: string;
  isTribal?: boolean;
  farmerCategory?: string;
  soldQtl: number;
  satbaraList: PaddySatbaraEntry[];
}

interface PaddySatbaraModalProps {
  target: PaddySatbaraModalTarget | null;
  limitPerHa: number;
  onClose: () => void;
  onSave: (profile: PaddyFarmerProfile) => void;
}

const PaddySatbaraModal: React.FC<PaddySatbaraModalProps> = ({
  target,
  limitPerHa,
  onClose,
  onSave
}) => {
  const { members, paddyFarmerProfiles, paddyTokens } = useApp();
  const [drafts, setDrafts] = useState<PaddySatbaraEntry[]>([]);

  const villageSuggestions = useMemo(
    () => collectUniqueVillages(members, paddyFarmerProfiles, paddyTokens, ['इळदा', target?.village]),
    [members, paddyFarmerProfiles, paddyTokens, target?.village]
  );

  useEffect(() => {
    if (!target) return;
    if (target.satbaraList.length > 0) {
      setDrafts(target.satbaraList.map(s => ({ ...s })));
    } else {
      setDrafts([
        {
          id: `sat_${Date.now()}_1`,
          village: target.village || 'इळदा',
          khataNo: '',
          gutNo: '',
          totalAreaHa: 0,
          paddyAreaHa: 0
        }
      ]);
    }
  }, [target]);

  const totals = useMemo(() => computeSatbaraTotals(drafts), [drafts]);

  if (!target) return null;

  const handleAddRow = () => {
    setDrafts(prev => [
      ...prev,
      {
        id: `sat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        village: target.village || 'इळदा',
        khataNo: '',
        gutNo: '',
        totalAreaHa: 0,
        paddyAreaHa: 0
      }
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: PaddySatbaraEntry[] = drafts
      .filter(s => (s.gutNo || '').trim() !== '' || (Number(s.paddyAreaHa) || 0) > 0 || (Number(s.totalAreaHa) || 0) > 0)
      .map((s, idx) => {
        const tot = Math.max(0, Number(s.totalAreaHa) || 0);
        const paddy = Math.max(0, Number(s.paddyAreaHa) || 0) || tot;
        return {
          id: s.id || `sat_${Date.now()}_${idx}`,
          village: (s.village || '').trim() || target.village || 'इळदा',
          khataNo: (s.khataNo || '').trim() || undefined,
          gutNo: (s.gutNo || '').trim() || `७/१२-${idx + 1}`,
          totalAreaHa: tot > 0 ? Number(tot.toFixed(2)) : Number(paddy.toFixed(2)),
          paddyAreaHa: Number(paddy.toFixed(2))
        };
      });

    onSave({
      id: target.profileId,
      season: target.season,
      paddyFarmerId: target.paddyFarmerId,
      memberId: target.memberId,
      memberNo: target.memberNo,
      name: target.name,
      nameEn: target.nameEn,
      village: target.village,
      gender: target.gender,
      dob: target.dob,
      mobile: target.mobile,
      bankAccountNo: target.bankAccountNo,
      ifscCode: target.ifscCode,
      govtFarmerId: target.govtFarmerId,
      isTribal: target.isTribal,
      farmerCategory: target.farmerCategory,
      satbaraList: cleaned,
      timestamp: Date.now()
    });
    onClose();
  };

  const modalNode = (
    <div className="fixed inset-0 z-[120] !mt-0 bg-black/60 backdrop-blur-sm flex justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
        <div className="px-4 py-3 sm:p-4 bg-teal-600 text-white flex justify-between items-center gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="font-bold text-base sm:text-lg flex items-center gap-2 leading-snug">
              <MapPin size={18} className="shrink-0" /> शेतकरी अनेक ७/१२ गट व हेक्टर.आर आराजी
            </h3>
            <p className="text-xs text-teal-100 truncate">
              {target.name} ({target.paddyFarmerId}) • हंगाम {target.season}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/15 shrink-0" aria-label="बंद करा">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 pb-16 space-y-4 text-sm">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800">
              <div className="text-teal-700 dark:text-teal-400 font-bold">एकूण ७/१२ गट</div>
              <div className="text-base font-black text-teal-900 dark:text-teal-200 mt-0.5">
                {drafts.filter(s => (s.gutNo || '').trim() !== '' || (Number(s.paddyAreaHa) || 0) > 0 || (Number(s.totalAreaHa) || 0) > 0).length}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800">
              <div className="text-blue-700 dark:text-blue-400 font-bold">एकूण ७/१२ जमीन</div>
              <div className="text-sm font-black text-blue-900 dark:text-blue-200 mt-0.5">
                {formatHaRDisplay(totals.totalLandAreaHa)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
              <div className="text-emerald-700 dark:text-emerald-400 font-bold">एकूण धान आराजी (बेरीज)</div>
              <div className="text-sm font-black text-emerald-900 dark:text-emerald-200 mt-0.5">
                {formatHaRDisplay(totals.totalPaddyAreaHa)}
              </div>
              <div className="text-[10px] text-emerald-700 dark:text-emerald-400">~ {totals.registeredAcres} एकर</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
              <div className="text-amber-700 dark:text-amber-400 font-bold">खरेदी मर्यादा ({limitPerHa} Qtl/Ha)</div>
              {limitPerHa > 0 ? (
                <>
                  <div className="text-sm font-black text-amber-900 dark:text-amber-200 mt-0.5">
                    {(totals.totalPaddyAreaHa * limitPerHa).toFixed(2)} Qtl
                  </div>
                  <div className="text-[10px] text-amber-700 dark:text-amber-400">
                    विक्री: {target.soldQtl.toFixed(2)} Qtl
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
                onClick={handleAddRow}
                className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm"
              >
                <Plus size={14} /> आणखी ७/१२ जोडा
              </button>
            </div>

            <div className="space-y-2">
              {drafts.map((entry, idx) => (
                <div key={entry.id} className="grid grid-cols-12 gap-2 items-end p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700">
                  <div className="col-span-6 sm:col-span-3">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">गाव / शिवार</label>
                    <VillagePickerInput
                      value={entry.village || ''}
                      onChange={val => setDrafts(prev => prev.map((it, i) => i === idx ? { ...it, village: val } : it))}
                      villages={villageSuggestions}
                      placeholder="गाव निवडा / टाईप करा"
                      inputClassName="w-full p-1.5 pr-7 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">खाते क्र.</label>
                    <input
                      type="text"
                      value={entry.khataNo || ''}
                      onChange={e => setDrafts(prev => prev.map((it, i) => i === idx ? { ...it, khataNo: e.target.value } : it))}
                      placeholder="४५"
                      className="w-full p-1.5 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="block text-[10px] font-bold text-teal-700 dark:text-teal-300 mb-0.5">गट / सर्व्हे क्र. *</label>
                    <input
                      type="text"
                      value={entry.gutNo}
                      onChange={e => setDrafts(prev => prev.map((it, i) => i === idx ? { ...it, gutNo: e.target.value } : it))}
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
                        setDrafts(prev => prev.map((it, i) => i === idx ? { ...it, totalAreaHa: val, paddyAreaHa: it.paddyAreaHa || val } : it));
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
                        setDrafts(prev => prev.map((it, i) => i === idx ? { ...it, paddyAreaHa: val } : it));
                      }}
                      placeholder="1.00"
                      className="w-full p-1.5 text-xs border border-emerald-400 dark:border-emerald-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white font-mono font-bold"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setDrafts(prev => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg"
                      title="हा ७/१२ काढा"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
              {drafts.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-400 border border-dashed rounded-xl">
                  सध्या ७/१२ नोंद नाही. वरील &quot;+ आणखी ७/१२ जोडा&quot; वर क्लिक करा.
                </div>
              )}
            </div>
          </div>

          </div>

          <div className="shrink-0 px-4 sm:px-5 py-3 bg-white dark:bg-slate-800 border-t dark:border-slate-700 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm">रद्द</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm flex items-center gap-1.5">
              <Save size={15} /> ७/१२ आराजी जतन करा
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};

export default PaddySatbaraModal;
