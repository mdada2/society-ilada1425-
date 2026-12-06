
import React, { createContext, useContext, useState, useEffect, ReactNode, useRef, useMemo } from 'react';
import {
  Member, Transaction, AppSettings, LocalSettings, TransactionType, AccountType,
  Meeting, PaddyPurchaseRecord, PaddySeason, SocietyBank, AuditNote, DispatchRecord,
  InventoryAdjustment, StaffSalary, PaddyDO, NclRecord,
  PaddyCommissionConfig, PaddySocietyBill, PaddyFarmerProfile, PaddyTokenRecord,
  CustomRegister, CustomRegisterRow, OfficialLetterRecord
} from '../types';
import { db, auth, signInWithEmail, signUpWithEmail, signOutUser, sendPasswordResetEmail as sendResetEmail, setupRecaptcha, signInWithPhone, verifyOTP, clearRecaptcha } from '../services/firebase';
import { doc, setDoc, getDoc, onSnapshot } from 'firebase/firestore';
import { onAuthStateChanged, User, ConfirmationResult, ApplicationVerifier } from 'firebase/auth';
import { computeSatbaraTotals, mergeSatbaraLists } from '../utils/paddySatbara';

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
  officialLetters: OfficialLetterRecord[];
  settings: AppSettings;
  localSettings: LocalSettings;
  isAuthenticated: boolean;
  currentUser: User | null;
  isCloudSynced: boolean;
  isSyncing: boolean;
  cloudPermissionError: boolean;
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
    memberUpdates?: Array<{ memberId: string; farmerId?: string; paddyFarmerId?: string; nameEn?: string; villageEn?: string }>,
    options?: { overwriteExistingIds?: boolean }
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
  updateMember: (member: Member) => void;
  updateMembers: (updatedMembers: Member[]) => void;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  updateLocalSettings: (newLocal: Partial<LocalSettings>) => void;
  resetData: (data: any) => void;
  getMember: (id: string) => Member | undefined;
  importMembers: (newMembers: Member[]) => void;
  syncToCloud: () => Promise<void>;
  restoreFromCloud: () => Promise<boolean>;
  archivePastTransactions: () => Promise<{ success: boolean; count?: number; message?: string }>;
  getStorageMetrics: () => {
    core: { name: string; size: number; limit: number };
    members: { name: string; size: number; limit: number };
    txn: { name: string; size: number; limit: number };
    archive: { name: string; size: number; limit: number };
    paddy: { name: string; size: number; limit: number };
    paddyTokens: {
      name: string;
      size: number;
      limit: number;
      perSeason: Array<{ season: string; size: number; limit: number; profileCount: number; tokenCount: number }>;
    };
    totalUsed: number;
    totalLimit: number;
  };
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
  nclRatePerAcre: 32000,
  nclRevenueCircleDefault: 'कनेरी',
  nclBankName: 'दि गोंदिया डिस्ट्रिक्ट सेंट्रल को-ऑपरेटिव्ह बँक लि., गोंदिया',
  nclSocietySubtitle: 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. न. १४२५ विकास खंड - अर्जुनी/मोर.',
  nclYearLabel: 'सन २०२६-२०२७ ते २०२८-२०२९ पावेतो कमाल कर्ज मर्यादा पत्रके (NCL)'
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
  const [paddyCommissionConfigs, setPaddyCommissionConfigs] = useState<PaddyCommissionConfig[]>(() => {
    const saved = localStorage.getItem('paddyCommissionConfigs');
    return saved ? JSON.parse(saved) : [];
  });
  const [paddySocietyBills, setPaddySocietyBills] = useState<PaddySocietyBill[]>(() => {
    const saved = localStorage.getItem('paddySocietyBills');
    return saved ? JSON.parse(saved) : [];
  });
  const [paddyFarmerProfiles, setPaddyFarmerProfiles] = useState<PaddyFarmerProfile[]>(() => {
    const saved = localStorage.getItem('paddyFarmerProfiles');
    return saved ? JSON.parse(saved) : [];
  });
  const [paddyTokens, setPaddyTokens] = useState<PaddyTokenRecord[]>(() => {
    const saved = localStorage.getItem('paddyTokens');
    return saved ? JSON.parse(saved) : [];
  });

  const sanitizeSeasonCode = (code?: string) => (code || 'DEFAULT').trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'DEFAULT';

  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('settings');
    return saved ? { ...defaultSettings, ...JSON.parse(saved) } : defaultSettings;
  });
  const [localSettings, setLocalSettings] = useState<LocalSettings>(() => {
    const saved = localStorage.getItem('local_settings');
    return saved ? { ...defaultLocalSettings, ...JSON.parse(saved) } : defaultLocalSettings;
  });

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isCloudSynced, setIsCloudSynced] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [cloudPermissionError, setCloudPermissionError] = useState(false);

  const isRestoring = useRef(false);
  const isInitialized = useRef(false);
  const lastCloudTimestamp = useRef<number>(0);
  const membersChunksRef = useRef<Member[][]>([[], [], [], [], [], [], [], [], [], []]);

  const transactions = useMemo(() => {
    return [...activeTransactions, ...archivedTransactions];
  }, [activeTransactions, archivedTransactions]);

  // Firebase Auth State Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setIsAuthenticated(!!user);
    });
    return () => unsubscribe();
  }, []);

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
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = data.lastUpdated || 0;
          if (cloudTS > lastCloudTimestamp.current) {
            lastCloudTimestamp.current = cloudTS;
            isRestoring.current = true;
            if (data.meetings) setMeetings(data.meetings);
            if (data.societyBanks) setSocietyBanks(data.societyBanks);
            if (data.auditNotes) setAuditNotes(data.auditNotes);
            if (data.officialLetters) setOfficialLetters(data.officialLetters);
            if (data.settings) setSettings(prev => ({ ...prev, ...data.settings }));
            setIsCloudSynced(true);
            isInitialized.current = true;
            setTimeout(() => { isRestoring.current = false; }, 1000);
          }
        } else {
          isInitialized.current = true;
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

      const chunkUnsubs = [0, 1, 2, 3, 4].map(chunkIndex => 
        onSnapshot(doc(db, "societies", `ilada_main_members_${chunkIndex}`), (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            const cloudTS = data.lastUpdated || 0;
            if (cloudTS > (lastCloudTimestamp.current - 5000)) {
              isRestoring.current = true;
              membersChunksRef.current[chunkIndex] = data.members || [];
              
              const allMembers = membersChunksRef.current.flat();
              if (allMembers.length > 0) {
                setMembers(allMembers);
              }
              setTimeout(() => { isRestoring.current = false; }, 1000);
            }
          }
        }, (error) => { console.warn(`Firebase error (members chunk ${chunkIndex}):`, error.code); })
      );

      // Legacy fallback
      const unsubMembers = onSnapshot(doc(db, "societies", "ilada_main_members"), (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = data.lastUpdated || 0;
          if (cloudTS > (lastCloudTimestamp.current - 5000)) {
            // Only use legacy if chunks haven't loaded any members
            if (membersChunksRef.current.flat().length === 0) {
              isRestoring.current = true;
              if (data.members) setMembers(data.members);
              setTimeout(() => { isRestoring.current = false; }, 1000);
            }
          }
        }
      }, (error) => { console.warn('Firebase connection error (members):', error.code); });

      const unsubTxn = onSnapshot(doc(db, "societies", "ilada_main_txn"), (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = data.lastUpdated || 0;
          if (cloudTS > (lastCloudTimestamp.current - 5000)) {
            isRestoring.current = true;
            if (data.transactions) setActiveTransactions(data.transactions);
            setTimeout(() => { isRestoring.current = false; }, 1000);
          }
        }
      }, (error) => { console.warn('Firebase connection error (txn):', error.code); });

      const unsubArchive = onSnapshot(doc(db, "societies", "ilada_main_txn_archive"), (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = data.lastUpdated || 0;
          if (cloudTS > (lastCloudTimestamp.current - 5000)) {
            isRestoring.current = true;
            if (data.archivedTransactions) setArchivedTransactions(data.archivedTransactions);
            setTimeout(() => { isRestoring.current = false; }, 1000);
          }
        }
      }, (error) => { console.warn('Firebase connection error (archive):', error.code); });

      const unsubPaddy = onSnapshot(doc(db, "societies", "ilada_main_paddy"), (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = data.lastUpdated || 0;
          if (cloudTS > (lastCloudTimestamp.current - 5000)) {
            isRestoring.current = true;
            if (data.paddyPurchases) setPaddyPurchases(data.paddyPurchases);
            if (data.paddySeasons) setPaddySeasons(data.paddySeasons);
            if (data.dispatches) setDispatches(data.dispatches);
            if (data.paddyDOs) setPaddyDOs(data.paddyDOs);
            if (data.inventoryAdjustments) setInventoryAdjustments(data.inventoryAdjustments);
            if (data.staffSalaries) setStaffSalaries(data.staffSalaries);
            if (data.nclRecords) setNclRecords(data.nclRecords);
            if (data.customRegisters) setCustomRegisters(data.customRegisters);
            if (data.paddyCommissionConfigs) setPaddyCommissionConfigs(data.paddyCommissionConfigs);
            if (data.paddySocietyBills) setPaddySocietyBills(data.paddySocietyBills);
            setTimeout(() => { isRestoring.current = false; }, 1000);
          }
        }
      }, (error) => { console.warn('Firebase connection error (paddy):', error.code); });

      return () => { unsubCore(); unsubMembers(); unsubTxn(); unsubArchive(); unsubPaddy(); };
    };

    const unsubscribe = setupListener();
    return () => unsubscribe();
  }, []);

  // Season-isolated Firestore listeners for Farmer Profiles & Paddy Tokens (keeps ilada_main_paddy under 1 MB limit)
  const seasonCodesKey = useMemo(() => {
    const codes = new Set<string>();
    paddySeasons.forEach(s => { if (s.code) codes.add(sanitizeSeasonCode(s.code)); });
    if (settings.paddySettings?.currentSeason) codes.add(sanitizeSeasonCode(settings.paddySettings.currentSeason));
    return Array.from(codes).sort().join(',');
  }, [paddySeasons, settings.paddySettings?.currentSeason]);

  useEffect(() => {
    const codes = seasonCodesKey ? seasonCodesKey.split(',').filter(Boolean) : [];
    if (codes.length === 0) return;

    const unsubs = codes.map(code =>
      onSnapshot(doc(db, "societies", `ilada_paddy_season_${code}`), (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const cloudTS = data.lastUpdated || 0;
          if (cloudTS > (lastCloudTimestamp.current - 5000)) {
            isRestoring.current = true;
            if (Array.isArray(data.farmerProfiles)) {
              setPaddyFarmerProfiles(prev => [
                ...prev.filter(p => sanitizeSeasonCode(p.season) !== code),
                ...data.farmerProfiles
              ]);
            }
            if (Array.isArray(data.tokens)) {
              setPaddyTokens(prev => [
                ...prev.filter(t => sanitizeSeasonCode(t.season) !== code),
                ...data.tokens
              ]);
            }
            setTimeout(() => { isRestoring.current = false; }, 1000);
          }
        }
      }, (error) => { console.warn(`Firebase connection error (paddy season ${code}):`, error.code); })
    );

    return () => { unsubs.forEach(u => u()); };
  }, [seasonCodesKey]);

  const syncToCloud = async () => {
    if (!isInitialized.current || !navigator.onLine || isRestoring.current) return;
    setIsSyncing(true);
    try {
      const timestamp = Date.now();

      // Prepare settings for sync - exclude interest rates if not locked
      let settingsToSync = { ...settings };
      if (!settings.interestRatesLocked) {
        const { firstYearInterestRate, subsequentYearInterestRate, ...restSettings } = settingsToSync;
        settingsToSync = restSettings;
      }

      const sanitize = (data: any) => JSON.parse(JSON.stringify(data));

      // Doc 1: Metadata - settings, banks, meetings, audit notes
      const coreDoc = sanitize({
        settings: settingsToSync,
        societyBanks,
        meetings,
        auditNotes,
        officialLetters,
        lastUpdated: timestamp
      });

      // Doc 2: Members list only (Legacy full save for fallback, optional, but we skip it to save space)
      // We will chunk members into arrays of 1000
      const CHUNK_SIZE = 1000;
      const memberChunkPromises = [];
      for (let i = 0; i < 5; i++) {
        const chunk = members.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        if (chunk.length > 0 || i === 0) { // always write chunk 0 to clear it if empty
          memberChunkPromises.push(setDoc(doc(db, "societies", `ilada_main_members_${i}`), sanitize({ members: chunk, lastUpdated: timestamp })));
        } else {
          // Empty chunk, we could delete it, but writing empty array is fine and clears old data
          memberChunkPromises.push(setDoc(doc(db, "societies", `ilada_main_members_${i}`), sanitize({ members: [], lastUpdated: timestamp })));
        }
      }

      // Doc 3: Transactions only (active ones)
      const txnDoc = sanitize({
        transactions: activeTransactions,
        lastUpdated: timestamp
      });

      // Doc 4: Paddy + billing config/bills (lightweight)
      const paddyDoc = sanitize({
        paddyPurchases,
        paddySeasons,
        dispatches,
        paddyDOs,
        inventoryAdjustments,
        staffSalaries,
        nclRecords,
        customRegisters,
        paddyCommissionConfigs,
        paddySocietyBills,
        lastUpdated: timestamp
      });

      // Doc 5+: Season-isolated Paddy Farmer Profiles & Tokens
      const seasonCodesToSync = new Set<string>();
      paddySeasons.forEach(s => { if (s.code) seasonCodesToSync.add(sanitizeSeasonCode(s.code)); });
      if (settings.paddySettings?.currentSeason) seasonCodesToSync.add(sanitizeSeasonCode(settings.paddySettings.currentSeason));
      paddyFarmerProfiles.forEach(p => { if (p.season) seasonCodesToSync.add(sanitizeSeasonCode(p.season)); });
      paddyTokens.forEach(t => { if (t.season) seasonCodesToSync.add(sanitizeSeasonCode(t.season)); });

      const currentSeasonCode = sanitizeSeasonCode(settings.paddySettings?.currentSeason);
      const seasonDocPromises: Promise<void>[] = [];
      seasonCodesToSync.forEach(code => {
        const seasonProfiles = paddyFarmerProfiles.filter(p => sanitizeSeasonCode(p.season) === code);
        const seasonTokens = paddyTokens.filter(t => sanitizeSeasonCode(t.season) === code);
        if (seasonProfiles.length > 0 || seasonTokens.length > 0 || code === currentSeasonCode) {
          seasonDocPromises.push(
            setDoc(
              doc(db, "societies", `ilada_paddy_season_${code}`),
              sanitize({
                season: code,
                farmerProfiles: seasonProfiles,
                tokens: seasonTokens,
                lastUpdated: timestamp
              })
            )
          );
        }
      });

      await Promise.all([
        setDoc(doc(db, "societies", "ilada_main"), coreDoc),
        ...memberChunkPromises,
        setDoc(doc(db, "societies", "ilada_main_txn"), txnDoc),
        setDoc(doc(db, "societies", "ilada_main_paddy"), paddyDoc),
        ...seasonDocPromises,
      ]);

      lastCloudTimestamp.current = timestamp;
      setIsCloudSynced(true);
      setCloudPermissionError(false);
    } catch (e: any) {
      console.error("Cloud Sync Failed: ", e);
      if (e.code === 'permission-denied') setCloudPermissionError(true);
      setIsCloudSynced(false);
    } finally {
      setIsSyncing(false);
    }
  };

  const restoreFromCloud = async (): Promise<boolean> => {
    if (!navigator.onLine) { alert("इंटरनेट आवश्यक आहे."); return false; }
    try {
      const chunkPromises = [0, 1, 2, 3, 4].map(i => getDoc(doc(db, "societies", `ilada_main_members_${i}`)));

      const [coreSnap, membersSnap, txnSnap, archiveSnap, paddySnap, ...chunkSnaps] = await Promise.all([
        getDoc(doc(db, "societies", "ilada_main")),
        getDoc(doc(db, "societies", "ilada_main_members")), // legacy
        getDoc(doc(db, "societies", "ilada_main_txn")),
        getDoc(doc(db, "societies", "ilada_main_txn_archive")),
        getDoc(doc(db, "societies", "ilada_main_paddy")),
        ...chunkPromises
      ]);
      
      isRestoring.current = true;
      let restoredSettings = settings;
      if (coreSnap.exists()) {
        const data = coreSnap.data();
        setSocietyBanks(data.societyBanks || []);
        setMeetings(data.meetings || []);
        setAuditNotes(data.auditNotes || []);
        setOfficialLetters(data.officialLetters || []);
        if (data.settings) {
          setSettings(data.settings);
          restoredSettings = data.settings;
        }
      }
      
      let loadedChunkedMembers: Member[] = [];
      chunkSnaps.forEach(snap => {
        if (snap.exists()) {
          const data = snap.data();
          if (data.members) loadedChunkedMembers = [...loadedChunkedMembers, ...data.members];
        }
      });

      if (loadedChunkedMembers.length > 0) {
        setMembers(loadedChunkedMembers);
      } else if (membersSnap.exists()) {
        const data = membersSnap.data();
        setMembers(data.members || []);
      }
      if (txnSnap.exists()) {
        const data = txnSnap.data();
        setActiveTransactions(data.transactions || []);
      }
      if (archiveSnap.exists()) {
        const data = archiveSnap.data();
        setArchivedTransactions(data.archivedTransactions || []);
      }
      let restoredSeasons = paddySeasons;
      if (paddySnap.exists()) {
        const data = paddySnap.data();
        setPaddyPurchases(data.paddyPurchases || []);
        if (data.paddySeasons) {
          setPaddySeasons(data.paddySeasons);
          restoredSeasons = data.paddySeasons;
        }
        setDispatches(data.dispatches || []);
        setPaddyDOs(data.paddyDOs || []);
        setInventoryAdjustments(data.inventoryAdjustments || []);
        setStaffSalaries(data.staffSalaries || []);
        setNclRecords(data.nclRecords || []);
        setCustomRegisters(data.customRegisters || []);
        setPaddyCommissionConfigs(data.paddyCommissionConfigs || []);
        setPaddySocietyBills(data.paddySocietyBills || []);
      }

      // Restore season-isolated farmer profiles & tokens
      const seasonCodes = new Set<string>();
      (restoredSeasons || []).forEach((s: PaddySeason) => { if (s.code) seasonCodes.add(sanitizeSeasonCode(s.code)); });
      if (restoredSettings?.paddySettings?.currentSeason) {
        seasonCodes.add(sanitizeSeasonCode(restoredSettings.paddySettings.currentSeason));
      }
      if (seasonCodes.size > 0) {
        const seasonSnaps = await Promise.all(
          Array.from(seasonCodes).map(code => getDoc(doc(db, "societies", `ilada_paddy_season_${code}`)))
        );
        const restoredProfiles: PaddyFarmerProfile[] = [];
        const restoredTokens: PaddyTokenRecord[] = [];
        seasonSnaps.forEach(snap => {
          if (snap.exists()) {
            const sData = snap.data();
            if (Array.isArray(sData.farmerProfiles)) restoredProfiles.push(...sData.farmerProfiles);
            if (Array.isArray(sData.tokens)) restoredTokens.push(...sData.tokens);
          }
        });
        setPaddyFarmerProfiles(restoredProfiles);
        setPaddyTokens(restoredTokens);
      }

      isRestoring.current = false;
      setIsCloudSynced(true);
      return coreSnap.exists() || membersSnap.exists() || txnSnap.exists() || archiveSnap.exists() || paddySnap.exists();
    } catch (e) { console.error("Restore from cloud failed:", e); return false; }
  };

  useEffect(() => {
    if (!isInitialized.current || isRestoring.current) return;
    localStorage.setItem('members', JSON.stringify(members));
    localStorage.setItem('transactions', JSON.stringify(activeTransactions));
    localStorage.setItem('archived_transactions', JSON.stringify(archivedTransactions));
    localStorage.setItem('meetings', JSON.stringify(meetings));
    localStorage.setItem('paddyPurchases', JSON.stringify(paddyPurchases));
    localStorage.setItem('paddySeasons', JSON.stringify(paddySeasons));
    localStorage.setItem('dispatches', JSON.stringify(dispatches));
    localStorage.setItem('paddyDOs', JSON.stringify(paddyDOs));
    localStorage.setItem('inventoryAdjustments', JSON.stringify(inventoryAdjustments));
    localStorage.setItem('paddyCommissionConfigs', JSON.stringify(paddyCommissionConfigs));
    localStorage.setItem('paddySocietyBills', JSON.stringify(paddySocietyBills));
    localStorage.setItem('paddyFarmerProfiles', JSON.stringify(paddyFarmerProfiles));
    localStorage.setItem('paddyTokens', JSON.stringify(paddyTokens));
    localStorage.setItem('societyBanks', JSON.stringify(societyBanks));
    localStorage.setItem('auditNotes', JSON.stringify(auditNotes));
    localStorage.setItem('officialLetters', JSON.stringify(officialLetters));
    localStorage.setItem('staffSalaries', JSON.stringify(staffSalaries));
    localStorage.setItem('nclRecords', JSON.stringify(nclRecords));
    localStorage.setItem('customRegisters', JSON.stringify(customRegisters));
    localStorage.setItem('settings', JSON.stringify(settings));
    setIsCloudSynced(false);
    const timeout = setTimeout(syncToCloud, 3000);
    return () => clearTimeout(timeout);
  }, [members, activeTransactions, archivedTransactions, meetings, paddyPurchases, paddySeasons, dispatches, paddyDOs, inventoryAdjustments, paddyCommissionConfigs, paddySocietyBills, paddyFarmerProfiles, paddyTokens, societyBanks, auditNotes, officialLetters, staffSalaries, nclRecords, customRegisters, settings]);

  // Database Auto-Repair Migration for Negative Loan Principal or Interest
  useEffect(() => {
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

  const login = async (email: string, password: string): Promise<void> => {
    await signInWithEmail(email, password);
  };

  const signup = async (email: string, password: string): Promise<void> => {
    await signUpWithEmail(email, password);
  };

  const logout = async (): Promise<void> => {
    await signOutUser();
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
  const addMember = (member: Member) => setMembers(prev => [...prev, member]);
  const updateMember = (updatedMember: Member) => setMembers(prev => prev.map(m => m.id === updatedMember.id ? updatedMember : m));
  const updateMembers = (updatedMembers: Member[]) => {
    const updatesMap = new Map(updatedMembers.map(m => [m.id, m]));
    setMembers(prev => prev.map(m => updatesMap.has(m.id) ? updatesMap.get(m.id)! : m));
  };
  const deleteMember = (id: string) => setMembers(prev => prev.filter(m => m.id !== id));
  const updateSettings = (newSettings: Partial<AppSettings>) => setSettings(prev => ({ ...prev, ...newSettings }));
  const updateLocalSettings = (newLocal: Partial<LocalSettings>) => setLocalSettings(prev => ({ ...prev, ...newLocal }));
  const importMembers = (newMembers: Member[]) => setMembers(prev => [...prev, ...newMembers]);

  const addTransaction = (transaction: Transaction, memberUpdates?: Partial<Member>) => {
    if (transaction.memberId) {
      setMembers(prevMembers => prevMembers.map(member => {
        if (member.id === transaction.memberId) {
          transaction.previousLoanCalculationDate = member.lastLoanCalculationDate;
          const updatedMember = { ...member };
          const amt = transaction.amount;
          if (transaction.type === TransactionType.CREDIT) {
            if (transaction.accountType === AccountType.SAVINGS) updatedMember.savingsBalance += amt;
            if (transaction.accountType === AccountType.SHARES) updatedMember.shareBalance += amt;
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
    const transaction = transactions.find(t => t.id === transactionId);
    if (!transaction) return false;
    if (transaction.memberId) {
      setMembers(prevMembers => prevMembers.map(member => {
        if (member.id === transaction.memberId) {
          const updatedMember = { ...member };
          const amt = transaction.amount;
          if (transaction.type === TransactionType.CREDIT) {
            if (transaction.accountType === AccountType.SAVINGS) updatedMember.savingsBalance -= amt;
            if (transaction.accountType === AccountType.SHARES) updatedMember.shareBalance -= amt;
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

    // Revert bank balance adjustment for any transaction linked to a bank
    if (transaction.bankId) {
      setSocietyBanks(prev => prev.map(b => {
        if (b.id === transaction.bankId) {
          // Revert balance
          return { ...b, balance: transaction.type === TransactionType.CREDIT ? b.balance - transaction.amount : b.balance + transaction.amount };
        }
        return b;
      }));
    }

    setTransactions(prev => prev.filter(t => t.id !== transactionId));
    return true;
  };

  const addMeeting = (meeting: Meeting) => setMeetings(prev => [meeting, ...prev]);
  const updateMeeting = (updatedMeeting: Meeting) => setMeetings(prev => prev.map(m => m.id === updatedMeeting.id ? updatedMeeting : m));
  const deleteMeeting = (id: string) => setMeetings(prev => prev.filter(m => m.id !== id));

  const addPaddyPurchase = (record: PaddyPurchaseRecord) => setPaddyPurchases(prev => [record, ...prev]);
  const updatePaddyPurchase = (updatedRecord: PaddyPurchaseRecord) => setPaddyPurchases(prev => prev.map(p => p.id === updatedRecord.id ? updatedRecord : p));
  const deletePaddyPurchase = (id: string) => setPaddyPurchases(prev => prev.filter(p => p.id !== id));

  // Season Management
  const addPaddySeason = (season: PaddySeason) => {
    // If this season is active, deactivate all others
    if (season.isActive) {
      setPaddySeasons(prev => prev.map(s => ({ ...s, isActive: false })));
      updateSettings({ paddySettings: { ...settings.paddySettings, godownCapacity: settings.paddySettings?.godownCapacity || 10000, shedCapacity: settings.paddySettings?.shedCapacity || 5000, currentSeason: season.code } });
    }
    setPaddySeasons(prev => [season, ...prev]);
  };

  const updatePaddySeason = (updatedSeason: PaddySeason) => {
    if (updatedSeason.isActive) {
      setPaddySeasons(prev => prev.map(s => s.id === updatedSeason.id ? updatedSeason : { ...s, isActive: false }));
      updateSettings({ paddySettings: { ...settings.paddySettings, godownCapacity: settings.paddySettings?.godownCapacity || 10000, shedCapacity: settings.paddySettings?.shedCapacity || 5000, currentSeason: updatedSeason.code } });
    } else {
      setPaddySeasons(prev => prev.map(s => s.id === updatedSeason.id ? updatedSeason : s));
    }
  };

  const deletePaddySeason = (id: string) => setPaddySeasons(prev => prev.filter(s => s.id !== id));

  const setActiveSeason = (seasonCode: string) => {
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

  const addDispatch = (record: DispatchRecord) => setDispatches(prev => [record, ...prev]);
  const updateDispatch = (updatedRecord: DispatchRecord) => setDispatches(prev => prev.map(p => p.id === updatedRecord.id ? updatedRecord : p));
  const deleteDispatch = (id: string) => setDispatches(prev => prev.filter(p => p.id !== id));

  const addPaddyDO = (record: PaddyDO) => setPaddyDOs(prev => [record, ...prev]);
  const updatePaddyDO = (updatedRecord: PaddyDO) => setPaddyDOs(prev => prev.map(p => p.id === updatedRecord.id ? updatedRecord : p));
  const deletePaddyDO = (id: string) => setPaddyDOs(prev => prev.filter(p => p.id !== id));

  const addInventoryAdjustment = (record: InventoryAdjustment) => setInventoryAdjustments(prev => [record, ...prev]);
  const updateInventoryAdjustment = (updatedRecord: InventoryAdjustment) => setInventoryAdjustments(prev => prev.map(p => p.id === updatedRecord.id ? updatedRecord : p));
  const deleteInventoryAdjustment = (id: string) => setInventoryAdjustments(prev => prev.filter(p => p.id !== id));

  // Paddy Billing & Farmer Token CRUD
  const upsertPaddyCommissionConfig = (config: PaddyCommissionConfig) => {
    setPaddyCommissionConfigs(prev => {
      const idx = prev.findIndex(c => c.season === config.season);
      if (idx >= 0) return prev.map((c, i) => (i === idx ? config : c));
      return [config, ...prev];
    });
  };

  const addPaddySocietyBill = (bill: PaddySocietyBill) => setPaddySocietyBills(prev => [bill, ...prev]);
  const updatePaddySocietyBill = (bill: PaddySocietyBill) => setPaddySocietyBills(prev => prev.map(b => b.id === bill.id ? bill : b));
  const deletePaddySocietyBill = (id: string) => setPaddySocietyBills(prev => prev.filter(b => b.id !== id));

  const upsertPaddyFarmerProfiles = (profiles: PaddyFarmerProfile[]) => {
    setPaddyFarmerProfiles(prev => {
      const map = new Map<string, PaddyFarmerProfile>();
      prev.forEach(p => map.set(`${sanitizeSeasonCode(p.season)}_${p.paddyFarmerId.trim().toLowerCase()}`, p));
      profiles.forEach(p => {
        const key = `${sanitizeSeasonCode(p.season)}_${p.paddyFarmerId.trim().toLowerCase()}`;
        const existing = map.get(key);
        if (!existing) {
          const satbaraList = p.satbaraList || [];
          const totals = satbaraList.length > 0 ? computeSatbaraTotals(satbaraList) : null;
          map.set(key, totals ? { ...p, satbaraList, ...totals } : p);
          return;
        }
        const mergedSatbara = mergeSatbaraLists(existing.satbaraList || [], p.satbaraList || []);
        const totals = mergedSatbara.length > 0 ? computeSatbaraTotals(mergedSatbara) : null;
        map.set(key, {
          ...existing,
          ...p,
          id: existing.id,
          memberId: p.memberId || existing.memberId,
          memberNo: p.memberNo || existing.memberNo,
          nameEn: p.nameEn || existing.nameEn,
          villageEn: p.villageEn || existing.villageEn,
          mobile: p.mobile || existing.mobile,
          aadhar: p.aadhar || existing.aadhar,
          bankAccountNo: p.bankAccountNo || existing.bankAccountNo,
          govtFarmerId: p.govtFarmerId || existing.govtFarmerId,
          isTribal: p.isTribal !== undefined ? p.isTribal : existing.isTribal,
          farmerCategory: p.farmerCategory || existing.farmerCategory,
          satbaraList: mergedSatbara.length > 0 ? mergedSatbara : existing.satbaraList,
          totalPaddyAreaHa: totals ? totals.totalPaddyAreaHa : (p.totalPaddyAreaHa ?? existing.totalPaddyAreaHa),
          totalLandAreaHa: totals ? totals.totalLandAreaHa : (p.totalLandAreaHa ?? existing.totalLandAreaHa),
          registeredAcres: totals ? totals.registeredAcres : (p.registeredAcres ?? existing.registeredAcres)
        });
      });
      return Array.from(map.values());
    });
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
    const normalized = normalizeFarmerProfile(profile);
    setPaddyFarmerProfiles(prev => {
      const targetKey = `${sanitizeSeasonCode(normalized.season)}_${normalized.paddyFarmerId.trim().toLowerCase()}`;
      const idx = prev.findIndex(
        p => p.id === normalized.id || `${sanitizeSeasonCode(p.season)}_${p.paddyFarmerId.trim().toLowerCase()}` === targetKey
      );
      if (idx >= 0) return prev.map((p, i) => (i === idx ? normalized : p));
      return [normalized, ...prev];
    });
  };

  const updateFarmerProfileAndTokens = (profile: PaddyFarmerProfile, previousPaddyFarmerId?: string) => {
    const normalized = normalizeFarmerProfile(profile);
    const seasonKey = sanitizeSeasonCode(normalized.season);
    const prevIdKey = (previousPaddyFarmerId || normalized.paddyFarmerId).trim().toLowerCase();
    const newIdKey = normalized.paddyFarmerId.trim().toLowerCase();

    setPaddyFarmerProfiles(prev => {
      const idx = prev.findIndex(p => {
        if (p.id === normalized.id) return true;
        if (sanitizeSeasonCode(p.season) !== seasonKey) return false;
        const pKey = p.paddyFarmerId.trim().toLowerCase();
        return pKey === prevIdKey || pKey === newIdKey;
      });
      if (idx >= 0) return prev.map((p, i) => (i === idx ? normalized : p));
      return [normalized, ...prev];
    });

    setPaddyTokens(prev =>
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
          mobile: normalized.mobile,
          aadhar: normalized.aadhar,
          bankAccountNo: normalized.bankAccountNo,
          isTribal: normalized.isTribal,
          farmerCategory: normalized.farmerCategory,
          timestamp: Date.now()
        };
      })
    );
  };

  const deletePaddyFarmerProfile = (profileId: string) =>
    setPaddyFarmerProfiles(prev => prev.filter(p => p.id !== profileId));

  const addPaddyToken = (token: PaddyTokenRecord) => setPaddyTokens(prev => [token, ...prev]);
  const updatePaddyToken = (token: PaddyTokenRecord) => setPaddyTokens(prev => prev.map(t => t.id === token.id ? token : t));
  const deletePaddyToken = (id: string) => setPaddyTokens(prev => prev.filter(t => t.id !== id));

  const importPaddyTokensAndProfiles = (
    profiles: PaddyFarmerProfile[],
    tokens: PaddyTokenRecord[],
    memberUpdates?: Array<{ memberId: string; farmerId?: string; paddyFarmerId?: string; nameEn?: string; villageEn?: string }>,
    options?: { overwriteExistingIds?: boolean }
  ) => {
    const overwriteIds = !!options?.overwriteExistingIds;
    if (profiles.length > 0) upsertPaddyFarmerProfiles(profiles);
    if (tokens.length > 0) {
      setPaddyTokens(prev => {
        const map = new Map<string, PaddyTokenRecord>();
        prev.forEach(t => {
          const key = `${sanitizeSeasonCode(t.season)}_${t.tokenNumber.trim()}_${t.paddyFarmerId.trim().toLowerCase()}`;
          map.set(key, t);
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
          villageEn: (!m.villageEn && u.villageEn) ? u.villageEn : m.villageEn
        };
      }));
    }
  };

  const addSocietyBank = (bank: SocietyBank) => setSocietyBanks(prev => [...prev, bank]);
  const updateSocietyBank = (bank: SocietyBank) => setSocietyBanks(prev => prev.map(b => b.id === bank.id ? bank : b));
  const deleteSocietyBank = (id: string) => setSocietyBanks(prev => prev.filter(b => b.id !== id));

  const addAuditNote = (note: AuditNote) => setAuditNotes(prev => [note, ...prev]);
  const updateAuditNote = (note: AuditNote) => setAuditNotes(prev => prev.map(n => n.id === note.id ? note : n));
  const deleteAuditNote = (id: string) => setAuditNotes(prev => prev.filter(n => n.id !== id));

  const addOfficialLetter = (letter: OfficialLetterRecord) =>
    setOfficialLetters(prev => [letter, ...prev]);
  const updateOfficialLetter = (letter: OfficialLetterRecord) =>
    setOfficialLetters(prev => prev.map(l => (l.id === letter.id ? letter : l)));
  const deleteOfficialLetter = (id: string) =>
    setOfficialLetters(prev => prev.filter(l => l.id !== id));

  const addNclRecord = (record: NclRecord) => setNclRecords(prev => [record, ...prev]);
  const updateNclRecord = (record: NclRecord) => setNclRecords(prev => prev.map(r => r.id === record.id ? record : r));
  const deleteNclRecord = (id: string) => setNclRecords(prev => prev.filter(r => r.id !== id));

  const addCustomRegister = (reg: CustomRegister) => setCustomRegisters(prev => [reg, ...prev]);
  const updateCustomRegister = (reg: CustomRegister) =>
    setCustomRegisters(prev => prev.map(r => (r.id === reg.id ? reg : r)));
  const deleteCustomRegister = (id: string) =>
    setCustomRegisters(prev => prev.filter(r => r.id !== id));
  const addCustomRegisterRow = (registerId: string, row: CustomRegisterRow) =>
    setCustomRegisters(prev =>
      prev.map(r => (r.id === registerId ? { ...r, rows: [row, ...r.rows], updatedAt: Date.now() } : r))
    );
  const updateCustomRegisterRow = (registerId: string, row: CustomRegisterRow) =>
    setCustomRegisters(prev =>
      prev.map(r =>
        r.id === registerId
          ? { ...r, rows: r.rows.map(x => (x.id === row.id ? row : x)), updatedAt: Date.now() }
          : r
      )
    );
  const deleteCustomRegisterRow = (registerId: string, rowId: string) =>
    setCustomRegisters(prev =>
      prev.map(r =>
        r.id === registerId ? { ...r, rows: r.rows.filter(x => x.id !== rowId), updatedAt: Date.now() } : r
      )
    );

  const addStaffSalary = (salary: StaffSalary) => setStaffSalaries(prev => [salary, ...prev]);
  const updateStaffSalary = (salary: StaffSalary) => setStaffSalaries(prev => prev.map(s => s.id === salary.id ? salary : s));
  const deleteStaffSalary = (id: string) => setStaffSalaries(prev => prev.filter(s => s.id !== id));
  const getStaffSalariesByMonth = (month: string): StaffSalary[] => staffSalaries.filter(s => s.month === month);

  const archivePastTransactions = async (): Promise<{ success: boolean; count?: number; message?: string }> => {
    if (!settings.financialYearStart) return { success: false, message: "Financial year settings not found." };
    const cutoff = new Date(settings.financialYearStart);
    
    const toArchive = activeTransactions.filter(t => new Date(t.date) < cutoff);
    const toKeepActive = activeTransactions.filter(t => new Date(t.date) >= cutoff);
    
    if (toArchive.length === 0) {
      return { success: false, message: "आर्काइव्ह करण्यासाठी जुने व्यवहार आढळले नाहीत." };
    }
    
    const newArchive = [...archivedTransactions, ...toArchive];
    
    // Update local state
    setActiveTransactions(toKeepActive);
    setArchivedTransactions(newArchive);
    
    // Save to LocalStorage
    localStorage.setItem('transactions', JSON.stringify(toKeepActive));
    localStorage.setItem('archived_transactions', JSON.stringify(newArchive));
    
    // Sync to Cloud immediately
    try {
      const timestamp = Date.now();
      await Promise.all([
        setDoc(doc(db, "societies", "ilada_main_txn"), { transactions: toKeepActive, lastUpdated: timestamp }),
        setDoc(doc(db, "societies", "ilada_main_txn_archive"), { archivedTransactions: newArchive, lastUpdated: timestamp })
      ]);
      return { success: true, count: toArchive.length };
    } catch (e: any) {
      console.error("Archive sync failed:", e);
      return { success: false, message: "Cloud sync failed, but archived locally." };
    }
  };

  const resetData = (data: any) => {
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
    setPaddyFarmerProfiles(data.paddyFarmerProfiles || []);
    setPaddyTokens(data.paddyTokens || []);
    setSocietyBanks(data.societyBanks || []);
    setAuditNotes(data.auditNotes || []);
    setOfficialLetters(data.officialLetters || []);
    setStaffSalaries(data.staffSalaries || []);
    setNclRecords(data.nclRecords || []);
    setCustomRegisters(data.customRegisters || []);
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
    const sanitizeSize = (data: any) => {
      try {
        return new Blob([JSON.stringify(data)]).size;
      } catch {
        return 0;
      }
    };
    
    const coreSize = sanitizeSize({ settings, societyBanks, meetings, auditNotes, officialLetters });
    const membersSize = sanitizeSize({ members });
    const txnSize = sanitizeSize({ transactions: activeTransactions });
    const archiveSize = sanitizeSize({ archivedTransactions });
    const paddySize = sanitizeSize({ paddyPurchases, paddySeasons, dispatches, paddyDOs, inventoryAdjustments, staffSalaries, nclRecords, customRegisters, paddyCommissionConfigs, paddySocietyBills });

    const distinctSeasons = Array.from(new Set([
      ...paddySeasons.map(s => sanitizeSeasonCode(s.code)),
      ...paddyFarmerProfiles.map(p => sanitizeSeasonCode(p.season)),
      ...paddyTokens.map(t => sanitizeSeasonCode(t.season))
    ])).filter(Boolean);

    const perSeason = distinctSeasons.map(code => {
      const seasonProfiles = paddyFarmerProfiles.filter(p => sanitizeSeasonCode(p.season) === code);
      const seasonTokens = paddyTokens.filter(t => sanitizeSeasonCode(t.season) === code);
      return {
        season: code,
        size: sanitizeSize({ season: code, farmerProfiles: seasonProfiles, tokens: seasonTokens }),
        limit: 1048576,
        profileCount: seasonProfiles.length,
        tokenCount: seasonTokens.length
      };
    });

    const paddyTokensSize = perSeason.reduce((s, x) => s + x.size, 0);
    const paddyTokensLimit = Math.max(1048576, perSeason.length * 1048576);

    return {
      core: { name: 'Core Metadata (बँक माहिती, बैठका, ऑडिट)', size: coreSize, limit: 1048576 },
      members: { name: 'Members List (सर्व सभासदांची माहिती)', size: membersSize, limit: 5242880 }, // 5 chunks
      txn: { name: 'Transactions (चालू वर्षाचे व्यवहार)', size: txnSize, limit: 1048576 },
      archive: { name: 'Archived Transactions (मागील वर्षांचे व्यवहार)', size: archiveSize, limit: 1048576 },
      paddy: { name: 'Paddy & Operations (धान खरेदी, बिल व इतर)', size: paddySize, limit: 1048576 },
      paddyTokens: {
        name: `Paddy Farmers & Tokens (${Math.max(1, perSeason.length)} हंगाम स्वतंत्र फाईल्स)`,
        size: paddyTokensSize,
        limit: paddyTokensLimit,
        perSeason
      },
      totalUsed: coreSize + membersSize + txnSize + archiveSize + paddySize + paddyTokensSize,
      totalLimit: 9437184 + (perSeason.length * 1048576) // Base 9 MB + 1 MB per season doc
    };
  };

  const getMember = (id: string) => members.find(m => m.id === id);
 
   return (
     <AppContext.Provider value={{
       members: displayedMembers, transactions: transactions, archivedTransactions, meetings, paddyPurchases, paddySeasons, dispatches, paddyDOs, inventoryAdjustments, paddyCommissionConfigs, paddySocietyBills, paddyFarmerProfiles, paddyTokens, societyBanks, auditNotes, officialLetters, staffSalaries, nclRecords, customRegisters, settings, localSettings, isAuthenticated, currentUser, isCloudSynced, isSyncing, cloudPermissionError,
      setTransactions: setActiveTransactions as React.Dispatch<React.SetStateAction<Transaction[]>>, setSocietyBanks,
      login, signup, logout, resetPassword, loginWithPhone, verifyPhoneOTP, setupPhoneAuth, clearPhoneAuth, addMember, deleteMember, addTransaction, updateTransaction, deleteTransaction,
      addMeeting, updateMeeting, deleteMeeting,
      addPaddyPurchase, updatePaddyPurchase, deletePaddyPurchase,
      addPaddySeason, updatePaddySeason, deletePaddySeason, setActiveSeason, getActiveSeason, getPurchasesBySeason, getSuggestedSeason,
      addPaddyDO, updatePaddyDO, deletePaddyDO,
      addDispatch, updateDispatch, deleteDispatch,
      addInventoryAdjustment, updateInventoryAdjustment, deleteInventoryAdjustment,
      upsertPaddyCommissionConfig, addPaddySocietyBill, updatePaddySocietyBill, deletePaddySocietyBill,
      upsertPaddyFarmerProfiles, savePaddyFarmerProfile, updateFarmerProfileAndTokens, deletePaddyFarmerProfile, addPaddyToken, updatePaddyToken, deletePaddyToken, importPaddyTokensAndProfiles,
      addSocietyBank, updateSocietyBank, deleteSocietyBank,
      addAuditNote, updateAuditNote, deleteAuditNote,
      addOfficialLetter, updateOfficialLetter, deleteOfficialLetter,
      addStaffSalary, updateStaffSalary, deleteStaffSalary, getStaffSalariesByMonth,
      addNclRecord, updateNclRecord, deleteNclRecord,
      addCustomRegister, updateCustomRegister, deleteCustomRegister, addCustomRegisterRow, updateCustomRegisterRow, deleteCustomRegisterRow,
      updateMember, updateMembers, updateSettings, updateLocalSettings, resetData, getMember, importMembers, syncToCloud, restoreFromCloud, getStorageMetrics, archivePastTransactions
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
