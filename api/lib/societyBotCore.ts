import { getApp, getApps, initializeApp } from 'firebase/app';
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import type {
  AppSettings,
  DispatchRecord,
  Member,
  NclRecord,
  PaddyCommissionConfig,
  PaddyFarmerProfile,
  PaddyPurchaseRecord,
  PaddySeason,
  PaddySocietyBill,
  PaddyTokenRecord,
  SocietyBank,
  StaffSalary,
  Transaction,
} from '../../types.js';

export interface BotSession {
  chatId: number;
  memberId?: string;
  memberNo?: string;
  paddyFarmerId?: string;
  name?: string;
  isAdmin?: boolean;
  awaitingMemberNo?: boolean;
  awaitingAdminPin?: boolean;
  viewingMemberId?: string | null;
}

export interface SocietyBotSnapshot {
  settings: Partial<AppSettings>;
  members: Member[];
  transactions: Transaction[];
  paddyPurchases: PaddyPurchaseRecord[];
  paddySeasons: PaddySeason[];
  dispatches: DispatchRecord[];
  staffSalaries: StaffSalary[];
  nclRecords: NclRecord[];
  societyBanks: SocietyBank[];
  paddyCommissionConfigs: PaddyCommissionConfig[];
  paddySocietyBills: PaddySocietyBill[];
  paddyFarmerProfiles: PaddyFarmerProfile[];
  paddyTokens: PaddyTokenRecord[];
  loadedAt: number;
}

export interface BotReplyPayload {
  text: string;
  parseMode?: 'HTML';
  replyMarkup?: any;
}

export const BOT_COMMANDS = [
  { command: 'start', description: 'सुरू करा / सभासद नोंदणी' },
  { command: 'myinfo', description: 'माझी माहिती' },
  { command: 'balance', description: 'माझी बचत / शेअर्स शिल्लक' },
  { command: 'loan', description: 'माझे कर्ज व व्याज' },
  { command: 'mytokens', description: 'माझे धान टोकन व पेमेंट' },
  { command: 'myncl', description: 'माझी ७/१२ व NCL मर्यादा' },
  { command: 'paddy', description: 'धान खरेदी व स्टॉक (Admin)' },
  { command: 'pending', description: 'बाकी टोकन पेमेंट (Admin)' },
  { command: 'dispatch', description: 'आजचे डिस्पॅच (Admin)' },
  { command: 'expenses', description: 'खर्च व कर्मचारी पगार (Admin)' },
  { command: 'npa', description: 'बँक व कर्ज स्थिती (Admin)' },
  { command: 'members', description: 'एकूण सभासद संख्या (Admin)' },
  { command: 'admin', description: 'Admin मोड सुरू करा (/admin PIN)' },
  { command: 'lock', description: 'Admin मोड बंद करा' },
  { command: 'refresh', description: 'ताजा डेटा आणा' },
  { command: 'help', description: 'सर्व पर्याय / मदत' },
];

export const getBotFirestore = () => {
  const firebaseConfig = {
    apiKey: 'AIzaSyAp3IzvsP7WM_ek4-wKvUTq7P7LHdaCR6k',
    authDomain: 'society-ilada.firebaseapp.com',
    projectId: 'society-ilada',
    storageBucket: 'society-ilada.firebasestorage.app',
    messagingSenderId: '681551898740',
    appId: '1:681551898740:web:4210df21e473809d80c921',
  };
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return getFirestore(app);
};

const CACHE_TTL_MS = 60_000;
let cachedSnapshot: SocietyBotSnapshot | null = null;

export const sanitizeSeasonCode = (code?: string): string =>
  (code || 'DEFAULT').trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'DEFAULT';

