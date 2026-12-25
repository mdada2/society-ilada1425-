
// Global JSX Declaration
declare global {
  namespace JSX {
    interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}

export enum AccountType {
  SAVINGS = 'Savings',
  LOAN = 'Loan',
  SHARES = 'Shares',
  FD = 'FD'
}

export enum TransactionType {
  CREDIT = 'Credit', // Receipt (Jama)
  DEBIT = 'Debit'    // Payment (Nave/Kharch)
}

export interface SocietyBank {
  id: string;
  bankName: string;
  accountNo: string;
  accountType: 'Current' | 'Savings' | 'KCC';
  balance: number;
  branchName?: string;
  ifscCode?: string;
}

export interface AuditNote {
  id: string;
  date: string;
  subject: string;
  description: string;
  status: 'Pending' | 'Resolved';
  auditYear?: string;
  auditGrade?: 'अ' | 'ब' | 'क' | 'सामान्य';
  complianceDate?: string;
  complianceRemarks?: string;
}

export interface Transaction {
  id: string;
  date: string;
  memberId: string | null;
  memberName?: string;
  accountType: AccountType | 'Expense' | 'BankTransfer';
  type: TransactionType;
  amount: number;
  details: string;
  timestamp: number;
  interestAccrued?: number;
  interestPaid?: number;
  principalPaid?: number;
  waivedAmount?: number;  // Admin द्वारे माफ केलेली रक्कम (कर्ज माफी) - Bank Incentive साठी मूळ कर्ज रक्कम मिळवण्यासाठी
  previousLoanCalculationDate?: string;
  expenseCategory?: string;
  voucherNo?: string; // Bill / Voucher number for Expense Register
  payeeName?: string; // Recipient / vendor name for Expense Register
  bankId?: string; // Link to society bank if it's a bank transaction
  receiptUrl?: string; // Image of the bill
  isGovtWaiver?: boolean;
  isInternalBankTransfer?: boolean; // Bank-to-bank transfer (neutral for Cash in Hand)
}

export interface StaffSalary {
  id: string;
  employeeName: string;           // कर्मचारी/रोजनदार चे नाव
  designation: string;             // पद (उदा. प्रभारी सचिव, केंद्र प्रमुख, ऑपरेटर, रोजनदार)
  employeeType: 'Permanent' | 'Daily Wage' | 'Contract';  // कर्मचारी प्रकार
  month: string;                   // Format: 'YYYY-MM' (e.g., '2026-07')
  presentDays?: number;            // हजर दिवस (रोजनदार / हजेरी पत्रकासाठी)
  dailyRate?: number;              // रोजंदारी दर (₹)
  grossSalary: number;             // एकूण पगार / एकूण रोजनदारी
  deductions: number;              // कपात (भविष्य निधी सेक्युरिटी, इ.)
  netPayable: number;              // निव्वळ देय (Gross - Deductions)
  accountNumber: string;           // बचत खाते क्रमांक (leading zeros preserved)
  paymentDate: string;             // पेमेंट तारीख (ISO format)
  paymentStatus: 'Paid' | 'Pending' | 'Partial';  // पेमेंट स्थिती
  paymentMode?: 'Cash' | 'Bank Transfer' | 'Cheque';  // पेमेंट पद्धत
  chequeNo?: string;               // चेक क्र. (ऐच्छिक)
  bankBranch?: string;             // बँक शाखा (ऐच्छिक)
  remarks?: string;                // टिप्पणी
  timestamp: number;               // Creation timestamp
}

export interface StaffMemberProfile {
  id: string;
  employeeName: string;
  designation: string;
  employeeType: 'Permanent' | 'Daily Wage' | 'Contract';
  defaultGrossSalary: number;
  defaultDeductions: number;
  dailyRate?: number;
  accountNumber: string;
  isActive: boolean;
}

export interface SalaryStatementSettings {
  societyTitle?: string;
  bankBranch?: string;
  defaultChequeNo?: string;
  pfAccountNo?: string;
  defaultNumeralStyle?: 'mr' | 'en';
}

export interface Meeting {
  id: string;
  date: string;
  title: string;
  venue?: string;
  type: 'AGM' | 'Monthly' | 'Emergency' | 'Committee';
  attendeesCount: number;
  attendees?: string[];
  resolutions: string;
  timestamp: number;
}

export interface OfficialLetterTableRow {
  id: string;
  cells: string[];
}

export interface OfficialLetterTable {
  enabled: boolean;
  caption?: string;
  columns: string[];
  rows: OfficialLetterTableRow[];
  showTotalRow?: boolean;
  totalLabel?: string;
  totalMergeCols?: number;
  totalOverrides?: Record<string, string>;
  numeralStyle?: 'en' | 'mr';
  position?: 'after_first_para' | 'after_body' | 'before_body';
}

export interface OfficialLetterRecord {
  id: string;
  outwardNo: string;
  letterDate: string;
  placeLine?: string;
  headerTitle: string;
  headerSubtitleLeft: string;
  headerSubtitleRight: string;
  recipientText: string;
  subject: string;
  referenceText?: string;
  salutation: string;
  bodyText: string;
  tableData?: OfficialLetterTable;
  signatoryRole: 'secretary' | 'chairman' | 'both' | 'custom' | 'none';
  signatoryName?: string;
  copyToList?: string;
  category?: 'official_letter' | 'custom_note';
  createdAt: number;
  updatedAt?: number;
}

export interface PaddySeason {
  id: string;
  code: string;          // e.g., "25K", "26R"
  name: string;          // e.g., "खरीप 2025-26", "रब्बी 2026"
  type: 'kharif' | 'rabi';
  startDate: string;     // ISO date
  endDate: string;       // ISO date
  isActive: boolean;     // Only one season can be active
  createdAt: number;
  actualBags?: number;
  actualWeight?: number;
}

export interface PaddyDO {
  id: string;
  season: string;        // Season code (e.g., "25K", "26R")
  doNumber: string;      // Unique D.O. number
  millName: string;      // Name of the mill
  approvedBags: number;  // Approved Bags
  approvedWeight: number;// Approved Weight (Qtl)
  date: string;          // Date of DO issue
  timestamp: number;
}

export interface PaddyPurchaseRecord {
  id: string;
  date: string;
  season: string;        // Season code (e.g., "25K", "26R")
  centerName: string;
  tribalMembers: number;
  nonTribalMembers: number;
  newBags: number;
  newWeight: number;
  oldBags: number;
  oldWeight: number;
  usedOnceBags: number;
  usedOnceWeight: number;
  godownBags: number;
  godownWeight: number;
  shedBags: number;
  shedWeight: number;
  openBags: number;
  openWeight: number;
  remarks?: string;          // Custom note/remarks for this record
  customShareText?: string;  // User-edited share text override
  bagWeightQtl?: number;     // Bag weight used during entry (default 0.40)
  cumulativeGodownBags?: number;
  cumulativeGodownWeight?: number;
  cumulativeShedBags?: number;
  cumulativeShedWeight?: number;
  cumulativeOpenBags?: number;
  cumulativeOpenWeight?: number;
  cumulativeNewBags?: number;
  cumulativeNewWeight?: number;
  cumulativeOldBags?: number;
  cumulativeOldWeight?: number;
  cumulativeUsedOnceBags?: number;
  cumulativeUsedOnceWeight?: number;
  timestamp: number;
}

export interface DispatchRecord {
  id: string;
  date: string;
  season: string;        // Season code (e.g., "25K", "26R")
  millName: string;
  doNumber?: string;
  tpNumber?: string;
  truckNumber: string;
  driverName?: string;
  storageSource: 'Godown' | 'Shed' | 'Open';
  bags: number;
  weight: number;
  newBagsUsed: number;
  oldBagsUsed: number;
  usedOnceBagsUsed: number;
  timestamp: number;
}

export type GunnyInwardSource =
  | 'govt_supplied'       // शासनाकडील पुरविलेला
  | 'ho_etender'          // प्रधान कार्यालयाने खरेदी केलेला एकदा वापरलेला (ई-टेंडर)
  | 'milling_center'      // भरडाई केंद्राकडून अंतर्गत आवक
  | 'rice_mill'           // राईसमिल कडून आवक अंतर्गत
  | 'procurement_center'; // खरेदी केंद्र स्तरावर

export interface FormGActualEntry {
  filled?: number;   // प्रत्यक्ष शिल्लक मालासह (34)
  empty?: number;    // प्रत्यक्ष शिल्लक मोकळा (35)
  shortageValue?: number; // कमी आलेल्या बारदान्याची किंमत (38)
  remark?: string;   // शेरा (39)
}

export interface InventoryAdjustment {
  id: string;
  date: string;
  season?: string;
  type: 'NewStock' | 'OpeningStock' | 'Damage' | 'Correction';
  correctionDirection?: 'add' | 'deduct';
  item: 'NewBags' | 'OldBags' | 'UsedOnceBags' | 'DamagedBags' | 'PaddyGodown' | 'PaddyShed' | 'PaddyOpen';
  quantity: number;
  weight?: number; // For paddy
  reason: string;
  timestamp: number;
  // Optional Form G ("ग" नमुना) gunny bag tracking fields
  truckNumber?: string;
  sourceName?: string;
  inwardSource?: GunnyInwardSource;
  bagConditionLabel?: string;
  isInternalTransfer?: boolean;
  transferGroupId?: string;
}

export interface PaddyCommissionConfig {
  season: string;              // Season code (e.g., "25K", "26R")
  mspCommonPerQtl?: number;    // सामान्य धान MSP दर प्रति क्विंटल (₹)
  mspGradeAPerQtl?: number;    // ग्रेड-A / अव्वल धान MSP दर प्रति क्विंटल (₹)
  paddyLimitQtlPerHa?: number; // प्रती हेक्टर धान खरेदी मर्यादा (Qtl/Ha, उदा. 40)
  commissionPerQtl: number;    // संस्था कमिशन दर प्रति क्विंटल (₹)
  hamaliMode: 'per_bag' | 'per_qtl';
  hamaliRate: number;          // हमाली/तोलई दर (₹)
  transportPerQtl: number;     // वाहतूक बिल दर प्रति क्विंटल (₹)
  godownRentPerQtl?: number;   // गोदाम भाडे / साठवणूक दर प्रति क्विंटल (₹)
  otherPerQtl?: number;        // इतर अनुषांगिक खर्च प्रति क्विंटल (₹)
  updatedAt?: number;
}

export interface PaddySocietyBill {
  id: string;
  season: string;
  billDate: string;
  billNumber?: string;
  billType: 'Commission' | 'Hamali' | 'Transport' | 'GodownRent' | 'Combined' | 'Other';
  partyName: string;           // महामंडळ / मिलचे नाव
  claimedAmount: number;       // एकूण बिल केलेली रक्कम (₹)
  receivedAmount: number;      // प्रत्यक्ष जमा झालेली रक्कम (₹)
  tdsOrDeduction?: number;     // TDS / घट / कपात (₹)
  receivedDate?: string;
  status: 'Pending' | 'Partial' | 'Received';
  remarks?: string;
  timestamp: number;
}

export interface PaddySatbaraEntry {
  id: string;
  village?: string;          // गाव / शिवार (इतर गावातील ७/१२ असल्यास)
  khataNo?: string;          // खाते क्र. / ८-अ
  gutNo: string;             // गट क्र. / सर्व्हे क्र. (उदा. 124/1)
  totalAreaHa?: number;      // ७/१२ एकूण क्षेत्र (हेक्टर.आर)
  paddyAreaHa: number;       // धान लागवड क्षेत्र (हेक्टर.आर)
}

export interface PaddyFarmerProfile {
  id: string;
  season: string;
  paddyFarmerId: string;       // महामंडळ धान खरेदी Farmer ID
  memberId?: string;           // Linked Society Member ID (if society member)
  memberNo?: string;
  name: string;
  nameEn?: string;             // इंग्रजी नाव (Excel मधून असल्यास)
  village: string;
  villageEn?: string;
  gender?: 'Male' | 'Female' | 'Other';
  dob?: string;
  mobile?: string;
  aadhar?: string;
  bankAccountNo?: string;
  ifscCode?: string;
  registeredAcres?: number;
  satbaraList?: PaddySatbaraEntry[]; // एकापेक्षा जास्त ७/१२ गट व हेक्टर आराजी नोंदी
  totalLandAreaHa?: number;          // सर्व ७/१२ गटांची एकूण जमीन आराजी (Ha.R)
  totalPaddyAreaHa?: number;         // सर्व ७/१२ गटांची एकूण धान आराजी (Ha.R)
  govtFarmerId?: string;       // शासकीय ७/१२ Farmer ID (असल्यास)
  isTribal?: boolean;          // true = आदिवासी (ST), false = गैर-आदिवासी
  farmerCategory?: string;     // 'आदिवासी (ST)' | 'गैर-आदिवासी'
  timestamp: number;
}

export interface PaddyTokenRecord {
  id: string;
  season: string;
  paddyFarmerId: string;       // महामंडळ धान खरेदी Farmer ID
  memberId?: string;           // Linked Society Member ID (if society member)
  memberNo?: string;
  farmerName: string;
  farmerNameEn?: string;
  village: string;
  gender?: 'Male' | 'Female' | 'Other';
  dob?: string;
  mobile?: string;
  aadhar?: string;
  bankAccountNo?: string;
  ifscCode?: string;
  govtFarmerId?: string;
  isTribal?: boolean;          // true = आदिवासी (ST), false = गैर-आदिवासी
  farmerCategory?: string;     // 'आदिवासी (ST)' | 'गैर-आदिवासी'
  tokenNumber: string;         // टोकन क्रमांक
  purchaseDate: string;        // खरेदी / टोकन दिनांक
  paddyVariety?: string;       // सामान्य / अव्वल / Grade-A
  bags: number;                // एकूण पोती
  weightQtl: number;           // एकूण वजन (क्विंटल)
  ratePerQtl: number;          // MSP दर प्रति क्विंटल (₹)
  grossAmount: number;         // एकूण देय रक्कम (₹)
  paidAmount: number;          // शेतकऱ्याच्या खात्यात जमा रक्कम (₹)
  paymentDate?: string;
  paymentStatus: 'Pending' | 'Partial' | 'Paid';
  utrOrRef?: string;           // DBT / UTR / पावती संदर्भ क्र.
  remarks?: string;
  timestamp: number;
}

export interface Member {
  id: string;
  name: string;
  nameEn?: string;
  village: string;
  villageEn?: string;
  gender: 'Male' | 'Female' | 'Other';
  designation?: string;
  dob: string;
  membershipDate?: string;
  category: 'ST' | 'SC' | 'OBC' | 'OPEN' | 'NT';
  memberNo: string;
  bankAccountNo: string;
  ifscCode?: string;
  landArea: string;
  loanAccountNo: string;
  loanType?: 'Short Term' | 'Medium Term';
  farmerType?: 'Small Farmer' | 'Large Farmer';
  mobile: string;
  aadhar: string;
  farmerId: string;            // शासकीय ७/१२ Farmer ID
  paddyFarmerId?: string;      // महामंडळ धान खरेदी Farmer ID
  photoUrl?: string;
  signatureUrl?: string;
  isActive: boolean;
  shareBalance: number;
  savingsBalance: number;
  loanPrincipal: number;
  loanInterestDue: number;
  fdBalance: number;
  lastLoanCalculationDate?: string;
  originalLoanDate?: string;
  isSuccessor?: boolean;
  ledgerPageNo?: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ReportHeaders {
  memberNo: string;
  name: string;
  village: string;
  loanDate: string;
  days: string;
  principal: string;
  interest: string;
  totalDue: string;
  dp_memberNo: string;
  dp_name: string;
  dp_category: string;
  dp_village: string;
  dp_disbursementDate: string;
  dp_principal: string;
  dp_repaymentDate: string;
  dp_repaidAmount: string;
  dp_days: string;
  dp_product: string;
  dp_incentive: string;
  dp_bankAccount: string;
}

export interface AllowanceSettings {
  travelAllowance: number;
  incidentalExpenses: number;
  meetingFee: number;
}

export interface NclRecord {
  id: string;
  memberId: string;
  revenueCircle: string; // default e.g. "कनेरी"
  landArea: number; // Araji in acres
  wetPaddyAcres: number;
  dryPaddyAcres: number;
  summerCropAcres: number;
  recommendedAcres?: number;
  recommendedCash?: number;
  inspectorAcres?: number;
  inspectorCash?: number;
  /** Persistent manual display order (1-based). New members append at the bottom so existing Sr. Nos. stay fixed. */
  sortOrder?: number;
}

export type CustomFormulaOp =
  | 'multiply'
  | 'divide'
  | 'add'
  | 'subtract'
  | 'percent_of'
  | 'percent_share'
  | 'share_of_total';

export interface CustomColumnFormula {
  op: CustomFormulaOp;
  colAKey: string;
  colBKey?: string;
  constantB?: number;
}

export interface CustomRegisterColumn {
  id: string;
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'formula' | 'farmer' | 'member';
  formula?: CustomColumnFormula;
  decimals?: number;
  suffix?: string;
}

export interface CustomRegisterRow {
  id: string;
  values: Record<string, string | number>;
  createdAt: number;
  updatedAt?: number;
}

export interface CustomRegister {
  id: string;
  title: string;
  description?: string;
  columns: CustomRegisterColumn[];
  rows: CustomRegisterRow[];
  createdAt: number;
  updatedAt: number;
}

export interface PaddyDailyNoticeEntry {
  id: string;
  profileId?: string;
  paddyFarmerId: string;
  farmerName: string;
  village: string;
  hector: number;
  bags: number;
}

export interface PaddyScheduleNoticeRow {
  id: string;
  village: string;
  date1: string;
  date2: string;
  dates?: string[]; // Dynamic date columns matching scheduleDateColumns
}

export interface PaddyNoticeRecord {
  id: string;
  noticeType: 'daily_farmers' | 'village_schedule';
  season: string;
  title: string;
  noticeDate: string;
  village?: string;
  bagsPerHectorFactor?: number;
  entries?: PaddyDailyNoticeEntry[];
  bodyText?: string;
  scheduleCol1Label?: string;
  scheduleCol2Label?: string;
  scheduleDateColumns?: string[]; // Dynamic date column headers (e.g. ['दिनांक', 'दिनांक'])
  scheduleRows?: PaddyScheduleNoticeRow[];
  notesList?: string[];
  signatoryLabel?: string;
  useMarathiNumerals?: boolean;
  visualStyle?: 'classic' | 'poster';
  fontScale?: 'auto' | 'sm' | 'md' | 'lg';
  whatsappSentCount?: number;
  lastWhatsappSentAt?: number;
  lastWhatsappFormat?: 'jpg' | 'pdf';
  createdAt: number;
  updatedAt: number;
}

export type UserRole = 'admin' | 'limited_entry' | 'member_view';

export type LimitedEntryModule =
  | 'dashboard'
  | 'members'
  | 'transactions'
  | 'expenses'
  | 'paddy'
  | 'dispatch'
  | 'custom_registers';

export interface AuthorizedUser {
  id: string;
  email: string;
  displayName?: string;
  role: UserRole;
  linkedMemberId?: string;
  linkedMemberNo?: string;
  linkedPaddyFarmerId?: string;
  allowedModules?: LimitedEntryModule[];
  isActive: boolean;
  addedAt: number;
  notes?: string;
}

export interface CurrentUserAccess {
  role: UserRole;
  isAdmin: boolean;
  isLimitedEntry: boolean;
  isMemberView: boolean;
  isLocalBypass: boolean;
  email: string;
  displayName: string;
  photoUrl?: string;
  linkedMemberId?: string;
  linkedMemberNo?: string;
  linkedPaddyFarmerId?: string;
  allowedModules: LimitedEntryModule[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canManageSettings: boolean;
  canManageFinanceSensitive: boolean;
}

export type PaddyStorageLocation = 'godown' | 'shed' | 'open';

export interface PaddyStockShift {
  id: string;
  date: string;           // yyyy-MM-dd
  season: string;         // e.g. '26K'
  fromLocation: PaddyStorageLocation;
  toLocation: PaddyStorageLocation;
  bags: number;
  weightQtl: number;
  remarks?: string;
  createdAt: number;
}

export type DashboardStyle = 'classic' | 'modern' | 'compact';

export type PaddyShareSectionKey = 'total_bags' | 'total_weight' | 'godown' | 'shed' | 'open';

export interface AppSettings {
  securityPin: string;
  societyName: string;
  financialYearStart: string;
  financialYearEnd: string;
  memberNameLanguage?: 'mr' | 'en';
  appNumeralLanguage?: 'mr' | 'en';
  dashboardStyle?: DashboardStyle;
  expenseMonthlyBudget?: number;
  reportHeaders: ReportHeaders;
  columnLabelOverrides?: Record<string, string>;
  boardMembers: string[];
  chairmanId?: string;
  viceChairmanIds?: string[];
  allowanceSettings?: AllowanceSettings;
  lastBackupDate?: number;
  autoBackupOnLogout?: boolean;
  paddySettings?: {
    godownCapacity: number;
    shedCapacity: number;
    currentSeason?: string;      // Active season code
    bagWeightQtl?: number;       // Weight per bag in Quintals (default: 0.40)
    defaultCenterName?: string;  // Default procurement center name
    shareHeader?: string;        // Custom title header for WhatsApp share text
    defaultShareMode?: 'cumulative' | 'daily'; // Default text share mode
    shareSectionOrder?: PaddyShareSectionKey[]; // Custom vertical order for total bags/weight & storage blocks in share text
    bagRowLocks?: {
      newBags?: boolean;
      oldBags?: boolean;
      usedOnceBags?: boolean;
    };
    stockShifts?: PaddyStockShift[]; // Location transfers (Godown/Shed/Open) without altering historical purchases
    mspCommonPerQtl?: number;    // Default / fallback Common Paddy MSP (₹/Qtl)
    mspGradeAPerQtl?: number;    // Default / fallback Grade-A Paddy MSP (₹/Qtl)
    formAOrgHeader?: string;     // Saved Form A/F/G letterhead / sub-regional office line
    formACenterFullName?: string;// Saved Form A/F/G full procurement center name
    formACenterShortName?: string;// Saved Form A/F/G short procurement center name
    formGActuals?: Record<string, Record<string, FormGActualEntry>>; // Keyed by seasonCode/'All' -> rowKey
  };
  geminiApiKey?: string;
  openaiApiKey?: string;
  claudeApiKey?: string;
  selectedAiProvider?: 'gemini' | 'openai' | 'claude';
  firstYearInterestRate?: number;      // Interest rate for first financial year (default: 6%)
  subsequentYearInterestRate?: number; // Interest rate for subsequent years (default: 12%)
  interestRatesLocked?: boolean;       // Lock to prevent accidental changes to interest rates
  deshmukhSubsidyRate?: number;        // Default Dr. P. Deshmukh interest subvention rate % (default: 3%)
  deshmukhMaxPrincipalLimit?: number;  // Default eligible crop loan cap for Dr. P. Deshmukh scheme (default: 300000)
  deshmukhRatesByFY?: Record<string, number>; // FY-specific subsidy rate overrides e.g. { "2026-27": 4 }
  nclRatePerAcre?: number;             // Loan rate per acre (default e.g. 32000)
  nclRevenueCircleDefault?: string;    // Default revenue circle name (e.g. "कनेरी")
  nclBankName?: string;                // Bank title line for NCL Register & Excel
  nclSocietySubtitle?: string;         // Society name & block header line for NCL Register & Excel
  nclYearLabel?: string;               // Year range title line (e.g. "सन २०२६-२०२७ ते २०२८-२०२९ पावेतो कमाल कर्ज मर्यादा पत्रके (NCL)")
  staffProfiles?: StaffMemberProfile[]; // Saved staff directory for quick monthly salary sheet generation
  salarySettings?: SalaryStatementSettings; // Header settings for Official Salary Excel & Print statement
  authorizedUsers?: AuthorizedUser[]; // Google Sign-In allowlist & role assignments
}

export interface LocalSettings {
  theme: ThemeMode;
  enableAI: boolean;
  aiTransparency: number;
  aiBlurStrength: 'none' | 'sm' | 'md' | 'xl' | '2xl';
}

export type DeviceCategory = 'desktop' | 'mobile' | 'tablet';

export interface LoginSessionRecord {
  sessionId: string;
  userEmail: string;
  displayName?: string;
  role: UserRole;
  deviceCategory: DeviceCategory;
  deviceLabel: string;
  customLabel?: string;
  osName: string;
  browserName: string;
  deviceModel?: string;
  isNativeApp?: boolean;
  status: 'active' | 'logged_out' | 'revoked';
  loginAt: number;
  lastSeenAt: number;
  loggedOutAt?: number;
  revokedByEmail?: string;
}

export interface LoanCalculationResult {
  interest: number;
  breakdown: string[];
}

// ============================================================================
// PHASE 3: NOTIFICATIONS & REMINDERS
// ============================================================================

export interface Notification {
  id: string;
  type: 'payment' | 'meeting' | 'audit' | 'season' | 'general';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  title: string;
  message: string;
  targetMembers?: string[]; // Member IDs, empty = all members
  scheduledDate?: string; // ISO date for scheduled notifications
  sentDate?: string; // ISO date when sent
  status: 'pending' | 'sent' | 'failed';
  createdBy: string;
  createdAt: number;
  metadata?: {
    meetingId?: string;
    seasonCode?: string;
    dueAmount?: number;
    daysOverdue?: number;
  };
}

export interface Reminder {
  id: string;
  type: 'payment' | 'meeting' | 'audit' | 'season';
  memberId?: string; // Specific member or null for society-wide
  title: string;
  description: string;
  dueDate: string; // ISO date
  reminderDate: string; // ISO date when to send reminder
  isRecurring: boolean;
  recurringPattern?: 'daily' | 'weekly' | 'monthly' | 'yearly';
  status: 'active' | 'completed' | 'cancelled';
  notificationSent: boolean;
  createdAt: number;
}

export interface NotificationSettings {
  enablePaymentReminders: boolean;
  paymentReminderDays: number; // Days before due date
  enableMeetingAlerts: boolean;
  meetingAlertDays: number; // Days before meeting
  enableAuditReminders: boolean;
  auditReminderDays: number; // Days before audit
  enableSeasonAlerts: boolean;
  seasonAlertDays: number; // Days before season start/end
  autoSendReminders: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  emailEnabled: boolean;
}

// ============================================================================
// PHASE 4: BULK OPERATIONS
// ============================================================================

export interface BulkOperation {
  id: string;
  type: 'sms' | 'whatsapp' | 'interest' | 'transaction' | 'member_update';
  status: 'pending' | 'processing' | 'completed' | 'failed';
  totalItems: number;
  processedItems: number;
  failedItems: number;
  startedAt?: number;
  completedAt?: number;
  createdBy: string;
  createdAt: number;
  errorLog?: string[];
}

export interface BulkSMSJob {
  id: string;
  recipients: Array<{
    memberId: string;
    memberNo: string;
    name: string;
    mobile: string;
  }>;
  message: string;
  templateType?: 'payment_reminder' | 'meeting_alert' | 'general';
  scheduledDate?: string;
  status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';
  sentCount: number;
  failedCount: number;
  createdAt: number;
}

export interface BulkCalculationResult {
  memberId: string;
  memberNo: string;
  name: string;
  previousInterest: number;
  calculatedInterest: number;
  newTotalInterest: number;
  principal: number;
  totalDue: number;
  calculationDate: string;
  success: boolean;
  error?: string;
}

export interface BulkTransactionImport {
  id: string;
  fileName: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  importedRows: number;
  status: 'validating' | 'importing' | 'completed' | 'failed';
  errors: Array<{
    row: number;
    field: string;
    message: string;
  }>;
  createdAt: number;
}

// ============================================================================
// PHASE 5: DOCUMENT GENERATION
// ============================================================================

export interface DocumentTemplate {
  id: string;
  name: string;
  type: 'loan_agreement' | 'receipt' | 'meeting_minutes' | 'audit_report' | 'custom';
  language: 'marathi' | 'english' | 'bilingual';
  template: string; // HTML/Markdown template
  variables: string[]; // List of variables used in template
  createdAt: number;
  updatedAt: number;
}

export interface GeneratedDocument {
  id: string;
  templateId: string;
  type: 'loan_agreement' | 'receipt' | 'meeting_minutes' | 'audit_report';
  title: string;
  content: string; // Generated HTML/Markdown
  metadata: {
    memberId?: string;
    memberName?: string;
    transactionId?: string;
    meetingId?: string;
    amount?: number;
    date?: string;
    [key: string]: any;
  };
  format: 'html' | 'pdf' | 'markdown';
  status: 'draft' | 'generated' | 'sent';
  generatedBy: string;
  generatedAt: number;
}

export interface LoanAgreement {
  id: string;
  memberId: string;
  memberName: string;
  memberNo: string;
  loanAmount: number;
  interestRate: number;
  loanDate: string;
  repaymentPeriod: number; // months
  guarantorName?: string;
  guarantorMemberId?: string;
  terms: string[];
  witnessNames: string[];
  status: 'draft' | 'signed' | 'active' | 'completed';
  documentUrl?: string;
  createdAt: number;
}

export interface Receipt {
  id: string;
  receiptNo: string;
  memberId: string;
  memberName: string;
  memberNo: string;
  transactionId: string;
  amount: number;
  accountType: AccountType;
  transactionType: TransactionType;
  date: string;
  details: string;
  paymentMode: 'Cash' | 'Bank Transfer' | 'Cheque' | 'Online';
  receivedBy: string;
  status: 'draft' | 'issued' | 'cancelled';
  documentUrl?: string;
  createdAt: number;
}

export interface MeetingMinutes {
  id: string;
  meetingId: string;
  meetingTitle: string;
  meetingDate: string;
  venue: string;
  attendees: Array<{
    memberId: string;
    name: string;
    role?: string;
  }>;
  agenda: string[];
  discussions: string[];
  resolutions: Array<{
    title: string;
    description: string;
    votedFor: number;
    votedAgainst: number;
    abstained: number;
    status: 'passed' | 'rejected';
  }>;
  nextMeetingDate?: string;
  preparedBy: string;
  approvedBy?: string;
  status: 'draft' | 'approved' | 'published';
  documentUrl?: string;
  createdAt: number;
}

// ============================================================================
// PHASE 6: SMART SEARCH & FILTERS
// ============================================================================

export interface SearchQuery {
  query: string;
  type: 'member' | 'transaction' | 'all';
  filters?: FilterCriteria;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit?: number;
}

export interface FilterCriteria {
  village?: string;
  gender?: 'Male' | 'Female';
  category?: string;
  hasLoan?: boolean;
  loanAmountMin?: number;
  loanAmountMax?: number;
  savingsMin?: number;
  savingsMax?: number;
  dateFrom?: string;
  dateTo?: string;
  accountType?: AccountType;
  transactionType?: TransactionType;
}

export interface SearchResult<T> {
  items: T[];
  totalCount: number;
  query: string;
  executionTime: number; // milliseconds
  suggestions?: string[];
}

export interface DuplicateDetectionResult {
  duplicates: Array<{
    group: Member[];
    reason: string;
    confidence: number; // 0-100
  }>;
  totalDuplicates: number;
  suggestions: string[];
}

export interface ValidationResult {
  valid: boolean;
  errors: Array<{
    field: string;
    value: any;
    message: string;
    severity: 'error' | 'warning';
  }>;
  warnings: Array<{
    field: string;
    value: any;
    message: string;
  }>;
}

// ============================================================================
// PHASE 7: PREDICTIVE ANALYTICS
// ============================================================================

export interface CashFlowPrediction {
  period: string; // e.g., "2026-03", "Q1 2026"
  predictedInflow: number;
  predictedOutflow: number;
  netCashFlow: number;
  confidence: number; // 0-100
  breakdown: {
    loanRepayments: number;
    savingsDeposits: number;
    newLoans: number;
    withdrawals: number;
    operationalExpenses: number;
  };
  trend: 'increasing' | 'decreasing' | 'stable';
}

export interface LoanRecoveryForecast {
  memberId: string;
  memberName: string;
  currentOutstanding: number;
  predictedRecoveryDate: string;
  recoveryProbability: number; // 0-100
  riskLevel: 'low' | 'medium' | 'high';
  suggestedActions: string[];
  monthlyPredictions: Array<{
    month: string;
    expectedPayment: number;
    remainingBalance: number;
  }>;
}

export interface MemberGrowthPrediction {
  period: string;
  predictedNewMembers: number;
  predictedChurnMembers: number;
  netGrowth: number;
  totalMembersProjected: number;
  confidence: number; // 0-100
  growthRate: number; // percentage
  factors: {
    seasonalTrend: string;
    economicIndicators: string;
    historicalPattern: string;
  };
}

export interface PredictionModel {
  id: string;
  type: 'cash_flow' | 'loan_recovery' | 'member_growth';
  createdAt: number;
  accuracy: number; // 0-100
  dataPoints: number;
  lastTrained: number;
}

// ============================================================================
// PHASE 8: AUTOMATED WORKFLOWS
// ============================================================================

export interface WorkflowRule {
  id: string;
  name: string;
  type: 'categorization' | 'reconciliation' | 'backup' | 'report';
  enabled: boolean;
  conditions: {
    field: string;
    operator: 'equals' | 'contains' | 'greater_than' | 'less_than';
    value: any;
  }[];
  actions: {
    type: 'categorize' | 'flag' | 'notify' | 'export';
    params: any;
  }[];
  schedule?: {
    frequency: 'daily' | 'weekly' | 'monthly';
    time?: string; // HH:mm format
    dayOfWeek?: number; // 0-6
    dayOfMonth?: number; // 1-31
  };
  createdAt: number;
  lastRun?: number;
}

export interface AutoCategorizationRule {
  id: string;
  pattern: string; // Regex or keyword
  category: string;
  accountType: AccountType;
  confidence: number; // 0-100
  priority: number; // Higher = applied first
}

export interface ReconciliationResult {
  date: string;
  totalTransactions: number;
  matchedTransactions: number;
  unmatchedTransactions: number;
  discrepancies: Array<{
    transactionId: string;
    issue: string;
    expectedAmount: number;
    actualAmount: number;
  }>;
  balanceMatches: boolean;
  suggestions: string[];
}

export interface BackupSchedule {
  id: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  time: string; // HH:mm
  enabled: boolean;
  lastBackup?: number;
  nextBackup: number;
  backupLocation: 'local' | 'cloud';
  includeAttachments: boolean;
}

export interface AutoReport {
  id: string;
  name: string;
  type: 'financial' | 'member' | 'loan' | 'custom';
  schedule: {
    frequency: 'daily' | 'weekly' | 'monthly';
    recipients: string[]; // Email addresses
  };
  filters?: FilterCriteria;
  format: 'pdf' | 'csv' | 'excel';
  enabled: boolean;
  lastGenerated?: number;
}

// ============================================================================
// PHASE 9: MULTILINGUAL SUPPORT
// ============================================================================

export interface LanguagePreference {
  userId: string;
  primaryLanguage: 'marathi' | 'english' | 'bilingual';
  voiceEnabled: boolean;
  autoTranslate: boolean;
  preferredScript: 'devanagari' | 'latin';
}

export interface TranslationEntry {
  id: string;
  english: string;
  marathi: string;
  category: 'ui' | 'command' | 'message' | 'report';
  context?: string;
}

export interface VoiceCommand {
  id: string;
  marathiCommand: string;
  englishEquivalent: string;
  action: string;
  confidence: number; // 0-100
  alternates?: string[];
}

export interface BilingualResponse {
  english: string;
  marathi: string;
  format: 'text' | 'voice';
  timestamp: number;
}

// ============================================================================
// PHASE 10: SECURITY & COMPLIANCE
// ============================================================================

export interface AuditLog {
  id: string;
  timestamp: number;
  userId: string;
  userName: string;
  action: 'create' | 'update' | 'delete' | 'view' | 'export';
  entityType: 'member' | 'transaction' | 'loan' | 'report' | 'settings';
  entityId: string;
  details: string;
  ipAddress?: string;
  changes?: {
    field: string;
    oldValue: any;
    newValue: any;
  }[];
}

export interface SuspiciousActivity {
  id: string;
  timestamp: number;
  activityType: 'large_transaction' | 'unusual_pattern' | 'multiple_failures' | 'data_anomaly';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  entityType: string;
  entityId: string;
  riskScore: number; // 0-100
  autoBlocked: boolean;
  resolved: boolean;
  resolvedBy?: string;
  resolvedAt?: number;
}

export interface ComplianceRule {
  id: string;
  name: string;
  category: 'financial' | 'data_privacy' | 'operational' | 'regulatory';
  description: string;
  enabled: boolean;
  severity: 'info' | 'warning' | 'error';
  checkFunction: string; // Function name to execute
  schedule?: 'realtime' | 'daily' | 'weekly' | 'monthly';
}

export interface SecurityAlert {
  id: string;
  timestamp: number;
  type: 'unauthorized_access' | 'data_breach' | 'compliance_violation' | 'suspicious_activity';
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  details: any;
  acknowledged: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: number;
}

export interface DataValidationResult {
  valid: boolean;
  errors: Array<{
    field: string;
    message: string;
    severity: 'error' | 'warning';
  }>;
  warnings: Array<{
    field: string;
    message: string;
  }>;
  score: number; // 0-100, data quality score
}
