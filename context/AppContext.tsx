
import React, { createContext, useContext, useState, useEffect, ReactNode, useRef, useMemo } from 'react';
import {
  Member, Transaction, AppSettings, LocalSettings, TransactionType, AccountType,
  Meeting, PaddyPurchaseRecord, PaddySeason, SocietyBank, AuditNote, DispatchRecord,
  InventoryAdjustment, StaffSalary, PaddyDO, NclRecord,
  PaddyCommissionConfig, PaddySocietyBill, PaddyFarmerProfile, PaddyTokenRecord,
  CustomRegister, CustomRegisterRow, OfficialLetterRecord,
  PaddyNoticeRecord,
  CurrentUserAccess,
  UserRole,
  LoginSessionRecord
} from '../types';
import {
  db, auth, signInWithEmail, signUpWithEmail, signOutUser,
  sendPasswordResetEmail as sendResetEmail, setupRecaptcha,
  signInWithPhone, verifyOTP, clearRecaptcha,
  signInWithGooglePopup, signInWithGoogleRedirect, checkGoogleRedirectResult, signInWithGoogleIdToken
} from '../services/firebase';
import { doc, setDoc, getDoc, onSnapshot, enableNetwork } from 'firebase/firestore';
import { onAuthStateChanged, User, ConfirmationResult, ApplicationVerifier } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { computeSatbaraTotals, mergeSatbaraLists } from '../utils/paddySatbara';
import {
  findExistingProfileByUniqueIds,
  mergePaddyFarmerProfileRecord,
  normalizeText
} from '../utils/paddyTokenUtils';
import {
  filterMemberViewData,
  isLocalHostEnvironment,
  isPrimaryAdminEmail,
  PRIMARY_ADMIN_EMAIL,
  resolveUserAccess
} from '../utils/accessControl';
import { showAppToast } from '../utils/toastBus';
import { buildBackupPayload, FullBackupPayload, validateAndNormalizeBackup } from '../utils/backupUtils';
import { downloadBlob } from '../utils/downloadUtils';
import { format } from 'date-fns';
import {
  carryForwardFarmersToSeason,
  chunkArrayByByteBudget,
  compactPaddySeasonForStorage,
  FIRESTORE_DOC_LIMIT_BYTES,
  formatFyKeyLabel,
  getFinancialYearKeyFromDate,
  getUtf8ByteLength,
  hydratePaddyFarmerProfiles,
  hydratePaddyTokens,
  INLINE_DOC_THRESHOLD_BYTES,
  SAFE_CHUNK_BUDGET_BYTES,
  sanitizeFirestoreKeyPart as sanitizeSeasonCode,
  splitStringByUtf8Bytes
} from '../utils/firestoreStorageUtils';
import {
  bumpDomainVersions,
  createEmptyDomainVersions,
  diffTrackedAppState,
  hasPendingSyncWork,
  markVersionsSynced,
  selectPendingSyncWork,
  shouldApplyRemoteSnapshot,
  SyncDomainKey,
  SyncDomainVersions,
  TrackedSyncState
} from '../utils/cloudSyncPlanner';
import {
  buildSessionRecord,
  detectLiveDeviceMetadata,
  getOrCreateActiveSessionId,
  getStoredCustomDeviceLabel,
  isSessionRevoked,
  LOGIN_SESSIONS_LOCAL_KEY,
  markSessionLoggedOut,
  parseDeviceMetadata,
  ParsedDeviceMetadata,
  pruneAndSortLoginSessions,
  revokeLoginSessions,
  rotateActiveSessionId,
  SESSION_HEARTBEAT_INTERVAL_MS,
  setStoredCustomDeviceLabel,
  updateSessionCustomLabel,
  upsertLoginSession
} from '../utils/deviceSessionUtils';
import { formatAuthErrorMessage } from '../utils/authHelpers';

const MEMBER_CHUNK_SIZE = 800;
const MEMBER_CHUNK_SLOTS = 10;
const FAST_SYNC_DEBOUNCE_MS = 1200;

const safeLocalStorageSet = (key: string, value: string): boolean => {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.warn(`localStorage quota warning for "${key}":`, err);
    return false;
  }
};

interface AppContextType {
  members: Member[];
  transactions: Transaction[];
  meetings: Meeting[];
  paddyPurchases: PaddyPurchaseRecord[];
  paddySeasons: PaddySeason[];
  dispatches: DispatchRecord[];
  paddyDOs: PaddyDO[];
  inventoryAdjustments: InventoryAdjustment[];
  paddyCommissionConfigs: PaddyCommissionConfig[];
  paddySocietyBills: PaddySocietyBill[];
  paddyFarmerProfiles: PaddyFarmerProfile[];
  paddyTokens: PaddyTokenRecord[];
  societyBanks: SocietyBank[];
  auditNotes: AuditNote[];
  staffSalaries: StaffSalary[];
  nclRecords: NclRecord[];
  customRegisters: CustomRegister[];
  paddyNotices: PaddyNoticeRecord[];
  officialLetters: OfficialLetterRecord[];
  settings: AppSettings;
  localSettings: LocalSettings;
  isAuthenticated: boolean;
  authLoading: boolean;
  currentUser: User | null;
  currentAccess: CurrentUserAccess | null;
  accessDeniedInfo: { email: string; reason: 'not_authorized' | 'inactive' } | null;
  authRedirectError: string | null;
  clearAuthRedirectError: () => void;
  isLocalHost: boolean;
  devPreviewRole: UserRole | 'logged_out' | null;
  devPreviewMemberId?: string;
  setDevPreviewRole: (role: UserRole | 'logged_out' | null, memberId?: string) => void;
  allMembersForAdmin: Member[];
  isCloudSynced: boolean;
  isSyncing: boolean;
  cloudPermissionError: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithGoogleRedirect: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  loginWithPhone: (phoneNumber: string, appVerifier: ApplicationVerifier) => Promise<ConfirmationResult>;
  verifyPhoneOTP: (confirmationResult: ConfirmationResult, otp: string) => Promise<void>;
  setupPhoneAuth: (containerId: string) => ApplicationVerifier;
  clearPhoneAuth: () => void;
  addMember: (member: Member) => void;
  deleteMember: (id: string) => void;
  setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>;
  setSocietyBanks: React.Dispatch<React.SetStateAction<SocietyBank[]>>;
  addTransaction: (transaction: Transaction, memberUpdates?: Partial<Member>) => void;
  updateTransaction: (updatedTxn: Transaction) => boolean;
  deleteTransaction: (transactionId: string) => boolean;
  addMeeting: (meeting: Meeting) => void;
  updateMeeting: (meeting: Meeting) => void;
  deleteMeeting: (id: string) => void;
  addPaddyPurchase: (record: PaddyPurchaseRecord) => void;
  updatePaddyPurchase: (record: PaddyPurchaseRecord) => void;
  deletePaddyPurchase: (id: string) => void;
  addPaddySeason: (season: PaddySeason) => void;
  updatePaddySeason: (season: PaddySeason) => void;
  deletePaddySeason: (id: string) => void;
  setActiveSeason: (seasonCode: string) => void;
  getActiveSeason: () => PaddySeason | undefined;
  getPurchasesBySeason: (seasonCode: string) => PaddyPurchaseRecord[];
  getSuggestedSeason: () => { code: string; name: string; type: 'kharif' | 'rabi'; startDate: string; endDate: string } | null;
  addPaddyDO: (record: PaddyDO) => void;
  updatePaddyDO: (record: PaddyDO) => void;
  deletePaddyDO: (id: string) => void;
  addDispatch: (record: DispatchRecord) => void;
  updateDispatch: (record: DispatchRecord) => void;
  deleteDispatch: (id: string) => void;
  addInventoryAdjustment: (record: InventoryAdjustment) => void;
  updateInventoryAdjustment: (record: InventoryAdjustment) => void;
  deleteInventoryAdjustment: (id: string) => void;
  upsertPaddyCommissionConfig: (config: PaddyCommissionConfig) => void;
  addPaddySocietyBill: (bill: PaddySocietyBill) => void;
  updatePaddySocietyBill: (bill: PaddySocietyBill) => void;
  deletePaddySocietyBill: (id: string) => void;
  upsertPaddyFarmerProfiles: (profiles: PaddyFarmerProfile[]) => void;
  savePaddyFarmerProfile: (profile: PaddyFarmerProfile) => void;
  updateFarmerProfileAndTokens: (profile: PaddyFarmerProfile, previousPaddyFarmerId?: string) => void;
  deletePaddyFarmerProfile: (profileId: string) => void;
  addPaddyToken: (token: PaddyTokenRecord) => void;
  updatePaddyToken: (token: PaddyTokenRecord) => void;
  deletePaddyToken: (id: string) => void;
  importPaddyTokensAndProfiles: (
    profiles: PaddyFarmerProfile[],
    tokens: PaddyTokenRecord[],
    memberUpdates?: Array<{
      memberId: string;
      farmerId?: string;
      paddyFarmerId?: string;
      nameEn?: string;
      villageEn?: string;
      ifscCode?: string;
      gender?: 'Male' | 'Female' | 'Other';
      dob?: string;
    }>,
    options?: {
      overwriteExistingIds?: boolean;
      upgradedFallbackIds?: Array<{ season: string; oldPaddyFarmerId: string; newPaddyFarmerId: string }>;
    }
  ) => void;
  addSocietyBank: (bank: SocietyBank) => void;
  updateSocietyBank: (bank: SocietyBank) => void;
  deleteSocietyBank: (id: string) => void;
  addAuditNote: (note: AuditNote) => void;
  updateAuditNote: (note: AuditNote) => void;
  deleteAuditNote: (id: string) => void;
  addOfficialLetter: (letter: OfficialLetterRecord) => void;
  updateOfficialLetter: (letter: OfficialLetterRecord) => void;
  deleteOfficialLetter: (id: string) => void;
  addStaffSalary: (salary: StaffSalary) => void;
  updateStaffSalary: (salary: StaffSalary) => void;
  deleteStaffSalary: (id: string) => void;
  getStaffSalariesByMonth: (month: string) => StaffSalary[];
  addNclRecord: (record: NclRecord) => void;
  updateNclRecord: (record: NclRecord) => void;
  deleteNclRecord: (id: string) => void;
  addCustomRegister: (reg: CustomRegister) => void;
  updateCustomRegister: (reg: CustomRegister) => void;
  deleteCustomRegister: (id: string) => void;
  addCustomRegisterRow: (registerId: string, row: CustomRegisterRow) => void;
  updateCustomRegisterRow: (registerId: string, row: CustomRegisterRow) => void;
  deleteCustomRegisterRow: (registerId: string, rowId: string) => void;
  addPaddyNotice: (notice: PaddyNoticeRecord) => void;
  updatePaddyNotice: (notice: PaddyNoticeRecord) => void;
  deletePaddyNotice: (id: string) => void;
  updateMember: (member: Member) => void;
  updateMembers: (updatedMembers: Member[]) => void;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  updateLocalSettings: (newLocal: Partial<LocalSettings>) => void;
  resetData: (data: any) => void;
  getMember: (id: string) => Member | undefined;
  importMembers: (newMembers: Member[]) => void;
  syncToCloud: () => Promise<void>;
  restoreFromCloud: () => Promise<boolean>;
  getFullBackupData: () => FullBackupPayload;
  restoreFromJsonBackup: (rawData: any) => Promise<boolean>;
  archivePastTransactions: () => Promise<{ success: boolean; count?: number; message?: string }>;
  startNewFinancialYear: (
    nextStart: string,
    nextEnd: string,
    shouldArchivePastTxns?: boolean
  ) => Promise<{ success: boolean; archivedCount: number; message?: string }>;
  carryForwardPaddyFarmers: (sourceSeason: string, targetSeason: string) => number;
  getStorageMetrics: () => {
    core: { name: string; size: number; limit: number };
    members: { name: string; size: number; limit: number; chunkCount?: number };
    txn: { name: string; size: number; limit: number; chunkCount?: number };
    archive: {
      name: string;
      size: number;
      limit: number;
      perYear?: Array<{ fyKey: string; fyLabel: string; count: number; size: number; limit: number; chunkCount: number }>;
    };
    paddy: { name: string; size: number; limit: number; chunkCount?: number };
    paddyTokens: {
      name: string;
      size: number;
      limit: number;
      rawSize?: number;
      savedBytes?: number;
      perSeason: Array<{
        season: string;
        size: number;
        limit: number;
        rawSize?: number;
        savedBytes?: number;
        chunkCount?: number;
        profileChunkCount?: number;
        tokenChunkCount?: number;
        profileCount: number;
        tokenCount: number;
      }>;
    };
    totalUsed: number;
    totalLimit: number;
  };
  loginSessions: LoginSessionRecord[];
  currentSessionId: string;
  revokeLoginSession: (sessionId: string) => Promise<void>;
  revokeAllOtherLoginSessions: () => Promise<number>;
  updateLoginSessionLabel: (sessionId: string, label: string) => Promise<void>;
  clearInactiveLoginHistory: () => Promise<void>;
}

export const defaultSettings: AppSettings = {
  securityPin: '1234',
  societyName: 'Society Ilada',
  financialYearStart: '2025-04-01',
  financialYearEnd: '2026-03-31',
  appNumeralLanguage: 'mr',
  expenseMonthlyBudget: 20000,
  boardMembers: [],
  chairmanId: '',
  viceChairmanIds: [],
  allowanceSettings: { travelAllowance: 100, incidentalExpenses: 50, meetingFee: 200 },
  lastBackupDate: 0,
  autoBackupOnLogout: false,
  reportHeaders: {
    memberNo: 'No.', name: 'Name', village: 'Village', loanDate: 'Loan Date',
    days: 'Days', principal: 'Principal', interest: 'Int. (Est.)', totalDue: 'Total Due',
    dp_memberNo: 'सभासद क्रमांक', dp_name: 'सभासदांचे नाव', dp_category: 'प्रवर्ग',
    dp_village: 'गांव', dp_disbursementDate: 'उछल दिनांक', dp_principal: 'मुद्दल रक्कम',
    dp_repaymentDate: 'दिलेला कर्ज दिनांक', dp_repaidAmount: 'रक्कम', dp_days: 'दिवस',
    dp_product: 'प्रॉडक्ट', dp_incentive: '३% व्याज', dp_bankAccount: 'बँक खाते क्रमांक'
  },
  paddySettings: {
    godownCapacity: 10000,
    shedCapacity: 5000
  },
  deshmukhSubsidyRate: 3,
  deshmukhMaxPrincipalLimit: 300000,
  deshmukhRatesByFY: {},
  nclRatePerAcre: 32000,
  nclRevenueCircleDefault: 'कनेरी',
  nclBankName: 'दि गोंदिया डिस्ट्रिक्ट सेंट्रल को-ऑपरेटिव्ह बँक लि., गोंदिया',
  nclSocietySubtitle: 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. न. १४२५ विकास खंड - अर्जुनी/मोर.',
  nclYearLabel: 'सन २०२६-२०२७ ते २०२८-२०२९ पावेतो कमाल कर्ज मर्यादा पत्रके (NCL)',
  authorizedUsers: []
};