export const escapeHtml = (val: unknown): string =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export const formatRupees = (amount: number): string =>
  `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;

export const formatDateDdMmYyyy = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const parts = dateStr.split('T')[0].split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
};

export const buildBotKeyboard = (isAdmin: boolean) => {
  const memberRows = [
    [{ text: '👤 माझी माहिती' }, { text: '💰 माझी शिल्लक' }],
    [{ text: '🏦 माझे कर्ज' }, { text: '🌾 माझे धान व टोकन' }],
    [{ text: '📄 ७/१२ व NCL' }, { text: '❓ मदत' }],
  ];
  if (!isAdmin) {
    return { keyboard: memberRows, resize_keyboard: true };
  }
  return {
    keyboard: [
      ...memberRows,
      [{ text: '📊 धान व स्टॉक' }, { text: '⏳ बाकी टोकन' }],
      [{ text: '🚚 आजचे डिस्पॅच' }, { text: '💸 खर्च व पगार' }],
      [{ text: '🏦 बँक व कर्ज' }, { text: '👥 सभासद संख्या' }],
    ],
    resize_keyboard: true,
  };
};

export const clearSnapshotCache = (): void => {
  cachedSnapshot = null;
};

export async function loadSocietyBotSnapshot(
  firestore: any,
  forceRefresh: boolean = false
): Promise<SocietyBotSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedSnapshot && now - cachedSnapshot.loadedAt < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  const memberChunkRefs = [0, 1, 2, 3, 4].map((idx) =>
    getDoc(doc(firestore, 'societies', `ilada_main_members_${idx}`))
  );

  const [coreSnap, legacyMembersSnap, txnSnap, paddySnap, ...chunkSnaps] = await Promise.all([
    getDoc(doc(firestore, 'societies', 'ilada_main')),
    getDoc(doc(firestore, 'societies', 'ilada_main_members')),
    getDoc(doc(firestore, 'societies', 'ilada_main_txn')),
    getDoc(doc(firestore, 'societies', 'ilada_main_paddy')),
    ...memberChunkRefs,
  ]);

  const coreData = coreSnap.exists() ? coreSnap.data() : {};
  const settings: Partial<AppSettings> = coreData.settings || {};
  const societyBanks: SocietyBank[] = Array.isArray(coreData.societyBanks)
    ? coreData.societyBanks
    : [];

  let members: Member[] = [];
  chunkSnaps.forEach((snap) => {
    if (snap.exists()) {
      const d = snap.data();
      if (Array.isArray(d.members)) {
        members = members.concat(d.members);
      }
    }
  });
  if (members.length === 0) {
    const legacyList = legacyMembersSnap.exists() ? legacyMembersSnap.data().members : null;
    if (Array.isArray(legacyList) && legacyList.length > 0) {
      members = legacyList;
    } else if (Array.isArray(coreData.members)) {
      members = coreData.members;
    }
  }

  const transactions: Transaction[] = txnSnap.exists()
    ? txnSnap.data().transactions || []
    : [];

  const paddyData = paddySnap.exists() ? paddySnap.data() : {};
  const paddyPurchases: PaddyPurchaseRecord[] = paddyData.paddyPurchases || [];
  const paddySeasons: PaddySeason[] = paddyData.paddySeasons || [];
  const dispatches: DispatchRecord[] = paddyData.dispatches || coreData.dispatches || [];
  const staffSalaries: StaffSalary[] = paddyData.staffSalaries || [];
  const nclRecords: NclRecord[] = paddyData.nclRecords || [];
  const paddyCommissionConfigs: PaddyCommissionConfig[] =
    paddyData.paddyCommissionConfigs || [];
  const paddySocietyBills: PaddySocietyBill[] = paddyData.paddySocietyBills || [];

  const seasonCodes = new Set<string>();
  paddySeasons.forEach((s) => {
    if (s.code) seasonCodes.add(sanitizeSeasonCode(s.code));
  });
  if (settings.paddySettings?.currentSeason) {
    seasonCodes.add(sanitizeSeasonCode(settings.paddySettings.currentSeason));
  }

  let paddyFarmerProfiles: PaddyFarmerProfile[] = [];
  let paddyTokens: PaddyTokenRecord[] = [];

  if (seasonCodes.size > 0) {
    const seasonSnaps = await Promise.all(
      Array.from(seasonCodes).map((code) =>
        getDoc(doc(firestore, 'societies', `ilada_paddy_season_${code}`))
      )
    );
    seasonSnaps.forEach((snap) => {
      if (snap.exists()) {
        const sd = snap.data();
        if (Array.isArray(sd.farmerProfiles)) {
          paddyFarmerProfiles = paddyFarmerProfiles.concat(sd.farmerProfiles);
        }
        if (Array.isArray(sd.tokens)) {
          paddyTokens = paddyTokens.concat(sd.tokens);
        }
      }
    });
  }

  cachedSnapshot = {
    settings,
    members,
    transactions,
    paddyPurchases,
    paddySeasons,
    dispatches,
    staffSalaries,
    nclRecords,
    societyBanks,
    paddyCommissionConfigs,
    paddySocietyBills,
    paddyFarmerProfiles,
    paddyTokens,
    loadedAt: now,
  };

  return cachedSnapshot;
}

export async function getBotSession(
  firestore: any,
  chatId: number
): Promise<BotSession | null> {
  try {
    const snap = await getDoc(doc(firestore, 'sessions', chatId.toString()));
    return snap.exists() ? (snap.data() as BotSession) : null;
  } catch (err) {
    console.warn('getBotSession failed:', err);
    return null;
  }
}

export async function saveBotSession(
  firestore: any,
  session: BotSession
): Promise<void> {
  try {
    await setDoc(
      doc(firestore, 'sessions', session.chatId.toString()),
      JSON.parse(JSON.stringify(session))
    );
  } catch (err) {
    console.warn('saveBotSession failed:', err);
  }
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

const parseLocalDate = (dateStr: string): Date => {
  const [y, m, d] = dateStr.split('T')[0].split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const diffDaysUtc = (d1: Date, d2: Date): number => {
  const utc1 = Date.UTC(d1.getFullYear(), d1.getMonth(), d1.getDate());
  const utc2 = Date.UTC(d2.getFullYear(), d2.getMonth(), d2.getDate());
  return Math.floor((utc2 - utc1) / MS_PER_DAY);
};

const calculateBotLoanInterest = (
  principal: number,
  lastDateStr: string,
  currentDateStr: string,
  originalLoanDateStr: string | undefined,
  firstYearRate: number,
  subsequentYearRate: number,
  bookedInterest: number
): number => {
  if (principal <= 0) return 0;
  const lastDate = parseLocalDate(lastDateStr);
  const currentDate = parseLocalDate(currentDateStr);
  if (diffDaysUtc(lastDate, currentDate) <= 0) return 0;

  const originalLoanDate = originalLoanDateStr ? parseLocalDate(originalLoanDateStr) : lastDate;
  const loanYear = originalLoanDate.getFullYear();
  const loanMonth = originalLoanDate.getMonth();
  const firstFYEnd = loanMonth < 3 ? parseLocalDate(`${loanYear}-03-31`) : parseLocalDate(`${loanYear + 1}-03-31`);

  let interest = 0;
  if (currentDate.getTime() <= firstFYEnd.getTime()) {
    if (lastDate.getTime() <= firstFYEnd.getTime()) return 0; // First FY interest hidden while in first FY
    const days = diffDaysUtc(lastDate, currentDate);
    interest = Math.round((principal * days * firstYearRate) / 36500);
  } else {
    const daysP1 = diffDaysUtc(lastDate, firstFYEnd);
    if (daysP1 > 0) {
      interest += Math.round((principal * daysP1 * firstYearRate) / 36500);
    }
    const nextFYStart = new Date(firstFYEnd);
    nextFYStart.setDate(firstFYEnd.getDate() + 1);
    const period2Start =
      lastDate.getTime() > firstFYEnd.getTime()
        ? new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate() + 1)
        : nextFYStart;
    const daysP2 = diffDaysUtc(period2Start, currentDate) + 1;
    if (daysP2 > 0) {
      interest += Math.round((principal * daysP2 * subsequentYearRate) / 36500);
    }
  }

  const maxAllowed = Math.max(0, principal - bookedInterest);
  return Math.min(interest, maxAllowed);
};

const getMemberLoanEstimate = (member: Member, settings: Partial<AppSettings>) => {
  const bookedPrincipal = Number(member.loanPrincipal || 0);
  const bookedInterest = Number(member.loanInterestDue || 0);
  if (bookedPrincipal <= 0) {
    return { principal: 0, interest: bookedInterest, total: bookedInterest };
  }
  const todayIso = new Date().toISOString().split('T')[0];
  const lastDate = member.lastLoanCalculationDate || member.originalLoanDate || todayIso;
  try {
    const accrued = calculateBotLoanInterest(
      bookedPrincipal,
      lastDate,
      todayIso,
      member.originalLoanDate || lastDate,
      settings.firstYearInterestRate ?? 6,
      settings.subsequentYearInterestRate ?? 12,
      bookedInterest
    );
    const totalInt = bookedInterest + accrued;
    return {
      principal: bookedPrincipal,
      interest: totalInt,
      total: bookedPrincipal + totalInt,
    };
  } catch {
    return {
      principal: bookedPrincipal,
      interest: bookedInterest,
      total: bookedPrincipal + bookedInterest,
    };
  }
};

const findSessionEntity = (session: BotSession | null, snap: SocietyBotSnapshot) => {
  if (!session) return { member: null, farmerProfiles: [], tokens: [] };

  const targetId = (session.viewingMemberId || session.memberId || '').toString().trim();
  const targetNo = (session.memberNo || '').toString().trim().toLowerCase();
  const targetPaddyId = (session.paddyFarmerId || '').toString().trim().toLowerCase();

  const member =
    snap.members.find((m) => targetId && (m.id === targetId || m.memberNo === targetId)) ||
    snap.members.find((m) => targetNo && (m.memberNo || '').trim().toLowerCase() === targetNo) ||
    snap.members.find(
      (m) => targetPaddyId && (m.paddyFarmerId || '').trim().toLowerCase() === targetPaddyId
    ) ||
    null;

  const pidSet = new Set(
    [
      targetPaddyId,
      (member?.paddyFarmerId || '').trim().toLowerCase(),
      (member?.farmerId || '').trim().toLowerCase(),
    ].filter(Boolean)
  );

  const mId = member?.id || targetId;
  const mNo = (member?.memberNo || targetNo).trim().toLowerCase();

  const matchesRec = (r: { memberId?: string; memberNo?: string; paddyFarmerId?: string }) => {
    if (mId && r.memberId === mId) return true;
    if (mNo && (r.memberNo || '').trim().toLowerCase() === mNo) return true;
    const rPid = (r.paddyFarmerId || '').trim().toLowerCase();
    return Boolean(rPid && pidSet.has(rPid));
  };

  const farmerProfiles = snap.paddyFarmerProfiles.filter(matchesRec);
  farmerProfiles.forEach((fp) => {
    const pid = (fp.paddyFarmerId || '').trim().toLowerCase();
    if (pid) pidSet.add(pid);
  });
  const tokens = snap.paddyTokens.filter(matchesRec);

  return { member, farmerProfiles, tokens };
};

const isExpenseTxn = (t: Transaction): boolean => {
  if (t.accountType === 'Expense') return true;
  if (t.expenseCategory && t.type === 'Debit') return true;
  if (
    t.accountType === 'BankTransfer' &&
    t.type === 'Debit' &&
    (t.details || '').toLowerCase().includes('expense')
  ) {
    return true;
  }
  return false;
};

export async function processSocietyBotMessage(params: {
  chatId: number;
  text: string;
  firstName?: string;
  session: BotSession | null;
  saveSessionFn: (s: BotSession) => Promise<void>;
  loadSnapshotFn: (forceRefresh?: boolean) => Promise<SocietyBotSnapshot>;
}): Promise<BotReplyPayload> {
  const { chatId, firstName, session, saveSessionFn, loadSnapshotFn } = params;
  const rawText = (params.text || '').trim();
  const lcText = rawText.toLowerCase();
  const isAdmin = Boolean(session?.isAdmin);

  // 1. /start
  if (lcText === '/start' || lcText.startsWith('/start ')) {
    const nextSession: BotSession = {
      chatId,
      awaitingMemberNo: true,
      awaitingAdminPin: false,
      isAdmin: false,
      viewingMemberId: null,
    };
    await saveSessionFn(nextSession);
    return {
      text:
        `🙏 <b>नमस्कार ${escapeHtml(firstName || 'वापरकर्ता')}!</b>\n\n` +
        `<b>Society Ilada Mitra Bot</b> मध्ये स्वागत आहे.\n\n` +
        `📋 सुरू करण्यासाठी कृपया तुमचा <b>सदस्य क्रमांक</b> किंवा <b>धान शेतकरी ID</b> पाठवा (उदा. <code>101</code>).`,
      parseMode: 'HTML',
      replyMarkup: { remove_keyboard: true },
    };
  }

  // 2. /refresh
  if (lcText === '/refresh') {
    const snap = await loadSnapshotFn(true);
    return {
      text:
        `🔄 <b>डेटा क्लाउडवरून ताजा केला!</b>\n` +
        `👥 सभासद: <b>${snap.members.length}</b> • 🌾 धान टोकन: <b>${snap.paddyTokens.length}</b>`,
      parseMode: 'HTML',
      replyMarkup: session?.memberId || isAdmin ? buildBotKeyboard(isAdmin) : undefined,
    };
  }

  // 3. /lock (exit admin mode)
  if (lcText === '/lock' || lcText === '/logout_admin') {
    if (session) {
      await saveSessionFn({
        ...session,
        isAdmin: false,
        awaitingAdminPin: false,
        viewingMemberId: null,
      });
    }
    return {
      text: '🔒 Admin मोड बंद केला आहे. आता फक्त स्वतःचे सभासद खाते उपलब्ध राहील.',
      parseMode: 'HTML',
      replyMarkup: session?.memberId ? buildBotKeyboard(false) : undefined,
    };
  }

  // 4. /admin authentication
  if (lcText === '/admin' || lcText.startsWith('/admin ')) {
    const pinArg = rawText.slice(6).trim();
    if (!pinArg) {
      await saveSessionFn({
        ...(session || { chatId }),
        chatId,
        awaitingAdminPin: true,
      });
      return {
        text: '🔐 Admin मोड सुरू करण्यासाठी कृपया ४ अंकी <b>Security PIN</b> पाठवा:',
        parseMode: 'HTML',
      };
    }

    const snap = await loadSnapshotFn();
    const validPin = (snap.settings?.securityPin || '1234').trim();
    if (pinArg === validPin) {
      const updated: BotSession = {
        ...(session || { chatId }),
        chatId,
        isAdmin: true,
        awaitingAdminPin: false,
      };
      await saveSessionFn(updated);
      return {
        text:
          `🔓 <b>Admin मोड सुरू झाला!</b>\n` +
          `आता तुम्ही सोसायटीची सर्व माहिती, धान स्टॉक, बाकी टोकन, खर्च/पगार आणि कोणत्याही सभासदाची माहिती पाहू शकता.`,
        parseMode: 'HTML',
        replyMarkup: buildBotKeyboard(true),
      };
    }
    return {
      text: '❌ चुकीचा Security PIN. पुन्हा प्रयत्न करा किंवा <code>/admin PIN</code> पाठवा.',
      parseMode: 'HTML',
    };
  }

  if (session?.awaitingAdminPin) {
    const snap = await loadSnapshotFn();
    const validPin = (snap.settings?.securityPin || '1234').trim();
    if (rawText === validPin) {
      const updated: BotSession = {
        ...session,
        isAdmin: true,
        awaitingAdminPin: false,
      };
      await saveSessionFn(updated);
      return {
        text: '🔓 <b>Admin मोड सुरू झाला!</b> खालील Admin मेनू वापरा किंवा सभासदाचे नाव विचारून माहिती पहा.',
        parseMode: 'HTML',
        replyMarkup: buildBotKeyboard(true),
      };
    }
    await saveSessionFn({ ...session, awaitingAdminPin: false });
    return {
      text: '❌ चुकीचा PIN. Admin अनलॉक रद्द केले.',
      parseMode: 'HTML',
    };
  }

  // 5. /help or मदत
  if (lcText === '/help' || rawText === '❓ मदत') {
    const adminExtra = isAdmin
      ? `\n\n🛡️ <b>Admin पर्याय (सक्रिय):</b>\n` +
        `• /paddy किंवा <b>📊 धान व स्टॉक</b>\n` +
        `• /pending किंवा <b>⏳ बाकी टोकन</b>\n` +
        `• /dispatch किंवा <b>🚚 आजचे डिस्पॅच</b>\n` +
        `• /expenses किंवा <b>💸 खर्च व पगार</b>\n` +
        `• /npa किंवा <b>🏦 बँक व कर्ज</b>\n` +
        `• /members किंवा <b>👥 सभासद संख्या</b>\n` +
        `• नावाने विचारा: उदा. <code>प्रदीप चे कर्ज</code> किंवा <code>कुंभरे बचत</code>\n` +
        `• /lock - Admin मोड बंद करा`
      : `\n\n🔐 Admin असल्यास: <code>/admin PIN</code>`;

    return {
      text:
        `📚 <b>उपलब्ध पर्याय:</b>\n\n` +
        `👤 <b>स्वतःचे खाते:</b>\n` +
        `• /myinfo - माझी माहिती\n` +
        `• /balance - बचत, शेअर व FD\n` +
        `• /loan - माझे कर्ज व व्याज\n` +
        `• /mytokens - माझी धान टोकन व पेमेंट स्थिती\n` +
        `• /myncl - ७/१२ क्षेत्र व NCL मर्यादा\n` +
        `• /refresh - ताजा डेटा आणा` +
        adminExtra,
      parseMode: 'HTML',
      replyMarkup: session?.memberId || isAdmin ? buildBotKeyboard(isAdmin) : undefined,
    };
  }

  // 6. /test
  if (lcText === '/test') {
    const snap = await loadSnapshotFn();
    return {
      text: `✅ Bot सुरू आहे! एकूण ${snap.members.length} सभासद आणि ${snap.paddyTokens.length} धान टोकन क्लाउडवरून लोड आहेत.`,
      parseMode: 'HTML',
    };
  }

  const snap = await loadSnapshotFn();

  // 7. Admin-only Society-Wide Commands
  if (
    lcText === '/paddy' ||
    rawText === '📊 धान व स्टॉक' ||
    lcText === '/pending' ||
    rawText === '⏳ बाकी टोकन' ||
    lcText === '/dispatch' ||
    rawText === '🚚 आजचे डिस्पॅच' ||
    lcText === '/expenses' ||
    lcText === '/salary' ||
    rawText === '💸 खर्च व पगार' ||
    lcText === '/npa' ||
    lcText === '/banks' ||
    rawText === '🏦 बँक व कर्ज' ||
    lcText === '/members' ||
    rawText === '👥 सभासद संख्या'
  ) {
    if (!isAdmin) {
      return {
        text: '🔒 ही माहिती फक्त <b>Admin</b> साठी राखीव आहे. Admin अनलॉक करण्यासाठी <code>/admin PIN</code> पाठवा.',
        parseMode: 'HTML',
      };
    }

    const activeSeason =
      snap.paddySeasons.find((s) => s.isActive) ||
      snap.paddySeasons.find((s) => s.code === snap.settings.paddySettings?.currentSeason) ||
      snap.paddySeasons[0];
    const seasonCode = activeSeason?.code || snap.settings.paddySettings?.currentSeason || '';

    if (lcText === '/paddy' || rawText === '📊 धान व स्टॉक') {
      const seasonPurchases = seasonCode
        ? snap.paddyPurchases.filter((p) => p.season === seasonCode)
        : snap.paddyPurchases;
      const seasonDispatches = seasonCode
        ? snap.dispatches.filter((d) => d.season === seasonCode)
        : snap.dispatches;
      const seasonTokens = seasonCode
        ? snap.paddyTokens.filter((t) => t.season === seasonCode)
        : snap.paddyTokens;

      const purchasedBags = seasonPurchases.reduce(
        (s, p) => s + Number(p.newBags || 0) + Number(p.oldBags || 0) + Number(p.usedOnceBags || 0),
        0
      );
      const purchasedQtl = seasonPurchases.reduce(
        (s, p) =>
          s + Number(p.newWeight || 0) + Number(p.oldWeight || 0) + Number(p.usedOnceWeight || 0),
        0
      );
      const dispatchedBags = seasonDispatches.reduce((s, d) => s + Number(d.bags || 0), 0);
      const dispatchedQtl = seasonDispatches.reduce((s, d) => s + Number(d.weight || 0), 0);
      const tokenQtl = seasonTokens.reduce((s, t) => s + Number(t.weightQtl || 0), 0);

      return {
        text:
          `🌾 <b>धान खरेदी व स्टॉक आढावा</b> ${seasonCode ? `(हंगाम: ${escapeHtml(seasonCode)})` : ''}\n\n` +
          `📥 एकूण खरेदी: <b>${purchasedBags} पोती</b> (${purchasedQtl.toFixed(2)} Qtl)\n` +
          `🚚 एकूण डिस्पॅच: <b>${dispatchedBags} पोती</b> (${dispatchedQtl.toFixed(2)} Qtl)\n` +
          `🏬 शिल्लक स्टॉक: <b>${Math.max(0, purchasedBags - dispatchedBags)} पोती</b> (${Math.max(0, purchasedQtl - dispatchedQtl).toFixed(2)} Qtl)\n\n` +
          `🎫 शेतकरी टोकन नोंदी: <b>${seasonTokens.length}</b> (${tokenQtl.toFixed(2)} Qtl)`,
        parseMode: 'HTML',
      };
    }

    if (lcText === '/pending' || rawText === '⏳ बाकी टोकन') {
      const seasonTokens = seasonCode
        ? snap.paddyTokens.filter((t) => t.season === seasonCode)
        : snap.paddyTokens;
      const pendingTokens = seasonTokens.filter((t) => t.paymentStatus !== 'Paid');
      const totalPendingAmt = pendingTokens.reduce(
        (s, t) => s + Math.max(0, Number(t.grossAmount || 0) - Number(t.paidAmount || 0)),
        0
      );

      if (pendingTokens.length === 0) {
        return {
          text: `✅ हंगाम ${escapeHtml(seasonCode || '-')} मध्ये कोणतेही टोकन पेमेंट बाकी नाही!`,
          parseMode: 'HTML',
        };
      }

      const topLines = pendingTokens
        .slice(0, 10)
        .map((t, idx) => {
          const bal = Math.max(0, Number(t.grossAmount || 0) - Number(t.paidAmount || 0));
          return `${idx + 1}. ${escapeHtml(t.farmerName)} (#${escapeHtml(t.tokenNumber)}) — <b>${formatRupees(bal)}</b>`;
        })
        .join('\n');

      return {
        text:
          `⏳ <b>बाकी धान टोकन पेमेंट</b> ${seasonCode ? `(${escapeHtml(seasonCode)})` : ''}\n` +
          `📌 बाकी टोकन: <b>${pendingTokens.length}</b> • एकूण रक्कम: <b>${formatRupees(totalPendingAmt)}</b>\n\n` +
          topLines +
          (pendingTokens.length > 10 ? `\n... आणि इतर ${pendingTokens.length - 10}` : ''),
        parseMode: 'HTML',
      };
    }

    if (lcText === '/dispatch' || rawText === '🚚 आजचे डिस्पॅच') {
      const todayIso = new Date().toLocaleDateString('en-CA');
      const todays = snap.dispatches.filter((d) => (d.date || '').startsWith(todayIso));
      if (todays.length === 0) {
        const recent = snap.dispatches.slice(0, 3);
        const recentText =
          recent.length > 0
            ? '\n\n📌 <b>मागील डिस्पॅच:</b>\n' +
              recent
                .map(
                  (d, i) =>
                    `${i + 1}. ${formatDateDdMmYyyy(d.date)} • ${escapeHtml(d.truckNumber || d.millName)} — <b>${d.bags} पोती</b> (${Number(d.weight || 0).toFixed(2)} Qtl)`
                )
                .join('\n')
            : '';
        return {
          text: `📭 आज (${formatDateDdMmYyyy(todayIso)}) कोणतेही डिस्पॅच नोंदलेले नाही.${recentText}`,
          parseMode: 'HTML',
        };
      }
      const totalBags = todays.reduce((s, d) => s + Number(d.bags || 0), 0);
      const totalQtl = todays.reduce((s, d) => s + Number(d.weight || 0), 0);
      const lines = todays
        .map(
          (d, i) =>
            `${i + 1}. ट्रक: <b>${escapeHtml(d.truckNumber)}</b> (${escapeHtml(d.millName)}) — ${d.bags} पोती (${Number(d.weight || 0).toFixed(2)} Qtl)`
        )
        .join('\n');
      return {
        text:
          `🚚 <b>आजचे डिस्पॅच (${formatDateDdMmYyyy(todayIso)})</b>\n\n` +
          `${lines}\n\n📦 एकूण: <b>${totalBags} पोती</b> (${totalQtl.toFixed(2)} Qtl)`,
        parseMode: 'HTML',
      };
    }

    if (lcText === '/expenses' || lcText === '/salary' || rawText === '💸 खर्च व पगार') {
      const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
      const monthExpenses = snap.transactions.filter(
        (t) => isExpenseTxn(t) && (t.date || '').startsWith(currentMonth)
      );
      const expTotal = monthExpenses.reduce((s, t) => s + Number(t.amount || 0), 0);
      const budget = Number(snap.settings.expenseMonthlyBudget ?? 20000);

      const monthSalaries = snap.staffSalaries.filter((s) => s.month === currentMonth);
      const salGross = monthSalaries.reduce((s, x) => s + Number(x.grossSalary || 0), 0);
      const salNet = monthSalaries.reduce((s, x) => s + Number(x.netPayable || 0), 0);

      return {
        text:
          `💸 <b>मासिक खर्च व पगार सारांश (${escapeHtml(currentMonth)})</b>\n\n` +
          `🧾 <b>सोसायटी खर्च:</b> ${formatRupees(expTotal)} (${monthExpenses.length} नोंदी)\n` +
          `🎯 मासिक बजेट: ${formatRupees(budget)}\n\n` +
          `👨‍💼 <b>कर्मचारी पगार:</b> ${monthSalaries.length} कर्मचारी\n` +
          `├ एकूण पगार: ${formatRupees(salGross)}\n` +
          `└ निव्वळ देय: <b>${formatRupees(salNet)}</b>`,
        parseMode: 'HTML',
      };
    }

    if (lcText === '/npa' || lcText === '/banks' || rawText === '🏦 बँक व कर्ज') {
      let loanCount = 0;
      let totalPrincipal = 0;
      let totalBookedInt = 0;
      snap.members.forEach((m) => {
        if ((m.loanPrincipal || 0) > 0) {
          loanCount++;
          totalPrincipal += Number(m.loanPrincipal || 0);
          totalBookedInt += Number(m.loanInterestDue || 0);
        }
      });

      const banksText =
        snap.societyBanks.length > 0
          ? snap.societyBanks
              .map((b) => `├ ${escapeHtml(b.bankName)} (${escapeHtml(b.accountType)}): <b>${formatRupees(b.balance)}</b>`)
              .join('\n')
          : 'बँक खाती नोंदलेली नाहीत.';

      return {
        text:
          `🏦 <b>कर्ज व बँक शिल्लक स्थिती</b>\n\n` +
          `👥 कर्जदार सभासद: <b>${loanCount}</b>\n` +
          `💰 एकूण कर्ज मुद्दल: <b>${formatRupees(totalPrincipal)}</b>\n` +
          `📈 नोंदलेले व्याज: ${formatRupees(totalBookedInt)}\n\n` +
          `🏛️ <b>सोसायटी बँक खाती:</b>\n${banksText}`,
        parseMode: 'HTML',
      };
    }

    if (lcText === '/members' || rawText === '👥 सभासद संख्या') {
      const total = snap.members.length;
      const active = snap.members.filter((m) => m.isActive !== false).length;
      const male = snap.members.filter((m) => m.gender === 'Male').length;
      const female = snap.members.filter((m) => m.gender === 'Female').length;
      const st = snap.members.filter((m) => m.category === 'ST').length;

      return {
        text:
          `👥 <b>सोसायटी सभासद आकडेवारी</b>\n\n` +
          `📊 एकूण सभासद: <b>${total}</b> (सक्रिय: ${active})\n` +
          `👨 पुरुष: <b>${male}</b> • 👩 महिला: <b>${female}</b>\n` +
          `🪪 आदिवासी (ST): <b>${st}</b> • धान शेतकरी नोंदी: <b>${snap.paddyFarmerProfiles.length}</b>`,
        parseMode: 'HTML',
      };
    }
  }

  // 8. Admin Name Lookup ("<नाव> चे कर्ज / बचत / टोकन / माहिती")
  const nameMatch = rawText.match(
    /(.+?)\s*(?:यांचे|यांची|यांचा|चे|ची|चा)\s*(कर्ज|बचत|माहिती|टोकन|पेमेंट|लोन|balance|loan|token)/i
  );
  if (nameMatch) {
    if (!isAdmin) {
      return {
        text:
          `🔒 <b>गोपनीयता सुरक्षा:</b> इतर सभासदांची वैयक्तिक माहिती फक्त Admin पाहू शकतात.\n` +
          `तुमची स्वतःची माहिती पाहण्यासाठी खालील मेनू बटणे वापरा (Admin असल्यास <code>/admin PIN</code> वापरा).`,
        parseMode: 'HTML',
      };
    }
    const terms = nameMatch[1].trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = snap.members.filter((m) => {
      const hay = `${m.name || ''} ${m.nameEn || ''} ${m.memberNo || ''}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });

    if (matches.length === 0) {
      return {
        text: `❌ "${escapeHtml(nameMatch[1])}" या नावाचा सभासद सापडला नाही.`,
        parseMode: 'HTML',
      };
    }
    if (matches.length > 1) {
      const list = matches
        .slice(0, 8)
        .map((m, i) => `${i + 1}. ${escapeHtml(m.name)} (क्र. ${escapeHtml(m.memberNo)} • ${escapeHtml(m.village)})`)
        .join('\n');
      return {
        text: `⚠️ अनेक सभासद सापडले:\n\n${list}\n\nकृपया पूर्ण नाव किंवा सदस्य क्रमांक वापरा.`,
        parseMode: 'HTML',
      };
    }

    const m = matches[0];
    if (session) {
      await saveSessionFn({ ...session, viewingMemberId: m.id });
    }
    const loan = getMemberLoanEstimate(m, snap.settings);
    const memberTokens = snap.paddyTokens.filter(
      (t) =>
        t.memberId === m.id ||
        (m.memberNo && t.memberNo === m.memberNo) ||
        (m.paddyFarmerId && t.paddyFarmerId === m.paddyFarmerId)
    );
    const totalTkQtl = memberTokens.reduce((s, t) => s + Number(t.weightQtl || 0), 0);
    const pendingTkAmt = memberTokens
      .filter((t) => t.paymentStatus !== 'Paid')
      .reduce((s, t) => s + Math.max(0, Number(t.grossAmount || 0) - Number(t.paidAmount || 0)), 0);

    return {
      text:
        `👤 <b>${escapeHtml(m.name)}</b> (क्र. ${escapeHtml(m.memberNo)})\n` +
        `🏘️ गाव: ${escapeHtml(m.village || '-')}\n\n` +
        `💰 बचत: <b>${formatRupees(m.savingsBalance)}</b> • शेअर्स: <b>${formatRupees(m.shareBalance)}</b> • FD: <b>${formatRupees(m.fdBalance)}</b>\n` +
        (loan.principal > 0
          ? `🏦 कर्ज मुद्दल: <b>${formatRupees(loan.principal)}</b>\n📈 अंदाजित व्याज: ${formatRupees(loan.interest)}\n💳 एकूण देय: <b>${formatRupees(loan.total)}</b>`
          : `✅ कोणतेही कर्ज नाही.`) +
        (memberTokens.length > 0
          ? `\n\n🌾 धान टोकन: <b>${memberTokens.length}</b> (${totalTkQtl.toFixed(2)} Qtl)${pendingTkAmt > 0 ? ` • बाकी: <b>${formatRupees(pendingTkAmt)}</b>` : ' • सर्व पेमेंट Paid'}`
          : ''),
      parseMode: 'HTML',
    };
  }

  // 9. Registration (Member No or Paddy Farmer ID)
  if (session?.awaitingMemberNo || /^\d{1,6}$/.test(rawText)) {
    const cleanInput = rawText.trim().toLowerCase();
    const member = snap.members.find(
      (m) => (m.memberNo || '').trim().toLowerCase() === cleanInput
    );
    if (member) {
      const nextSession: BotSession = {
        ...(session || { chatId }),
        chatId,
        awaitingMemberNo: false,
        memberId: member.id,
        memberNo: member.memberNo,
        paddyFarmerId: member.paddyFarmerId,
        name: member.name,
        viewingMemberId: null,
      };
      await saveSessionFn(nextSession);
      return {
        text:
          `✅ <b>नोंदणी यशस्वी!</b>\n\n` +
          `👤 नाव: <b>${escapeHtml(member.name)}</b>\n` +
          `🔢 सभासद क्र.: <b>${escapeHtml(member.memberNo)}</b>\n` +
          `🏘️ गाव: ${escapeHtml(member.village || '-')}\n\n` +
          `खालील बटणांवरून तुमची बचत, कर्ज व धान टोकन माहिती पाहू शकता.`,
        parseMode: 'HTML',
        replyMarkup: buildBotKeyboard(Boolean(nextSession.isAdmin)),
      };
    }

    const farmer = snap.paddyFarmerProfiles.find(
      (p) => (p.paddyFarmerId || '').trim().toLowerCase() === cleanInput
    );
    if (farmer) {
      const nextSession: BotSession = {
        ...(session || { chatId }),
        chatId,
        awaitingMemberNo: false,
        memberId: farmer.memberId || `pf_${farmer.paddyFarmerId}`,
        memberNo: farmer.memberNo,
        paddyFarmerId: farmer.paddyFarmerId,
        name: farmer.name,
        viewingMemberId: null,
      };
      await saveSessionFn(nextSession);
      return {
        text:
          `✅ <b>शेतकरी नोंदणी यशस्वी!</b>\n\n` +
          `👤 नाव: <b>${escapeHtml(farmer.name)}</b>\n` +
          `🌾 धान Farmer ID: <b>${escapeHtml(farmer.paddyFarmerId)}</b>\n` +
          `खालील बटणांवरून तुमची धान टोकन माहिती पहा.`,
        parseMode: 'HTML',
        replyMarkup: buildBotKeyboard(Boolean(nextSession.isAdmin)),
      };
    }

    if (session?.awaitingMemberNo) {
      return {
        text: `❌ सदस्य क्र. किंवा शेतकरी ID "<code>${escapeHtml(rawText)}</code>" सापडला नाही. कृपया योग्य क्रमांक पाठवा.`,
        parseMode: 'HTML',
      };
    }
  }

  // 10. Personal Self-Service Commands & Buttons
  const isPersonalCmd =
    lcText.startsWith('/myinfo') ||
    lcText.startsWith('/balance') ||
    lcText.startsWith('/loan') ||
    lcText.startsWith('/mytokens') ||
    lcText.startsWith('/myncl') ||
    rawText === '👤 माझी माहिती' ||
    rawText === '💰 माझी शिल्लक' ||
    rawText === '🏦 माझे कर्ज' ||
    rawText === '🌾 माझे धान व टोकन' ||
    rawText === '📄 ७/१२ व NCL';

  if (isPersonalCmd) {
    if (!session?.memberId && !session?.paddyFarmerId) {
      return {
        text: '⚠️ कृपया आधी /start करून तुमचा सभासद क्रमांक किंवा धान शेतकरी ID नोंदवा.',
        parseMode: 'HTML',
      };
    }

    // Clicking "माझी माहिती" resets viewing focus back to own member
    let effectiveSession = session;
    if (rawText === '👤 माझी माहिती' && session.viewingMemberId) {
      effectiveSession = { ...session, viewingMemberId: null };
      await saveSessionFn(effectiveSession);
    }

    const { member, farmerProfiles, tokens } = findSessionEntity(effectiveSession, snap);
    const displayName = member?.name || farmerProfiles[0]?.name || session.name || 'सभासद';

    if (lcText.startsWith('/myinfo') || rawText === '👤 माझी माहिती') {
      if (!member && farmerProfiles.length === 0) {
        return { text: '❌ तुमची नोंदणी सापडली नाही. कृपया /start ने पुन्हा तपासा.', parseMode: 'HTML' };
      }
      const fp = farmerProfiles[0];
      return {
        text:
          `👤 <b>${escapeHtml(displayName)}</b>\n` +
          (member ? `🔢 सभासद क्र.: <b>${escapeHtml(member.memberNo)}</b>\n` : '') +
          `🏘️ गाव: ${escapeHtml(member?.village || fp?.village || '-')}\n` +
          (member?.category ? `🪪 प्रवर्ग: ${escapeHtml(member.category)}\n` : '') +
          (member?.bankAccountNo ? `💳 बँक खाते: <code>${escapeHtml(member.bankAccountNo)}</code>\n` : '') +
          (member?.paddyFarmerId || fp?.paddyFarmerId
            ? `🌾 धान ID: <code>${escapeHtml(member?.paddyFarmerId || fp?.paddyFarmerId)}</code>\n`
            : '') +
          (member?.farmerId || fp?.govtFarmerId
            ? `📄 शासकीय ७/१२ ID: <code>${escapeHtml(member?.farmerId || fp?.govtFarmerId)}</code>`
            : ''),
        parseMode: 'HTML',
      };
    }

    if (lcText.startsWith('/balance') || rawText === '💰 माझी शिल्लक') {
      if (!member) {
        return { text: 'ℹ️ तुमच्या खात्याची बचत/शेअर नोंद नाही.', parseMode: 'HTML' };
      }
      const total =
        Number(member.savingsBalance || 0) +
        Number(member.shareBalance || 0) +
        Number(member.fdBalance || 0);
      const recentTxns = snap.transactions
        .filter((t) => t.memberId === member.id)
        .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.timestamp || 0) - (a.timestamp || 0))
        .slice(0, 3);
      const recentText =
        recentTxns.length > 0
          ? `\n\n🧾 <b>अलीकडील व्यवहार:</b>\n` +
            recentTxns
              .map(
                (t) =>
                  `• ${formatDateDdMmYyyy(t.date)} | ${escapeHtml(t.accountType)} ${t.type === 'Credit' ? '+' : '-'}${formatRupees(t.amount)}`
              )
              .join('\n')
          : '';

      return {
        text:
          `💰 <b>${escapeHtml(member.name)} — शिल्लक तपशील</b>\n\n` +
          `├ बचत: <b>${formatRupees(member.savingsBalance)}</b>\n` +
          `├ शेअर्स: <b>${formatRupees(member.shareBalance)}</b>\n` +
          `├ मुदत ठेव (FD): <b>${formatRupees(member.fdBalance)}</b>\n` +
          `└ <b>एकूण शिल्लक: ${formatRupees(total)}</b>` +
          recentText,
        parseMode: 'HTML',
      };
    }

    if (lcText.startsWith('/loan') || rawText === '🏦 माझे कर्ज') {
      if (!member) {
        return { text: 'ℹ️ तुमच्या नावावर कर्ज नोंद नाही.', parseMode: 'HTML' };
      }
      const loan = getMemberLoanEstimate(member, snap.settings);
      if (loan.principal <= 0 && loan.interest <= 0) {
        return {
          text: `✅ <b>${escapeHtml(member.name)}</b>, तुमच्यावर कोणतेही कर्ज बाकी नाही.`,
          parseMode: 'HTML',
        };
      }
      return {
        text:
          `🏦 <b>${escapeHtml(member.name)} — कर्ज तपशील</b>\n\n` +
          `├ कर्ज मुद्दल: <b>${formatRupees(loan.principal)}</b>\n` +
          `├ अंदाजित व्याज (आजपर्यंत): <b>${formatRupees(loan.interest)}</b>\n` +
          `└ <b>एकूण देय रक्कम: ${formatRupees(loan.total)}</b>` +
          (member.originalLoanDate
            ? `\n📅 मूळ कर्ज दिनांक: ${formatDateDdMmYyyy(member.originalLoanDate)}`
            : ''),
        parseMode: 'HTML',
      };
    }

    if (lcText.startsWith('/mytokens') || rawText === '🌾 माझे धान व टोकन') {
      if (tokens.length === 0) {
        return {
          text: `ℹ️ <b>${escapeHtml(displayName)}</b> यांच्या नावावर अद्याप कोणतीही धान टोकन नोंद नाही.`,
          parseMode: 'HTML',
        };
      }
      const totalQtl = tokens.reduce((s, t) => s + Number(t.weightQtl || 0), 0);
      const totalGross = tokens.reduce((s, t) => s + Number(t.grossAmount || 0), 0);
      const totalPaid = tokens.reduce((s, t) => s + Number(t.paidAmount || 0), 0);
      const list = tokens
        .slice(0, 8)
        .map(
          (t) =>
            `• [${escapeHtml(t.season)}] टोकन <b>#${escapeHtml(t.tokenNumber)}</b> (${formatDateDdMmYyyy(t.purchaseDate)})\n` +
            `  ${t.bags} पोती | ${Number(t.weightQtl || 0).toFixed(2)} Qtl | देय: ${formatRupees(t.grossAmount)} | स्थिती: <b>${escapeHtml(t.paymentStatus)}</b>${t.utrOrRef ? ` (UTR: ${escapeHtml(t.utrOrRef)})` : ''}`
        )
        .join('\n');

      return {
        text:
          `🌾 <b>${escapeHtml(displayName)} — माझे धान टोकन</b>\n\n` +
          `📦 एकूण टोकन: <b>${tokens.length}</b> (${totalQtl.toFixed(2)} Qtl)\n` +
          `💵 एकूण देय: <b>${formatRupees(totalGross)}</b> • जमा: <b>${formatRupees(totalPaid)}</b>\n\n` +
          list,
        parseMode: 'HTML',
      };
    }

    if (lcText.startsWith('/myncl') || rawText === '📄 ७/१२ व NCL') {
      const mNcls = member ? snap.nclRecords.filter((r) => r.memberId === member.id) : [];
      if (farmerProfiles.length === 0 && mNcls.length === 0) {
        return { text: 'ℹ️ तुमची ७/१२ किंवा NCL मर्यादा नोंद उपलब्ध नाही.', parseMode: 'HTML' };
      }
      let out = `📄 <b>${escapeHtml(displayName)} — ७/१२ व NCL तपशील</b>\n`;
      farmerProfiles.slice(0, 3).forEach((fp) => {
        out += `\n🌾 <b>हंगाम ${escapeHtml(fp.season)}</b> (ID: <code>${escapeHtml(fp.paddyFarmerId)}</code>)\n`;
        out += `एकूण धान क्षेत्र: <b>${Number(fp.totalPaddyAreaHa || 0).toFixed(2)} Ha</b>\n`;
        if (fp.satbaraList && fp.satbaraList.length > 0) {
          out +=
            fp.satbaraList
              .slice(0, 6)
              .map((sb) => `├ गट क्र. ${escapeHtml(sb.gutNo)}: ${sb.paddyAreaHa} Ha`)
              .join('\n') + '\n';
        }
      });
      mNcls.forEach((r) => {
        out += `\n🏛️ <b>NCL मर्यादा (${escapeHtml(r.revenueCircle)})</b>\n`;
        out += `क्षेत्र: ${r.landArea} एकर • मंजूर मर्यादा: <b>${formatRupees(r.inspectorCash ?? r.recommendedCash ?? 0)}</b>\n`;
      });
      return { text: out, parseMode: 'HTML' };
    }
  }

  return {
    text: session?.memberId || isAdmin
      ? 'ℹ️ कृपया खालील मेनू बटणे वापरा किंवा <code>/help</code> पाठवा.'
      : '⚠️ कृपया प्रथम /start करून तुमचा सभासद क्रमांक पाठवा.',
    parseMode: 'HTML',
    replyMarkup: session?.memberId || isAdmin ? buildBotKeyboard(isAdmin) : undefined,
  };
}
