import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Users,
  Trash2,
  Edit3,
  CheckCircle2,
  XCircle,
  Search,
  Lock,
  UserCheck,
  PenLine,
  Copy,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { AuthorizedUser, LimitedEntryModule, UserRole } from '../types';
import {
  DEFAULT_LIMITED_ENTRY_MODULES,
  isPrimaryAdminEmail,
  LIMITED_ENTRY_MODULE_META,
  normalizeEmail,
  PRIMARY_ADMIN_EMAIL,
  sanitizeLimitedModules,
} from '../utils/accessControl';

const UserAccessManager: React.FC = () => {
  const { settings, updateSettings, allMembersForAdmin, currentAccess } = useApp();
  const { showToast, showConfirm } = useDialog();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<UserRole>('member_view');
  const [memberSearch, setMemberSearch] = useState('');
  const [linkedMemberId, setLinkedMemberId] = useState('');
  const [allowedModules, setAllowedModules] = useState<LimitedEntryModule[]>([...DEFAULT_LIMITED_ENTRY_MODULES]);
  const [notesInput, setNotesInput] = useState('');
  const [showRulesHelp, setShowRulesHelp] = useState(false);

  const authorizedUsers = settings.authorizedUsers || [];

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const list = allMembersForAdmin || [];
    if (!q) return list.slice(0, 80);
    return list
      .filter(
        m =>
          (m.name || '').toLowerCase().includes(q) ||
          (m.memberNo || '').toLowerCase().includes(q) ||
          (m.village || '').toLowerCase().includes(q) ||
          (m.paddyFarmerId || '').toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [allMembersForAdmin, memberSearch]);

  const selectedMemberObj = useMemo(
    () => (allMembersForAdmin || []).find(m => m.id === linkedMemberId),
    [allMembersForAdmin, linkedMemberId]
  );

  if (!currentAccess?.isAdmin) return null;

  const resetForm = () => {
    setEditingId(null);
    setEmailInput('');
    setNameInput('');
    setRoleInput('member_view');
    setMemberSearch('');
    setLinkedMemberId('');
    setAllowedModules([...DEFAULT_LIMITED_ENTRY_MODULES]);
    setNotesInput('');
  };

  const handleToggleModule = (modId: LimitedEntryModule) => {
    setAllowedModules(prev => {
      if (prev.includes(modId)) {
        const next = prev.filter(m => m !== modId);
        return next.length > 0 ? next : prev;
      }
      return [...prev, modId];
    });
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeEmail(emailInput);
    if (!normalized || !normalized.includes('@') || !normalized.includes('.')) {
      showToast('कृपया वैध Google ईमेल पत्ता टाका.', 'warning', 'अवैध ईमेल');
      return;
    }
    if (isPrimaryAdminEmail(normalized)) {
      showToast(`${PRIMARY_ADMIN_EMAIL} हा मूळ Admin आहे व आधीपासून पूर्ण अधिकारांसह जतन आहे.`, 'info');
      return;
    }
    if (roleInput === 'member_view' && !linkedMemberId) {
      showToast('Self Member View साठी कृपया संबंधित सभासद निवडा.', 'warning', 'सभासद निवडा');
      return;
    }

    const existingDup = authorizedUsers.find(
      u => normalizeEmail(u.email) === normalized && u.id !== editingId
    );
    if (existingDup) {
      showToast('हा Google ईमेल आधीपासून यादीत नोंदलेला आहे.', 'warning', 'दुहेरी ईमेल');
      return;
    }

    const linkedMem = (allMembersForAdmin || []).find(m => m.id === linkedMemberId);

    const record: AuthorizedUser = {
      id: editingId || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      email: normalized,
      displayName: nameInput.trim() || linkedMem?.name || normalized.split('@')[0],
      role: roleInput,
      linkedMemberId: roleInput === 'member_view' ? linkedMem?.id || linkedMemberId : undefined,
      linkedMemberNo: roleInput === 'member_view' ? linkedMem?.memberNo : undefined,
      linkedPaddyFarmerId: roleInput === 'member_view' ? linkedMem?.paddyFarmerId || linkedMem?.farmerId : undefined,
      allowedModules: roleInput === 'limited_entry' ? sanitizeLimitedModules(allowedModules) : undefined,
      isActive: true,
      addedAt: editingId
        ? authorizedUsers.find(u => u.id === editingId)?.addedAt || Date.now()
        : Date.now(),
      notes: notesInput.trim() || undefined,
    };

    const nextList = editingId
      ? authorizedUsers.map(u => (u.id === editingId ? record : u))
      : [record, ...authorizedUsers];

    updateSettings({ authorizedUsers: nextList });
    showToast(
      editingId ? `${normalized} चे अधिकार अपडेट केले!` : `${normalized} ला प्रवेश दिला!`,
      'success',
      'वापरकर्ता जतन'
    );
    resetForm();
  };

  const handleEditUser = (u: AuthorizedUser) => {
    setEditingId(u.id);
    setEmailInput(u.email);
    setNameInput(u.displayName || '');
    setRoleInput(u.role);
    setLinkedMemberId(u.linkedMemberId || '');
    setAllowedModules(sanitizeLimitedModules(u.allowedModules));
    setNotesInput(u.notes || '');
  };

  const handleToggleActive = (u: AuthorizedUser) => {
    const nextList = authorizedUsers.map(item =>
      item.id === u.id ? { ...item, isActive: !item.isActive } : item
    );
    updateSettings({ authorizedUsers: nextList });
    showToast(
      !u.isActive ? `${u.email} सक्रिय केले.` : `${u.email} तात्पुरते बंद केले.`,
      'info'
    );
  };

  const handleDeleteUser = async (u: AuthorizedUser) => {
    const ok = await showConfirm({
      title: 'Remove User Access?',
      titleMr: 'या ईमेलचा प्रवेश काढून टाकायचा?',
      message: `${u.email} will no longer be able to sign in with Google.`,
      messageMr: `${u.email} हा Google ईमेल यापुढे App मध्ये लॉगिन करू शकणार नाही.`,
      confirmText: 'Remove',
      confirmTextMr: 'प्रवेश काढा',
      confirmColor: 'red',
    });
    if (!ok) return;
    updateSettings({ authorizedUsers: authorizedUsers.filter(item => item.id !== u.id) });
    if (editingId === u.id) resetForm();
    showToast(`${u.email} यादीतून काढले.`, 'success');
  };

  const sampleRules = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /societies/{docId} {
      allow read: if request.auth != null && request.auth.token.email_verified == true;
      allow write: if request.auth != null && request.auth.token.email_verified == true
        && (request.auth.token.email == '${PRIMARY_ADMIN_EMAIL}' || docId != 'ilada_main');
    }
  }
}`;

  return (
    <div className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-blue-200 dark:border-blue-800/60 mb-3 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-lg flex items-center gap-2 text-slate-800 dark:text-white">
            <ShieldCheck size={22} className="text-blue-600" />
            Google Sign-In व वापरकर्ता प्रवेश नियंत्रण
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            फक्त येथे नोंदलेल्या अधिकृत Google ईमेल्सनाच App मध्ये प्रवेश मिळेल (Localhost पूर्ण उघडे राहील).
          </p>
        </div>
        <span className="self-start sm:self-center px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-bold border border-blue-200 dark:border-blue-800">
          {authorizedUsers.length + 1} अधिकृत ईमेल्स
        </span>
      </div>

      {/* Primary Protected Admin */}
      <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-600 text-white shrink-0">
            <Lock size={18} />
          </div>
          <div>
            <div className="font-bold text-sm text-emerald-900 dark:text-emerald-200 font-mono">
              {PRIMARY_ADMIN_EMAIL}
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
              मुख्य Admin (प्रभारी सचिव) • सर्व अधिकार • काढता येत नाही
            </div>
          </div>
        </div>
        <span className="self-start sm:self-center px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold">
          Primary Admin
        </span>
      </div>

      {/* Add / Edit Authorized User Form */}
      <form
        onSubmit={handleSaveUser}
        className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h4 className="font-bold text-sm text-slate-800 dark:text-white flex items-center gap-2">
            <UserPlus size={16} className="text-blue-600" />
            {editingId ? 'वापरकर्ता प्रवेश संपादित करा' : 'नवीन साधा User / Google ईमेल जोडा'}
          </h4>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white underline"
            >
              रद्द करा
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
              Google ईमेल पत्ता *
            </label>
            <input
              type="email"
              value={emailInput}
              onChange={e => setEmailInput(e.target.value)}
              placeholder="example@gmail.com"
              className="w-full p-2.5 text-sm border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono numerals-en"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
              नाव / पद (ऐच्छिक)
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={e => setNameInput(e.target.value)}
              placeholder="उदा. श्री. कुंभरे (ऑपरेटर)"
              className="w-full p-2.5 text-sm border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Role Selector */}
        <div>
          <label className="block text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
            वापरकर्ता प्रकार (Access Role) *
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setRoleInput('member_view')}
              className={`p-3 rounded-xl border text-left transition ${
                roleInput === 'member_view'
                  ? 'bg-blue-600 text-white border-blue-600 shadow'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
              }`}
            >
              <div className="font-bold text-xs flex items-center gap-1.5">
                <UserCheck size={14} /> Self Member View
              </div>
              <div className={`text-[10px] mt-1 ${roleInput === 'member_view' ? 'text-blue-100' : 'text-slate-500'}`}>
                फक्त स्वतःचे बचत, कर्ज व धान टोकन पाहणे
              </div>
            </button>

            <button
              type="button"
              onClick={() => setRoleInput('limited_entry')}
              className={`p-3 rounded-xl border text-left transition ${
                roleInput === 'limited_entry'
                  ? 'bg-amber-600 text-white border-amber-600 shadow'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
              }`}
            >
              <div className="font-bold text-xs flex items-center gap-1.5">
                <PenLine size={14} /> Limited Entry
              </div>
              <div className={`text-[10px] mt-1 ${roleInput === 'limited_entry' ? 'text-amber-100' : 'text-slate-500'}`}>
                दैनंदिन नोंद जोडणे (Delete/Edit/Salary/Settings बंद)
              </div>
            </button>

            <button
              type="button"
              onClick={() => setRoleInput('admin')}
              className={`p-3 rounded-xl border text-left transition ${
                roleInput === 'admin'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
              }`}
            >
              <div className="font-bold text-xs flex items-center gap-1.5">
                <ShieldCheck size={14} /> Admin (Full)
              </div>
              <div className={`text-[10px] mt-1 ${roleInput === 'admin' ? 'text-emerald-100' : 'text-slate-500'}`}>
                सर्व अधिकार व सेटिंग्ज
              </div>
            </button>
          </div>
        </div>

        {/* Option A: Self Member View -> Member Link Picker */}
        {roleInput === 'member_view' && (
          <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 space-y-2">
            <label className="block text-xs font-bold text-blue-900 dark:text-blue-200">
              संबंधित सभासद निवडा (Member Link) *
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={e => setMemberSearch(e.target.value)}
                placeholder="सभासद नाव, क्रमांक किंवा गावाने शोधा..."
                className="w-full pl-8 pr-3 py-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <select
              value={linkedMemberId}
              onChange={e => setLinkedMemberId(e.target.value)}
              className="w-full p-2.5 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              required
            >
              <option value="">-- सभासद निवडा ({filteredMembers.length}) --</option>
              {filteredMembers.map(m => (
                <option key={m.id} value={m.id}>
                  क्र. {m.memberNo} • {m.name} ({m.village})
                </option>
              ))}
            </select>
            {selectedMemberObj && (
              <div className="text-[11px] text-blue-700 dark:text-blue-300">
                लिंक केलेले खाते: <b>{selectedMemberObj.name}</b> (क्र. {selectedMemberObj.memberNo}
                {selectedMemberObj.paddyFarmerId ? ` • धान ID: ${selectedMemberObj.paddyFarmerId}` : ''})
              </div>
            )}
          </div>
        )}

        {/* Option B: Limited Entry -> Allowed Modules */}
        {roleInput === 'limited_entry' && (
          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 space-y-2">
            <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
              Limited Entry साठी उघडे विभाग निवडा:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {LIMITED_ENTRY_MODULE_META.map(mod => {
                const checked = allowedModules.includes(mod.id);
                return (
                  <label
                    key={mod.id}
                    className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer text-xs transition ${
                      checked
                        ? 'bg-white dark:bg-slate-800 border-amber-400 text-slate-800 dark:text-white'
                        : 'bg-white/50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleModule(mod.id)}
                      className="mt-0.5 accent-amber-600"
                    />
                    <div>
                      <div className="font-semibold">{mod.label}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">{mod.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              टीप: Limited Entry ला Delete, जुनी नोंद Edit, कर्मचारी पगार, बँक ऑडिट व Settings कधीही दिसणार नाहीत.
            </p>
          </div>
        )}

        <button
          type="submit"
          className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow transition"
        >
          <UserPlus size={15} />
          {editingId ? 'बदल जतन करा' : 'अधिकृत यादीत जोडा'}
        </button>
      </form>

      {/* Registered Users List */}
      <div className="space-y-2">
        <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <Users size={14} /> अतिरिक्त मान्य Google वापरकर्ते ({authorizedUsers.length})
        </h4>
        {authorizedUsers.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-center text-xs text-slate-500">
            अद्याप कोणताही अतिरिक्त User जोडलेला नाही. वरील फॉर्ममधून <b>Self Member View</b> किंवा <b>Limited Entry</b> ईमेल जोडा.
          </div>
        ) : (
          <div className="space-y-2">
            {authorizedUsers.map(u => {
              const linkedMem = u.linkedMemberId
                ? (allMembersForAdmin || []).find(m => m.id === u.linkedMemberId)
                : null;
              return (
                <div
                  key={u.id}
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    u.isActive
                      ? 'bg-white dark:bg-slate-900/40 border-slate-200 dark:border-slate-700'
                      : 'bg-slate-100 dark:bg-slate-900/20 border-slate-200 dark:border-slate-800 opacity-65'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-800 dark:text-white truncate">
                        {u.displayName || u.email}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.role === 'admin'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : u.role === 'limited_entry'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                              : 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                        }`}
                      >
                        {u.role === 'admin'
                          ? 'Admin'
                          : u.role === 'limited_entry'
                            ? 'Limited Entry'
                            : 'Self Member View'}
                      </span>
                      {!u.isActive && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">
                          निष्क्रिय
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                      {u.email}
                    </div>
                    {u.role === 'member_view' && (
                      <div className="text-[11px] text-blue-600 dark:text-blue-400">
                        सभासद: {linkedMem ? `${linkedMem.name} (क्र. ${linkedMem.memberNo})` : `क्र. ${u.linkedMemberNo || u.linkedMemberId || '-'}`}
                      </div>
                    )}
                    {u.role === 'limited_entry' && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-400">
                        परवानगी विभाग: {sanitizeLimitedModules(u.allowedModules).length} विभाग उघडे
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(u)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition ${
                        u.isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                      }`}
                      title={u.isActive ? 'तात्पुरते बंद करा' : 'पुन्हा सुरू करा'}
                    >
                      {u.isActive ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                      {u.isActive ? 'Active' : 'Inactive'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditUser(u)}
                      className="p-2 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition"
                      title="संपादित करा"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteUser(u)}
                      className="p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition"
                      title="प्रवेश काढा"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Collapsible Firebase Console Tip */}
      <div className="border-t dark:border-slate-700 pt-2">
        <button
          type="button"
          onClick={() => setShowRulesHelp(prev => !prev)}
          className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 hover:underline"
        >
          {showRulesHelp ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          Firebase Console मध्ये Google Sign-In व सुरक्षा नियम (Rules) सेटअप माहिती
        </button>
        {showRulesHelp && (
          <div className="mt-2 p-3 rounded-xl bg-slate-900 text-slate-200 text-xs space-y-2">
            <p className="text-slate-300">
              १) <b>Firebase Console → Authentication → Sign-in method</b> मध्ये जाऊन <b>Google</b> सुरू (Enable) करा आणि Authorized Domains मध्ये तुमचा Vercel डोमेन (<code className="text-blue-300">society-ilada1425.vercel.app</code>) असल्याची खात्री करा.
            </p>
            <p className="text-slate-300">
              २) <b>Firestore Database → Rules</b> अधिक सुरक्षित करण्यासाठी खालील नियम वापरू शकता:
            </p>
            <div className="relative bg-black/60 p-3 rounded-lg font-mono text-[11px] text-emerald-300 overflow-x-auto">
              <pre>{sampleRules}</pre>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(sampleRules);
                  showToast('Firestore Rules कॉपी केले!', 'success');
                }}
                className="absolute top-2 right-2 p-1.5 bg-slate-800 rounded hover:bg-slate-700 text-slate-300"
                title="Copy Rules"
              >
                <Copy size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default UserAccessManager;