export const defaultLocalSettings: LocalSettings = {
  theme: 'system',
  enableAI: true,
  aiTransparency: 30,
  aiBlurStrength: 'xl'
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [members, setMembers] = useState<Member[]>(() => {
    const saved = localStorage.getItem('members');
    return saved ? JSON.parse(saved) : [];
  });
  const [activeTransactions, setActiveTransactions] = useState<Transaction[]>(() => {
    const saved = localStorage.getItem('transactions');
    return saved ? JSON.parse(saved) : [];
  });
  const [archivedTransactions, setArchivedTransactions] = useState<Transaction[]>(() => {
    const saved = localStorage.getItem('archived_transactions');
    return saved ? JSON.parse(saved) : [];
  });
  const setTransactions = setActiveTransactions;
  const [meetings, setMeetings] = useState<Meeting[]>(() => {
    const saved = localStorage.getItem('meetings');
    return saved ? JSON.parse(saved) : [];
  });
  const [paddyPurchases, setPaddyPurchases] = useState<PaddyPurchaseRecord[]>(() => {
    const saved = localStorage.getItem('paddyPurchases');
    return saved ? JSON.parse(saved) : [];
  });
  const [paddySeasons, setPaddySeasons] = useState<PaddySeason[]>(() => {
    const saved = localStorage.getItem('paddySeasons');
    return saved ? JSON.parse(saved) : [];
  });
  const [dispatches, setDispatches] = useState<DispatchRecord[]>(() => {
    const saved = localStorage.getItem('dispatches');
    return saved ? JSON.parse(saved) : [];
  });
  const [paddyDOs, setPaddyDOs] = useState<PaddyDO[]>(() => {
    const saved = localStorage.getItem('paddyDOs');
    return saved ? JSON.parse(saved) : [];
  });
  const [inventoryAdjustments, setInventoryAdjustments] = useState<InventoryAdjustment[]>(() => {
    const saved = localStorage.getItem('inventoryAdjustments');
    return saved ? JSON.parse(saved) : [];
  });
  const [societyBanks, setSocietyBanks] = useState<SocietyBank[]>(() => {
    const saved = localStorage.getItem('societyBanks');
    return saved ? JSON.parse(saved) : [];
  });
  const [auditNotes, setAuditNotes] = useState<AuditNote[]>(() => {
    const saved = localStorage.getItem('auditNotes');
    return saved ? JSON.parse(saved) : [];
  });
  const [officialLetters, setOfficialLetters] = useState<OfficialLetterRecord[]>(() => {
    const saved = localStorage.getItem('officialLetters');
    return saved ? JSON.parse(saved) : [];
  });
  const [staffSalaries, setStaffSalaries] = useState<StaffSalary[]>(() => {
    const saved = localStorage.getItem('staffSalaries');
    return saved ? JSON.parse(saved) : [];
  });
  const [nclRecords, setNclRecords] = useState<NclRecord[]>(() => {
    const saved = localStorage.getItem('nclRecords');
    return saved ? JSON.parse(saved) : [];
  });
  const [customRegisters, setCustomRegisters] = useState<CustomRegister[]>(() => {
    const saved = localStorage.getItem('customRegisters');
    return saved ? JSON.parse(saved) : [];
  });
  const [paddyNotices, setPaddyNotices] = useState<PaddyNoticeRecord[]>(() => {
    const saved = localStorage.getItem('paddyNotices');
    return saved ? JSON.parse(saved) : [];
  });
  const [paddyCommissionConfigs, setPaddyCommissionConfigs] = useState<PaddyCommissionConfig[]>(() => {
    const saved = localStorage.getItem('paddyCommissionConfigs');
    return saved ? JSON.parse(saved) : [];
  });
  const [paddySocietyBills, setPaddySocietyBills] = useState<PaddySocietyBill[]>(() => {
    const saved = localStorage.getItem('paddySocietyBills');
    return saved ? JSON.parse(saved) : [];
  });
  const [rawPaddyFarmerProfiles, setRawPaddyFarmerProfiles] = useState<PaddyFarmerProfile[]>(() => {
    const saved = localStorage.getItem('paddyFarmerProfiles');
    return saved ? JSON.parse(saved) : [];
  });
  const [rawPaddyTokens, setRawPaddyTokens] = useState<PaddyTokenRecord[]>(() => {
    const saved = localStorage.getItem('paddyTokens');
    return saved ? JSON.parse(saved) : [];
  });

  const membersRef = useRef<Member[]>(members);
  membersRef.current = members;

  const paddyFarmerProfiles = useMemo(
    () => hydratePaddyFarmerProfiles(rawPaddyFarmerProfiles, members),
    [rawPaddyFarmerProfiles, members]
  );

  const paddyTokens = useMemo(
    () => hydratePaddyTokens(rawPaddyTokens, paddyFarmerProfiles, members),
    [rawPaddyTokens, paddyFarmerProfiles, members]
  );

  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('settings');
    return saved ? { ...defaultSettings, ...JSON.parse(saved) } : defaultSettings;
  });
  const [localSettings, setLocalSettings] = useState<LocalSettings>(() => {
    const saved = localStorage.getItem('local_settings');
    return saved ? { ...defaultLocalSettings, ...JSON.parse(saved) } : defaultLocalSettings;
  });

  const isLocalHost = useMemo(() => isLocalHostEnvironment(Capacitor.isNativePlatform()), []);
  const [authLoading, setAuthLoading] = useState<boolean>(() => !isLocalHost);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authRedirectError, setAuthRedirectError] = useState<string | null>(null);
  const clearAuthRedirectError = () => setAuthRedirectError(null);
  const [devPreviewRole, setDevPreviewRoleState] = useState<UserRole | 'logged_out' | null>(() => {
    if (typeof window === 'undefined') return null;
    return (sessionStorage.getItem('dev_access_preview') as UserRole | 'logged_out' | null) || null;
  });
  const [devPreviewMemberId, setDevPreviewMemberIdState] = useState<string | undefined>(() => {
    if (typeof window === 'undefined') return undefined;
    return sessionStorage.getItem('dev_preview_member_id') || undefined;
  });

  const setDevPreviewRole = (role: UserRole | 'logged_out' | null, memberId?: string) => {
    if (!isLocalHost) return;
    setDevPreviewRoleState(role);
    if (typeof window !== 'undefined') {
      if (role) sessionStorage.setItem('dev_access_preview', role);
      else sessionStorage.removeItem('dev_access_preview');
      if (memberId !== undefined) {
        setDevPreviewMemberIdState(memberId || undefined);
        if (memberId) sessionStorage.setItem('dev_preview_member_id', memberId);
        else sessionStorage.removeItem('dev_preview_member_id');
      }
    }
  };

  const [isCloudSynced, setIsCloudSynced] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [cloudPermissionError, setCloudPermissionError] = useState(false);

  const isRestoring = useRef(false);
  const isInitialized = useRef(false);
  const lastCloudTimestamp = useRef<number>(0);
  const membersChunksRef = useRef<Member[][]>(Array.from({ length: MEMBER_CHUNK_SLOTS }, () => []));

  const domainVersionsRef = useRef<SyncDomainVersions>(createEmptyDomainVersions());
  const syncedVersionsRef = useRef<SyncDomainVersions>(createEmptyDomainVersions());
  const cloudOriginatedObjectsRef = useRef<WeakSet<object>>(new WeakSet());
  const lastAppliedDocTsRef = useRef<Record<string, number>>({});
  const myPushTimestampsRef = useRef<Set<number>>(new Set());
  const lastGeneratedPushTsRef = useRef<number>(0);
  const isSyncingRef = useRef<boolean>(false);
  const pendingResyncAfterFlightRef = useRef<boolean>(false);
  const syncDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isCloudSyncedRef = useRef<boolean>(isCloudSynced);
  isCloudSyncedRef.current = isCloudSynced;

  const [loginSessions, setLoginSessions] = useState<LoginSessionRecord[]>(() => {
    try {
      const saved = localStorage.getItem(LOGIN_SESSIONS_LOCAL_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [currentSessionId, setCurrentSessionId] = useState<string>(() => getOrCreateActiveSessionId());
  const currentSessionIdRef = useRef<string>(currentSessionId);
  currentSessionIdRef.current = currentSessionId;
  const loginSessionsRef = useRef<LoginSessionRecord[]>(loginSessions);
  loginSessionsRef.current = loginSessions;
  const isHandlingRemoteRevokeRef = useRef<boolean>(false);
  const lastSessionHeartbeatRef = useRef<number>(0);
  const deviceMetaRef = useRef<ParsedDeviceMetadata>(
    parseDeviceMetadata({ isNativePlatform: Capacitor.isNativePlatform() })
  );

  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const rawProfilesRef = useRef<PaddyFarmerProfile[]>(rawPaddyFarmerProfiles);
  rawProfilesRef.current = rawPaddyFarmerProfiles;
  const rawTokensRef = useRef<PaddyTokenRecord[]>(rawPaddyTokens);
  rawTokensRef.current = rawPaddyTokens;

  const markCloudOriginated = <T,>(val: T): T => {
    if (val && typeof val === 'object') {
      cloudOriginatedObjectsRef.current.add(val as unknown as object);
    }
    return val;
  };

  const nextMonotonicPushTimestamp = (): number => {
    const ts = Math.max(Date.now(), lastGeneratedPushTsRef.current + 1);
    lastGeneratedPushTsRef.current = ts;
    myPushTimestampsRef.current.add(ts);
    if (myPushTimestampsRef.current.size > 30) {
      const oldest = myPushTimestampsRef.current.values().next().value;
      if (oldest !== undefined) myPushTimestampsRef.current.delete(oldest);
    }
    return ts;
  };

  const currentTrackedState: TrackedSyncState = {
    members,
    activeTransactions,
    archivedTransactions,
    meetings,
    paddyPurchases,
    paddySeasons,
    dispatches,
    paddyDOs,
    inventoryAdjustments,
    paddyCommissionConfigs,
    paddySocietyBills,
    rawPaddyFarmerProfiles,
    rawPaddyTokens,
    societyBanks,
    auditNotes,
    officialLetters,
    staffSalaries,
    nclRecords,
    customRegisters,
    paddyNotices,
    settings
  };
  const latestTrackedStateRef = useRef<TrackedSyncState>(currentTrackedState);
  latestTrackedStateRef.current = currentTrackedState;
  const prevTrackedStateRef = useRef<TrackedSyncState>(currentTrackedState);
  const hasBootstrappedEffectRef = useRef<boolean>(false);

  const loadActiveTxnFromCloudData = async (data: any): Promise<Transaction[]> => {
    if (data?.formatVersion === 2 && typeof data?.chunkCount === 'number') {
      const snaps = await Promise.all(
        Array.from({ length: data.chunkCount }, (_, idx) =>
          getDoc(doc(db, "societies", `ilada_main_txn_c_${idx}`))
        )
      );
      const all: Transaction[] = [];
      snaps.forEach(s => {
        if (s.exists() && Array.isArray(s.data()?.transactions)) {
          all.push(...s.data().transactions);
        }
      });
      return all;
    }
    return Array.isArray(data?.transactions) ? data.transactions : [];
  };

  const loadArchiveFromCloudData = async (data: any): Promise<Transaction[]> => {
    if (data?.formatVersion === 2 && Array.isArray(data?.yearsMeta)) {
      const docPromises: Promise<any>[] = [];
      data.yearsMeta.forEach((yr: { fyKey: string; chunkCount: number }) => {
        const count = Number(yr?.chunkCount) || 0;
        for (let i = 0; i < count; i++) {
          docPromises.push(getDoc(doc(db, "societies", `ilada_main_txn_archive_${yr.fyKey}_c_${i}`)));
        }
      });
      const snaps = await Promise.all(docPromises);
      const all: Transaction[] = [];
      snaps.forEach(s => {
        if (s.exists() && Array.isArray(s.data()?.transactions)) {
          all.push(...s.data().transactions);
        }
      });
      return all;
    }
    return Array.isArray(data?.archivedTransactions) ? data.archivedTransactions : [];
  };

  const loadPaddyOpsFromCloudData = async (data: any): Promise<any> => {
    if (data?.formatVersion === 2 && typeof data?.partCount === 'number' && data.partCount > 0) {
      const snaps = await Promise.all(
        Array.from({ length: data.partCount }, (_, idx) =>
          getDoc(doc(db, "societies", `ilada_main_paddy_part_${idx}`))
        )
      );
      const rawJson = snaps.map(s => (s.exists() ? String(s.data()?.chunk || '') : '')).join('');
      return rawJson ? JSON.parse(rawJson) : {};
    }
    return data || {};
  };

  const loadSeasonFromCloudData = async (
    code: string,
    data: any
  ): Promise<{ profiles: PaddyFarmerProfile[]; tokens: PaddyTokenRecord[] }> => {
    if (
      data?.formatVersion === 2 ||
      typeof data?.profileChunkCount === 'number' ||
      typeof data?.tokenChunkCount === 'number'
    ) {
      const pCount = Number(data.profileChunkCount) || 0;
      const tCount = Number(data.tokenChunkCount) || 0;
      const [pSnaps, tSnaps] = await Promise.all([
        Promise.all(
          Array.from({ length: pCount }, (_, idx) =>
            getDoc(doc(db, "societies", `ilada_paddy_season_${code}_p_${idx}`))
          )
        ),
        Promise.all(
          Array.from({ length: tCount }, (_, idx) =>
            getDoc(doc(db, "societies", `ilada_paddy_season_${code}_t_${idx}`))
          )
        )
      ]);
      const profiles: PaddyFarmerProfile[] = [];
      const tokens: PaddyTokenRecord[] = [];
      pSnaps.forEach(s => {
        if (s.exists() && Array.isArray(s.data()?.items)) profiles.push(...s.data().items);
      });
      tSnaps.forEach(s => {
        if (s.exists() && Array.isArray(s.data()?.items)) tokens.push(...s.data().items);
      });
      return { profiles, tokens };
    }
    return {
      profiles: Array.isArray(data?.farmerProfiles) ? data.farmerProfiles : [],
      tokens: Array.isArray(data?.tokens) ? data.tokens : []
    };
  };

  const transactions = useMemo(() => {
    return [...activeTransactions, ...archivedTransactions];
  }, [activeTransactions, archivedTransactions]);

  const accessResolution = useMemo(() => {
    const previewMemberTargetId = devPreviewMemberId || members[0]?.id;
    const previewMemberTarget = members.find(m => m.id === previewMemberTargetId) || members[0];
    return resolveUserAccess({
      signedInEmail: currentUser?.email,
      signedInName: currentUser?.displayName,
      signedInPhoto: currentUser?.photoURL,
      authorizedUsers: settings.authorizedUsers,
      isLocalBypass: isLocalHost,
      devPreviewRole: isLocalHost ? devPreviewRole : null,
      devPreviewMemberId: isLocalHost ? previewMemberTarget?.id : undefined,
      devPreviewMemberNo: isLocalHost ? previewMemberTarget?.memberNo : undefined,
    });
  }, [
    currentUser?.email,
    currentUser?.displayName,
    currentUser?.photoURL,
    settings.authorizedUsers,
    isLocalHost,
    devPreviewRole,
    devPreviewMemberId,
    members,
  ]);

  const currentAccess = accessResolution.access;
  const isAuthenticated = Boolean(currentAccess);
  const accessDeniedInfo = accessResolution.deniedEmail
    ? {
        email: accessResolution.deniedEmail,
        reason: (accessResolution.reason === 'inactive' ? 'inactive' : 'not_authorized') as 'not_authorized' | 'inactive',
      }
    : null;

  // Firebase Auth State Listener + Google Redirect / Allowlist sync
  useEffect(() => {
    let active = true;
    let redirectCheckDone = false;
    let authStateDone = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const finishBootAuth = () => {
      if (active && redirectCheckDone && authStateDone) {
        setAuthLoading(false);
      }
    };

    Promise.race([
      checkGoogleRedirectResult(),
      new Promise<Awaited<ReturnType<typeof checkGoogleRedirectResult>>>((resolve) => {
        timerId = setTimeout(
          () => resolve({ user: null, errorCode: null, errorMessage: null, bouncedCrossOrigin: false }),
          6000
        );
      }),
    ])
      .then((outcome) => {
        if (timerId) clearTimeout(timerId);
        if (!active) return;
        if (outcome.user) {
          setCurrentUser(outcome.user);
          setAuthRedirectError(null);
        } else if (outcome.errorCode && !auth.currentUser) {
          setAuthRedirectError(
            formatAuthErrorMessage(outcome.errorCode, outcome.errorMessage, 'google')
          );
        }
      })
      .catch(() => null)
      .finally(() => {
        redirectCheckDone = true;
        finishBootAuth();
      });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setCurrentUser(user);
      if (user) {
        setAuthRedirectError(null);
        setCloudPermissionError(false);
        if (!isLocalHost && !isPrimaryAdminEmail(user.email) && navigator.onLine) {
          try {
            const snap = await Promise.race([
              getDoc(doc(db, "societies", "ilada_main")),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
            ]);
            if (active && snap && snap.exists()) {
              const data = snap.data();
              if (data.settings) {
                const mergedSettings = markCloudOriginated({ ...settingsRef.current, ...data.settings });
                settingsRef.current = mergedSettings;
                setSettings(mergedSettings);
              }
            }
          } catch (e) {
            console.warn('Allowlist check warning:', e);
          }
        }
      }
      authStateDone = true;
      finishBootAuth();
    });
    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
      unsubscribe();
    };
  }, [isLocalHost]);

  useEffect(() => {
    const root = window.document.documentElement;
    const effectiveTheme = localSettings.theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : localSettings.theme;

    root.classList.remove('light', 'dark');
    root.classList.add(effectiveTheme);
    localStorage.setItem('local_settings', JSON.stringify(localSettings));
  }, [localSettings]);

  useEffect(() => {
    const numeralMode = settings.appNumeralLanguage === 'en' ? 'en' : 'mr';
    const root = window.document.documentElement;
    root.setAttribute('data-numerals', numeralMode);
    root.style.setProperty('--app-numeral-font', numeralMode === 'mr' ? "'AppMarathiDigits'" : "'Nirmala UI'");
  }, [settings.appNumeralLanguage]);

  useEffect(() => {
    let retryCount = 0;
    const maxRetries = 3;
    const retryDelay = 2000;

    const setupListener = () => {
      const unsubCore = onSnapshot(doc(db, "societies", "ilada_main"), (docSnap) => {
        retryCount = 0;
        isInitialized.current = true;
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = Number(data.lastUpdated) || 0;
          if (shouldApplyRemoteSnapshot('core', cloudTS, myPushTimestampsRef.current, lastAppliedDocTsRef.current)) {
            lastAppliedDocTsRef.current['core'] = Math.max(0, cloudTS);
            if (cloudTS > lastCloudTimestamp.current) lastCloudTimestamp.current = cloudTS;
            if (data.meetings) setMeetings(markCloudOriginated(data.meetings));
            if (data.societyBanks) setSocietyBanks(markCloudOriginated(data.societyBanks));
            if (data.auditNotes) setAuditNotes(markCloudOriginated(data.auditNotes));
            if (data.officialLetters) setOfficialLetters(markCloudOriginated(data.officialLetters));
            if (data.settings) {
              const mergedSettings = markCloudOriginated({ ...settingsRef.current, ...data.settings });
              settingsRef.current = mergedSettings;
              setSettings(mergedSettings);
            }
          } else if (myPushTimestampsRef.current.has(cloudTS)) {
            lastAppliedDocTsRef.current['core'] = Math.max(lastAppliedDocTsRef.current['core'] || 0, cloudTS);
          }
          setIsCloudSynced(!hasPendingSyncWork(domainVersionsRef.current, syncedVersionsRef.current));
        }
      }, (error) => {
        console.warn('Firebase connection error (core):', error.code);
        if (error.code === 'permission-denied') {
          setCloudPermissionError(true);
          isInitialized.current = true;
        } else if (error.code === 'unavailable' || error.message.includes('ERR_CONNECTION_CLOSED')) {
          if (retryCount < maxRetries) {
            retryCount++;
            setTimeout(() => { setupListener(); }, retryDelay * retryCount);
          } else {
            isInitialized.current = true;
            setIsCloudSynced(false);
          }
        } else {
          isInitialized.current = true;
        }
      });

      const chunkUnsubs = Array.from({ length: MEMBER_CHUNK_SLOTS }, (_, chunkIndex) => chunkIndex).map(chunkIndex => 
        onSnapshot(doc(db, "societies", `ilada_main_members_${chunkIndex}`), (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            const cloudTS = Number(data.lastUpdated) || 0;
            const docKey = `members_${chunkIndex}`;
            if (shouldApplyRemoteSnapshot(docKey, cloudTS, myPushTimestampsRef.current, lastAppliedDocTsRef.current)) {
              lastAppliedDocTsRef.current[docKey] = Math.max(0, cloudTS);
              membersChunksRef.current[chunkIndex] = data.members || [];
              const allMembers = membersChunksRef.current.flat();
              if (allMembers.length > 0) {
                setMembers(markCloudOriginated(allMembers));
              }
            } else if (myPushTimestampsRef.current.has(cloudTS)) {
              lastAppliedDocTsRef.current[docKey] = Math.max(lastAppliedDocTsRef.current[docKey] || 0, cloudTS);
            }
          }
        }, (error) => { console.warn(`Firebase error (members chunk ${chunkIndex}):`, error.code); })
      );

      // Legacy fallback
      const unsubMembers = onSnapshot(doc(db, "societies", "ilada_main_members"), (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = Number(data.lastUpdated) || 0;
          if (shouldApplyRemoteSnapshot('members_legacy', cloudTS, myPushTimestampsRef.current, lastAppliedDocTsRef.current)) {
            lastAppliedDocTsRef.current['members_legacy'] = Math.max(0, cloudTS);
            // Only use legacy if chunks haven't loaded any members
            if (membersChunksRef.current.flat().length === 0 && data.members) {
              setMembers(markCloudOriginated(data.members));
            }
          } else if (myPushTimestampsRef.current.has(cloudTS)) {
            lastAppliedDocTsRef.current['members_legacy'] = Math.max(lastAppliedDocTsRef.current['members_legacy'] || 0, cloudTS);
          }
        }
      }, (error) => { console.warn('Firebase connection error (members):', error.code); });

      const unsubTxn = onSnapshot(doc(db, "societies", "ilada_main_txn"), async (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = Number(data.lastUpdated) || 0;
          if (shouldApplyRemoteSnapshot('txn', cloudTS, myPushTimestampsRef.current, lastAppliedDocTsRef.current)) {
            lastAppliedDocTsRef.current['txn'] = Math.max(0, cloudTS);
            try {
              const loadedTxns = await loadActiveTxnFromCloudData(data);
              setActiveTransactions(markCloudOriginated(loadedTxns));
            } catch (err) {
              console.warn('Error loading chunked active transactions:', err);
            }
          } else if (myPushTimestampsRef.current.has(cloudTS)) {
            lastAppliedDocTsRef.current['txn'] = Math.max(lastAppliedDocTsRef.current['txn'] || 0, cloudTS);
          }
        }
      }, (error) => { console.warn('Firebase connection error (txn):', error.code); });

      const unsubArchive = onSnapshot(doc(db, "societies", "ilada_main_txn_archive"), async (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = Number(data.lastUpdated) || 0;
          if (shouldApplyRemoteSnapshot('archive', cloudTS, myPushTimestampsRef.current, lastAppliedDocTsRef.current)) {
            lastAppliedDocTsRef.current['archive'] = Math.max(0, cloudTS);
            try {
              const loadedArchive = await loadArchiveFromCloudData(data);
              setArchivedTransactions(markCloudOriginated(loadedArchive));
            } catch (err) {
              console.warn('Error loading year-wise archived transactions:', err);
            }
          } else if (myPushTimestampsRef.current.has(cloudTS)) {
            lastAppliedDocTsRef.current['archive'] = Math.max(lastAppliedDocTsRef.current['archive'] || 0, cloudTS);
          }
        }
      }, (error) => { console.warn('Firebase connection error (archive):', error.code); });

      const unsubPaddy = onSnapshot(doc(db, "societies", "ilada_main_paddy"), async (docSnap) => {
        if (docSnap.exists()) {
          const rawMeta = docSnap.data();
          const cloudTS = Number(rawMeta.lastUpdated) || 0;
          if (shouldApplyRemoteSnapshot('paddyOps', cloudTS, myPushTimestampsRef.current, lastAppliedDocTsRef.current)) {
            lastAppliedDocTsRef.current['paddyOps'] = Math.max(0, cloudTS);
            try {
              const data = await loadPaddyOpsFromCloudData(rawMeta);
              if (data.paddyPurchases) setPaddyPurchases(markCloudOriginated(data.paddyPurchases));
              if (data.paddySeasons) setPaddySeasons(markCloudOriginated(data.paddySeasons));
              if (data.dispatches) setDispatches(markCloudOriginated(data.dispatches));
              if (data.paddyDOs) setPaddyDOs(markCloudOriginated(data.paddyDOs));
              if (data.inventoryAdjustments) setInventoryAdjustments(markCloudOriginated(data.inventoryAdjustments));
              if (data.staffSalaries) setStaffSalaries(markCloudOriginated(data.staffSalaries));
              if (data.nclRecords) setNclRecords(markCloudOriginated(data.nclRecords));
              if (data.customRegisters) setCustomRegisters(markCloudOriginated(data.customRegisters));
              if (data.paddyNotices) setPaddyNotices(markCloudOriginated(data.paddyNotices));
              if (data.paddyCommissionConfigs) setPaddyCommissionConfigs(markCloudOriginated(data.paddyCommissionConfigs));
              if (data.paddySocietyBills) setPaddySocietyBills(markCloudOriginated(data.paddySocietyBills));
            } catch (err) {
              console.warn('Error loading chunked paddy ops:', err);
            }
          } else if (myPushTimestampsRef.current.has(cloudTS)) {
            lastAppliedDocTsRef.current['paddyOps'] = Math.max(lastAppliedDocTsRef.current['paddyOps'] || 0, cloudTS);
          }
        }
      }, (error) => { console.warn('Firebase connection error (paddy):', error.code); });

      return () => { unsubCore(); chunkUnsubs.forEach(u => u()); unsubMembers(); unsubTxn(); unsubArchive(); unsubPaddy(); };
    };

    const unsubscribe = setupListener();
    return () => unsubscribe();
  }, [currentUser?.uid]);

  // Real-time Login Session History & Remote Logout Listener (isolated in `ilada_sessions`)
  const persistLoginSessionsToCloud = async (nextSessions: LoginSessionRecord[]) => {
    const cleaned = pruneAndSortLoginSessions(nextSessions);
    loginSessionsRef.current = cleaned;
    setLoginSessions(cleaned);
    safeLocalStorageSet(LOGIN_SESSIONS_LOCAL_KEY, JSON.stringify(cleaned));
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      await setDoc(
        doc(db, 'societies', 'ilada_sessions'),
        JSON.parse(JSON.stringify({ sessions: cleaned, lastUpdated: Date.now() }))
      );
    } catch (err) {
      console.warn('Login sessions cloud sync warning:', err);
    }
  };

  useEffect(() => {
    if (!isAuthenticated || !currentAccess) return;
    let cancelled = false;

    const triggerRemoteForcedLogout = async () => {
      if (isHandlingRemoteRevokeRef.current) return;
      isHandlingRemoteRevokeRef.current = true;
      const rotatedId = rotateActiveSessionId();
      currentSessionIdRef.current = rotatedId;
      setCurrentSessionId(rotatedId);
      lastSessionHeartbeatRef.current = 0;

      showAppToast(
        'इतर डिव्हाइसवरून हा सेशन लॉगआउट करण्यात आला आहे. सुरक्षिततेसाठी कृपया पुन्हा लॉगिन करा.',
        'warning',
        'रिमोट लॉगआउट'
      );

      try {
        if (isLocalHost && !currentUser) {
          setDevPreviewRole('logged_out');
        } else {
          setDevPreviewRole(null);
          if (Capacitor.isNativePlatform()) {
            await SocialLogin.logout({ provider: 'google' }).catch(() => {});
          }
          await signOutUser();
        }
      } finally {
        setTimeout(() => {
          isHandlingRemoteRevokeRef.current = false;
        }, 1500);
      }
    };

    const ensureCurrentSessionRegistered = async (remoteSessions: LoginSessionRecord[], forceRefresh = false) => {
      if (cancelled || isHandlingRemoteRevokeRef.current) return;
      const sid = currentSessionIdRef.current;
      if (isSessionRevoked(remoteSessions, sid)) {
        await triggerRemoteForcedLogout();
        return;
      }

      const existing = remoteSessions.find(s => s.sessionId === sid);
      const now = Date.now();
      const customLbl = getStoredCustomDeviceLabel();
      const needsModelUpgrade = Boolean(deviceMetaRef.current.deviceModel && existing && !existing.deviceModel);
      const needsIdentityUpdate =
        !existing ||
        existing.userEmail !== currentAccess.email ||
        existing.role !== currentAccess.role ||
        existing.status !== 'active' ||
        needsModelUpgrade;
      const needsHeartbeat =
        existing &&
        now - Math.max(existing.lastSeenAt || 0, lastSessionHeartbeatRef.current) >= SESSION_HEARTBEAT_INTERVAL_MS;

      if (!forceRefresh && !needsIdentityUpdate && !needsHeartbeat) return;

      lastSessionHeartbeatRef.current = now;
      const nextRec = buildSessionRecord({
        sessionId: sid,
        userEmail: currentAccess.email,
        displayName: currentAccess.displayName,
        role: currentAccess.role,
        meta: deviceMetaRef.current,
        customLabel: customLbl || undefined,
        existing,
        now
      });
      const updatedList = upsertLoginSession(remoteSessions, nextRec);
      await persistLoginSessionsToCloud(updatedList);
    };

    detectLiveDeviceMetadata(Capacitor.isNativePlatform()).then(meta => {
      if (cancelled) return;
      const hadModel = Boolean(deviceMetaRef.current.deviceModel);
      deviceMetaRef.current = meta;
      if (meta.deviceModel && !hadModel) {
        ensureCurrentSessionRegistered(loginSessionsRef.current, true);
      }
    });

    const unsubSessions = onSnapshot(
      doc(db, 'societies', 'ilada_sessions'),
      (docSnap) => {
        if (cancelled) return;
        const remoteList: LoginSessionRecord[] =
          docSnap.exists() && Array.isArray(docSnap.data()?.sessions)
            ? docSnap.data().sessions
            : [];
        const sorted = pruneAndSortLoginSessions(remoteList);
        loginSessionsRef.current = sorted;
        setLoginSessions(sorted);
        safeLocalStorageSet(LOGIN_SESSIONS_LOCAL_KEY, JSON.stringify(sorted));

        if (isSessionRevoked(sorted, currentSessionIdRef.current)) {
          triggerRemoteForcedLogout();
          return;
        }
        ensureCurrentSessionRegistered(sorted);
      },
      (error) => {
        console.warn('Login sessions listener warning:', error.code);
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          ensureCurrentSessionRegistered(loginSessionsRef.current);
        }
      }
    );

    const heartbeatTimer = setInterval(() => {
      ensureCurrentSessionRegistered(loginSessionsRef.current);
    }, SESSION_HEARTBEAT_INTERVAL_MS);

    return () => {
      cancelled = true;
      unsubSessions();
      clearInterval(heartbeatTimer);
    };
  }, [isAuthenticated, currentAccess?.email, currentAccess?.role, currentUser?.uid, isLocalHost]);

  // Season-isolated & auto-sharded Firestore listeners for Farmer Profiles & Paddy Tokens
  const seasonCodesKey = useMemo(() => {
    const codes = new Set<string>();
    paddySeasons.forEach(s => { if (s.code) codes.add(sanitizeSeasonCode(s.code)); });
    if (settings.paddySettings?.currentSeason) codes.add(sanitizeSeasonCode(settings.paddySettings.currentSeason));
    rawPaddyFarmerProfiles.forEach(p => { if (p.season) codes.add(sanitizeSeasonCode(p.season)); });
    rawPaddyTokens.forEach(t => { if (t.season) codes.add(sanitizeSeasonCode(t.season)); });
    return Array.from(codes).sort().join(',');
  }, [paddySeasons, settings.paddySettings?.currentSeason, rawPaddyFarmerProfiles.length, rawPaddyTokens.length]);

  useEffect(() => {
    const codes = seasonCodesKey ? seasonCodesKey.split(',').filter(Boolean) : [];
    if (codes.length === 0) return;

    const unsubs = codes.map(code =>
      onSnapshot(doc(db, "societies", `ilada_paddy_season_${code}`), async (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = Number(data.lastUpdated) || 0;
          const docKey = `season_${code}`;
          if (shouldApplyRemoteSnapshot(docKey, cloudTS, myPushTimestampsRef.current, lastAppliedDocTsRef.current)) {
            lastAppliedDocTsRef.current[docKey] = Math.max(0, cloudTS);
            try {
              const loaded = await loadSeasonFromCloudData(code, data);
              const nextProfiles = markCloudOriginated([
                ...rawProfilesRef.current.filter(p => sanitizeSeasonCode(p.season) !== code),
                ...loaded.profiles
              ]);
              const nextTokens = markCloudOriginated([
                ...rawTokensRef.current.filter(t => sanitizeSeasonCode(t.season) !== code),
                ...loaded.tokens
              ]);
              rawProfilesRef.current = nextProfiles;
              rawTokensRef.current = nextTokens;
              setRawPaddyFarmerProfiles(nextProfiles);
              setRawPaddyTokens(nextTokens);
            } catch (err) {
              console.warn(`Error loading sharded paddy season ${code}:`, err);
            }
          } else if (myPushTimestampsRef.current.has(cloudTS)) {
            lastAppliedDocTsRef.current[docKey] = Math.max(lastAppliedDocTsRef.current[docKey] || 0, cloudTS);
          }
        }
      }, (error) => { console.warn(`Firebase connection error (paddy season ${code}):`, error.code); })
    );

    return () => { unsubs.forEach(u => u()); };
  }, [seasonCodesKey, currentUser?.uid]);

  const pushSnapshotToCloud = async (snapData?: {
    settings: AppSettings;
    members: Member[];
    activeTransactions: Transaction[];
    archivedTransactions?: Transaction[];
    meetings: Meeting[];
    paddyPurchases: PaddyPurchaseRecord[];
    paddySeasons: PaddySeason[];
    dispatches: DispatchRecord[];
    paddyDOs: PaddyDO[];
    inventoryAdjustments: InventoryAdjustment[];
    staffSalaries: StaffSalary[];
    nclRecords: NclRecord[];
    customRegisters: CustomRegister[];
    paddyNotices?: PaddyNoticeRecord[];
    paddyCommissionConfigs: PaddyCommissionConfig[];
    paddySocietyBills: PaddySocietyBill[];
    paddyFarmerProfiles: PaddyFarmerProfile[];
    paddyTokens: PaddyTokenRecord[];
    societyBanks: SocietyBank[];
    auditNotes: AuditNote[];
    officialLetters: OfficialLetterRecord[];
    includeArchive?: boolean;
    domains?: SyncDomainKey[];
    seasonCodes?: string[];
  }) => {
    const fallback = latestTrackedStateRef.current;
    const d = snapData || {
      settings: fallback.settings,
      members: fallback.members,
      activeTransactions: fallback.activeTransactions,
      archivedTransactions: fallback.archivedTransactions,
      meetings: fallback.meetings,
      paddyPurchases: fallback.paddyPurchases,
      paddySeasons: fallback.paddySeasons,
      dispatches: fallback.dispatches,
      paddyDOs: fallback.paddyDOs,
      inventoryAdjustments: fallback.inventoryAdjustments,
      staffSalaries: fallback.staffSalaries,
      nclRecords: fallback.nclRecords,
      customRegisters: fallback.customRegisters,
      paddyNotices: fallback.paddyNotices,
      paddyCommissionConfigs: fallback.paddyCommissionConfigs,
      paddySocietyBills: fallback.paddySocietyBills,
      paddyFarmerProfiles: fallback.rawPaddyFarmerProfiles,
      paddyTokens: fallback.rawPaddyTokens,
      societyBanks: fallback.societyBanks,
      auditNotes: fallback.auditNotes,
      officialLetters: fallback.officialLetters,
      includeArchive: false,
      domains: undefined as SyncDomainKey[] | undefined,
      seasonCodes: undefined as string[] | undefined
    };

    const allowedDomains = Array.isArray(d.domains) ? new Set<SyncDomainKey>(d.domains) : null;
    const allowedSeasons = Array.isArray(d.seasonCodes)
      ? new Set<string>(d.seasonCodes.map(c => sanitizeSeasonCode(c)))
      : null;

    const shouldPushCore = Boolean(currentAccess?.isAdmin && (!allowedDomains || allowedDomains.has('core')));
    const shouldPushMembers = !allowedDomains || allowedDomains.has('members');
    const shouldPushTxn = !allowedDomains || allowedDomains.has('txn');
    const shouldPushPaddyOps = !allowedDomains || allowedDomains.has('paddyOps');
    const shouldPushArchive =
      (Boolean(d.includeArchive) || Boolean(allowedDomains?.has('archive'))) &&
      Array.isArray(d.archivedTransactions);

    const timestamp = nextMonotonicPushTimestamp();
    const sanitize = (data: any) => JSON.parse(JSON.stringify(data));

    const syncPromises: Promise<any>[] = [];

    if (shouldPushCore) {
      let settingsToSync = { ...d.settings };
      if (!d.settings.interestRatesLocked) {
        const { firstYearInterestRate, subsequentYearInterestRate, ...restSettings } = settingsToSync;
        settingsToSync = restSettings;
      }
      const coreDoc = sanitize({
        settings: settingsToSync,
        societyBanks: d.societyBanks,
        meetings: d.meetings,
        auditNotes: d.auditNotes,
        officialLetters: d.officialLetters,
        lastUpdated: timestamp
      });
      lastAppliedDocTsRef.current['core'] = timestamp;
      syncPromises.push(setDoc(doc(db, "societies", "ilada_main"), coreDoc));
    }

    if (shouldPushMembers) {
      const totalMemberChunksNeeded = Math.max(5, Math.min(MEMBER_CHUNK_SLOTS, Math.ceil(d.members.length / MEMBER_CHUNK_SIZE)));
      for (let i = 0; i < totalMemberChunksNeeded; i++) {
        const chunk = d.members.slice(i * MEMBER_CHUNK_SIZE, (i + 1) * MEMBER_CHUNK_SIZE);
        lastAppliedDocTsRef.current[`members_${i}`] = timestamp;
        syncPromises.push(
          setDoc(doc(db, "societies", `ilada_main_members_${i}`), sanitize({ members: chunk, lastUpdated: timestamp }))
        );
      }
    }

    if (shouldPushTxn) {
      const syncActiveTxnDoc = async () => {
        const cleanTxns = sanitize(d.activeTransactions);
        const inlinePayload = { transactions: cleanTxns, lastUpdated: timestamp };
        lastAppliedDocTsRef.current['txn'] = timestamp;
        if (getUtf8ByteLength(inlinePayload) <= INLINE_DOC_THRESHOLD_BYTES) {
          await setDoc(doc(db, "societies", "ilada_main_txn"), inlinePayload);
          return;
        }
        const chunks = chunkArrayByByteBudget<Transaction>(cleanTxns, SAFE_CHUNK_BUDGET_BYTES);
        await Promise.all(
          chunks.map((chunk, idx) =>
            setDoc(doc(db, "societies", `ilada_main_txn_c_${idx}`), {
              chunkIndex: idx,
              transactions: chunk,
              lastUpdated: timestamp
            })
          )
        );
        await setDoc(doc(db, "societies", "ilada_main_txn"), {
          formatVersion: 2,
          chunkCount: chunks.length,
          totalCount: cleanTxns.length,
          lastUpdated: timestamp
        });
      };
      syncPromises.push(syncActiveTxnDoc());
    }

    if (shouldPushArchive) {
      const syncArchiveTxnDocs = async (archivedList: Transaction[], fyStart?: string) => {
        const fyMap = new Map<string, Transaction[]>();
        archivedList.forEach(t => {
          const fyKey = getFinancialYearKeyFromDate(t.date, fyStart);
          const arr = fyMap.get(fyKey) || [];
          arr.push(t);
          fyMap.set(fyKey, arr);
        });

        const yearsMeta: Array<{ fyKey: string; fyLabel: string; chunkCount: number; count: number; sizeBytes: number }> = [];
        const chunkWrites: Promise<void>[] = [];

        Array.from(fyMap.keys()).sort().forEach(fyKey => {
          const yrTxns = sanitize(fyMap.get(fyKey) || []);
          const fyLabel = formatFyKeyLabel(fyKey);
          const chunks = chunkArrayByByteBudget<Transaction>(yrTxns, SAFE_CHUNK_BUDGET_BYTES);
          yearsMeta.push({
            fyKey,
            fyLabel,
            chunkCount: chunks.length,
            count: yrTxns.length,
            sizeBytes: getUtf8ByteLength(yrTxns)
          });
          chunks.forEach((chunk, idx) => {
            chunkWrites.push(
              setDoc(doc(db, "societies", `ilada_main_txn_archive_${fyKey}_c_${idx}`), {
                fyKey,
                fyLabel,
                chunkIndex: idx,
                transactions: chunk,
                lastUpdated: timestamp
              })
            );
          });
        });

        await Promise.all(chunkWrites);
        lastAppliedDocTsRef.current['archive'] = timestamp;
        await setDoc(doc(db, "societies", "ilada_main_txn_archive"), {
          formatVersion: 2,
          yearsMeta,
          totalCount: archivedList.length,
          archivedTransactions: [],
          lastUpdated: timestamp
        });
      };
      syncPromises.push(syncArchiveTxnDocs(d.archivedTransactions, d.settings?.financialYearStart));
    }

    if (shouldPushPaddyOps) {
      const syncPaddyOpsDoc = async () => {
        const paddyOpsObj = sanitize({
          paddyPurchases: d.paddyPurchases,
          paddySeasons: d.paddySeasons,
          dispatches: d.dispatches,
          paddyDOs: d.paddyDOs,
          inventoryAdjustments: d.inventoryAdjustments,
          staffSalaries: d.staffSalaries,
          nclRecords: d.nclRecords,
          customRegisters: d.customRegisters,
          paddyNotices: d.paddyNotices || [],
          paddyCommissionConfigs: d.paddyCommissionConfigs,
          paddySocietyBills: d.paddySocietyBills
        });
        const jsonStr = JSON.stringify(paddyOpsObj);
        lastAppliedDocTsRef.current['paddyOps'] = timestamp;
        if (getUtf8ByteLength(jsonStr) <= INLINE_DOC_THRESHOLD_BYTES) {
          await setDoc(doc(db, "societies", "ilada_main_paddy"), { ...paddyOpsObj, lastUpdated: timestamp });
          return;
        }
        const parts = splitStringByUtf8Bytes(jsonStr, SAFE_CHUNK_BUDGET_BYTES);
        await Promise.all(
          parts.map((part, idx) =>
            setDoc(doc(db, "societies", `ilada_main_paddy_part_${idx}`), {
              partIndex: idx,
              chunk: part,
              lastUpdated: timestamp
            })
          )
        );
        await setDoc(doc(db, "societies", "ilada_main_paddy"), {
          formatVersion: 2,
          partCount: parts.length,
          payloadBytes: getUtf8ByteLength(jsonStr),
          lastUpdated: timestamp
        });
      };
      syncPromises.push(syncPaddyOpsDoc());
    }

    const shouldCheckSeasons = !allowedSeasons || allowedSeasons.size > 0;
    if (shouldCheckSeasons) {
      const seasonCodesToSync = new Set<string>();
      if (allowedSeasons) {
        allowedSeasons.forEach(c => { if (c) seasonCodesToSync.add(c); });
      } else {
        d.paddySeasons.forEach(s => { if (s.code) seasonCodesToSync.add(sanitizeSeasonCode(s.code)); });
        if (d.settings.paddySettings?.currentSeason) seasonCodesToSync.add(sanitizeSeasonCode(d.settings.paddySettings.currentSeason));
        d.paddyFarmerProfiles.forEach(p => { if (p.season) seasonCodesToSync.add(sanitizeSeasonCode(p.season)); });
        d.paddyTokens.forEach(t => { if (t.season) seasonCodesToSync.add(sanitizeSeasonCode(t.season)); });
      }

      const currentSeasonCode = sanitizeSeasonCode(d.settings.paddySettings?.currentSeason);
      seasonCodesToSync.forEach(code => {
        const seasonProfilesRaw = d.paddyFarmerProfiles.filter(p => sanitizeSeasonCode(p.season) === code);
        const seasonTokensRaw = d.paddyTokens.filter(t => sanitizeSeasonCode(t.season) === code);
        if (seasonProfilesRaw.length > 0 || seasonTokensRaw.length > 0 || code === currentSeasonCode || allowedSeasons?.has(code)) {
          const compacted = compactPaddySeasonForStorage(
            sanitize(seasonProfilesRaw),
            sanitize(seasonTokensRaw),
            d.members
          );
          const profileChunks = chunkArrayByByteBudget<PaddyFarmerProfile>(compacted.profiles, SAFE_CHUNK_BUDGET_BYTES);
          const tokenChunks = chunkArrayByByteBudget<PaddyTokenRecord>(compacted.tokens, SAFE_CHUNK_BUDGET_BYTES);

          const syncSingleSeason = async () => {
            await Promise.all([
              ...profileChunks.map((items, idx) =>
                setDoc(doc(db, "societies", `ilada_paddy_season_${code}_p_${idx}`), sanitize({
                  season: code,
                  chunkIndex: idx,
                  items,
                  lastUpdated: timestamp
                }))
              ),
              ...tokenChunks.map((items, idx) =>
                setDoc(doc(db, "societies", `ilada_paddy_season_${code}_t_${idx}`), sanitize({
                  season: code,
                  chunkIndex: idx,
                  items,
                  lastUpdated: timestamp
                }))
              )
            ]);
            lastAppliedDocTsRef.current[`season_${code}`] = timestamp;
            await setDoc(doc(db, "societies", `ilada_paddy_season_${code}`), sanitize({
              season: code,
              formatVersion: 2,
              profileChunkCount: profileChunks.length,
              tokenChunkCount: tokenChunks.length,
              profileCount: compacted.profiles.length,
              tokenCount: compacted.tokens.length,
              rawBytes: compacted.rawBytes,
              compactBytes: compacted.compactBytes,
              lastUpdated: timestamp
            }));
          };
          syncPromises.push(syncSingleSeason());
        }
      });
    }

    if (syncPromises.length === 0) return;
    lastCloudTimestamp.current = timestamp;
    await Promise.all(syncPromises);
  };

  const getAllTrackedSeasonCodes = (): string[] => {
    const snap = latestTrackedStateRef.current;
    const set = new Set<string>();
    snap.paddySeasons.forEach(s => { if (s.code) set.add(sanitizeSeasonCode(s.code)); });
    if (snap.settings.paddySettings?.currentSeason) {
      set.add(sanitizeSeasonCode(snap.settings.paddySettings.currentSeason));
    }
    snap.rawPaddyFarmerProfiles.forEach(p => { if (p.season) set.add(sanitizeSeasonCode(p.season)); });
    snap.rawPaddyTokens.forEach(t => { if (t.season) set.add(sanitizeSeasonCode(t.season)); });
    return Array.from(set);
  };

  const syncToCloud = async () => {
    if (syncDebounceTimerRef.current) {
      clearTimeout(syncDebounceTimerRef.current);
      syncDebounceTimerRef.current = null;
    }
    if (!isInitialized.current || !navigator.onLine || isRestoring.current) return;
    if (!currentAccess || !currentAccess.canCreate) return;
    if (isSyncingRef.current) {
      pendingResyncAfterFlightRef.current = true;
      return;
    }

    const forceIfPendingFlag = !isCloudSyncedRef.current;
    const { domains, seasonCodes, attemptVersions } = selectPendingSyncWork(
      domainVersionsRef.current,
      syncedVersionsRef.current,
      forceIfPendingFlag,
      getAllTrackedSeasonCodes()
    );

    if (domains.length === 0 && seasonCodes.length === 0) {
      setIsCloudSynced(true);
      setCloudPermissionError(false);
      return;
    }

    isSyncingRef.current = true;
    setIsSyncing(true);
    try {
      const snap = latestTrackedStateRef.current;
      await pushSnapshotToCloud({
        ...snap,
        paddyFarmerProfiles: snap.rawPaddyFarmerProfiles,
        paddyTokens: snap.rawPaddyTokens,
        includeArchive: domains.includes('archive'),
        domains,
        seasonCodes
      });
      syncedVersionsRef.current = markVersionsSynced(syncedVersionsRef.current, attemptVersions);
      const stillPending = hasPendingSyncWork(domainVersionsRef.current, syncedVersionsRef.current);
      setIsCloudSynced(!stillPending);
      if (stillPending) {
        pendingResyncAfterFlightRef.current = true;
      }
      setCloudPermissionError(false);
    } catch (e: any) {
      console.error("Cloud Sync Failed: ", e);
      if (e.code === 'permission-denied') setCloudPermissionError(true);
      setIsCloudSynced(false);
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
      if (pendingResyncAfterFlightRef.current && navigator.onLine && !isRestoring.current) {
        pendingResyncAfterFlightRef.current = false;
        syncDebounceTimerRef.current = setTimeout(() => {
          latestSyncToCloudRef.current();
        }, 250);
      }
    }
  };
  const latestSyncToCloudRef = useRef(syncToCloud);
  latestSyncToCloudRef.current = syncToCloud;

  const restoreFromCloud = async (): Promise<boolean> => {
    if (currentAccess && !currentAccess.isAdmin && !isLocalHost) {
      showAppToast('Cloud Restore फक्त Admin करू शकतात.', 'error', 'प्रवेश नाकारला');
      return false;
    }
    if (!navigator.onLine) {
      showAppToast('इंटरनेट कनेक्शन उपलब्ध नाही. कृपया इंटरनेट तपासा.', 'error', 'ऑफलाईन');
      return false;
    }

    const withRestoreTimeout = <T,>(promise: Promise<T>, label: string, ms = 30000): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
          const err: any = new Error(`${label} timeout (${Math.round(ms / 1000)}s)`);
          err.code = 'timeout';
          reject(err);
        }, ms);
        promise.then(
          (val) => { clearTimeout(timer); resolve(val); },
          (err) => { clearTimeout(timer); reject(err); }
        );
      });

    try {
      // Force Firestore out of offline backoff if the mobile WebView/Custom Tab stalled
      await withRestoreTimeout(enableNetwork(db), 'enableNetwork', 5000).catch(() => {});

      const chunkPromises = Array.from({ length: MEMBER_CHUNK_SLOTS }, (_, i) =>
        getDoc(doc(db, "societies", `ilada_main_members_${i}`))
      );

      const [coreSnap, membersSnap, txnSnap, archiveSnap, paddySnap, ...chunkSnaps] = await withRestoreTimeout(
        Promise.all([
          getDoc(doc(db, "societies", "ilada_main")),
          getDoc(doc(db, "societies", "ilada_main_members")), // legacy
          getDoc(doc(db, "societies", "ilada_main_txn")),
          getDoc(doc(db, "societies", "ilada_main_txn_archive")),
          getDoc(doc(db, "societies", "ilada_main_paddy")),
          ...chunkPromises
        ]),
        'Firebase Restore'
      );

      isRestoring.current = true;
      let restoredSettings = settings;
      let hasAnyData = false;

      if (coreSnap.exists()) {
        hasAnyData = true;
        const data = coreSnap.data();
        lastAppliedDocTsRef.current['core'] = Math.max(0, Number(data.lastUpdated) || 0);
        const banks = data.societyBanks || [];
        const mtgs = data.meetings || [];
        const notes = data.auditNotes || [];
        const letters = data.officialLetters || [];
        setSocietyBanks(markCloudOriginated(banks));
        setMeetings(markCloudOriginated(mtgs));
        setAuditNotes(markCloudOriginated(notes));
        setOfficialLetters(markCloudOriginated(letters));
        safeLocalStorageSet('societyBanks', JSON.stringify(banks));
        safeLocalStorageSet('meetings', JSON.stringify(mtgs));
        safeLocalStorageSet('auditNotes', JSON.stringify(notes));
        safeLocalStorageSet('officialLetters', JSON.stringify(letters));
        if (data.settings) {
          const markedSettings = markCloudOriginated(data.settings);
          settingsRef.current = markedSettings;
          setSettings(markedSettings);
          restoredSettings = markedSettings;
          safeLocalStorageSet('settings', JSON.stringify(data.settings));
        }
      }

      let loadedChunkedMembers: Member[] = [];
      chunkSnaps.forEach((snap, idx) => {
        if (snap.exists()) {
          const data = snap.data();
          lastAppliedDocTsRef.current[`members_${idx}`] = Math.max(0, Number(data.lastUpdated) || 0);
          if (data.members) {
            membersChunksRef.current[idx] = data.members;
            loadedChunkedMembers = [...loadedChunkedMembers, ...data.members];
          }
        }
      });

      let finalMembers = members;
      if (loadedChunkedMembers.length > 0) {
        hasAnyData = true;
        finalMembers = loadedChunkedMembers;
        setMembers(markCloudOriginated(loadedChunkedMembers));
        safeLocalStorageSet('members', JSON.stringify(loadedChunkedMembers));
      } else if (membersSnap.exists()) {
        hasAnyData = true;
        const data = membersSnap.data();
        lastAppliedDocTsRef.current['members_legacy'] = Math.max(0, Number(data.lastUpdated) || 0);
        finalMembers = data.members || [];
        setMembers(markCloudOriginated(finalMembers));
        safeLocalStorageSet('members', JSON.stringify(finalMembers));
      }

      if (txnSnap.exists()) {
        hasAnyData = true;
        const txnData = txnSnap.data();
        lastAppliedDocTsRef.current['txn'] = Math.max(0, Number(txnData.lastUpdated) || 0);
        const loadedTxns = await withRestoreTimeout(loadActiveTxnFromCloudData(txnData), 'Active Transactions');
        setActiveTransactions(markCloudOriginated(loadedTxns));
        safeLocalStorageSet('transactions', JSON.stringify(loadedTxns));
      }
      if (archiveSnap.exists()) {
        hasAnyData = true;
        const arcData = archiveSnap.data();
        lastAppliedDocTsRef.current['archive'] = Math.max(0, Number(arcData.lastUpdated) || 0);
        const loadedArchive = await withRestoreTimeout(loadArchiveFromCloudData(arcData), 'Archived Transactions');
        setArchivedTransactions(markCloudOriginated(loadedArchive));
        safeLocalStorageSet('archived_transactions', JSON.stringify(loadedArchive));
      }
      let restoredSeasons = paddySeasons;
      if (paddySnap.exists()) {
        hasAnyData = true;
        const paddyRaw = paddySnap.data();
        lastAppliedDocTsRef.current['paddyOps'] = Math.max(0, Number(paddyRaw.lastUpdated) || 0);
        const data = await withRestoreTimeout(loadPaddyOpsFromCloudData(paddyRaw), 'Paddy Data');
        const nextPurchases = data.paddyPurchases || [];
        const nextDispatches = data.dispatches || [];
        const nextDOs = data.paddyDOs || [];
        const nextInv = data.inventoryAdjustments || [];
        const nextSalaries = data.staffSalaries || [];
        const nextNcl = data.nclRecords || [];
        const nextRegisters = data.customRegisters || [];
        const nextNotices = data.paddyNotices || [];
        const nextConfigs = data.paddyCommissionConfigs || [];
        const nextBills = data.paddySocietyBills || [];
        setPaddyPurchases(markCloudOriginated(nextPurchases));
        safeLocalStorageSet('paddyPurchases', JSON.stringify(nextPurchases));
        if (data.paddySeasons) {
          const ms = markCloudOriginated(data.paddySeasons);
          setPaddySeasons(ms);
          restoredSeasons = ms;
          safeLocalStorageSet('paddySeasons', JSON.stringify(data.paddySeasons));
        }
        setDispatches(markCloudOriginated(nextDispatches));
        setPaddyDOs(markCloudOriginated(nextDOs));
        setInventoryAdjustments(markCloudOriginated(nextInv));
        setStaffSalaries(markCloudOriginated(nextSalaries));
        setNclRecords(markCloudOriginated(nextNcl));
        setCustomRegisters(markCloudOriginated(nextRegisters));
        setPaddyNotices(markCloudOriginated(nextNotices));
        setPaddyCommissionConfigs(markCloudOriginated(nextConfigs));
        setPaddySocietyBills(markCloudOriginated(nextBills));
        safeLocalStorageSet('dispatches', JSON.stringify(nextDispatches));
        safeLocalStorageSet('paddyDOs', JSON.stringify(nextDOs));
        safeLocalStorageSet('inventoryAdjustments', JSON.stringify(nextInv));
        safeLocalStorageSet('staffSalaries', JSON.stringify(nextSalaries));
        safeLocalStorageSet('nclRecords', JSON.stringify(nextNcl));
        safeLocalStorageSet('customRegisters', JSON.stringify(nextRegisters));
        safeLocalStorageSet('paddyNotices', JSON.stringify(nextNotices));
        safeLocalStorageSet('paddyCommissionConfigs', JSON.stringify(nextConfigs));
        safeLocalStorageSet('paddySocietyBills', JSON.stringify(nextBills));
      }

      // Restore season-isolated & sharded farmer profiles + tokens
      const seasonCodes = new Set<string>();
      (restoredSeasons || []).forEach((s: PaddySeason) => { if (s.code) seasonCodes.add(sanitizeSeasonCode(s.code)); });
      if (restoredSettings?.paddySettings?.currentSeason) {
        seasonCodes.add(sanitizeSeasonCode(restoredSettings.paddySettings.currentSeason));
      }
      rawPaddyFarmerProfiles.forEach(p => { if (p.season) seasonCodes.add(sanitizeSeasonCode(p.season)); });
      rawPaddyTokens.forEach(t => { if (t.season) seasonCodes.add(sanitizeSeasonCode(t.season)); });
      if (seasonCodes.size > 0) {
        const codesArr = Array.from(seasonCodes);
        const seasonSnaps = await withRestoreTimeout(
          Promise.all(codesArr.map(code => getDoc(doc(db, "societies", `ilada_paddy_season_${code}`)))),
          'Paddy Seasons'
        );
        const restoredProfiles: PaddyFarmerProfile[] = [];
        const restoredTokens: PaddyTokenRecord[] = [];
        const seasonDataList = await withRestoreTimeout(
          Promise.all(
            seasonSnaps.map((snap, idx) => {
              if (snap.exists()) {
                lastAppliedDocTsRef.current[`season_${codesArr[idx]}`] = Math.max(0, Number(snap.data().lastUpdated) || 0);
                return loadSeasonFromCloudData(codesArr[idx], snap.data());
              }
              return Promise.resolve({ profiles: [], tokens: [] });
            })
          ),
          'Paddy Season Chunks'
        );
        seasonDataList.forEach(loaded => {
          if (loaded.profiles.length > 0) restoredProfiles.push(...loaded.profiles);
          if (loaded.tokens.length > 0) restoredTokens.push(...loaded.tokens);
        });
        const markedProfiles = markCloudOriginated(restoredProfiles);
        const markedTokens = markCloudOriginated(restoredTokens);
        rawProfilesRef.current = markedProfiles;
        rawTokensRef.current = markedTokens;
        setRawPaddyFarmerProfiles(markedProfiles);
        setRawPaddyTokens(markedTokens);
        const compactedForLocal = compactPaddySeasonForStorage(restoredProfiles, restoredTokens, finalMembers);
        safeLocalStorageSet('paddyFarmerProfiles', JSON.stringify(compactedForLocal.profiles));
        safeLocalStorageSet('paddyTokens', JSON.stringify(compactedForLocal.tokens));
      }

      syncedVersionsRef.current = {
        ...domainVersionsRef.current,
        seasons: { ...domainVersionsRef.current.seasons }
      };
      isRestoring.current = false;

      if (!hasAnyData) {
        setIsCloudSynced(false);
        showAppToast('Firebase Cloud वर कोणताही डेटा मिळाला नाही किंवा cache रिकामा आहे.', 'error', 'डेटा सापडला नाही', 5000);
        return false;
      }

      setIsCloudSynced(true);
      return true;
    } catch (e: any) {
      console.error("Restore from cloud failed:", e);
      isRestoring.current = false;
      const code = e?.code || 'unknown';
      let detail =
        code === 'permission-denied'
          ? 'Firebase Rules ने परवानगी नाकारली (permission-denied).'
          : code === 'timeout'
            ? 'इंटरनेट खूप हळू आहे किंवा Firebase ला वेळ लागला (timeout).'
            : code === 'unavailable'
              ? `Firebase सर्व्हरशी संपर्क होऊ शकला नाही (unavailable): ${e?.message || 'client offline'}`
              : `Firebase error (${code}): ${e?.message || 'अज्ञात त्रुटी'}`;

      if (code === 'unavailable') {
        try {
          const controller = new AbortController();
          const probeTimer = setTimeout(() => controller.abort(), 5000);
          const res = await fetch(
            'https://firestore.googleapis.com/v1/projects/society-ilada/databases/(default)/documents/societies/ilada_main',
            { method: 'GET', cache: 'no-store', signal: controller.signal }
          );
          clearTimeout(probeTimer);
          detail = `REST HTTP ${res.status} उपलब्ध आहे, पण Firestore SDK/IndexedDB ऑफलाईन अडकला आहे. कृपया या साइटचे Cache/Site data साफ करून पुन्हा उघडा.`;
        } catch (probeErr: any) {
          detail = `firestore.googleapis.com पोहोचत नाही (${probeErr?.name === 'AbortError' ? 'timeout' : probeErr?.message || 'blocked'}). नेटवर्क, Private DNS, VPN किंवा AdBlocker तपासा.`;
        }
      }

      showAppToast(detail, 'error', 'Cloud Restore अयशस्वी', 9000);
      return false;
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      if (hasPendingSyncWork(domainVersionsRef.current, syncedVersionsRef.current)) {
        latestSyncToCloudRef.current();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      if (syncDebounceTimerRef.current) clearTimeout(syncDebounceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!hasBootstrappedEffectRef.current) {
      hasBootstrappedEffectRef.current = true;
      prevTrackedStateRef.current = currentTrackedState;
      return;
    }

    if (!isInitialized.current && typeof navigator !== 'undefined' && !navigator.onLine) {
      isInitialized.current = true;
    }

    const prev = prevTrackedStateRef.current;
    prevTrackedStateRef.current = currentTrackedState;

    const canWriteCloud = Boolean(currentAccess && currentAccess.canCreate);
    if (!canWriteCloud) return;

    const diff = diffTrackedAppState(prev, currentTrackedState, {}, {
      skipCloudDiff: !isInitialized.current || isRestoring.current,
      isCloudOriginated: (v) => Boolean(v && typeof v === 'object' && cloudOriginatedObjectsRef.current.has(v))
    });

    // Save only the changed keys locally so untouched large datasets are never re-stringified
    diff.simpleStorageWrites.forEach(({ storageKey, value }) => {
      safeLocalStorageSet(storageKey, JSON.stringify(value));
    });

    if (diff.needsPaddySeasonLocalCompaction) {
      const compactedForLocal = compactPaddySeasonForStorage(
        rawPaddyFarmerProfiles,
        rawPaddyTokens,
        members
      );
      safeLocalStorageSet('paddyFarmerProfiles', JSON.stringify(compactedForLocal.profiles));
      safeLocalStorageSet('paddyTokens', JSON.stringify(compactedForLocal.tokens));
    }

    if (diff.dirtyDomains.length > 0 || diff.dirtySeasonCodes.length > 0) {
      domainVersionsRef.current = bumpDomainVersions(
        domainVersionsRef.current,
        diff.dirtyDomains,
        diff.dirtySeasonCodes
      );
      setIsCloudSynced(false);
      if (syncDebounceTimerRef.current) {
        clearTimeout(syncDebounceTimerRef.current);
      }
      syncDebounceTimerRef.current = setTimeout(() => {
        syncDebounceTimerRef.current = null;
        latestSyncToCloudRef.current();
      }, FAST_SYNC_DEBOUNCE_MS);
    }
  }, [members, activeTransactions, archivedTransactions, meetings, paddyPurchases, paddySeasons, dispatches, paddyDOs, inventoryAdjustments, paddyCommissionConfigs, paddySocietyBills, rawPaddyFarmerProfiles, rawPaddyTokens, societyBanks, auditNotes, officialLetters, staffSalaries, nclRecords, customRegisters, paddyNotices, settings]);

  // Database Auto-Repair Migration for Negative Loan Principal or Interest
  useEffect(() => {
    if (!currentAccess?.isAdmin) return;
    if (members && members.length > 0 && transactions && transactions.length > 0) {
      let needsUpdate = false;
      const repairedMembers = members.map(m => {
        let updated = false;
        let loanPrincipal = m.loanPrincipal;
        let loanInterestDue = m.loanInterestDue;

        if (m.loanPrincipal < 0) {
          needsUpdate = true;
          updated = true;
          const loanTxns = transactions.filter(t => t.memberId === m.id && t.accountType === AccountType.LOAN);
          let calculatedPrincipal = 0;
          loanTxns.forEach(t => {
            if (t.type === TransactionType.DEBIT) {
              calculatedPrincipal += t.amount;
            } else if (t.type === TransactionType.CREDIT) {
              calculatedPrincipal -= (t.principalPaid || t.amount);
            }
          });
          loanPrincipal = Math.max(0, calculatedPrincipal);
        }

        if (m.loanInterestDue < 0) {
          needsUpdate = true;
          updated = true;
          loanInterestDue = 0;
        }

        if (updated) {
          return {
            ...m,
            loanPrincipal,
            loanInterestDue
          };
        }
        return m;
      });

      if (needsUpdate) {
        setMembers(repairedMembers);
      }
    }
  }, [members, transactions]);

  const guardWrite = (action: 'create' | 'edit' | 'delete' | 'admin', customMsg?: string): boolean => {
    if (!currentAccess) {
      showAppToast('कृपया आधी लॉगिन करा.', 'warning', 'प्रवेश नाकारला');
      return false;
    }
    if (currentAccess.isAdmin) return true;
    if (action === 'create' && currentAccess.canCreate) return true;
    const msg =
      customMsg ||
      (action === 'delete'
        ? 'डिलीट करण्याचा अधिकार फक्त Admin कडे आहे.'
        : action === 'edit'
          ? 'जुनी नोंद बदलण्याचा (Edit) अधिकार फक्त Admin कडे आहे.'
          : 'हा बदल करण्याचा अधिकार फक्त Admin कडे आहे.');
    showAppToast(msg, 'error', 'मर्यादित प्रवेश');
    return false;
  };

  const GOOGLE_WEB_CLIENT_ID = '17723786712-nt8kpbjv0rbi2u9v75r9ouq7eqconhd2.apps.googleusercontent.com';

  const loginWithGoogle = async (): Promise<void> => {
    setAuthRedirectError(null);
    if (Capacitor.isNativePlatform()) {
      try {
        await SocialLogin.initialize({
          google: {
            webClientId: GOOGLE_WEB_CLIENT_ID,
            mode: 'online',
          },
        });
        const res = await SocialLogin.login({
          provider: 'google',
          options: {
            scopes: ['email', 'profile'],
          },
        });
        const idToken = (res?.result as any)?.idToken;
        if (idToken) {
          await signInWithGoogleIdToken(idToken);
          return;
        }
      } catch (nativeErr) {
        console.warn('Native SocialLogin fallback to web Google Sign-In:', nativeErr);
      }
    }
    await signInWithGooglePopup();
  };

  const loginWithGoogleRedirect = async (): Promise<void> => {
    setAuthRedirectError(null);
    await signInWithGoogleRedirect();
  };

  const login = async (email: string, password: string): Promise<void> => {
    setAuthRedirectError(null);
    await signInWithEmail(email, password);
  };

  const signup = async (email: string, password: string): Promise<void> => {
    await signUpWithEmail(email, password);
  };

  const getFullBackupData = (): FullBackupPayload => {
    const timestamp = Date.now();
    return buildBackupPayload(
      {
        settings,
        members,
        transactions: activeTransactions,
        archived_transactions: archivedTransactions,
        meetings,
        paddyPurchases,
        paddySeasons,
        dispatches,
        paddyDOs,
        inventoryAdjustments,
        paddyCommissionConfigs,
        paddySocietyBills,
        paddyFarmerProfiles,
        paddyTokens,
        societyBanks,
        auditNotes,
        officialLetters,
        staffSalaries,
        nclRecords,
        customRegisters,
        paddyNotices,
      },
      timestamp
    );
  };

  const restoreFromJsonBackup = async (rawData: any): Promise<boolean> => {
    if (!guardWrite('admin', 'बॅकअप रिस्टोअर फक्त Admin करू शकतात.')) return false;
    const norm = validateAndNormalizeBackup(rawData);
    if (!norm.isValid) {
      showAppToast(norm.error || 'अवैध बॅकअप फाइल.', 'error', 'रिस्टोअर अयशस्वी');
      return false;
    }

    const nextMembers = norm.arrays.members || [];
    const nextActiveTxns = norm.arrays.transactions || [];
    const nextArchivedTxns = norm.arrays.archived_transactions ?? archivedTransactions;
    const nextMeetings = norm.arrays.meetings ?? meetings;
    const nextPaddyPurchases = norm.arrays.paddyPurchases ?? paddyPurchases;
    const nextPaddySeasons = norm.arrays.paddySeasons ?? paddySeasons;
    const nextDispatches = norm.arrays.dispatches ?? dispatches;
    const nextPaddyDOs = norm.arrays.paddyDOs ?? paddyDOs;
    const nextInventory = norm.arrays.inventoryAdjustments ?? inventoryAdjustments;
    const nextCommissionConfigs = norm.arrays.paddyCommissionConfigs ?? paddyCommissionConfigs;
    const nextSocietyBills = norm.arrays.paddySocietyBills ?? paddySocietyBills;
    const nextFarmerProfiles = norm.arrays.paddyFarmerProfiles ?? paddyFarmerProfiles;
    const nextPaddyTokens = norm.arrays.paddyTokens ?? paddyTokens;
    const nextBanks = norm.arrays.societyBanks ?? societyBanks;
    const nextAuditNotes = norm.arrays.auditNotes ?? auditNotes;
    const nextOfficialLetters = norm.arrays.officialLetters ?? officialLetters;
    const nextStaffSalaries = norm.arrays.staffSalaries ?? staffSalaries;
    const nextNclRecords = norm.arrays.nclRecords ?? nclRecords;
    const nextCustomRegisters = norm.arrays.customRegisters ?? customRegisters;
    const nextPaddyNotices = norm.arrays.paddyNotices ?? paddyNotices;

    const nextSettings: AppSettings = {
      ...defaultSettings,
      ...(norm.settings || settings),
      authorizedUsers: Array.isArray(norm.settings?.authorizedUsers)
        ? norm.settings!.authorizedUsers
        : settings.authorizedUsers,
      lastBackupDate: Date.now(),
    };

    isRestoring.current = true;
    setMembers(markCloudOriginated(nextMembers));
    setActiveTransactions(markCloudOriginated(nextActiveTxns));
    setArchivedTransactions(markCloudOriginated(nextArchivedTxns));
    setMeetings(markCloudOriginated(nextMeetings));
    setPaddyPurchases(markCloudOriginated(nextPaddyPurchases));
    setPaddySeasons(markCloudOriginated(nextPaddySeasons));
    setDispatches(markCloudOriginated(nextDispatches));
    setPaddyDOs(markCloudOriginated(nextPaddyDOs));
    setInventoryAdjustments(markCloudOriginated(nextInventory));
    setPaddyCommissionConfigs(markCloudOriginated(nextCommissionConfigs));
    setPaddySocietyBills(markCloudOriginated(nextSocietyBills));
    const markedProfiles = markCloudOriginated(nextFarmerProfiles);
    const markedTokens = markCloudOriginated(nextPaddyTokens);
    rawProfilesRef.current = markedProfiles;
    rawTokensRef.current = markedTokens;
    setRawPaddyFarmerProfiles(markedProfiles);
    setRawPaddyTokens(markedTokens);
    setSocietyBanks(markCloudOriginated(nextBanks));
    setAuditNotes(markCloudOriginated(nextAuditNotes));
    setOfficialLetters(markCloudOriginated(nextOfficialLetters));
    setStaffSalaries(markCloudOriginated(nextStaffSalaries));
    setNclRecords(markCloudOriginated(nextNclRecords));
    setCustomRegisters(markCloudOriginated(nextCustomRegisters));
    setPaddyNotices(markCloudOriginated(nextPaddyNotices));
    settingsRef.current = nextSettings;
    setSettings(markCloudOriginated(nextSettings));

    const compactedBackupPaddy = compactPaddySeasonForStorage(nextFarmerProfiles, nextPaddyTokens, nextMembers);
    safeLocalStorageSet('members', JSON.stringify(nextMembers));
    safeLocalStorageSet('transactions', JSON.stringify(nextActiveTxns));
    safeLocalStorageSet('archived_transactions', JSON.stringify(nextArchivedTxns));
    safeLocalStorageSet('meetings', JSON.stringify(nextMeetings));
    safeLocalStorageSet('paddyPurchases', JSON.stringify(nextPaddyPurchases));
    safeLocalStorageSet('paddySeasons', JSON.stringify(nextPaddySeasons));
    safeLocalStorageSet('dispatches', JSON.stringify(nextDispatches));
    safeLocalStorageSet('paddyDOs', JSON.stringify(nextPaddyDOs));
    safeLocalStorageSet('inventoryAdjustments', JSON.stringify(nextInventory));
    safeLocalStorageSet('paddyCommissionConfigs', JSON.stringify(nextCommissionConfigs));
    safeLocalStorageSet('paddySocietyBills', JSON.stringify(nextSocietyBills));
    safeLocalStorageSet('paddyFarmerProfiles', JSON.stringify(compactedBackupPaddy.profiles));
    safeLocalStorageSet('paddyTokens', JSON.stringify(compactedBackupPaddy.tokens));
    safeLocalStorageSet('societyBanks', JSON.stringify(nextBanks));
    safeLocalStorageSet('auditNotes', JSON.stringify(nextAuditNotes));
    safeLocalStorageSet('officialLetters', JSON.stringify(nextOfficialLetters));
    safeLocalStorageSet('staffSalaries', JSON.stringify(nextStaffSalaries));
    safeLocalStorageSet('nclRecords', JSON.stringify(nextNclRecords));
    safeLocalStorageSet('customRegisters', JSON.stringify(nextCustomRegisters));
    safeLocalStorageSet('paddyNotices', JSON.stringify(nextPaddyNotices));
    safeLocalStorageSet('settings', JSON.stringify(nextSettings));

    let syncedOk = false;
    if (navigator.onLine) {
      try {
        await pushSnapshotToCloud({
          settings: nextSettings,
          members: nextMembers,
          activeTransactions: nextActiveTxns,
          archivedTransactions: nextArchivedTxns,
          meetings: nextMeetings,
          paddyPurchases: nextPaddyPurchases,
          paddySeasons: nextPaddySeasons,
          dispatches: nextDispatches,
          paddyDOs: nextPaddyDOs,
          inventoryAdjustments: nextInventory,
          staffSalaries: nextStaffSalaries,
          nclRecords: nextNclRecords,
          customRegisters: nextCustomRegisters,
          paddyNotices: nextPaddyNotices,
          paddyCommissionConfigs: nextCommissionConfigs,
          paddySocietyBills: nextSocietyBills,
          paddyFarmerProfiles: nextFarmerProfiles,
          paddyTokens: nextPaddyTokens,
          societyBanks: nextBanks,
          auditNotes: nextAuditNotes,
          officialLetters: nextOfficialLetters,
          includeArchive: true,
        });
        syncedVersionsRef.current = {
          ...domainVersionsRef.current,
          seasons: { ...domainVersionsRef.current.seasons }
        };
        setIsCloudSynced(true);
        syncedOk = true;
      } catch (e) {
        console.warn('Backup restored locally; cloud push failed:', e);
        setIsCloudSynced(false);
      }
    } else {
      setIsCloudSynced(false);
    }

    if (!syncedOk) {
      domainVersionsRef.current = bumpDomainVersions(
        domainVersionsRef.current,
        ['core', 'members', 'txn', 'archive', 'paddyOps'],
        Array.from(new Set(nextPaddySeasons.map(s => sanitizeSeasonCode(s.code))))
      );
    }

    setTimeout(() => { isRestoring.current = false; }, 100);
    return true;
  };

  const logout = async (): Promise<void> => {
    if (settings.autoBackupOnLogout && currentAccess?.isAdmin) {
      try {
        const backupData = getFullBackupData();
        const fileName = `Society_Ilada_AutoBackup_${format(new Date(), 'dd-MM-yyyy_HH-mm')}.json`;
        const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
        await downloadBlob(blob, fileName);
      } catch (e) {
        console.warn('Auto backup on logout warning:', e);
      }
    }
    const sid = currentSessionIdRef.current;
    if (sid) {
      const nextSessions = markSessionLoggedOut(loginSessionsRef.current, sid);
      await persistLoginSessionsToCloud(nextSessions);
      const nextSid = rotateActiveSessionId();
      currentSessionIdRef.current = nextSid;
      setCurrentSessionId(nextSid);
      lastSessionHeartbeatRef.current = 0;
    }
    if (isLocalHost && !currentUser) {
      setDevPreviewRole('logged_out');
      return;
    }
    setDevPreviewRole(null);
    if (Capacitor.isNativePlatform()) {
      await SocialLogin.logout({ provider: 'google' }).catch(() => {});
    }
    await signOutUser();
  };

  const revokeLoginSession = async (sessionId: string): Promise<void> => {
    if (!guardWrite('admin')) return;
    if (sessionId === currentSessionIdRef.current) {
      showAppToast('सध्याचे डिव्हाइस लॉगआउट करण्यासाठी मुख्य Logout बटण वापरा.', 'info');
      return;
    }
    const next = revokeLoginSessions(
      loginSessionsRef.current,
      new Set([sessionId]),
      currentAccess?.email
    );
    await persistLoginSessionsToCloud(next);
  };

  const revokeAllOtherLoginSessions = async (): Promise<number> => {
    if (!guardWrite('admin')) return 0;
    const otherActiveIds = new Set<string>(
      loginSessionsRef.current
        .filter(s => s.status === 'active' && s.sessionId !== currentSessionIdRef.current)
        .map(s => s.sessionId)
    );
    if (otherActiveIds.size === 0) return 0;
    const next = revokeLoginSessions(
      loginSessionsRef.current,
      otherActiveIds,
      currentAccess?.email
    );
    await persistLoginSessionsToCloud(next);
    return otherActiveIds.size;
  };

  const updateLoginSessionLabel = async (sessionId: string, label: string): Promise<void> => {
    if (!guardWrite('admin')) return;
    if (sessionId === currentSessionIdRef.current) {
      setStoredCustomDeviceLabel(label);
    }
    const next = updateSessionCustomLabel(loginSessionsRef.current, sessionId, label);
    await persistLoginSessionsToCloud(next);
  };

  const clearInactiveLoginHistory = async (): Promise<void> => {
    if (!guardWrite('admin')) return;
    const kept = loginSessionsRef.current.filter(
      s => s.status === 'active' || s.sessionId === currentSessionIdRef.current
    );
    await persistLoginSessionsToCloud(kept);
  };

  const resetPassword = async (email: string): Promise<void> => {
    await sendResetEmail(email);
  };

  // Phone Authentication Methods
  const setupPhoneAuth = (containerId: string): ApplicationVerifier => {
    return setupRecaptcha(containerId, false);
  };

  const loginWithPhone = async (phoneNumber: string, appVerifier: ApplicationVerifier): Promise<ConfirmationResult> => {
    const confirmationResult = await signInWithPhone(phoneNumber, appVerifier);
    return confirmationResult;
  };

  const verifyPhoneOTP = async (confirmationResult: ConfirmationResult, otp: string): Promise<void> => {
    await verifyOTP(confirmationResult, otp);
    // User will be automatically set by onAuthStateChanged listener
  };

  const clearPhoneAuth = (): void => {
    clearRecaptcha();
  };
  const addMember = (member: Member) => {
    if (!guardWrite('create')) return;
    setMembers(prev => [...prev, member]);
  };
  const updateMember = (updatedMember: Member) => {
    if (!guardWrite('edit')) return;
    setMembers(prev => prev.map(m => m.id === updatedMember.id ? updatedMember : m));
  };
  const updateMembers = (updatedMembers: Member[]) => {
    if (!guardWrite('admin')) return;
    const updatesMap = new Map(updatedMembers.map(m => [m.id, m]));
    setMembers(prev => prev.map(m => updatesMap.has(m.id) ? updatesMap.get(m.id)! : m));
  };
  const deleteMember = (id: string) => {
    if (!guardWrite('delete')) return;
    setMembers(prev => prev.filter(m => m.id !== id));
  };
  const updateSettings = (newSettings: Partial<AppSettings>) => {
    if (!guardWrite('admin', 'Settings फक्त Admin बदलू शकतात.')) return;
    setSettings(prev => ({ ...prev, ...newSettings }));
  };
  const updateLocalSettings = (newLocal: Partial<LocalSettings>) => setLocalSettings(prev => ({ ...prev, ...newLocal }));
  const importMembers = (newMembers: Member[]) => {
    if (!guardWrite('admin')) return;
    setMembers(prev => [...prev, ...newMembers]);
  };

  const addTransaction = (transaction: Transaction, memberUpdates?: Partial<Member>) => {
    if (!guardWrite('create')) return;
    if (transaction.memberId) {
      setMembers(prevMembers => prevMembers.map(member => {
        if (member.id === transaction.memberId) {
          transaction.previousLoanCalculationDate = member.lastLoanCalculationDate;
          const updatedMember = { ...member };
          const amt = transaction.amount;
          if (transaction.type === TransactionType.CREDIT) {
            if (transaction.accountType === AccountType.SAVINGS) updatedMember.savingsBalance += amt;
            if (transaction.accountType === AccountType.SHARES) updatedMember.shareBalance += amt;
            if (transaction.accountType === AccountType.FD) updatedMember.fdBalance = (updatedMember.fdBalance || 0) + amt;
            if (transaction.accountType === AccountType.LOAN) {
              if (transaction.interestAccrued) updatedMember.loanInterestDue += transaction.interestAccrued;
              if (transaction.interestPaid) updatedMember.loanInterestDue -= transaction.interestPaid;
              if (updatedMember.loanInterestDue < 0) {
                updatedMember.loanInterestDue = 0;
              }
              if (transaction.principalPaid) updatedMember.loanPrincipal -= transaction.principalPaid;
              if (updatedMember.loanPrincipal < 0) {
                updatedMember.loanPrincipal = 0;
              }
              updatedMember.lastLoanCalculationDate = transaction.date;
            }
          } else {
            if (transaction.accountType === AccountType.SAVINGS) updatedMember.savingsBalance -= amt;
            if (transaction.accountType === AccountType.SHARES) updatedMember.shareBalance -= amt;
            if (transaction.accountType === AccountType.FD) updatedMember.fdBalance = (updatedMember.fdBalance || 0) - amt;
            if (transaction.accountType === AccountType.LOAN) {
              if (updatedMember.loanPrincipal < 0) {
                updatedMember.loanPrincipal = 0;
              }
              if (updatedMember.loanPrincipal <= 0) updatedMember.originalLoanDate = transaction.date;
              updatedMember.loanPrincipal += amt;
              updatedMember.lastLoanCalculationDate = transaction.date;
            }
          }

          if (memberUpdates) {
            Object.assign(updatedMember, memberUpdates);
          }

          return updatedMember;
        }
        return member;
      }));
    }

    if (transaction.bankId) {
      setSocietyBanks(prev => prev.map(b => {
        if (b.id === transaction.bankId) {
          return { ...b, balance: transaction.type === TransactionType.CREDIT ? b.balance + transaction.amount : b.balance - transaction.amount };
        }
        return b;
      }));
    }

    setTransactions(prev => [...prev, transaction]);
  };

  const updateTransaction = (updatedTxn: Transaction): boolean => {
    if (!guardWrite('edit')) return false;
    const inActive = activeTransactions.find(t => t.id === updatedTxn.id);
    const inArchive = !inActive ? archivedTransactions.find(t => t.id === updatedTxn.id) : undefined;
    const existing = inActive || inArchive;
    if (!existing) return false;

    const oldBankId = existing.bankId;
    const newBankId = updatedTxn.bankId;
    const oldDelta = existing.type === TransactionType.CREDIT ? existing.amount : -existing.amount;
    const newDelta = updatedTxn.type === TransactionType.CREDIT ? updatedTxn.amount : -updatedTxn.amount;

    if (oldBankId || newBankId) {
      setSocietyBanks(prev =>
        prev.map(b => {
          let nextBal = b.balance;
          if (oldBankId && b.id === oldBankId) nextBal -= oldDelta;
          if (newBankId && b.id === newBankId) nextBal += newDelta;
          return nextBal !== b.balance ? { ...b, balance: nextBal } : b;
        })
      );
    }

    if (inActive) {
      setActiveTransactions(prev => prev.map(t => (t.id === updatedTxn.id ? updatedTxn : t)));
    } else {
      setArchivedTransactions(prev => prev.map(t => (t.id === updatedTxn.id ? updatedTxn : t)));
    }
    return true;
  };

  const deleteTransaction = (transactionId: string): boolean => {
    if (!guardWrite('delete')) return false;
    const transaction = transactions.find(t => t.id === transactionId);
    if (!transaction) return false;

    const linkedIds = new Set<string>([
      transactionId,
      `FUND-BF-${transactionId}`,
      `FUND-JF-${transactionId}`,
      `FUND-BF-OUT-${transactionId}`,
      `FUND-JF-OUT-${transactionId}`,
    ]);
    const txnsToDelete = transactions.filter(t => linkedIds.has(t.id));

    if (transaction.memberId) {
      setMembers(prevMembers => prevMembers.map(member => {
        if (member.id === transaction.memberId) {
          const updatedMember = { ...member };
          const amt = transaction.amount;
          if (transaction.type === TransactionType.CREDIT) {
            if (transaction.accountType === AccountType.SAVINGS) updatedMember.savingsBalance -= amt;
            if (transaction.accountType === AccountType.SHARES) updatedMember.shareBalance -= amt;
            if (transaction.accountType === AccountType.FD) updatedMember.fdBalance = (updatedMember.fdBalance || 0) - amt;
            if (transaction.accountType === AccountType.LOAN) {
              updatedMember.loanPrincipal += (transaction.principalPaid || 0);
              updatedMember.loanInterestDue += (transaction.interestPaid || 0);
              if (transaction.interestAccrued) updatedMember.loanInterestDue -= transaction.interestAccrued;
              if (updatedMember.loanInterestDue < 0) {
                updatedMember.loanInterestDue = 0;
              }
              if (transaction.previousLoanCalculationDate) updatedMember.lastLoanCalculationDate = transaction.previousLoanCalculationDate;
            }
          } else {
            if (transaction.accountType === AccountType.SAVINGS) updatedMember.savingsBalance += amt;
            if (transaction.accountType === AccountType.SHARES) updatedMember.shareBalance += amt;
            if (transaction.accountType === AccountType.FD) updatedMember.fdBalance = (updatedMember.fdBalance || 0) + amt;
            if (transaction.accountType === AccountType.LOAN) {
              updatedMember.loanPrincipal -= amt;
              if (updatedMember.loanPrincipal < 0) {
                updatedMember.loanPrincipal = 0;
              }
              if (updatedMember.loanPrincipal <= 0) {
                updatedMember.originalLoanDate = undefined;
              }
              if (transaction.previousLoanCalculationDate) updatedMember.lastLoanCalculationDate = transaction.previousLoanCalculationDate;
            }
          }
          return updatedMember;
        }
        return member;
      }));
    }

    // Revert bank balance adjustments for the primary transaction and any linked fund transfers
    const bankDeltas = new Map<string, number>();
    txnsToDelete.forEach(t => {
      if (t.bankId) {
        const revertDelta = t.type === TransactionType.CREDIT ? -Number(t.amount || 0) : Number(t.amount || 0);
        bankDeltas.set(t.bankId, (bankDeltas.get(t.bankId) || 0) + revertDelta);
      }
    });
    if (bankDeltas.size > 0) {
      setSocietyBanks(prev => prev.map(b => {
        const delta = bankDeltas.get(b.id);
        return delta ? { ...b, balance: b.balance + delta } : b;
      }));
    }

    setTransactions(prev => prev.filter(t => !linkedIds.has(t.id)));
    return true;
  };

  const addMeeting = (meeting: Meeting) => { if (!guardWrite('admin')) return; setMeetings(prev => [meeting, ...prev]); };
  const updateMeeting = (updatedMeeting: Meeting) => { if (!guardWrite('admin')) return; setMeetings(prev => prev.map(m => m.id === updatedMeeting.id ? updatedMeeting : m)); };
  const deleteMeeting = (id: string) => { if (!guardWrite('delete')) return; setMeetings(prev => prev.filter(m => m.id !== id)); };

  const addPaddyPurchase = (record: PaddyPurchaseRecord) => { if (!guardWrite('create')) return; setPaddyPurchases(prev => [record, ...prev]); };
  const updatePaddyPurchase = (updatedRecord: PaddyPurchaseRecord) => { if (!guardWrite('edit')) return; setPaddyPurchases(prev => prev.map(p => p.id === updatedRecord.id ? updatedRecord : p)); };
  const deletePaddyPurchase = (id: string) => { if (!guardWrite('delete')) return; setPaddyPurchases(prev => prev.filter(p => p.id !== id)); };

  // Season Management
  const addPaddySeason = (season: PaddySeason) => {
    if (!guardWrite('admin')) return;
    // If this season is active, deactivate all others
    if (season.isActive) {
      setPaddySeasons(prev => prev.map(s => ({ ...s, isActive: false })));
      updateSettings({ paddySettings: { ...settings.paddySettings, godownCapacity: settings.paddySettings?.godownCapacity || 10000, shedCapacity: settings.paddySettings?.shedCapacity || 5000, currentSeason: season.code } });
    }
    setPaddySeasons(prev => [season, ...prev]);
  };

  const updatePaddySeason = (updatedSeason: PaddySeason) => {
    if (!guardWrite('admin')) return;
    if (updatedSeason.isActive) {
      setPaddySeasons(prev => prev.map(s => s.id === updatedSeason.id ? updatedSeason : { ...s, isActive: false }));
      updateSettings({ paddySettings: { ...settings.paddySettings, godownCapacity: settings.paddySettings?.godownCapacity || 10000, shedCapacity: settings.paddySettings?.shedCapacity || 5000, currentSeason: updatedSeason.code } });
    } else {
      setPaddySeasons(prev => prev.map(s => s.id === updatedSeason.id ? updatedSeason : s));
    }
  };

  const deletePaddySeason = (id: string) => { if (!guardWrite('delete')) return; setPaddySeasons(prev => prev.filter(s => s.id !== id)); };

  const setActiveSeason = (seasonCode: string) => {
    if (!guardWrite('admin')) return;
    setPaddySeasons(prev => prev.map(s => ({ ...s, isActive: s.code === seasonCode })));
    updateSettings({ paddySettings: { ...settings.paddySettings, godownCapacity: settings.paddySettings?.godownCapacity || 10000, shedCapacity: settings.paddySettings?.shedCapacity || 5000, currentSeason: seasonCode } });
  };

  const getActiveSeason = (): PaddySeason | undefined => {
    return paddySeasons.find(s => s.isActive);
  };

  const getPurchasesBySeason = (seasonCode: string): PaddyPurchaseRecord[] => {
    return paddyPurchases.filter(p => p.season === seasonCode);
  };

  // Auto-suggest season based on current date
  const getSuggestedSeason = (): { code: string; name: string; type: 'kharif' | 'rabi'; startDate: string; endDate: string } | null => {
    const now = new Date();
    const month = now.getMonth() + 1; // 1-12
    const year = now.getFullYear();
    const yearShort = year.toString().slice(-2);

    // Kharif: Nov-Mar (11, 12, 1, 2, 3)
    if (month >= 11 || month <= 3) {
      const startYear = month >= 11 ? year : year - 1;
      const endYear = month >= 11 ? year + 1 : year;
      const code = `${startYear.toString().slice(-2)}K`;
      return {
        code,
        name: `खरीप ${startYear}-${endYear.toString().slice(-2)}`,
        type: 'kharif',
        startDate: `${startYear}-11-01`,
        endDate: `${endYear}-03-31`
      };
    }
    // Rabi: May-Jul (5, 6, 7)
    else if (month >= 5 && month <= 7) {
      const code = `${yearShort}R`;
      return {
        code,
        name: `रब्बी ${year}`,
        type: 'rabi',
        startDate: `${year}-05-01`,
        endDate: `${year}-07-31`
      };
    }
    return null;
  };

  const addDispatch = (record: DispatchRecord) => { if (!guardWrite('create')) return; setDispatches(prev => [record, ...prev]); };
  const updateDispatch = (updatedRecord: DispatchRecord) => { if (!guardWrite('edit')) return; setDispatches(prev => prev.map(p => p.id === updatedRecord.id ? updatedRecord : p)); };
  const deleteDispatch = (id: string) => { if (!guardWrite('delete')) return; setDispatches(prev => prev.filter(p => p.id !== id)); };

  const addPaddyDO = (record: PaddyDO) => { if (!guardWrite('create')) return; setPaddyDOs(prev => [record, ...prev]); };
  const updatePaddyDO = (updatedRecord: PaddyDO) => { if (!guardWrite('edit')) return; setPaddyDOs(prev => prev.map(p => p.id === updatedRecord.id ? updatedRecord : p)); };
  const deletePaddyDO = (id: string) => { if (!guardWrite('delete')) return; setPaddyDOs(prev => prev.filter(p => p.id !== id)); };

  const addInventoryAdjustment = (record: InventoryAdjustment) => { if (!guardWrite('create')) return; setInventoryAdjustments(prev => [record, ...prev]); };
  const updateInventoryAdjustment = (updatedRecord: InventoryAdjustment) => { if (!guardWrite('edit')) return; setInventoryAdjustments(prev => prev.map(p => p.id === updatedRecord.id ? updatedRecord : p)); };
  const deleteInventoryAdjustment = (id: string) => { if (!guardWrite('delete')) return; setInventoryAdjustments(prev => prev.filter(p => p.id !== id)); };

  // Paddy Billing & Farmer Token CRUD
  const upsertPaddyCommissionConfig = (config: PaddyCommissionConfig) => {
    if (!guardWrite('admin')) return;
    setPaddyCommissionConfigs(prev => {
      const idx = prev.findIndex(c => c.season === config.season);
      if (idx >= 0) return prev.map((c, i) => (i === idx ? config : c));
      return [config, ...prev];
    });
  };

  const addPaddySocietyBill = (bill: PaddySocietyBill) => { if (!guardWrite('admin')) return; setPaddySocietyBills(prev => [bill, ...prev]); };
  const updatePaddySocietyBill = (bill: PaddySocietyBill) => { if (!guardWrite('admin')) return; setPaddySocietyBills(prev => prev.map(b => b.id === bill.id ? bill : b)); };
  const deletePaddySocietyBill = (id: string) => { if (!guardWrite('delete')) return; setPaddySocietyBills(prev => prev.filter(b => b.id !== id)); };

  const upsertPaddyFarmerProfiles = (profiles: PaddyFarmerProfile[]) => {
    if (!guardWrite('create')) return;
    setRawPaddyFarmerProfiles(prev => {
      const nextList: PaddyFarmerProfile[] = hydratePaddyFarmerProfiles(prev, membersRef.current);
      profiles.forEach(rawProfile => {
        const seasonCode = sanitizeSeasonCode(rawProfile.season);
        const incoming: PaddyFarmerProfile = { ...rawProfile, season: seasonCode };
        const matched = findExistingProfileByUniqueIds(nextList, seasonCode, {
          paddyFarmerId: incoming.paddyFarmerId,
          govtFarmerId: incoming.govtFarmerId,
          aadhar: incoming.aadhar
        });
        if (!matched) {
          const satbaraList = incoming.satbaraList || [];
          const totals = satbaraList.length > 0 ? computeSatbaraTotals(satbaraList) : null;
          nextList.push(totals ? { ...incoming, satbaraList, ...totals } : incoming);
          return;
        }
        const { merged } = mergePaddyFarmerProfileRecord(matched, incoming);
        const idx = nextList.indexOf(matched);
        if (idx !== -1) nextList[idx] = merged;
      });
      return nextList;
    });
  };

  const carryForwardPaddyFarmers = (sourceSeason: string, targetSeason: string): number => {
    if (!guardWrite('create')) return 0;
    const cleanSource = sanitizeSeasonCode(sourceSeason);
    const cleanTarget = sanitizeSeasonCode(targetSeason);
    if (!cleanTarget || cleanSource === cleanTarget) return 0;
    const sourceProfiles = paddyFarmerProfiles.filter(p => sanitizeSeasonCode(p.season) === cleanSource);
    if (sourceProfiles.length === 0) return 0;
    const toCreate = carryForwardFarmersToSeason({
      sourceProfiles,
      targetSeason: cleanTarget,
      existingTargetProfiles: paddyFarmerProfiles,
      members
    });
    if (toCreate.length > 0) {
      upsertPaddyFarmerProfiles(toCreate);
    }
    return toCreate.length;
  };

  const normalizeFarmerProfile = (profile: PaddyFarmerProfile): PaddyFarmerProfile => {
    const satbaraList = profile.satbaraList || [];
    const totals = computeSatbaraTotals(satbaraList);
    return {
      ...profile,
      satbaraList,
      totalPaddyAreaHa: satbaraList.length > 0 ? totals.totalPaddyAreaHa : 0,
      totalLandAreaHa: satbaraList.length > 0 ? totals.totalLandAreaHa : 0,
      registeredAcres: satbaraList.length > 0 ? totals.registeredAcres : undefined,
      timestamp: Date.now()
    };
  };

  const savePaddyFarmerProfile = (profile: PaddyFarmerProfile) => {
    if (!guardWrite('create')) return;
    const normalized = normalizeFarmerProfile(profile);
    setRawPaddyFarmerProfiles(prev => {
      const targetKey = `${sanitizeSeasonCode(normalized.season)}_${normalized.paddyFarmerId.trim().toLowerCase()}`;
      const idx = prev.findIndex(
        p => p.id === normalized.id || `${sanitizeSeasonCode(p.season)}_${p.paddyFarmerId.trim().toLowerCase()}` === targetKey
      );
      if (idx >= 0) return prev.map((p, i) => (i === idx ? normalized : p));
      return [normalized, ...prev];
    });
  };

  const updateFarmerProfileAndTokens = (profile: PaddyFarmerProfile, previousPaddyFarmerId?: string) => {
    if (!guardWrite('edit')) return;
    const normalized = normalizeFarmerProfile(profile);
    const seasonKey = sanitizeSeasonCode(normalized.season);
    const prevIdKey = (previousPaddyFarmerId || normalized.paddyFarmerId).trim().toLowerCase();
    const newIdKey = normalized.paddyFarmerId.trim().toLowerCase();

    setRawPaddyFarmerProfiles(prev => {
      const idx = prev.findIndex(p => {
        if (p.id === normalized.id) return true;
        if (sanitizeSeasonCode(p.season) !== seasonKey) return false;
        const pKey = p.paddyFarmerId.trim().toLowerCase();
        return pKey === prevIdKey || pKey === newIdKey;
      });
      if (idx >= 0) return prev.map((p, i) => (i === idx ? normalized : p));
      return [normalized, ...prev];
    });

    setRawPaddyTokens(prev =>
      prev.map(t => {
        if (sanitizeSeasonCode(t.season) !== seasonKey) return t;
        const tKey = (t.paddyFarmerId || t.farmerName || '').trim().toLowerCase();
        if (tKey !== prevIdKey) return t;
        return {
          ...t,
          paddyFarmerId: normalized.paddyFarmerId,
          govtFarmerId: normalized.govtFarmerId,
          memberId: normalized.memberId,
          memberNo: normalized.memberNo,
          farmerName: normalized.name,
          farmerNameEn: normalized.nameEn,
          village: normalized.village,
          gender: normalized.gender,
          dob: normalized.dob,
          mobile: normalized.mobile,
          aadhar: normalized.aadhar,
          bankAccountNo: normalized.bankAccountNo,
          ifscCode: normalized.ifscCode,
          isTribal: normalized.isTribal,
          farmerCategory: normalized.farmerCategory,
          timestamp: Date.now()
        };
      })
    );
  };

  const deletePaddyFarmerProfile = (profileId: string) => {
    if (!guardWrite('delete')) return;
    setRawPaddyFarmerProfiles(prev => prev.filter(p => p.id !== profileId));
  };

  const addPaddyToken = (token: PaddyTokenRecord) => { if (!guardWrite('create')) return; setRawPaddyTokens(prev => [token, ...prev]); };
  const updatePaddyToken = (token: PaddyTokenRecord) => { if (!guardWrite('edit')) return; setRawPaddyTokens(prev => prev.map(t => t.id === token.id ? token : t)); };
  const deletePaddyToken = (id: string) => { if (!guardWrite('delete')) return; setRawPaddyTokens(prev => prev.filter(t => t.id !== id)); };

  const importPaddyTokensAndProfiles = (
    profiles: PaddyFarmerProfile[],
    tokens: PaddyTokenRecord[],
    memberUpdates?: Array<{
      memberId: string;
      farmerId?: string;
      paddyFarmerId?: string;
      nameEn?: string;
      villageEn?: string;
      ifscCode?: string;
      gender?: 'Male' | 'Female' | 'Other';
      dob?: string;
    }>,
    options?: {
      overwriteExistingIds?: boolean;
      upgradedFallbackIds?: Array<{ season: string; oldPaddyFarmerId: string; newPaddyFarmerId: string }>;
    }
  ) => {
    if (!guardWrite('admin', 'Excel इम्पोर्ट फक्त Admin करू शकतात.')) return;
    const overwriteIds = !!options?.overwriteExistingIds;
    const upgradeMap = new Map<string, string>();
    (options?.upgradedFallbackIds || []).forEach(u => {
      const k = `${sanitizeSeasonCode(u.season)}_${normalizeText(u.oldPaddyFarmerId)}`;
      upgradeMap.set(k, u.newPaddyFarmerId);
    });

    if (profiles.length > 0) upsertPaddyFarmerProfiles(profiles);
    if (tokens.length > 0 || upgradeMap.size > 0) {
      setRawPaddyTokens(prev => {
        const hydratedPrev = hydratePaddyTokens(prev, paddyFarmerProfiles, membersRef.current);
        const map = new Map<string, PaddyTokenRecord>();
        hydratedPrev.forEach(t => {
          const seasonCode = sanitizeSeasonCode(t.season);
          const upgradedPid = upgradeMap.get(`${seasonCode}_${normalizeText(t.paddyFarmerId)}`);
          const normalizedToken = upgradedPid ? { ...t, paddyFarmerId: upgradedPid } : t;
          const key = `${seasonCode}_${normalizedToken.tokenNumber.trim()}_${normalizedToken.paddyFarmerId.trim().toLowerCase()}`;
          map.set(key, normalizedToken);
        });
        tokens.forEach(t => {
          const key = `${sanitizeSeasonCode(t.season)}_${t.tokenNumber.trim()}_${t.paddyFarmerId.trim().toLowerCase()}`;
          const existing = map.get(key);
          map.set(key, existing ? { ...t, id: existing.id } : t);
        });
        return Array.from(map.values()).sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.timestamp - a.timestamp);
      });
    }
    if (memberUpdates && memberUpdates.length > 0) {
      const patchMap = new Map(memberUpdates.map(u => [u.memberId, u]));
      setMembers(prev => prev.map(m => {
        const u = patchMap.get(m.id);
        if (!u) return m;
        return {
          ...m,
          farmerId: u.farmerId ? ((overwriteIds || !m.farmerId) ? u.farmerId : m.farmerId) : m.farmerId,
          paddyFarmerId: u.paddyFarmerId ? ((overwriteIds || !m.paddyFarmerId) ? u.paddyFarmerId : m.paddyFarmerId) : m.paddyFarmerId,
          nameEn: (!m.nameEn && u.nameEn) ? u.nameEn : m.nameEn,
          villageEn: (!m.villageEn && u.villageEn) ? u.villageEn : m.villageEn,
          ifscCode: (!m.ifscCode && u.ifscCode) ? u.ifscCode : m.ifscCode,
          gender: (!m.gender && u.gender) ? u.gender : m.gender,
          dob: (!m.dob && u.dob) ? u.dob : m.dob
        };
      }));
    }
  };

  const addSocietyBank = (bank: SocietyBank) => { if (!guardWrite('admin')) return; setSocietyBanks(prev => [...prev, bank]); };
  const updateSocietyBank = (bank: SocietyBank) => { if (!guardWrite('admin')) return; setSocietyBanks(prev => prev.map(b => b.id === bank.id ? bank : b)); };
  const deleteSocietyBank = (id: string) => { if (!guardWrite('delete')) return; setSocietyBanks(prev => prev.filter(b => b.id !== id)); };

  const addAuditNote = (note: AuditNote) => { if (!guardWrite('admin')) return; setAuditNotes(prev => [note, ...prev]); };
  const updateAuditNote = (note: AuditNote) => { if (!guardWrite('admin')) return; setAuditNotes(prev => prev.map(n => n.id === note.id ? note : n)); };
  const deleteAuditNote = (id: string) => { if (!guardWrite('delete')) return; setAuditNotes(prev => prev.filter(n => n.id !== id)); };

  const addOfficialLetter = (letter: OfficialLetterRecord) => {
    if (!guardWrite('admin')) return;
    setOfficialLetters(prev => [letter, ...prev]);
  };
  const updateOfficialLetter = (letter: OfficialLetterRecord) => {
    if (!guardWrite('admin')) return;
    setOfficialLetters(prev => prev.map(l => (l.id === letter.id ? letter : l)));
  };
  const deleteOfficialLetter = (id: string) => {
    if (!guardWrite('delete')) return;
    setOfficialLetters(prev => prev.filter(l => l.id !== id));
  };

  const addNclRecord = (record: NclRecord) => { if (!guardWrite('admin')) return; setNclRecords(prev => [record, ...prev]); };
  const updateNclRecord = (record: NclRecord) => { if (!guardWrite('admin')) return; setNclRecords(prev => prev.map(r => r.id === record.id ? record : r)); };
  const deleteNclRecord = (id: string) => { if (!guardWrite('delete')) return; setNclRecords(prev => prev.filter(r => r.id !== id)); };

  const addCustomRegister = (reg: CustomRegister) => { if (!guardWrite('admin')) return; setCustomRegisters(prev => [reg, ...prev]); };
  const updateCustomRegister = (reg: CustomRegister) => {
    if (!guardWrite('admin')) return;
    setCustomRegisters(prev => prev.map(r => (r.id === reg.id ? reg : r)));
  };
  const deleteCustomRegister = (id: string) => {
    if (!guardWrite('delete')) return;
    setCustomRegisters(prev => prev.filter(r => r.id !== id));
  };
  const addCustomRegisterRow = (registerId: string, row: CustomRegisterRow) => {
    if (!guardWrite('create')) return;
    setCustomRegisters(prev =>
      prev.map(r => (r.id === registerId ? { ...r, rows: [row, ...r.rows], updatedAt: Date.now() } : r))
    );
  };
  const updateCustomRegisterRow = (registerId: string, row: CustomRegisterRow) => {
    if (!guardWrite('edit')) return;
    setCustomRegisters(prev =>
      prev.map(r =>
        r.id === registerId
          ? { ...r, rows: r.rows.map(x => (x.id === row.id ? row : x)), updatedAt: Date.now() }
          : r
      )
    );
  };
  const deleteCustomRegisterRow = (registerId: string, rowId: string) => {
    if (!guardWrite('delete')) return;
    setCustomRegisters(prev =>
      prev.map(r =>
        r.id === registerId ? { ...r, rows: r.rows.filter(x => x.id !== rowId), updatedAt: Date.now() } : r
      )
    );
  };

  const addPaddyNotice = (notice: PaddyNoticeRecord) => {
    if (!guardWrite('create')) return;
    setPaddyNotices(prev => [notice, ...prev]);
  };
  const updatePaddyNotice = (notice: PaddyNoticeRecord) => {
    if (!guardWrite('edit')) return;
    setPaddyNotices(prev => prev.map(n => (n.id === notice.id ? notice : n)));
  };
  const deletePaddyNotice = (id: string) => {
    if (!guardWrite('delete')) return;
    setPaddyNotices(prev => prev.filter(n => n.id !== id));
  };

  const addStaffSalary = (salary: StaffSalary) => { if (!guardWrite('admin', 'कर्मचारी पगार फक्त Admin व्यवस्थापित करू शकतात.')) return; setStaffSalaries(prev => [salary, ...prev]); };
  const updateStaffSalary = (salary: StaffSalary) => { if (!guardWrite('admin', 'कर्मचारी पगार फक्त Admin व्यवस्थापित करू शकतात.')) return; setStaffSalaries(prev => prev.map(s => s.id === salary.id ? salary : s)); };
  const deleteStaffSalary = (id: string) => { if (!guardWrite('delete')) return; setStaffSalaries(prev => prev.filter(s => s.id !== id)); };
  const getStaffSalariesByMonth = (month: string): StaffSalary[] => (currentAccess?.isMemberView ? [] : staffSalaries.filter(s => s.month === month));

  const archivePastTransactions = async (cutoffOverride?: string): Promise<{ success: boolean; count?: number; message?: string }> => {
    if (!guardWrite('admin')) return { success: false, message: 'हा अधिकार फक्त Admin कडे आहे.' };
    const effectiveStart = cutoffOverride || settings.financialYearStart;
    if (!effectiveStart) return { success: false, message: "Financial year settings not found." };
    const cutoff = new Date(effectiveStart);
    
    const toArchive = activeTransactions.filter(t => new Date(t.date) < cutoff);
    const toKeepActive = activeTransactions.filter(t => new Date(t.date) >= cutoff);
    
    if (toArchive.length === 0) {
      return { success: false, message: "आर्काइव्ह करण्यासाठी जुने व्यवहार आढळले नाहीत." };
    }
    
    const newArchive = [...archivedTransactions, ...toArchive];
    
    setActiveTransactions(markCloudOriginated(toKeepActive));
    setArchivedTransactions(markCloudOriginated(newArchive));
    
    safeLocalStorageSet('transactions', JSON.stringify(toKeepActive));
    safeLocalStorageSet('archived_transactions', JSON.stringify(newArchive));
    
    const archiveDomains: SyncDomainKey[] = cutoffOverride ? ['core', 'txn', 'archive'] : ['txn', 'archive'];
    try {
      await pushSnapshotToCloud({
        settings: cutoffOverride ? { ...settings, financialYearStart: cutoffOverride } : settings,
        members,
        activeTransactions: toKeepActive,
        archivedTransactions: newArchive,
        meetings,
        paddyPurchases,
        paddySeasons,
        dispatches,
        paddyDOs,
        inventoryAdjustments,
        staffSalaries,
        nclRecords,
        customRegisters,
        paddyNotices,
        paddyCommissionConfigs,
        paddySocietyBills,
        paddyFarmerProfiles,
        paddyTokens,
        societyBanks,
        auditNotes,
        officialLetters,
        includeArchive: true,
        domains: archiveDomains,
        seasonCodes: []
      });
      return { success: true, count: toArchive.length };
    } catch (e: any) {
      console.error("Archive sync failed:", e);
      domainVersionsRef.current = bumpDomainVersions(domainVersionsRef.current, archiveDomains, []);
      setIsCloudSynced(false);
      return { success: false, message: "Cloud sync failed, but archived locally." };
    }
  };

  const startNewFinancialYear = async (
    nextStart: string,
    nextEnd: string,
    shouldArchivePastTxns: boolean = true
  ): Promise<{ success: boolean; archivedCount: number; message?: string }> => {
    if (!guardWrite('admin')) return { success: false, archivedCount: 0, message: 'हा अधिकार फक्त Admin कडे आहे.' };
    const nextSettings: AppSettings = markCloudOriginated({ ...settings, financialYearStart: nextStart, financialYearEnd: nextEnd });
    const cutoff = new Date(nextStart);
    const toArchive = shouldArchivePastTxns ? activeTransactions.filter(t => new Date(t.date) < cutoff) : [];
    const toKeepActive = shouldArchivePastTxns ? activeTransactions.filter(t => new Date(t.date) >= cutoff) : activeTransactions;
    const newArchive = toArchive.length > 0 ? [...archivedTransactions, ...toArchive] : archivedTransactions;

    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    if (toArchive.length > 0) {
      setActiveTransactions(markCloudOriginated(toKeepActive));
      setArchivedTransactions(markCloudOriginated(newArchive));
      safeLocalStorageSet('transactions', JSON.stringify(toKeepActive));
      safeLocalStorageSet('archived_transactions', JSON.stringify(newArchive));
    }
    safeLocalStorageSet('settings', JSON.stringify(nextSettings));

    const fyDomains: SyncDomainKey[] =
      toArchive.length > 0 || archivedTransactions.length > 0
        ? ['core', 'txn', 'archive']
        : ['core'];
    try {
      await pushSnapshotToCloud({
        settings: nextSettings,
        members,
        activeTransactions: toKeepActive,
        archivedTransactions: newArchive,
        meetings,
        paddyPurchases,
        paddySeasons,
        dispatches,
        paddyDOs,
        inventoryAdjustments,
        staffSalaries,
        nclRecords,
        customRegisters,
        paddyNotices,
        paddyCommissionConfigs,
        paddySocietyBills,
        paddyFarmerProfiles,
        paddyTokens,
        societyBanks,
        auditNotes,
        officialLetters,
        includeArchive: toArchive.length > 0 || archivedTransactions.length > 0,
        domains: fyDomains,
        seasonCodes: []
      });
      return { success: true, archivedCount: toArchive.length };
    } catch (e) {
      console.warn('New financial year cloud sync warning:', e);
      domainVersionsRef.current = bumpDomainVersions(domainVersionsRef.current, fyDomains, []);
      setIsCloudSynced(false);
      return { success: true, archivedCount: toArchive.length, message: 'आर्थिक वर्ष स्थानिक पातळीवर बदलले; लवकरच Cloud वर सिंक होईल.' };
    }
  };

  const resetData = (data: any) => {
    if (!guardWrite('admin')) return;
    isRestoring.current = true;
    setMembers(data.members || []);
    setActiveTransactions(data.transactions || []);
    setArchivedTransactions(data.archivedTransactions || []);
    setMeetings(data.meetings || []);
    setPaddyPurchases(data.paddyPurchases || []);
    setPaddySeasons(data.paddySeasons || []);
    setDispatches(data.dispatches || []);
    setPaddyDOs(data.paddyDOs || []);
    setInventoryAdjustments(data.inventoryAdjustments || []);
    setPaddyCommissionConfigs(data.paddyCommissionConfigs || []);
    setPaddySocietyBills(data.paddySocietyBills || []);
    setRawPaddyFarmerProfiles(data.paddyFarmerProfiles || []);
    setRawPaddyTokens(data.paddyTokens || []);
    setSocietyBanks(data.societyBanks || []);
    setAuditNotes(data.auditNotes || []);
    setOfficialLetters(data.officialLetters || []);
    setStaffSalaries(data.staffSalaries || []);
    setNclRecords(data.nclRecords || []);
    setCustomRegisters(data.customRegisters || []);
    setPaddyNotices(data.paddyNotices || []);
    setSettings(data.settings || defaultSettings);
    isRestoring.current = false;
    window.location.reload();
  };
  const displayedMembers = useMemo(() => {
    const lang = settings.memberNameLanguage || 'mr';
    if (lang === 'en') {
      return members.map(m => ({
        ...m,
        name: m.nameEn ? m.nameEn : m.name,
        village: m.villageEn ? m.villageEn : m.village
      }));
    }
    return members;
  }, [members, settings.memberNameLanguage]);

  const getStorageMetrics = () => {
    const coreSize = getUtf8ByteLength({ settings, societyBanks, meetings, auditNotes, officialLetters });
    const membersSize = getUtf8ByteLength({ members });
    const memberChunkCount = Math.max(5, Math.min(MEMBER_CHUNK_SLOTS, Math.ceil(members.length / MEMBER_CHUNK_SIZE)));
    const membersLimit = memberChunkCount * FIRESTORE_DOC_LIMIT_BYTES;

    const txnSize = getUtf8ByteLength({ transactions: activeTransactions });
    const txnChunkCount =
      txnSize <= INLINE_DOC_THRESHOLD_BYTES
        ? 1
        : Math.max(1, chunkArrayByByteBudget(activeTransactions, SAFE_CHUNK_BUDGET_BYTES).length);
    const txnLimit = txnChunkCount * FIRESTORE_DOC_LIMIT_BYTES;

    // Year-wise archived transactions breakdown
    const fyArchiveMap = new Map<string, Transaction[]>();
    archivedTransactions.forEach(t => {
      const fyKey = getFinancialYearKeyFromDate(t.date, settings.financialYearStart);
      const arr = fyArchiveMap.get(fyKey) || [];
      arr.push(t);
      fyArchiveMap.set(fyKey, arr);
    });
    const archivePerYear = Array.from(fyArchiveMap.keys()).sort().map(fyKey => {
      const list = fyArchiveMap.get(fyKey) || [];
      const size = getUtf8ByteLength({ transactions: list });
      const chunkCount = Math.max(1, chunkArrayByByteBudget(list, SAFE_CHUNK_BUDGET_BYTES).length);
      return {
        fyKey,
        fyLabel: formatFyKeyLabel(fyKey),
        count: list.length,
        size,
        chunkCount,
        limit: chunkCount * FIRESTORE_DOC_LIMIT_BYTES
      };
    });
    const archiveSize = archivePerYear.reduce((s, x) => s + x.size, 0);
    const totalArchiveChunks = Math.max(1, archivePerYear.reduce((s, x) => s + x.chunkCount, 0));
    const archiveLimit = totalArchiveChunks * FIRESTORE_DOC_LIMIT_BYTES;

    const paddyOpsPayload = {
      paddyPurchases,
      paddySeasons,
      dispatches,
      paddyDOs,
      inventoryAdjustments,
      staffSalaries,
      nclRecords,
      customRegisters,
      paddyNotices,
      paddyCommissionConfigs,
      paddySocietyBills
    };
    const paddySize = getUtf8ByteLength(paddyOpsPayload);
    const paddyChunkCount =
      paddySize <= INLINE_DOC_THRESHOLD_BYTES
        ? 1
        : Math.max(1, splitStringByUtf8Bytes(JSON.stringify(paddyOpsPayload), SAFE_CHUNK_BUDGET_BYTES).length);
    const paddyLimit = paddyChunkCount * FIRESTORE_DOC_LIMIT_BYTES;

    const distinctSeasons = Array.from(new Set([
      ...paddySeasons.map(s => sanitizeSeasonCode(s.code)),
      ...paddyFarmerProfiles.map(p => sanitizeSeasonCode(p.season)),
      ...paddyTokens.map(t => sanitizeSeasonCode(t.season))
    ])).filter(Boolean);

    const perSeason = distinctSeasons.map(code => {
      const seasonProfiles = paddyFarmerProfiles.filter(p => sanitizeSeasonCode(p.season) === code);
      const seasonTokens = paddyTokens.filter(t => sanitizeSeasonCode(t.season) === code);
      const compacted = compactPaddySeasonForStorage(seasonProfiles, seasonTokens, members);
      const profileChunks = chunkArrayByByteBudget(compacted.profiles, SAFE_CHUNK_BUDGET_BYTES);
      const tokenChunks = chunkArrayByByteBudget(compacted.tokens, SAFE_CHUNK_BUDGET_BYTES);
      const chunkCount = Math.max(1, profileChunks.length + tokenChunks.length);
      return {
        season: code,
        size: compacted.compactBytes,
        rawSize: compacted.rawBytes,
        savedBytes: Math.max(0, compacted.rawBytes - compacted.compactBytes),
        limit: chunkCount * FIRESTORE_DOC_LIMIT_BYTES,
        chunkCount,
        profileChunkCount: profileChunks.length,
        tokenChunkCount: tokenChunks.length,
        profileCount: seasonProfiles.length,
        tokenCount: seasonTokens.length
      };
    });

    const paddyTokensSize = perSeason.reduce((s, x) => s + x.size, 0);
    const paddyTokensRawSize = perSeason.reduce((s, x) => s + (x.rawSize || x.size), 0);
    const paddyTokensSavedBytes = perSeason.reduce((s, x) => s + (x.savedBytes || 0), 0);
    const paddyTokensLimit = Math.max(
      FIRESTORE_DOC_LIMIT_BYTES,
      perSeason.reduce((s, x) => s + x.limit, 0)
    );

    const coreLimit = FIRESTORE_DOC_LIMIT_BYTES;
    return {
      core: { name: 'Core Metadata (बँक माहिती, बैठका, ऑडिट)', size: coreSize, limit: coreLimit },
      members: { name: 'Members List (सर्व सभासदांची माहिती)', size: membersSize, limit: membersLimit, chunkCount: memberChunkCount },
      txn: { name: 'Transactions (चालू आर्थिक वर्ष)', size: txnSize, limit: txnLimit, chunkCount: txnChunkCount },
      archive: {
        name: `Archived Transactions (${Math.max(1, archivePerYear.length)} मागील वर्षे - स्वतंत्र फाईल्स)`,
        size: archiveSize,
        limit: archiveLimit,
        perYear: archivePerYear
      },
      paddy: { name: 'Paddy & Operations (धान खरेदी, बिल व इतर)', size: paddySize, limit: paddyLimit, chunkCount: paddyChunkCount },
      paddyTokens: {
        name: `Paddy Farmers & Tokens (${Math.max(1, perSeason.length)} हंगाम • कॉम्पॅक्ट + ऑटो-शार्डिंग)`,
        size: paddyTokensSize,
        limit: paddyTokensLimit,
        rawSize: paddyTokensRawSize,
        savedBytes: paddyTokensSavedBytes,
        perSeason
      },
      totalUsed: coreSize + membersSize + txnSize + archiveSize + paddySize + paddyTokensSize,
      totalLimit: coreLimit + membersLimit + txnLimit + archiveLimit + paddyLimit + paddyTokensLimit
    };
  };

  const memberScopedData = useMemo(() => {
    if (!currentAccess?.isMemberView) return null;
    return filterMemberViewData({
      members: displayedMembers,
      transactions,
      paddyFarmerProfiles,
      paddyTokens,
      nclRecords,
      linkedMemberId: currentAccess.linkedMemberId,
      linkedMemberNo: currentAccess.linkedMemberNo,
      linkedPaddyFarmerId: currentAccess.linkedPaddyFarmerId,
    });
  }, [
    currentAccess?.isMemberView,
    currentAccess?.linkedMemberId,
    currentAccess?.linkedMemberNo,
    currentAccess?.linkedPaddyFarmerId,
    displayedMembers,
    transactions,
    paddyFarmerProfiles,
    paddyTokens,
    nclRecords,
  ]);

  const exposedSettings = useMemo(() => {
    if (currentAccess?.isAdmin) return settings;
    const {
      securityPin: _pin,
      geminiApiKey: _gKey,
      openaiApiKey: _oKey,
      claudeApiKey: _cKey,
      authorizedUsers: _users,
      ...rest
    } = settings;
    return { ...rest, securityPin: '', authorizedUsers: undefined } as AppSettings;
  }, [settings, currentAccess?.isAdmin]);

  const allMembersForAdmin = useMemo(() => {
    if (isLocalHost || currentAccess?.isAdmin) return displayedMembers;
    return [];
  }, [isLocalHost, currentAccess?.isAdmin, displayedMembers]);

  const safeMembers = currentAccess?.isMemberView ? (memberScopedData?.members || []) : displayedMembers;
  const safeTransactions = currentAccess?.isMemberView ? (memberScopedData?.transactions || []) : transactions;
  const safeArchivedTransactions = currentAccess?.isMemberView ? [] : archivedTransactions;
  const safeMeetings = currentAccess?.isMemberView ? [] : meetings;
  const safePaddyPurchases = currentAccess?.isMemberView ? [] : paddyPurchases;
  const safeDispatches = currentAccess?.isMemberView ? [] : dispatches;
  const safePaddyDOs = currentAccess?.isMemberView ? [] : paddyDOs;
  const safeInventoryAdjustments = currentAccess?.isMemberView ? [] : inventoryAdjustments;
  const safePaddySocietyBills = currentAccess?.isMemberView ? [] : paddySocietyBills;
  const safePaddyFarmerProfiles = currentAccess?.isMemberView ? (memberScopedData?.paddyFarmerProfiles || []) : paddyFarmerProfiles;
  const safePaddyTokens = currentAccess?.isMemberView ? (memberScopedData?.paddyTokens || []) : paddyTokens;
  const safeSocietyBanks = currentAccess?.isAdmin ? societyBanks : [];
  const safeAuditNotes = currentAccess?.isAdmin ? auditNotes : [];
  const safeOfficialLetters = currentAccess?.isAdmin ? officialLetters : [];
  const safeStaffSalaries = currentAccess?.isAdmin ? staffSalaries : [];
  const safeNclRecords = currentAccess?.isMemberView ? (memberScopedData?.nclRecords || []) : (currentAccess?.isAdmin ? nclRecords : []);
  const safeCustomRegisters = currentAccess?.isMemberView ? [] : customRegisters;
  const safePaddyNotices = currentAccess?.isMemberView ? [] : paddyNotices;

  const getMember = (id: string) => safeMembers.find(m => m.id === id);

   return (
     <AppContext.Provider value={{
       members: safeMembers,
       transactions: safeTransactions,
       archivedTransactions: safeArchivedTransactions,
       meetings: safeMeetings,
       paddyPurchases: safePaddyPurchases,
       paddySeasons,
       dispatches: safeDispatches,
       paddyDOs: safePaddyDOs,
       inventoryAdjustments: safeInventoryAdjustments,
       paddyCommissionConfigs,
       paddySocietyBills: safePaddySocietyBills,
       paddyFarmerProfiles: safePaddyFarmerProfiles,
       paddyTokens: safePaddyTokens,
       societyBanks: safeSocietyBanks,
       auditNotes: safeAuditNotes,
       officialLetters: safeOfficialLetters,
       staffSalaries: safeStaffSalaries,
       nclRecords: safeNclRecords,
       customRegisters: safeCustomRegisters,
       paddyNotices: safePaddyNotices,
       settings: exposedSettings,
       localSettings,
       isAuthenticated,
       authLoading,
       currentUser,
       currentAccess,
       accessDeniedInfo,
       authRedirectError,
       clearAuthRedirectError,
       isLocalHost,
       devPreviewRole,
       devPreviewMemberId,
       setDevPreviewRole,
       allMembersForAdmin,
       isCloudSynced,
       isSyncing,
       cloudPermissionError,
       setTransactions: ((val: any) => {
         if (!guardWrite('admin')) return;
         setActiveTransactions(val);
       }) as React.Dispatch<React.SetStateAction<Transaction[]>>,
       setSocietyBanks: ((val: any) => {
         if (!guardWrite('admin')) return;
         setSocietyBanks(val);
       }) as React.Dispatch<React.SetStateAction<SocietyBank[]>>,
       loginWithGoogle, loginWithGoogleRedirect, login, signup, logout, resetPassword, loginWithPhone, verifyPhoneOTP, setupPhoneAuth, clearPhoneAuth, addMember, deleteMember, addTransaction, updateTransaction, deleteTransaction,
      addMeeting, updateMeeting, deleteMeeting,
      addPaddyPurchase, updatePaddyPurchase, deletePaddyPurchase,
      addPaddySeason, updatePaddySeason, deletePaddySeason, setActiveSeason, getActiveSeason, getPurchasesBySeason, getSuggestedSeason,
      addPaddyDO, updatePaddyDO, deletePaddyDO,
      addDispatch, updateDispatch, deleteDispatch,
      addInventoryAdjustment, updateInventoryAdjustment, deleteInventoryAdjustment,
      upsertPaddyCommissionConfig, addPaddySocietyBill, updatePaddySocietyBill, deletePaddySocietyBill,
      upsertPaddyFarmerProfiles, savePaddyFarmerProfile, updateFarmerProfileAndTokens, deletePaddyFarmerProfile, addPaddyToken, updatePaddyToken, deletePaddyToken, importPaddyTokensAndProfiles, carryForwardPaddyFarmers,
      addSocietyBank, updateSocietyBank, deleteSocietyBank,
      addAuditNote, updateAuditNote, deleteAuditNote,
      addOfficialLetter, updateOfficialLetter, deleteOfficialLetter,
      addStaffSalary, updateStaffSalary, deleteStaffSalary, getStaffSalariesByMonth,
      addNclRecord, updateNclRecord, deleteNclRecord,
      addCustomRegister, updateCustomRegister, deleteCustomRegister, addCustomRegisterRow, updateCustomRegisterRow, deleteCustomRegisterRow,
      addPaddyNotice, updatePaddyNotice, deletePaddyNotice,
      updateMember, updateMembers, updateSettings, updateLocalSettings, resetData, getMember, importMembers, syncToCloud, restoreFromCloud, getFullBackupData, restoreFromJsonBackup, getStorageMetrics, archivePastTransactions, startNewFinancialYear,
      loginSessions: currentAccess?.isAdmin ? loginSessions : [],
      currentSessionId,
      revokeLoginSession,
      revokeAllOtherLoginSessions,
      updateLoginSessionLabel,
      clearInactiveLoginHistory
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
};
