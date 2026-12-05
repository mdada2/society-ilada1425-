
import React, { useState, useRef, useEffect } from 'react';
import { Bot, X, Send, Mic, Loader2, Sparkles, Command, MessageSquarePlus, Check, AlertTriangle, ArrowRight, UserPlus, Paperclip, FileSpreadsheet, Camera, GripHorizontal, WifiOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { buildCustomColumnsFromLabels } from '../utils/columnLabels';
import {
    askSocietyAI,
    scanTableData,
    analyzeFinancialTrends,
    predictDefaulters,
    analyzeByVillage,
    calculateLoanEligibility,
    forecastInterest,
    calculateEMI,
    analyzeProfitLoss,
    analyzeNotificationPriorities,
    generateSmartReminderMessage,
    analyzeBulkOperation,
    generateDocumentContent,
    parseNaturalLanguageQuery,
    generatePredictionInsights,
    suggestWorkflowOptimizations
} from '../services/ai';
import {
    buildPaddySummaryText,
    LocalConversationEntity,
    LocalMitraActionLink,
    LocalMitraContext,
    resolveLocalMitraQuery
} from '../services/localMitraEngine';
import {
    generatePaymentReminders,
    generateMeetingAlerts,
    generateAuditReminders,
    generateSeasonAlerts,
    scheduleReminders
} from '../services/notifications';
import {
    bulkCalculateInterest,
    applyBulkInterestCalculation,
    prepareBulkSMS,
    exportBulkCalculationToCSV
} from '../services/bulkOperations';
import {
    generateLoanAgreement,
    generateReceipt,
    generateMeetingMinutes,
    validateDocumentData
} from '../services/documentGeneration';
import {
    searchMembers,
    searchTransactions,
    detectDuplicates,
    validateMemberData,
    validateTransactionData
} from '../services/smartSearch';
import {
    predictCashFlow,
    forecastLoanRecovery,
    predictMemberGrowth,
    getPredictionSummary
} from '../services/predictiveAnalytics';
import {
    categorizeTransaction,
    batchCategorizeTransactions,
    reconcileTransactions,
    generateBackupData,
    generateFinancialReport
} from '../services/automatedWorkflows';
import {
    recognizeVoiceCommand,
    translate,
    generateBilingualResponse,
    getMultilingualSummary,
    marathiVoiceCommands
} from '../services/multilingualSupport';
import {
    detectSuspiciousActivity,
    checkCompliance,
    validateData,
    getSecuritySummary,
    exportAuditReport
} from '../services/securityCompliance';
import {
    exportMembersToExcel,
    exportTransactionsToExcel,
    exportLoansToExcel,
    exportFinancialReportToExcel,
    getExportSummary
} from '../services/excelExport';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { AppSettings, CustomRegister, Member, OfficialLetterRecord, PaddyCommissionConfig, ReportHeaders, ThemeMode } from '../types';
import { normalizeOfficialLetterTable, sanitizeTableForSave } from '../utils/officialLetterTableUtils';


const INITIAL_GREETING =
    'नमस्कार! मी Society Mitra आहे. सभासद, धान शेतकरी, टोकन, ७/१२, कमिशन बिले किंवा App च्या नवीन फीचर्सबद्दल विचारा (इंटरनेटशिवायही स्थानिक माहिती मिळते!).';

const QUICK_PROMPT_CHIPS: Array<{ label: string; prompt: string }> = [
    { label: '📊 धान व टोकन सारांश', prompt: 'एकूण धान व टोकन सारांश दाखव' },
    { label: '⏳ बाकी पेमेंट यादी', prompt: 'कोणाचे धान टोकन पेमेंट बाकी आहे?' },
    { label: '✍️ पत्र / नोट लिहा', prompt: 'महामंडळाला गोदाम भाड्याचे पैसे मिळणेबाबत अधिकृत पत्र लिहून दे' },
    { label: '📋 नवीन टेबल बनवा', prompt: 'खत वाटप नोंद नावाचे नवीन टेबल बनव — दिनांक, शेतकरी नाव, खत प्रकार, पोती, रक्कम' },
    { label: '🧾 कमिशन व MSP दर', prompt: 'एकूण कमिशन, MSP दर व मर्यादा किती?' },
    { label: '🏛️ सभासद व कर्ज आढावा', prompt: 'एकूण सभासद व कर्ज बाकी किती?' },
    { label: '🌾 ७/१२ कसा जोडावा?', prompt: '७/१२ कसा जोडायचा?' },
    { label: '🔐 डिलीट PIN नियम', prompt: 'डिलीट करताना Security PIN नियम काय आहे?' },
];

interface ChatMessage {
    role: 'user' | 'ai';
    text: string;
    links?: LocalMitraActionLink[];
    badge?: string;
}

const renderFormattedChatText = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={idx} className="font-bold">{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return (
                <code
                    key={idx}
                    className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80 font-mono text-[12px]"
                >
                    {part.slice(1, -1)}
                </code>
            );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
};

const COMMANDS = [
    { cmd: '/home', label: 'Go to Dashboard', text: 'Go to Dashboard', action: 'NAVIGATE', payload: '/' },
    { cmd: '/members', label: 'Members List', text: 'Go to Members', action: 'NAVIGATE', payload: '/members' },
    { cmd: '/farmers', label: '🌾 धान शेतकरी व टोकन', text: 'Open Paddy Farmers', action: 'NAVIGATE', payload: '/paddy-farmers' },
    { cmd: '/billing', label: '🧾 धान कमिशन व बिले', text: 'Open Paddy Commission Bills', action: 'NAVIGATE', payload: '/paddy-billing' },
    { cmd: '/registers', label: '📋 कस्टम नोंदवही व टेबल्स', text: 'Open Custom Registers', action: 'NAVIGATE', payload: '/custom-registers' },
    { cmd: '/letter', label: '📝 अधिकृत पत्र / नोट्स', text: 'Open Official Letters', action: 'NAVIGATE', payload: '/meetings?tab=official_letter' },
    { cmd: '/paddy', label: '🛒 धान खरेदी', text: 'Open Paddy Purchase', action: 'NAVIGATE', payload: '/paddy-purchase' },
    { cmd: '/dispatch', label: '🚛 डिस्पॅच / मिल', text: 'Open Dispatch', action: 'NAVIGATE', payload: '/dispatch' },
    { cmd: '/paddysummary', label: '📊 धान व शेतकरी सारांश (Offline)', text: 'Paddy & farmer summary', action: 'AI_FUNCTION', payload: 'paddy_summary' },
    { cmd: '/help', label: '💡 App व फीचर्स मदत (Offline)', text: 'Show app help', action: 'AI_FUNCTION', payload: 'local_help' },
    { cmd: '/transactions', label: 'Daily Transactions', text: 'Open Transactions', action: 'NAVIGATE', payload: '/transactions' },
    { cmd: '/reports', label: 'Reports', text: 'Open Reports', action: 'NAVIGATE', payload: '/reports' },
    { cmd: '/calc', label: 'Loan Calculator', text: 'Open Loan Calculator', action: 'NAVIGATE', payload: '/loan-calculator' },
    { cmd: '/settings', label: 'Settings', text: 'Open Settings', action: 'NAVIGATE', payload: '/settings' },
    { cmd: '/dark', label: 'Dark Mode', text: 'Turn on Dark Mode', action: 'THEME', payload: 'dark' },
    { cmd: '/light', label: 'Light Mode', text: 'Turn on Light Mode', action: 'THEME', payload: 'light' },
    { cmd: '/logout', label: 'Logout', text: 'Logout', action: 'LOGOUT', payload: null },
    // Phase 1: Advanced Analytics Commands
    { cmd: '/analyze', label: '📊 Financial Analysis', text: 'Analyze financial trends', action: 'AI_FUNCTION', payload: 'analyze' },
    { cmd: '/predict', label: '🎯 Predict Defaulters', text: 'Predict defaulter risk', action: 'AI_FUNCTION', payload: 'predict' },
    { cmd: '/village', label: '🏘️ Village Analysis', text: 'Analyze by village', action: 'AI_FUNCTION', payload: 'village' },
    { cmd: '/eligibility', label: '✅ Loan Eligibility', text: 'Check loan eligibility', action: 'AI_FUNCTION', payload: 'eligibility' },
    { cmd: '/forecast', label: '📈 Interest Forecast', text: 'Forecast interest income', action: 'AI_FUNCTION', payload: 'forecast' },
    { cmd: '/emi', label: '💰 EMI Calculator', text: 'Calculate EMI', action: 'AI_FUNCTION', payload: 'emi' },
    { cmd: '/profitloss', label: '📉 P&L Analysis', text: 'Analyze profit/loss', action: 'AI_FUNCTION', payload: 'profitloss' },
    // Phase 3: Notification & Reminder Commands
    { cmd: '/reminders', label: '🔔 Payment Reminders', text: 'Show payment reminders', action: 'AI_FUNCTION', payload: 'reminders' },
    { cmd: '/notifications', label: '📬 Notifications', text: 'Analyze notification priorities', action: 'AI_FUNCTION', payload: 'notifications' },
    // Phase 4: Bulk Operations Commands
    { cmd: '/bulkinterest', label: '🧮 Bulk Interest Calc', text: 'Calculate interest for all members', action: 'AI_FUNCTION', payload: 'bulkinterest' },
    { cmd: '/bulksms', label: '📱 Bulk SMS', text: 'Prepare bulk SMS', action: 'AI_FUNCTION', payload: 'bulksms' },
    { cmd: '/bulkanalysis', label: '📊 Bulk Analysis', text: 'Analyze bulk operation', action: 'AI_FUNCTION', payload: 'bulkanalysis' },
    // Phase 5: Document Generation Commands
    { cmd: '/loanagreement', label: '📄 Loan Agreement', text: 'Generate loan agreement', action: 'AI_FUNCTION', payload: 'loanagreement' },
    { cmd: '/receipt', label: '🧾 Receipt', text: 'Generate receipt', action: 'AI_FUNCTION', payload: 'receipt' },
    { cmd: '/minutes', label: '📝 Meeting Minutes', text: 'Generate meeting minutes', action: 'AI_FUNCTION', payload: 'minutes' },
    // Phase 6: Smart Search Commands
    { cmd: '/search', label: '🔍 Smart Search', text: 'Search members and transactions', action: 'AI_FUNCTION', payload: 'search' },
    { cmd: '/duplicates', label: '👥 Find Duplicates', text: 'Detect duplicate members', action: 'AI_FUNCTION', payload: 'duplicates' },
    { cmd: '/validate', label: '✅ Validate Data', text: 'Validate member data', action: 'AI_FUNCTION', payload: 'validate' },
    // Phase 7: Predictive Analytics Commands
    { cmd: '/predictcash', label: '💰 Cash Flow Forecast', text: 'Predict cash flow', action: 'AI_FUNCTION', payload: 'predictcash' },
    { cmd: '/predictloans', label: '📈 Loan Recovery', text: 'Forecast loan recovery', action: 'AI_FUNCTION', payload: 'predictloans' },
    { cmd: '/predictgrowth', label: '📈 Member Growth', text: 'Predict member growth', action: 'AI_FUNCTION', payload: 'predictgrowth' },
    // Phase 8: Automated Workflows Commands
    { cmd: '/autocategorize', label: '🏷️ Auto-Categorize', text: 'Auto-categorize transactions', action: 'AI_FUNCTION', payload: 'autocategorize' },
    { cmd: '/reconcile', label: '⚖️ Reconcile', text: 'Reconcile accounts', action: 'AI_FUNCTION', payload: 'reconcile' },
    { cmd: '/backup', label: '💾 Backup', text: 'Generate backup', action: 'AI_FUNCTION', payload: 'backup' },
    { cmd: '/autoreport', label: '📊 Auto-Report', text: 'Generate automated report', action: 'AI_FUNCTION', payload: 'autoreport' },
    // Phase 9: Multilingual Support Commands
    { cmd: '/translate', label: '🌐 Translate', text: 'Translate text', action: 'AI_FUNCTION', payload: 'translate' },
    { cmd: '/voice', label: '🎤 Voice Commands', text: 'Show voice commands', action: 'AI_FUNCTION', payload: 'voice' },
    { cmd: '/bilingual', label: '🗣️ Bilingual', text: 'Bilingual response', action: 'AI_FUNCTION', payload: 'bilingual' },
    // Phase 10: Security & Compliance Commands
    { cmd: '/security', label: '🔒 Security', text: 'Security summary', action: 'AI_FUNCTION', payload: 'security' },
    { cmd: '/suspicious', label: '⚠️ Suspicious', text: 'Detect suspicious activity', action: 'AI_FUNCTION', payload: 'suspicious' },
    { cmd: '/compliance', label: '✅ Compliance', text: 'Check compliance', action: 'AI_FUNCTION', payload: 'compliance' },
    { cmd: '/audit', label: '📝 Audit', text: 'Audit report', action: 'AI_FUNCTION', payload: 'audit' },
    // Excel Export Commands
    { cmd: '/export', label: '📊 Export', text: 'Export options', action: 'AI_FUNCTION', payload: 'export' },
    { cmd: '/export members', label: '👥 Export Members', text: 'Export members to Excel', action: 'AI_FUNCTION', payload: 'export_members' },
    { cmd: '/export transactions', label: '💸 Export Transactions', text: 'Export transactions to Excel', action: 'AI_FUNCTION', payload: 'export_transactions' },
    { cmd: '/export loans', label: '💰 Export Loans', text: 'Export loans to Excel', action: 'AI_FUNCTION', payload: 'export_loans' },
    { cmd: '/export report', label: '📄 Export Report', text: 'Export financial report to Excel', action: 'AI_FUNCTION', payload: 'export_report' },
];


const AIChatWidget = () => {
    const {
        members,
        transactions,
        settings,
        localSettings,
        updateSettings,
        updateLocalSettings,
        logout,
        updateMember,
        addTransaction,
        addMember,
        paddyPurchases,
        dispatches,
        paddySeasons,
        getActiveSeason,
        paddyTokens,
        paddyFarmerProfiles,
        paddySocietyBills,
        paddyCommissionConfigs,
        nclRecords,
        societyBanks,
        customRegisters,
        addCustomRegister,
        updateCustomRegister,
        upsertPaddyCommissionConfig,
        addOfficialLetter
    } = useApp();
    const { showToast } = useDialog();
    const navigate = useNavigate();

    const activeSeasonCode =
        getActiveSeason()?.code || settings.paddySettings?.currentSeason || paddySeasons[0]?.code || '';

    const mitraContext: LocalMitraContext = {
        members,
        transactions,
        settings,
        paddyPurchases,
        dispatches,
        paddySeasons,
        activeSeasonCode,
        paddyTokens,
        paddyFarmerProfiles,
        paddySocietyBills,
        paddyCommissionConfigs,
        nclRecords,
        societyBanks,
        customRegisters,
        canUseCloudAI: Boolean(navigator.onLine && settings.geminiApiKey)
    };

    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [messages, setMessages] = useState<ChatMessage[]>([
        { role: 'ai', text: INITIAL_GREETING, badge: 'स्थानिक + AI' }
    ]);
    const [isLoading, setIsLoading] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [lastAction, setLastAction] = useState<string | null>(null);
    const [pendingAction, setPendingAction] = useState<{ type: string; payload: any; summary?: string } | null>(null);
    const [pendingDownload, setPendingDownload] = useState<any[] | null>(null);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [focusedEntity, setFocusedEntity] = useState<LocalConversationEntity | null>(null);

    // Draggable Button Position
    const [btnPos, setBtnPos] = useState<{ x: number, y: number }>(() => {
        const saved = localStorage.getItem('mitra_btn_pos');
        if (saved) {
            const parsed = JSON.parse(saved);
            // Initial safe bounds check
            return {
                x: Math.max(10, Math.min(window.innerWidth - 80, parsed.x)),
                y: Math.max(10, Math.min(window.innerHeight - 100, parsed.y))
            };
        }
        return { x: window.innerWidth - 80, y: window.innerHeight - 150 };
    });

    const isDragging = useRef(false);
    const hasMoved = useRef(false);
    const dragOffset = useRef<{ x: number, y: number }>({ x: 0, y: 0 });
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const chatContainerRef = useRef<HTMLDivElement>(null);
    const toggleButtonRef = useRef<HTMLButtonElement>(null);

    const scrollToBottom = () => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); };
    useEffect(scrollToBottom, [messages]);

    // Sync button position to storage
    useEffect(() => {
        localStorage.setItem('mitra_btn_pos', JSON.stringify(btnPos));
    }, [btnPos]);

    // Ensure button doesn't stay off-screen when resizing or switching to mobile
    useEffect(() => {
        const handleResize = () => {
            setBtnPos(prev => ({
                x: Math.max(10, Math.min(window.innerWidth - 80, prev.x)),
                y: Math.max(10, Math.min(window.innerHeight - 100, prev.y))
            }));
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // Drag Handlers
    const onDragStart = (e: React.MouseEvent | React.TouchEvent) => {
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

        dragOffset.current = {
            x: clientX - btnPos.x,
            y: clientY - btnPos.y
        };
        isDragging.current = true;
        hasMoved.current = false;

        const onMove = (moveEvent: MouseEvent | TouchEvent) => {
            if (!isDragging.current) return;
            const mX = 'touches' in moveEvent ? moveEvent.touches[0].clientX : moveEvent.clientX;
            const mY = 'touches' in moveEvent ? moveEvent.touches[0].clientY : moveEvent.clientY;

            const newX = mX - dragOffset.current.x;
            const newY = mY - dragOffset.current.y;

            // Boundary checks
            const boundedX = Math.max(10, Math.min(window.innerWidth - 70, newX));
            const boundedY = Math.max(10, Math.min(window.innerHeight - 70, newY));

            if (Math.abs(newX - btnPos.x) > 5 || Math.abs(newY - btnPos.y) > 5) {
                hasMoved.current = true;
            }

            setBtnPos({ x: boundedX, y: boundedY });
        };

        const onEnd = () => {
            isDragging.current = false;
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onEnd);
            document.removeEventListener('touchmove', onMove);
            document.removeEventListener('touchend', onEnd);
        };

        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onEnd);
        document.addEventListener('touchmove', onMove, { passive: false });
        document.addEventListener('touchend', onEnd);
    };

    const handleToggle = () => {
        if (!hasMoved.current) {
            setIsOpen(!isOpen);
        }
    };

    if (!localSettings.enableAI) return null;

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setQuery(val);
        setShowSuggestions(val.startsWith('/'));
    };

    const handleCommandSelect = (cmdText: string) => {
        const commandObj = COMMANDS.find(c => c.text === cmdText || c.cmd === cmdText);
        if (commandObj) {
            setQuery(commandObj.cmd);
            setTimeout(() => handleSend(commandObj.cmd), 50);
        } else {
            setQuery(cmdText);
        }
        setShowSuggestions(false);
    };

    const handleNewChat = (e: React.MouseEvent) => {
        e.stopPropagation();
        setMessages([{ role: 'ai', text: INITIAL_GREETING, badge: 'स्थानिक + AI' }]);
        setQuery('');
        setLastAction(null);
        setPendingAction(null);
        setPendingDownload(null);
        setShowSuggestions(false);
        setFocusedEntity(null);
    };

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!navigator.onLine) {
            setMessages(prev => [...prev, { role: 'ai', text: "Offline: Cannot scan images without internet connection." }]);
            return;
        }
        setMessages(prev => [...prev, { role: 'user', text: "📷 Scanning image for table data..." }]);
        setIsLoading(true);
        setPendingDownload(null);
        const reader = new FileReader();
        reader.onloadend = async () => {
            const base64 = (reader.result as string).split(',')[1];
            const data = await scanTableData(base64);
            setIsLoading(false);
            if (data && data.length > 0) {
                setPendingDownload(data);
                setMessages(prev => [...prev, { role: 'ai', text: `Success! I extracted ${data.length} records from the image.` }]);
            } else {
                setMessages(prev => [...prev, { role: 'ai', text: "Sorry, I couldn't identify any clear table data in that image." }]);
            }
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    const handleDownloadCSV = () => {
        if (!pendingDownload) return;
        const headers = ["MemberNo", "Name", "Village", "Mobile", "Category"];
        const csvContent = [
            headers.join(','),
            ...pendingDownload.map(row => [row.memberNo || '', `"${row.name || ''}"`, row.village || '', row.mobile || '', row.category || ''].join(','))
        ].join('\n');
        const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url; link.download = `Scanned_Data_${format(new Date(), 'dd-MM-yyyy')}.csv`;
        document.body.appendChild(link); link.click(); document.body.removeChild(link);
        setPendingDownload(null);
        setLastAction("Extracted Data Downloaded");
    };

    const executePendingAction = () => {
        if (!pendingAction) return;
        const { type, payload } = pendingAction;
        try {
            if (type === 'UPDATE_MEMBER') {
                const member = members.find(m => m.id === payload.memberId);
                if (member && payload.updates) {
                    updateMember({ ...member, ...payload.updates });
                    setLastAction(`Member Updated: ${member.name}`);
                    setMessages(prev => [...prev, { role: 'ai', text: `Done! I have updated details for ${member.name}.` }]);
                } else {
                    setMessages(prev => [...prev, { role: 'ai', text: `Failed. Member not found or invalid updates.` }]);
                }
            }
            else if (type === 'ADD_MEMBER') {
                const nextNo = payload.memberNo || `TEMP-${Math.floor(Math.random() * 1000)}`;
                const newMember: Member = {
                    id: Date.now().toString(), memberNo: nextNo, name: payload.name || 'New Member',
                    village: payload.village || '', mobile: payload.mobile || '', gender: payload.gender || 'Male',
                    category: payload.category || 'OPEN', dob: payload.dob || '', aadhar: payload.aadhar || '',
                    isActive: true, shareBalance: 0, savingsBalance: 0, loanPrincipal: 0, loanInterestDue: 0, fdBalance: 0,
                    bankAccountNo: '', landArea: '', loanAccountNo: '', farmerId: ''
                };
                addMember(newMember);
                setLastAction(`New Member Added: ${newMember.name}`);
                setMessages(prev => [...prev, { role: 'ai', text: `Success! ${newMember.name} (No: ${newMember.memberNo}) has been added.` }]);
            }
            else if (type === 'ADD_TRANSACTION') {
                const transaction: any = {
                    id: Date.now().toString(), date: format(new Date(), 'yyyy-MM-dd'), type: payload.txnType || 'Credit',
                    accountType: payload.accountType, amount: payload.amount, details: payload.details || 'Entry via AI Assistant',
                    timestamp: Date.now(), memberId: payload.memberId, memberName: members.find(m => m.id === payload.memberId)?.name
                };
                addTransaction(transaction);
                setLastAction(`Transaction Added: ₹${payload.amount}`);
                setMessages(prev => [...prev, { role: 'ai', text: `Done! Added transaction of ₹${payload.amount} successfully.` }]);
            }
            else if (type === 'CREATE_CUSTOM_REGISTER') {
                const title = (payload?.title || 'नवीन कस्टम नोंदवही').toString().trim();
                const rawCols: string[] = Array.isArray(payload?.columns) && payload.columns.length > 0
                    ? payload.columns.map((c: any) => String(c).trim()).filter(Boolean)
                    : ['दिनांक', 'तपशील / नाव', 'संख्या', 'रक्कम (₹)', 'शेरा'];
                const newReg: CustomRegister = {
                    id: `creg_${Date.now()}`,
                    title,
                    description: payload?.description ? String(payload.description).trim() : undefined,
                    columns: buildCustomColumnsFromLabels(rawCols),
                    rows: [],
                    createdAt: Date.now(),
                    updatedAt: Date.now()
                };
                addCustomRegister(newReg);
                setLastAction(`नवीन टेबल तयार: ${title}`);
                showToast(`नवीन टेबल "${title}" तयार झाले!`, 'success', 'टेबल तयार');
                navigate(`/custom-registers?id=${newReg.id}`);
                if (window.innerWidth < 768) setIsOpen(false);
                setMessages(prev => [
                    ...prev,
                    {
                        role: 'ai',
                        badge: 'App बदल पूर्ण',
                        text: `✅ नवीन कस्टम टेबल **${title}** (${newReg.columns.length} रकाने) तयार करून जतन केले आहे!`,
                        links: [{ label: `📋 "${title}" टेबल उघडा`, path: `/custom-registers?id=${newReg.id}` }]
                    }
                ]);
            }
            else if (type === 'ADD_CUSTOM_COLUMN') {
                const colLabel = (payload?.columnLabel || '').toString().trim();
                const targetTitle = (payload?.tableTitle || '').toString().trim().toLowerCase();
                const target = (targetTitle
                    ? customRegisters.find(r => r.title.toLowerCase() === targetTitle || r.title.toLowerCase().includes(targetTitle))
                    : customRegisters[0]) || customRegisters[0];
                if (!colLabel) {
                    setMessages(prev => [...prev, { role: 'ai', text: '⚠️ नवीन रकान्याचे नाव स्पष्ट नाही.' }]);
                } else if (!target) {
                    setMessages(prev => [
                        ...prev,
                        {
                            role: 'ai',
                            text: '⚠️ सध्या कोणतेही कस्टम टेबल उपलब्ध नाही. प्रथम नवीन टेबल तयार करा.',
                            links: [{ label: '📋 कस्टम नोंदवही उघडा', path: '/custom-registers' }]
                        }
                    ]);
                } else {
                    const [newCol] = buildCustomColumnsFromLabels([colLabel]);
                    newCol.key = `c_${Date.now().toString(36)}_${target.columns.length + 1}`;
                    updateCustomRegister({
                        ...target,
                        columns: [...target.columns, newCol],
                        updatedAt: Date.now()
                    });
                    setLastAction(`रकाना जोडला: ${colLabel}`);
                    showToast(`"${target.title}" मध्ये "${colLabel}" रकाना जोडला!`, 'success', 'रकाना जोडला');
                    setMessages(prev => [
                        ...prev,
                        {
                            role: 'ai',
                            badge: 'App बदल पूर्ण',
                            text: `✅ **${target.title}** टेबलमध्ये नवीन रकाना **${colLabel}** जोडला आहे!`,
                            links: [{ label: `📋 ${target.title} पहा`, path: `/custom-registers?id=${target.id}` }]
                        }
                    ]);
                }
            }
            else if (type === 'RENAME_COLUMN_LABEL') {
                const fromLabel = (payload?.fromLabel || '').toString().trim();
                const toLabel = (payload?.toLabel || '').toString().trim();
                if (!fromLabel || !toLabel) {
                    setMessages(prev => [...prev, { role: 'ai', text: '⚠️ आधीचे किंवा नवीन रकान्याचे नाव अपूर्ण आहे.' }]);
                } else {
                    const nextOverrides = { ...(settings.columnLabelOverrides || {}), [fromLabel]: toLabel };
                    updateSettings({ columnLabelOverrides: nextOverrides });
                    setLastAction(`रकाना बदल: ${fromLabel} → ${toLabel}`);
                    showToast(`रकान्याचे नाव "${fromLabel}" → "${toLabel}" बदलले!`, 'success', 'रकाना अपडेट');
                    setMessages(prev => [
                        ...prev,
                        {
                            role: 'ai',
                            badge: 'App बदल पूर्ण',
                            text: `✅ App मधील संबंधित टेबल्स व Excel रिपोर्टमध्ये **${fromLabel}** या रकान्याचे नाव बदलून **${toLabel}** केले आहे!`,
                            links: [{ label: '⚙️ Settings मध्ये पहा', path: '/settings' }]
                        }
                    ]);
                }
            }
            else if (type === 'RESET_COLUMN_LABELS') {
                updateSettings({ columnLabelOverrides: {} });
                setLastAction('रकान्यांची नावे रिसेट केली');
                showToast('सर्व सानुकूल रकान्यांची नावे मूळ नावांवर आणली!', 'success', 'रकाने रिसेट');
                setMessages(prev => [
                    ...prev,
                    {
                        role: 'ai',
                        badge: 'App बदल पूर्ण',
                        text: '✅ सर्व बदललेली रकान्यांची नावे मूळ (Default) नावांवर आणली आहेत.'
                    }
                ]);
            }
            else if (type === 'UPDATE_APP_SETTINGS') {
                const settingPatch: Partial<AppSettings> = {};
                const updatedParts: string[] = [];
                if (payload?.societyName) {
                    settingPatch.societyName = String(payload.societyName).trim();
                    updatedParts.push(`सोसायटी नाव: ${settingPatch.societyName}`);
                }
                const nextLang = payload?.memberNameLanguage || payload?.language;
                if (nextLang === 'mr' || nextLang === 'en') {
                    settingPatch.memberNameLanguage = nextLang;
                    updatedParts.push(`नावांची भाषा: ${nextLang === 'en' ? 'English' : 'मराठी'}`);
                }
                if (Object.keys(settingPatch).length > 0) {
                    updateSettings(settingPatch);
                }
                if (
                    payload?.mspCommonPerQtl !== undefined ||
                    payload?.mspGradeAPerQtl !== undefined ||
                    payload?.paddyLimitQtlPerHa !== undefined
                ) {
                    const seasonKey = activeSeasonCode || settings.paddySettings?.currentSeason || '25K';
                    const existingCfg = paddyCommissionConfigs.find(c => c.season === seasonKey);
                    const nextCfg: PaddyCommissionConfig = {
                        season: seasonKey,
                        mspCommonPerQtl: payload.mspCommonPerQtl !== undefined ? Number(payload.mspCommonPerQtl) : (existingCfg?.mspCommonPerQtl ?? 2300),
                        mspGradeAPerQtl: payload.mspGradeAPerQtl !== undefined ? Number(payload.mspGradeAPerQtl) : (existingCfg?.mspGradeAPerQtl ?? 2320),
                        paddyLimitQtlPerHa: payload.paddyLimitQtlPerHa !== undefined ? Number(payload.paddyLimitQtlPerHa) : (existingCfg?.paddyLimitQtlPerHa ?? 40),
                        commissionPerQtl: existingCfg?.commissionPerQtl ?? 31,
                        hamaliMode: existingCfg?.hamaliMode ?? 'per_bag',
                        hamaliRate: existingCfg?.hamaliRate ?? 0,
                        transportPerQtl: existingCfg?.transportPerQtl ?? 0,
                        godownRentPerQtl: existingCfg?.godownRentPerQtl,
                        otherPerQtl: existingCfg?.otherPerQtl,
                        updatedAt: Date.now()
                    };
                    upsertPaddyCommissionConfig(nextCfg);
                    if (payload.mspCommonPerQtl !== undefined) updatedParts.push(`सामान्य MSP: ₹${nextCfg.mspCommonPerQtl}`);
                    if (payload.mspGradeAPerQtl !== undefined) updatedParts.push(`ग्रेड-A MSP: ₹${nextCfg.mspGradeAPerQtl}`);
                    if (payload.paddyLimitQtlPerHa !== undefined) updatedParts.push(`७/१२ मर्यादा: ${nextCfg.paddyLimitQtlPerHa} Qtl/Ha`);
                }
                const summaryMsg = updatedParts.length > 0 ? updatedParts.join(', ') : 'App सेटिंग्ज';
                setLastAction(`सेटिंग्ज बदल: ${summaryMsg}`);
                showToast(`अपडेट जतन केले: ${summaryMsg}`, 'success', 'सेटिंग्ज जतन');
                setMessages(prev => [
                    ...prev,
                    {
                        role: 'ai',
                        badge: 'App बदल पूर्ण',
                        text: `✅ सेटिंग्ज यशस्वीरित्या बदलल्या: **${summaryMsg}**`
                    }
                ]);
            }
            else if (type === 'CREATE_OFFICIAL_LETTER') {
                const validRoles = ['secretary', 'chairman', 'both', 'custom', 'none'] as const;
                const role = validRoles.includes(payload?.signatoryRole) ? payload.signatoryRole : 'secretary';
                const subjectText = String(payload?.subject || '').trim();
                const bodyText = String(payload?.bodyText || '').trim();
                const normalizedTable = payload?.tableData
                    ? normalizeOfficialLetterTable({
                          enabled: payload.tableData.enabled !== false,
                          ...payload.tableData
                      })
                    : undefined;
                const cleanTable = normalizedTable ? sanitizeTableForSave(normalizedTable) : undefined;
                const newLetter: OfficialLetterRecord = {
                    id: `plet_${Date.now()}`,
                    outwardNo: String(payload?.outwardNo || '').trim(),
                    letterDate: String(payload?.letterDate || format(new Date(), 'yyyy-MM-dd')).trim(),
                    placeLine: payload?.placeLine ? String(payload.placeLine).trim() : 'ईळदा',
                    headerTitle: 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं. १४२५',
                    headerSubtitleLeft: 'ता. अर्जुनी/मोर. जि. गोंदिया',
                    headerSubtitleRight: 'Email- secretaryilada1425@gmail.com',
                    recipientText: String(payload?.recipientText || '').trim(),
                    subject: subjectText || 'कार्यालयीन पत्र / नोट',
                    referenceText: payload?.referenceText ? String(payload.referenceText).trim() : undefined,
                    salutation: payload?.salutation !== undefined ? String(payload.salutation) : 'महोदय,',
                    bodyText: bodyText || subjectText,
                    tableData: cleanTable,
                    signatoryRole: role,
                    signatoryName: payload?.signatoryName ? String(payload.signatoryName).trim() : undefined,
                    copyToList: payload?.copyToList ? String(payload.copyToList).trim() : undefined,
                    category: payload?.category === 'custom_note' ? 'custom_note' : 'official_letter',
                    createdAt: Date.now(),
                    updatedAt: Date.now()
                };
                addOfficialLetter(newLetter);
                setLastAction(`अधिकृत पत्र तयार: ${newLetter.subject}`);
                showToast('अधिकृत पत्र जतन करून लेटरहेडवर उघडले!', 'success', 'पत्र तयार');
                const letterPath = `/meetings?tab=official_letter&letterId=${newLetter.id}`;
                navigate(letterPath);
                if (window.innerWidth < 768) setIsOpen(false);
                setMessages(prev => [
                    ...prev,
                    {
                        role: 'ai',
                        badge: 'पत्र तयार व जतन',
                        text: `✅ **${newLetter.category === 'custom_note' ? 'कस्टम नोट' : 'अधिकृत पत्र'}** ("${newLetter.subject}"${cleanTable ? ` + 📊 टेबल (${cleanTable.rows.length} ओळी)` : ''}) जतन करून लेटरहेड प्रिव्ह्यूवर उघडले आहे! आता थेट प्रिंट किंवा A4 PDF डाउनलोड करू शकता.`,
                        links: [{ label: '📝 पत्र उघडून प्रिंट / PDF पहा', path: letterPath }]
                    }
                ]);
            }
        } catch (e) { alert("Failed to execute action."); }
        setPendingAction(null);
    };

    const cancelPendingAction = () => {
        setPendingAction(null);
        setMessages(prev => [...prev, { role: 'ai', text: "Action cancelled. (कृती रद्द केली)." }]);
    };

    // Handle Phase 1 AI Functions (and offline-first local summary/help)
    const handleAIFunction = async (functionType: string) => {
        if (functionType === 'paddy_summary') {
            const summary = buildPaddySummaryText(mitraContext);
            setMessages(prev => [...prev, { role: 'ai', text: summary.text, links: summary.links, badge: 'स्थानिक आकडेवारी' }]);
            setLastAction('धान व शेतकरी सारांश दाखवला');
            return;
        }
        if (functionType === 'local_help') {
            const helpRes = resolveLocalMitraQuery('help', mitraContext);
            if (helpRes.handled) {
                setMessages(prev => [...prev, { role: 'ai', text: helpRes.text, links: helpRes.links, badge: helpRes.badge }]);
                setLastAction('App मदत मार्गदर्शक');
            }
            return;
        }

        if (!navigator.onLine) {
            setMessages(prev => [...prev, { role: 'ai', text: "⚠️ Offline: हे सखोल AI विश्लेषण करण्यासाठी इंटरनेट आवश्यक आहे. स्थानिक माहितीसाठी '/paddysummary' किंवा '/help' वापरा." }]);
            return;
        }

        setIsLoading(true);
        try {
            switch (functionType) {
                case 'analyze':
                    const analysisResult = await analyzeFinancialTrends(
                        members,
                        transactions,
                        'month',
                        undefined,
                        undefined,
                        settings.geminiApiKey
                    );
                    if (analysisResult) {
                        const msg = `📊 **Financial Analysis (Current Month)**\n\n${analysisResult.summary}\n\n**Key Insights:**\n${analysisResult.insights?.map((i: string) => `• ${i}`).join('\n')}\n\n**Health Score:** ${analysisResult.healthScore}/100`;
                        setMessages(prev => [...prev, { role: 'ai', text: msg }]);
                        setLastAction('Financial Analysis Complete');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "Analysis failed. Please try again." }]);
                    }
                    break;

                case 'predict':
                    const defaulters = await predictDefaulters(members, transactions, settings.geminiApiKey);
                    if (defaulters && defaulters.length > 0) {
                        const msg = `🎯 **Defaulter Risk Prediction**\n\nFound ${defaulters.length} members at risk:\n\n${defaulters.slice(0, 5).map((d: any) => `${d.memberNo} - ${d.name}\nRisk: ${d.riskLevel} (${d.riskScore}/100)\n${d.reason}\n`).join('\n')}`;
                        setMessages(prev => [...prev, { role: 'ai', text: msg }]);
                        setLastAction('Defaulter Prediction Complete');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "✅ Good news! No high-risk members found." }]);
                    }
                    break;

                case 'village':
                    const villageAnalysis = await analyzeByVillage(members, settings.geminiApiKey);
                    if (villageAnalysis) {
                        const msg = `🏘️ **Village-wise Analysis**\n\n${villageAnalysis.summary}\n\n${villageAnalysis.villages?.slice(0, 5).map((v: any) => `**${v.village}**\n• Members: ${v.memberCount}\n• Loans: ₹${v.totalLoans?.toLocaleString('en-IN')}\n• ${v.insight}\n`).join('\n')}`;
                        setMessages(prev => [...prev, { role: 'ai', text: msg }]);
                        setLastAction('Village Analysis Complete');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "Analysis failed. Please try again." }]);
                    }
                    break;

                case 'eligibility':
                    setMessages(prev => [...prev, { role: 'ai', text: "Please specify: Member Number and Requested Amount\nExample: Check eligibility for member 101 for ₹50000" }]);
                    break;

                case 'forecast':
                    const forecast = await forecastInterest(members, 3, settings.geminiApiKey);
                    if (forecast) {
                        const msg = `📈 **Interest Forecast (Next 3 Months)**\n\nProjected Interest: ₹${forecast.totalProjectedInterest?.toLocaleString('en-IN')}\nMonthly Average: ₹${forecast.monthlyAverage?.toLocaleString('en-IN')}\nConfidence: ${forecast.confidence}\n\n**Assumptions:**\n${forecast.assumptions?.map((a: string) => `• ${a}`).join('\n')}`;
                        setMessages(prev => [...prev, { role: 'ai', text: msg }]);
                        setLastAction('Interest Forecast Complete');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "Forecast failed. Please try again." }]);
                    }
                    break;

                case 'emi':
                    // Simple EMI calculation - no API needed
                    const emiResult = calculateEMI(100000, 12, 12);
                    const msg = `💰 **EMI Calculator**\n\nExample: ₹1,00,000 @ 12% for 12 months\n\nEMI: ₹${emiResult.emi.toLocaleString('en-IN')}/month\nTotal Interest: ₹${emiResult.totalInterest.toLocaleString('en-IN')}\nTotal Amount: ₹${emiResult.totalAmount.toLocaleString('en-IN')}\n\nAsk me for custom calculation!`;
                    setMessages(prev => [...prev, { role: 'ai', text: msg }]);
                    setLastAction('EMI Calculated');
                    break;

                case 'profitloss':
                    const now = new Date();
                    const yearStart = new Date(now.getFullYear(), 0, 1).toISOString().split('T')[0];
                    const today = now.toISOString().split('T')[0];

                    const plAnalysis = await analyzeProfitLoss(transactions, members, yearStart, today, settings.geminiApiKey);
                    if (plAnalysis) {
                        const msg = `📉 **Profit & Loss Analysis (YTD)**\n\nIncome: ₹${plAnalysis.totalIncome?.toLocaleString('en-IN')}\nExpenses: ₹${plAnalysis.totalExpenses?.toLocaleString('en-IN')}\nNet P/L: ₹${plAnalysis.netProfitLoss?.toLocaleString('en-IN')}\n\n${plAnalysis.analysis}\n\n**Health:** ${plAnalysis.healthRating}`;
                        setMessages(prev => [...prev, { role: 'ai', text: msg }]);
                        setLastAction('P&L Analysis Complete');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "Analysis failed. Please try again." }]);
                    }
                    break;

                case 'reminders':
                    // Generate payment reminders
                    const paymentReminders = generatePaymentReminders(members, transactions, 7);
                    if (paymentReminders.length > 0) {
                        const msg = `🔔 **Payment Reminders**\n\nFound ${paymentReminders.length} members needing reminders:\n\n${paymentReminders.slice(0, 5).map(r => `• ${members.find(m => m.id === r.memberId)?.name} (${members.find(m => m.id === r.memberId)?.memberNo})\n${r.description}`).join('\n\n')}\n\n${paymentReminders.length > 5 ? `...and ${paymentReminders.length - 5} more` : ''}`;
                        setMessages(prev => [...prev, { role: 'ai', text: msg }]);
                        setLastAction('Payment Reminders Generated');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "✅ No pending payment reminders!" }]);
                    }
                    break;

                case 'notifications':
                    // Analyze notification priorities
                    const notifAnalysis = await analyzeNotificationPriorities(members, transactions, settings.geminiApiKey);
                    if (notifAnalysis) {
                        const msg = `📬 **Notification Priority Analysis**\n\n🔴 Urgent: ${notifAnalysis.urgentCount}\n🟠 High Priority: ${notifAnalysis.highPriorityCount}\n🟡 Medium Priority: ${notifAnalysis.mediumPriorityCount}\n\n**Strategy:**\n${notifAnalysis.strategy}\n\n**Recommendations:**\n${notifAnalysis.recommendations?.map((r: string) => `• ${r}`).join('\n')}`;
                        setMessages(prev => [...prev, { role: 'ai', text: msg }]);
                        setLastAction('Notification Analysis Complete');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "Analysis failed. Please try again." }]);
                    }
                    break;

                case 'bulkinterest':
                    // Bulk interest calculation
                    const bulkResults = bulkCalculateInterest(members);
                    const successCount = bulkResults.filter(r => r.success).length;
                    const totalInterest = bulkResults.reduce((sum, r) => sum + r.calculatedInterest, 0);

                    const bulkMsg = `🧮 **Bulk Interest Calculation**\n\nProcessed: ${bulkResults.length} members\nSuccess: ${successCount}\nFailed: ${bulkResults.length - successCount}\n\nTotal Interest Calculated: ₹${Math.round(totalInterest).toLocaleString('en-IN')}\n\n**Top 5 Results:**\n${bulkResults.slice(0, 5).map(r => `${r.memberNo} - ${r.name}\nInterest: ₹${Math.round(r.calculatedInterest).toLocaleString('en-IN')}\nTotal Due: ₹${Math.round(r.totalDue).toLocaleString('en-IN')}`).join('\n\n')}\n\n💡 Use this data to apply bulk updates or export to CSV.`;
                    setMessages(prev => [...prev, { role: 'ai', text: bulkMsg }]);
                    setLastAction('Bulk Interest Calculated');
                    break;

                case 'bulksms':
                    // Prepare bulk SMS
                    const smsJob = prepareBulkSMS(members, 'Sample message', { hasLoan: true });
                    const smsMsg = `📱 **Bulk SMS Preparation**\n\nTotal Recipients: ${smsJob.recipients.length}\nValid Mobile Numbers: ${smsJob.recipients.length}\n\n**Sample Recipients:**\n${smsJob.recipients.slice(0, 5).map(r => `${r.memberNo} - ${r.name}\n${r.mobile}`).join('\n\n')}\n\n💡 Ready to send! Configure message template and send.`;
                    setMessages(prev => [...prev, { role: 'ai', text: smsMsg }]);
                    setLastAction('Bulk SMS Prepared');
                    break;

                case 'bulkanalysis':
                    // Analyze bulk operation
                    const bulkAnalysis = await analyzeBulkOperation(members, transactions, 'interest', settings.geminiApiKey);
                    if (bulkAnalysis) {
                        const analysisMsg = `📊 **Bulk Operation Analysis**\n\n${bulkAnalysis.recommended ? '✅ Recommended' : '⚠️ Not Recommended'}\n\nEstimated Interest: ₹${bulkAnalysis.estimatedInterest?.toLocaleString('en-IN')}\n\n**Warnings:**\n${bulkAnalysis.warnings?.map((w: string) => `⚠️ ${w}`).join('\n')}\n\n**Recommendations:**\n${bulkAnalysis.recommendations?.map((r: string) => `• ${r}`).join('\n')}`;
                        setMessages(prev => [...prev, { role: 'ai', text: analysisMsg }]);
                        setLastAction('Bulk Analysis Complete');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "Analysis failed. Please try again." }]);
                    }
                    break;

                case 'loanagreement':
                    // Generate loan agreement suggestions
                    const loanDoc = await generateDocumentContent('loan_agreement', {
                        memberName: members[0]?.name || 'Sample Member',
                        loanAmount: 50000,
                        interestRate: 12,
                        repaymentPeriod: 12
                    }, settings.geminiApiKey);

                    if (loanDoc) {
                        const docMsg = `📄 **Loan Agreement Generator**\n\n**Suggested Terms:**\n${loanDoc.terms?.map((t: string) => `• ${t}`).join('\n')}\n\n**Important Clauses:**\n${loanDoc.clauses?.map((c: string) => `• ${c}`).join('\n')}\n\n**Warnings:**\n${loanDoc.warnings?.map((w: string) => `⚠️ ${w}`).join('\n')}\n\n💡 Use these suggestions to create a comprehensive loan agreement.`;
                        setMessages(prev => [...prev, { role: 'ai', text: docMsg }]);
                        setLastAction('Loan Agreement Suggestions Generated');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "Document generation failed. Please try again." }]);
                    }
                    break;

                case 'receipt':
                    // Generate receipt preview
                    if (members.length > 0 && transactions.length > 0) {
                        const sampleMember = members[0];
                        const sampleTxn = transactions[0];
                        const receiptNo = `RCP-${Date.now()}`;

                        const receiptMsg = `🧾 **Receipt Generator**\n\nReceipt Preview:\n\nReceipt No: ${receiptNo}\nMember: ${sampleMember.name} (${sampleMember.memberNo})\nAmount: ₹${sampleTxn.amount.toLocaleString('en-IN')}\nType: ${sampleTxn.type}\nAccount: ${sampleTxn.accountType}\n\n✅ Receipt template ready! You can generate full HTML/PDF receipts for any transaction.`;
                        setMessages(prev => [...prev, { role: 'ai', text: receiptMsg }]);
                        setLastAction('Receipt Preview Generated');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "No transactions found to generate receipt." }]);
                    }
                    break;

                case 'minutes':
                    // Generate meeting minutes suggestions
                    const meetingDoc = await generateDocumentContent('meeting_minutes', {
                        meetingType: 'Monthly',
                        topic: 'General Meeting'
                    }, settings.geminiApiKey);

                    if (meetingDoc) {
                        const minutesMsg = `📝 **Meeting Minutes Generator**\n\n**Suggested Agenda:**\n${meetingDoc.agenda?.map((a: string, i: number) => `${i + 1}. ${a}`).join('\n')}\n\n**Common Resolutions:**\n${meetingDoc.resolutions?.map((r: string) => `• ${r}`).join('\n')}\n\n**Discussion Points:**\n${meetingDoc.discussionPoints?.map((d: string) => `• ${d}`).join('\n')}\n\n💡 Use these suggestions to create comprehensive meeting minutes.`;
                        setMessages(prev => [...prev, { role: 'ai', text: minutesMsg }]);
                        setLastAction('Meeting Minutes Suggestions Generated');
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "Document generation failed. Please try again." }]);
                    }
                    break;

                case 'search':
                    // Smart search with natural language
                    const searchQuery = 'members with loans'; // Default query
                    const searchResults = searchMembers(members, searchQuery, { hasLoan: true });

                    const searchMsg = `🔍 **Smart Search Results**\n\nQuery: "${searchQuery}"\nFound: ${searchResults.totalCount} members\nExecution Time: ${searchResults.executionTime}ms\n\n**Top 5 Results:**\n${searchResults.items.slice(0, 5).map(m => `${m.memberNo} - ${m.name}\nVillage: ${m.village}\nLoan: ₹${(m.loanPrincipal || 0).toLocaleString('en-IN')}`).join('\n\n')}\n\n💡 Try natural language queries like:\n• "Show members from Ilada"\n• "Find members with high loans"\n• "Search for Patil"`;
                    setMessages(prev => [...prev, { role: 'ai', text: searchMsg }]);
                    setLastAction('Search Complete');
                    break;

                case 'duplicates':
                    // Detect duplicate members
                    const duplicateResults = detectDuplicates(members);

                    if (duplicateResults.totalDuplicates > 0) {
                        const dupMsg = `👥 **Duplicate Detection**\n\nTotal Duplicates Found: ${duplicateResults.totalDuplicates}\nGroups: ${duplicateResults.duplicates.length}\n\n**Duplicate Groups:**\n${duplicateResults.duplicates.slice(0, 5).map((d, i) => `\n**Group ${i + 1}** (${d.reason}, ${d.confidence}% confidence):\n${d.group.map(m => `• ${m.memberNo} - ${m.name} (${m.village})`).join('\n')}`).join('\n')}\n\n⚠️ Review these duplicates and merge if necessary.`;
                        setMessages(prev => [...prev, { role: 'ai', text: dupMsg }]);
                    } else {
                        setMessages(prev => [...prev, { role: 'ai', text: "✅ No duplicates found! Your data is clean." }]);
                    }
                    setLastAction('Duplicate Detection Complete');
                    break;

                case 'validate':
                    // Validate member data
                    let validCount = 0;
                    let errorCount = 0;
                    let warningCount = 0;

                    members.slice(0, 10).forEach(m => {
                        const validation = validateMemberData(m);
                        if (validation.valid) validCount++;
                        errorCount += validation.errors.length;
                        warningCount += validation.warnings.length;
                    });

                    const validateMsg = `✅ **Data Validation** (Sample: 10 members)\n\nValid Records: ${validCount}/10\nErrors Found: ${errorCount}\nWarnings: ${warningCount}\n\n**Common Issues:**\n${errorCount > 0 ? '• Missing required fields\n• Invalid mobile numbers\n• Negative values' : '✅ No errors found!'}\n\n💡 Run full validation to check all ${members.length} members.`;
                    setMessages(prev => [...prev, { role: 'ai', text: validateMsg }]);
                    setLastAction('Validation Complete');
                    break;

                case 'predictcash':
                    // Cash flow prediction
                    const cashFlowPredictions = predictCashFlow(members, transactions, 3);
                    const nextMonth = cashFlowPredictions[0];

                    const cashMsg = `💰 **Cash Flow Forecast** (Next 3 Months)\n\n**${nextMonth.period}:**\nInflow: ₹${Math.round(nextMonth.predictedInflow).toLocaleString('en-IN')}\nOutflow: ₹${Math.round(nextMonth.predictedOutflow).toLocaleString('en-IN')}\nNet Cash Flow: ₹${Math.round(nextMonth.netCashFlow).toLocaleString('en-IN')}\nTrend: ${nextMonth.trend}\nConfidence: ${nextMonth.confidence}%\n\n**Breakdown:**\n• Loan Repayments: ₹${Math.round(nextMonth.breakdown.loanRepayments).toLocaleString('en-IN')}\n• Savings Deposits: ₹${Math.round(nextMonth.breakdown.savingsDeposits).toLocaleString('en-IN')}\n• New Loans: ₹${Math.round(nextMonth.breakdown.newLoans).toLocaleString('en-IN')}\n• Withdrawals: ₹${Math.round(nextMonth.breakdown.withdrawals).toLocaleString('en-IN')}\n\n💡 Plan accordingly for ${nextMonth.trend} cash flow.`;
                    setMessages(prev => [...prev, { role: 'ai', text: cashMsg }]);
                    setLastAction('Cash Flow Predicted');
                    break;

                case 'predictloans':
                    // Loan recovery forecast
                    const loanForecasts = forecastLoanRecovery(members, transactions);
                    const highRiskLoans = loanForecasts.filter(f => f.riskLevel === 'high');

                    const loanMsg = `📈 **Loan Recovery Forecast**\n\nTotal Loans: ${loanForecasts.length}\nHigh Risk: ${highRiskLoans.length}\nMedium Risk: ${loanForecasts.filter(f => f.riskLevel === 'medium').length}\nLow Risk: ${loanForecasts.filter(f => f.riskLevel === 'low').length}\n\n**Top 5 High Risk Loans:**\n${highRiskLoans.slice(0, 5).map(f => `\n${f.memberName}\nOutstanding: ₹${Math.round(f.currentOutstanding).toLocaleString('en-IN')}\nRecovery Probability: ${f.recoveryProbability}%\nActions: ${f.suggestedActions[0]}`).join('\n')}\n\n⚠️ Focus on high-risk loans immediately.`;
                    setMessages(prev => [...prev, { role: 'ai', text: loanMsg }]);
                    setLastAction('Loan Recovery Forecasted');
                    break;

                case 'predictgrowth':
                    // Member growth prediction
                    const growthPredictions = predictMemberGrowth(members, 6);
                    const nextGrowth = growthPredictions[0];

                    const growthMsg = `📊 **Member Growth Prediction** (Next 6 Months)\n\n**${nextGrowth.period}:**\nNew Members: ${nextGrowth.predictedNewMembers}\nChurn: ${nextGrowth.predictedChurnMembers}\nNet Growth: ${nextGrowth.netGrowth}\nProjected Total: ${nextGrowth.totalMembersProjected}\nGrowth Rate: ${nextGrowth.growthRate.toFixed(2)}%\nConfidence: ${nextGrowth.confidence}%\n\n**Factors:**\n• ${nextGrowth.factors.seasonalTrend}\n• ${nextGrowth.factors.economicIndicators}\n• ${nextGrowth.factors.historicalPattern}\n\n💡 ${nextGrowth.netGrowth > 0 ? 'Positive growth expected!' : 'Focus on retention strategies.'}`;
                    setMessages(prev => [...prev, { role: 'ai', text: growthMsg }]);
                    setLastAction('Growth Predicted');
                    break;

                case 'autocategorize':
                    // Auto-categorize transactions
                    const categorized = batchCategorizeTransactions(transactions.slice(0, 10));
                    const highConfidence = categorized.filter(c => c.confidence >= 80).length;

                    const catMsg = `🏷️ **Auto-Categorization** (Sample: 10 transactions)\n\nCategorized: ${categorized.length}\nHigh Confidence (≥80%): ${highConfidence}\n\n**Sample Results:**\n${categorized.slice(0, 5).map(c => `\n${c.details.substring(0, 30)}...\nCategory: ${c.suggestedCategory}\nConfidence: ${c.confidence}%`).join('\n')}\n\n💡 Apply to all ${transactions.length} transactions?`;
                    setMessages(prev => [...prev, { role: 'ai', text: catMsg }]);
                    setLastAction('Auto-Categorization Complete');
                    break;

                case 'reconcile':
                    // Reconcile accounts
                    const reconciliation = reconcileTransactions(members, transactions);

                    const reconMsg = `⚖️ **Account Reconciliation**\n\nDate: ${reconciliation.date}\nTotal Transactions: ${reconciliation.totalTransactions}\nMatched: ${reconciliation.matchedTransactions}\nUnmatched: ${reconciliation.unmatchedTransactions}\nBalance Matches: ${reconciliation.balanceMatches ? '✅ Yes' : '❌ No'}\n\n${reconciliation.discrepancies.length > 0 ? `**Discrepancies Found:**\n${reconciliation.discrepancies.slice(0, 3).map(d => `\n${d.issue}\nExpected: ₹${Math.round(d.expectedAmount).toLocaleString('en-IN')}\nActual: ₹${Math.round(d.actualAmount).toLocaleString('en-IN')}`).join('\n')}` : '✅ No discrepancies found!'}\n\n**Suggestions:**\n${reconciliation.suggestions.map(s => `• ${s}`).join('\n')}`;
                    setMessages(prev => [...prev, { role: 'ai', text: reconMsg }]);
                    setLastAction('Reconciliation Complete');
                    break;

                case 'backup':
                    // Generate backup
                    const backupData = generateBackupData(members, transactions);
                    const backupSize = (backupData.length / 1024).toFixed(2);

                    const backupMsg = `💾 **Backup Generated**\n\nSize: ${backupSize} KB\nMembers: ${members.length}\nTransactions: ${transactions.length}\nTimestamp: ${format(new Date(), 'dd-MM-yyyy HH:mm:ss')}\n\n✅ Backup data ready for download\n\n💡 Save this backup securely for disaster recovery.`;
                    setMessages(prev => [...prev, { role: 'ai', text: backupMsg }]);
                    setLastAction('Backup Generated');
                    break;

                case 'autoreport':
                    // Generate automated report
                    const report = generateFinancialReport(members, transactions, 'daily');

                    setMessages(prev => [...prev, { role: 'ai', text: report }]);
                    setLastAction('Report Generated');
                    break;

                case 'translate':
                    // Translation demo
                    const sampleEnglish = "Total Members: 150, Total Loans: ₹500000";
                    const translated = translate(sampleEnglish, 'en-to-mr');

                    const translateMsg = `🌐 **Translation Demo**\n\n**English:**\n${sampleEnglish}\n\n**Marathi (मराठी):**\n${translated}\n\n💡 Translation engine supports 30+ common terms.`;
                    setMessages(prev => [...prev, { role: 'ai', text: translateMsg }]);
                    setLastAction('Translation Complete');
                    break;

                case 'voice':
                    // Voice commands list
                    const voiceMsg = `🎤 **Marathi Voice Commands**\nमराठी आवाज आदेश\n\n${marathiVoiceCommands.slice(0, 10).map((cmd, i) => `${i + 1}. "${cmd.marathiCommand}"\n   → ${cmd.englishEquivalent}\n   Action: ${cmd.action}`).join('\n\n')}\n\n💡 Total ${marathiVoiceCommands.length} voice commands available.\n\n**Usage:**\nSpeak any command in Marathi to execute it.`;
                    setMessages(prev => [...prev, { role: 'ai', text: voiceMsg }]);
                    setLastAction('Voice Commands Listed');
                    break;

                case 'bilingual':
                    // Bilingual response demo
                    const bilingualDemo = generateBilingualResponse(
                        "Financial analysis complete. Total savings: ₹1,000,000. Total loans: ₹500,000."
                    );

                    const bilingualMsg = `🗣️ **Bilingual Response**\nद्विभाषिक प्रतिसाद\n\n**English:**\n${bilingualDemo.english}\n\n**Marathi (मराठी):**\n${bilingualDemo.marathi}\n\n💡 All AI responses can be displayed in both languages.`;
                    setMessages(prev => [...prev, { role: 'ai', text: bilingualMsg }]);
                    setLastAction('Bilingual Response Generated');
                    break;

                case 'security':
                    // Security summary
                    const securitySummary = getSecuritySummary(members, transactions);

                    setMessages(prev => [...prev, { role: 'ai', text: securitySummary }]);
                    setLastAction('Security Summary Generated');
                    break;

                case 'suspicious':
                    // Suspicious activity detection
                    const suspicious = detectSuspiciousActivity(members, transactions);
                    const topSuspicious = suspicious.slice(0, 5);

                    const suspiciousMsg = `⚠️ **Suspicious Activity Detection**\n\nTotal Detected: ${suspicious.length}\n\n**Top 5 High-Risk Activities:**\n${topSuspicious.map((s, i) => `\n${i + 1}. ${s.description}\n   Type: ${s.activityType}\n   Severity: ${s.severity.toUpperCase()}\n   Risk Score: ${s.riskScore}/100\n   Entity: ${s.entityType} (${s.entityId})`).join('\n')}\n\n${suspicious.length > 5 ? `\n... and ${suspicious.length - 5} more activities` : ''}\n\n💡 Review and resolve high-risk activities immediately.`;
                    setMessages(prev => [...prev, { role: 'ai', text: suspiciousMsg }]);
                    setLastAction('Suspicious Activity Detected');
                    break;

                case 'compliance':
                    // Compliance check
                    const complianceResults = checkCompliance(members, transactions);
                    const failed = complianceResults.filter(r => !r.passed);
                    const passed = complianceResults.filter(r => r.passed);

                    const complianceMsg = `✅ **Compliance Check**\n\nTotal Rules: ${complianceResults.length}\nPassed: ${passed.length}\nFailed: ${failed.length}\n\n${failed.length > 0 ? `**Failed Compliance Rules:**\n${failed.map(r => `\n• ${r.rule.name}\n  Category: ${r.rule.category}\n  Severity: ${r.rule.severity.toUpperCase()}\n  Violations: ${r.violations.length}\n  ${r.violations.slice(0, 2).map(v => `  - ${v}`).join('\n')}`).join('\n')}` : '✅ All compliance rules passed!'}\n\n💡 Address failed compliance rules to ensure regulatory adherence.`;
                    setMessages(prev => [...prev, { role: 'ai', text: complianceMsg }]);
                    setLastAction('Compliance Check Complete');
                    break;

                case 'audit':
                    // Audit report
                    const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
                    const auditReport = exportAuditReport(thirtyDaysAgo, Date.now());

                    const auditMsg = `📝 **Audit Report** (Last 30 Days)\n\n${auditReport.substring(0, 800)}...\n\n💡 Full audit report can be exported for detailed analysis.`;
                    setMessages(prev => [...prev, { role: 'ai', text: auditMsg }]);
                    setLastAction('Audit Report Generated');
                    break;

                case 'export':
                    // Export options
                    const exportMsg = getExportSummary();
                    setMessages(prev => [...prev, { role: 'ai', text: exportMsg }]);
                    setLastAction('Export Options Shown');
                    break;

                case 'export_members':
                    // Export members to Excel
                    try {
                        exportMembersToExcel(members);
                        const membersMsg = `✅ **Members Exported to Excel**\n\nTotal Members: ${members.length}\nFile: Members_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx\n\n💡 Check your Downloads folder for the Excel file.`;
                        setMessages(prev => [...prev, { role: 'ai', text: membersMsg }]);
                        setLastAction('Members Exported');
                    } catch (error) {
                        setMessages(prev => [...prev, { role: 'ai', text: '❌ Error exporting members. Please try again.' }]);
                    }
                    break;

                case 'export_transactions':
                    // Export transactions to Excel
                    try {
                        exportTransactionsToExcel(transactions, members);
                        const txnMsg = `✅ **Transactions Exported to Excel**\n\nTotal Transactions: ${transactions.length}\nFile: Transactions_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx\n\n💡 Check your Downloads folder for the Excel file.`;
                        setMessages(prev => [...prev, { role: 'ai', text: txnMsg }]);
                        setLastAction('Transactions Exported');
                    } catch (error) {
                        setMessages(prev => [...prev, { role: 'ai', text: '❌ Error exporting transactions. Please try again.' }]);
                    }
                    break;

                case 'export_loans':
                    // Export loans to Excel
                    try {
                        exportLoansToExcel(members);
                        const loansCount = members.filter(m => (m.loanPrincipal || 0) > 0).length;
                        const loansMsg = `✅ **Loans Exported to Excel**\n\nTotal Loans: ${loansCount}\nFile: Loans_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx\n\n💡 Check your Downloads folder for the Excel file.`;
                        setMessages(prev => [...prev, { role: 'ai', text: loansMsg }]);
                        setLastAction('Loans Exported');
                    } catch (error) {
                        setMessages(prev => [...prev, { role: 'ai', text: '❌ Error exporting loans. Please try again.' }]);
                    }
                    break;

                case 'export_report':
                    // Export financial report to Excel
                    try {
                        exportFinancialReportToExcel(members, transactions);
                        const reportMsg = `✅ **Financial Report Exported to Excel**\n\nMulti-sheet report generated:\n• Summary\n• By Village\n• Account Breakdown\n\nFile: Financial_Report_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx\n\n💡 Check your Downloads folder for the Excel file.`;
                        setMessages(prev => [...prev, { role: 'ai', text: reportMsg }]);
                        setLastAction('Financial Report Exported');
                    } catch (error) {
                        setMessages(prev => [...prev, { role: 'ai', text: '❌ Error exporting report. Please try again.' }]);
                    }
                    break;

                default:
                    setMessages(prev => [...prev, { role: 'ai', text: "Unknown function. Please try again." }]);
            }
        } catch (error: any) {
            console.error("AI Function Error:", error);
            setMessages(prev => [...prev, { role: 'ai', text: "❌ Error processing request. Please check your API key and try again." }]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleSend = async (overrideQuery?: string) => {
        const userText = overrideQuery || query;
        if (!userText.trim()) return;

        setQuery('');
        setShowSuggestions(false);
        setMessages(prev => [...prev, { role: 'user', text: userText }]);
        setLastAction(null);
        setPendingAction(null);
        setPendingDownload(null);

        const matchedCommand = COMMANDS.find(c => c.cmd.toLowerCase() === userText.toLowerCase().trim());
        if (matchedCommand) {
            setIsLoading(true);
            setTimeout(() => {
                setIsLoading(false);
                if (matchedCommand.action === 'NAVIGATE') {
                    navigate(matchedCommand.payload);
                    setLastAction(`Navigated to ${matchedCommand.label}`);
                    setMessages(prev => [...prev, { role: 'ai', text: `Navigating to ${matchedCommand.label}...` }]);
                }
                else if (matchedCommand.action === 'THEME') {
                    updateLocalSettings({ theme: matchedCommand.payload as ThemeMode });
                    setLastAction(`Theme set to ${matchedCommand.payload} (स्थानिक सेटिंग बदलली)`);
                    setMessages(prev => [...prev, { role: 'ai', text: `Theme updated to ${matchedCommand.payload}. This change is local.` }]);
                }
                else if (matchedCommand.action === 'LOGOUT') {
                    setIsOpen(false);
                    logout();
                }
                else if (matchedCommand.action === 'AI_FUNCTION') {
                    // Handle Phase 1 AI Functions & Local Functions
                    handleAIFunction(matchedCommand.payload);
                }
            }, 200);
            return;
        }

        // 1. Check App-Level Local Smart Engine first (works offline AND online with follow-up memory!)
        const localResponse = resolveLocalMitraQuery(userText, mitraContext, focusedEntity);
        if (localResponse.handled) {
            if (localResponse.focusedEntity !== undefined) {
                setFocusedEntity(localResponse.focusedEntity);
            }
            if (localResponse.pendingAction) {
                setPendingAction(localResponse.pendingAction);
            } else {
                setPendingAction(null);
            }
            if (localResponse.navigateTo) {
                navigate(localResponse.navigateTo);
                if (window.innerWidth < 768) setIsOpen(false);
                setLastAction(`उघडले: ${localResponse.navigateTo}`);
            }
            setMessages(prev => [
                ...prev,
                {
                    role: 'ai',
                    text: localResponse.text,
                    links: localResponse.links,
                    badge: localResponse.badge
                }
            ]);
            return;
        }

        // 2. If offline or Gemini API key missing, provide smart App-level guidance instead of blocking
        if (!navigator.onLine || !settings.geminiApiKey) {
            const offlineOrNoKeyNote = !navigator.onLine
                ? '⚠️ सध्या इंटरनेट बंद (Offline) आहे.'
                : 'ℹ️ Settings मध्ये Gemini API Key नसल्यामुळे स्थानिक (App-Level) मोड सुरू आहे.';
            setMessages(prev => [
                ...prev,
                {
                    role: 'ai',
                    badge: 'स्थानिक सहाय्यक',
                    text:
                        `${offlineOrNoKeyNote}\n\n` +
                        `तुम्ही स्थानिक पातळीवर खालील प्रश्न थेट विचारू शकता:\n` +
                        `• "एकूण धान टोकन व पेमेंट बाकी किती?"\n` +
                        `• "कोणाचे पेमेंट बाकी आहे?" किंवा शेतकऱ्याचे नाव / Farmer ID\n` +
                        `• "७/१२ कसा जोडायचा?" / "शेतकरी प्रोफाईल कुठे आहे?"\n` +
                        `• "डिलीट Security PIN काय आहे?" / "कमिशन बिल कुठे दिसेल?"\n` +
                        `• "खत नोंद नावाचे नवीन टेबल बनव — दिनांक, नाव, पोती, रक्कम" / "'गांव' रकान्याचे नाव 'मु.पो.' कर"\n` +
                        `• "महामंडळाला गोदाम भाड्याचे पैसे मिळणेबाबत पत्र लिहून दे"`,
                    links: [
                        { label: 'धान शेतकरी व टोकन', path: '/paddy-farmers' },
                        { label: 'कमिशन व बिले', path: '/paddy-billing' },
                        { label: 'कस्टम नोंदवही व टेबल्स', path: '/custom-registers' },
                        { label: 'अधिकृत पत्र / नोट्स', path: '/meetings?tab=official_letter' },
                        { label: 'सभासद यादी', path: '/members' }
                    ]
                }
            ]);
            return;
        }

        setIsLoading(true);
        try {
            const responseData = await askSocietyAI(
                userText,
                {
                    members,
                    transactions,
                    paddyTokens,
                    paddyFarmerProfiles,
                    paddyPurchases,
                    dispatches,
                    paddySocietyBills,
                    paddyCommissionConfigs,
                    activeSeasonCode,
                    customRegisters,
                    columnLabelOverrides: settings.columnLabelOverrides,
                    societyName: settings.societyName,
                    history: messages
                },
                settings.geminiApiKey
            );
            const isAiErrorText =
                !responseData.action &&
                typeof responseData.text === 'string' &&
                (/^(❌|⏱️|⚠️|Request timed out|Sorry, I processed)/i.test(responseData.text.trim()));
            if (isAiErrorText) {
                const offlineFallback = resolveLocalMitraQuery(
                    userText,
                    { ...mitraContext, canUseCloudAI: false },
                    focusedEntity
                );
                if (offlineFallback.handled) {
                    if (offlineFallback.pendingAction) setPendingAction(offlineFallback.pendingAction);
                    setMessages(prev => [
                        ...prev,
                        { role: 'ai', text: offlineFallback.text, links: offlineFallback.links, badge: offlineFallback.badge }
                    ]);
                    return;
                }
            }
            setMessages(prev => [...prev, { role: 'ai', text: responseData.text || "Processed." }]);
            if (responseData.action) {
                const { type, payload } = responseData.action;
                if (['NAVIGATE', 'THEME', 'LOGOUT', 'CHANGE_HEADER_LANGUAGE'].includes(type)) {
                    setTimeout(() => {
                        switch (type) {
                            case 'NAVIGATE': if (payload?.value) { navigate(payload.value); setLastAction(`Navigated to ${payload.value}`); } break;
                            case 'THEME': if (payload?.value === 'dark' || payload?.value === 'light') { updateLocalSettings({ theme: payload.value as ThemeMode }); setLastAction(`Switched to ${payload.value} mode`); } break;
                            case 'LOGOUT': setIsOpen(false); logout(); break;
                            case 'CHANGE_HEADER_LANGUAGE':
                                let newHeaders: ReportHeaders;
                                if (payload?.language === 'mr') {
                                    newHeaders = { memberNo: 'सभासद क्र.', name: 'नाव', village: 'गाव', loanDate: 'कर्ज तारीख', days: 'दिवस', principal: 'मुद्दल', interest: 'व्याज', totalDue: 'एकूण बाकी', dp_memberNo: 'सभासद क्र.', dp_name: 'नाव', dp_category: 'प्रवर्ग', dp_village: 'गाव', dp_disbursementDate: 'वाटप दिनांक', dp_principal: 'मुद्दल', dp_repaymentDate: 'परतफेड दिनांक', dp_repaidAmount: 'परतफेड रक्कम', dp_days: 'दिवस', dp_product: 'गुणाकार (Product)', dp_incentive: '३% प्रोत्साहन', dp_bankAccount: 'बँक खाते' };
                                    setLastAction('Headers set to Marathi');
                                } else {
                                    newHeaders = { memberNo: 'Member No', name: 'Name', village: 'Village', loanDate: 'Loan Date', days: 'Days', principal: 'Principal', interest: 'Interest', totalDue: 'Total Due', dp_memberNo: 'Member No', dp_name: 'Name', dp_category: 'Category', dp_village: 'Village', dp_disbursementDate: 'Disb. Date', dp_principal: 'Principal', dp_repaymentDate: 'Repay Date', dp_repaidAmount: 'Repaid Amt', dp_days: 'Days', dp_product: 'Product', dp_incentive: '3% Incentive', dp_bankAccount: 'Bank Acc' };
                                    setLastAction('Headers set to English');
                                }
                                updateSettings({ reportHeaders: newHeaders });
                                setMessages(prev => [...prev, { role: 'ai', text: `Report Headers updated to ${payload?.language === 'mr' ? 'Marathi' : 'English'}.` }]);
                                break;
                        }
                    }, 500);
                }
                else if ([
                    'UPDATE_MEMBER',
                    'ADD_TRANSACTION',
                    'ADD_MEMBER',
                    'CREATE_CUSTOM_REGISTER',
                    'ADD_CUSTOM_COLUMN',
                    'RENAME_COLUMN_LABEL',
                    'RESET_COLUMN_LABELS',
                    'UPDATE_APP_SETTINGS',
                    'CREATE_OFFICIAL_LETTER'
                ].includes(type)) {
                    const summary =
                        type === 'CREATE_OFFICIAL_LETTER'
                            ? `${payload?.category === 'custom_note' ? 'कस्टम नोट' : 'अधिकृत पत्र'}: "${payload?.subject || 'नवीन मसुदा'}"${payload?.tableData?.enabled !== false && payload?.tableData?.columns?.length ? ' (+ टेबल)' : ''}`
                            : undefined;
                    setPendingAction({ type, payload, summary });
                }
            }
        } catch (e: any) {
            console.error("Chat Error:", e);
            // Show user-friendly error message
            const errorMsg = e.message?.includes('timeout') || e.name === 'AbortError'
                ? "⏱️ Request timed out. Please try a simpler question."
                : "❌ Error processing request. Please check your connection and try again.";
            setMessages(prev => [...prev, { role: 'ai', text: errorMsg }]);
        } finally { setIsLoading(false); }
    };

    const handleMicClick = () => {
        if (!('webkitSpeechRecognition' in window)) { alert("Voice input not supported."); return; }
        if (isListening) return;
        const recognition = new (window as any).webkitSpeechRecognition();
        recognition.lang = (settings?.language === 'en') ? 'en-IN' : 'mr-IN';
        recognition.interimResults = false; 
        recognition.maxAlternatives = 1;
        setIsListening(true);
        recognition.onresult = (event: any) => { setQuery(event.results[0][0].transcript); setIsListening(false); };
        recognition.onerror = () => { setIsListening(false); };
        recognition.onend = () => { setIsListening(false); };
        recognition.start();
    };

    const filteredCommands = COMMANDS.filter(c => c.cmd.toLowerCase().startsWith(query.toLowerCase()) || c.label.toLowerCase().includes(query.toLowerCase().replace('/', '')));

    const opacity = (localSettings.aiTransparency || 30) / 100;
    const blurClass = { 'none': '', 'sm': 'backdrop-blur-sm', 'md': 'backdrop-blur-md', 'xl': 'backdrop-blur-xl', '2xl': 'backdrop-blur-2xl' }[localSettings.aiBlurStrength || 'xl'];
    const isOffline = !navigator.onLine;

    return (
        <>
            {/* Floating Draggable Button */}
            <button
                ref={toggleButtonRef}
                onMouseDown={onDragStart}
                onTouchStart={onDragStart}
                onClick={handleToggle}
                style={{ left: btnPos.x, top: btnPos.y }}
                className={`fixed z-[9999] bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-4 rounded-full shadow-[0_8px_30px_rgb(0,0,0,0.4)] hover:scale-110 active:scale-95 transition-transform flex items-center gap-2 cursor-move touch-none select-none ${!isOpen ? 'animate-bounce' : 'opacity-0 scale-0 pointer-events-none'}`}
            >
                <Bot size={28} /> <span className="hidden md:inline font-bold">Society Mitra</span>
            </button>

            {/* Centered Chat Window */}
            {isOpen && (
                <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 pointer-events-none">
                    {/* Backdrop to catch clicks outside the chat container */}
                    <div
                        className="fixed inset-0 pointer-events-auto bg-black/5"
                        onClick={() => setIsOpen(false)}
                    />

                    <div
                        ref={chatContainerRef}
                        style={{ '--ai-opacity': opacity } as React.CSSProperties}
                        onClick={(e) => e.stopPropagation()} // Prevent clicks inside from closing the widget
                        className={`w-full max-w-md h-[550px] max-h-[85vh] rounded-3xl flex flex-col overflow-hidden animate-fade-in-up bg-white/[var(--ai-opacity)] dark:bg-slate-900/[var(--ai-opacity)] ${blurClass} border border-white/50 dark:border-slate-600/50 shadow-[0_20px_50px_rgba(0,0,0,0.5)] pointer-events-auto relative z-10`}
                    >
                        <div className="bg-gradient-to-r from-blue-600/80 to-indigo-600/80 p-4 flex justify-between items-center text-white backdrop-blur-md border-b border-white/10 select-none">
                            <div className="flex items-center gap-3">
                                <div className="bg-white/20 p-2 rounded-full"><Sparkles size={20} /></div>
                                <div>
                                    <h3 className="font-black text-shadow-sm flex items-center gap-2">Society Mitra</h3>
                                    <p className="text-[10px] opacity-80 flex items-center gap-1">{isOffline ? <span className="flex items-center gap-1 text-yellow-200"><WifiOff size={10} /> स्थानिक मोड • Offline Ready</span> : "App + AI सहाय्यक • Online"}</p>
                                </div>
                            </div>
                            <div className="flex gap-1 items-center">
                                <button onClick={handleNewChat} className="hover:bg-white/20 p-2 rounded-full transition" title="New Chat"><MessageSquarePlus size={20} /></button>
                                <button onClick={() => setIsOpen(false)} className="hover:bg-white/20 p-2 rounded-full transition" title="Close"><X size={20} /></button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin scrollbar-thumb-slate-300/50 dark:scrollbar-thumb-slate-600/50">
                            {messages.map((msg, idx) => (
                                <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                    <div className={`max-w-[88%] p-3.5 rounded-2xl text-sm leading-relaxed shadow-sm backdrop-blur-md ${msg.role === 'user' ? 'bg-blue-600/90 text-white rounded-br-none' : 'bg-white/85 dark:bg-slate-800/85 text-slate-800 dark:text-slate-100 rounded-bl-none border border-white/40 dark:border-slate-600/50'}`}>
                                        {msg.badge && msg.role === 'ai' && (
                                            <span className="inline-block mb-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                                                {msg.badge}
                                            </span>
                                        )}
                                        <div className="whitespace-pre-line break-words">{renderFormattedChatText(msg.text)}</div>
                                        {msg.links && msg.links.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                                                {msg.links.map((link, lIdx) => (
                                                    <button
                                                        key={lIdx}
                                                        type="button"
                                                        onClick={() => {
                                                            navigate(link.path);
                                                            if (window.innerWidth < 768) setIsOpen(false);
                                                        }}
                                                        className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/40 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[11px] font-bold flex items-center gap-1 transition"
                                                    >
                                                        <span>{link.label}</span>
                                                        <ArrowRight size={11} />
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                            {isLoading && (
                                <div className="flex justify-start">
                                    <div className="bg-white/60 dark:bg-slate-800/60 p-3.5 rounded-2xl rounded-bl-none shadow-sm flex items-center gap-3 border border-white/40 dark:border-slate-600/50 backdrop-blur-md">
                                        <Loader2 size={16} className="animate-spin text-blue-600" />
                                        <span className="text-xs text-slate-500 font-bold uppercase tracking-widest">Thinking...</span>
                                    </div>
                                </div>
                            )}
                            {pendingDownload && !isLoading && (
                                <div className="bg-emerald-50/80 dark:bg-emerald-900/40 border border-emerald-200/60 dark:border-emerald-700/60 p-4 rounded-xl animate-fade-in backdrop-blur-md">
                                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm mb-2"><FileSpreadsheet size={16} /> Data Extracted</div>
                                    <p className="text-xs text-slate-600 dark:text-slate-300 mb-4">I found {pendingDownload.length} records. Download to review.</p>
                                    <div className="flex gap-2">
                                        <button onClick={handleDownloadCSV} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-lg text-xs font-black shadow-sm transition">DOWNLOAD CSV</button>
                                        <button onClick={() => setPendingDownload(null)} className="px-3 bg-slate-200/80 text-slate-700 rounded-lg text-xs font-bold transition">CANCEL</button>
                                    </div>
                                </div>
                            )}
                            {pendingAction && !isLoading && (
                                <div className="bg-amber-50/80 dark:bg-amber-900/40 border border-amber-200/60 dark:border-amber-700/60 p-4 rounded-xl animate-fade-in backdrop-blur-md">
                                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-sm mb-1"><AlertTriangle size={16} /> Admin Confirmation</div>
                                    {pendingAction.summary ? (
                                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-3 bg-white/70 dark:bg-slate-800/70 px-2.5 py-1.5 rounded-lg border border-amber-200/60 dark:border-amber-700/50">
                                            {pendingAction.summary}
                                        </p>
                                    ) : (
                                        <p className="text-[10px] text-slate-500 mb-3 italic">Shall I proceed with the requested data update?</p>
                                    )}
                                    <div className="flex gap-2">
                                        <button onClick={executePendingAction} className="flex-1 bg-green-600 hover:bg-green-700 text-white py-2 rounded-lg text-xs font-black shadow-sm transition"><Check size={14} className="inline mr-1" /> APPROVE</button>
                                        <button onClick={cancelPendingAction} className="flex-1 bg-slate-200/80 text-slate-700 py-2 rounded-lg text-xs font-black transition"><X size={14} className="inline mr-1" /> REJECT</button>
                                    </div>
                                </div>
                            )}
                            <div ref={messagesEndRef} />
                        </div>

                        {showSuggestions && (
                            <div className="px-3 pb-2">
                                <div className="bg-white/90 dark:bg-slate-800/90 backdrop-blur-xl rounded-xl shadow-2xl border dark:border-slate-600 overflow-hidden max-h-40 overflow-y-auto animate-fade-in-up">
                                    <div className="px-3 py-2 bg-slate-100/80 dark:bg-slate-700/80 text-[10px] font-black text-slate-500 uppercase tracking-widest border-b dark:border-slate-600 flex justify-between">
                                        <span>Automation</span>
                                        <span className="text-blue-600">DRAG UP/DOWN</span>
                                    </div>
                                    {filteredCommands.map((cmd) => (
                                        <button key={cmd.cmd} onClick={() => handleCommandSelect(cmd.cmd)} className="w-full text-left px-4 py-2.5 hover:bg-blue-50 dark:hover:bg-slate-700/50 flex justify-between items-center border-b dark:border-slate-700 last:border-0 transition-colors">
                                            <span className="font-mono font-bold text-blue-600 dark:text-blue-400 text-xs">{cmd.cmd}</span>
                                            <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">{cmd.label}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {!showSuggestions && !isLoading && (
                            <div className="px-3 py-2 border-t border-white/25 dark:border-slate-700/50 bg-white/35 dark:bg-slate-900/35 backdrop-blur-md">
                                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                                    {focusedEntity && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => handleSend('त्यांचा मोबाईल नंबर दाखव')}
                                                className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100/90 hover:bg-amber-200 dark:bg-amber-900/50 dark:hover:bg-amber-900/80 text-amber-900 dark:text-amber-200 border border-amber-300/80 dark:border-amber-700 transition shadow-sm"
                                            >
                                                📞 {focusedEntity.shortName} मोबाईल
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleSend('त्यांचे ७/१२ व टोकन दाखव')}
                                                className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100/90 hover:bg-amber-200 dark:bg-amber-900/50 dark:hover:bg-amber-900/80 text-amber-900 dark:text-amber-200 border border-amber-300/80 dark:border-amber-700 transition shadow-sm"
                                            >
                                                🌾 {focusedEntity.shortName} ७/१२ व टोकन
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleSend('प्रोफाईल उघड')}
                                                className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100/90 hover:bg-indigo-200 dark:bg-indigo-900/50 dark:hover:bg-indigo-900/80 text-indigo-800 dark:text-indigo-200 border border-indigo-300/80 dark:border-indigo-700 transition shadow-sm"
                                            >
                                                👤 {focusedEntity.shortName} प्रोफाईल
                                            </button>
                                        </>
                                    )}
                                    {QUICK_PROMPT_CHIPS.map((chip) => (
                                        <button
                                            key={chip.label}
                                            type="button"
                                            onClick={() => handleSend(chip.prompt)}
                                            className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/85 hover:bg-blue-50 dark:bg-slate-800/85 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-600/80 transition shadow-sm"
                                        >
                                            {chip.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="p-4 bg-white/30 dark:bg-slate-900/30 backdrop-blur-md border-t border-white/20 dark:border-slate-700/50 flex gap-3 items-center">
                            <div className="flex gap-1">
                                <label className={`p-2 rounded-full hover:bg-white/40 dark:hover:bg-slate-700/40 text-slate-500 transition cursor-pointer ${isOffline ? 'opacity-30' : ''}`} title="Scan Document">
                                    <Paperclip size={20} />
                                    <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} disabled={isLoading || isOffline} />
                                </label>
                                <button onClick={handleMicClick} className={`p-2 rounded-full transition ${isListening ? 'bg-red-500 text-white animate-pulse' : 'hover:bg-white/40 dark:hover:bg-slate-700/40 text-slate-500'}`} title="Voice Input" disabled={isOffline}>
                                    <Mic size={20} />
                                </button>
                            </div>
                            <input
                                type="text"
                                value={query}
                                onChange={handleInputChange}
                                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                                placeholder={isOffline ? "Offline Ready: शेतकरी / टोकन / App मदत विचारा..." : "विचारा: शेतकरी, टोकन, ७/१२, कमिशन किंवा / कमांड..."}
                                className="flex-1 bg-white/50 dark:bg-slate-800/50 px-4 py-2 rounded-2xl border-none outline-none text-sm text-slate-800 dark:text-white placeholder-slate-500 font-medium shadow-inner"
                                autoFocus
                                disabled={isLoading}
                            />
                            <button onClick={() => handleSend()} disabled={!query.trim() || isLoading} className="p-2.5 bg-blue-600 text-white rounded-full hover:bg-blue-700 transition disabled:opacity-50 shadow-lg active:scale-90">
                                <Send size={18} />
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default AIChatWidget;
