import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import {
    Lock, Unlock, Moon, Sun, Monitor, Download, Upload, HardDrive,
    CalendarRange, Loader2, Check, AlertTriangle, AlertCircle, Copy,
    CloudDownload, RefreshCw, Sliders, Bot, Smartphone, CheckCircle2,
    ShieldCheck, Palette, Percent, Eye, EyeOff, Archive, ExternalLink,
    LogOut, History, Clock, Edit3, Trash2, X, Tablet, LayoutDashboard, Sparkles
} from 'lucide-react';
import { DashboardStyle, ThemeMode } from '../types';
import { format } from 'date-fns';
import { downloadBlob } from '../utils/downloadUtils';
import { validateAndNormalizeBackup } from '../utils/backupUtils';
import { suggestNextFinancialYear } from '../utils/firestoreStorageUtils';
import UserAccessManager from '../components/UserAccessManager';
import StickyPageHeader from '../components/StickyPageHeader';

type SettingsTabId = 'appearance' | 'financial' | 'backup' | 'security' | 'ai_about';
type AiProviderId = 'gemini' | 'openai' | 'claude';

interface AiProviderMeta {
    id: AiProviderId;
    title: string;
    selectLabel: string;
    placeholder: string;
    keyUrl: string;
    field: 'geminiApiKey' | 'openaiApiKey' | 'claudeApiKey';
    successLabel: string;
}

const AI_PROVIDERS: AiProviderMeta[] = [
    {
        id: 'gemini',
        title: 'Google Gemini API',
        selectLabel: '🤖 Google Gemini',
        placeholder: 'AIza...',
        keyUrl: 'https://aistudio.google.com/apikey',
        field: 'geminiApiKey',
        successLabel: 'Gemini API Key जतन झाली!',
    },
    {
        id: 'openai',
        title: 'OpenAI GPT API',
        selectLabel: '🧠 OpenAI GPT',
        placeholder: 'sk-...',
        keyUrl: 'https://platform.openai.com/api-keys',
        field: 'openaiApiKey',
        successLabel: 'OpenAI API Key जतन झाली!',
    },
    {
        id: 'claude',
        title: 'Anthropic Claude API',
        selectLabel: '💬 Anthropic Claude',
        placeholder: 'sk-ant-...',
        keyUrl: 'https://console.anthropic.com/settings/keys',
        field: 'claudeApiKey',
        successLabel: 'Claude API Key जतन झाली!',
    },
];

interface ToggleSwitchProps {
    checked: boolean;
    onChange: () => void;
    activeColor?: 'blue' | 'emerald';
    ariaLabel: string;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
    checked,
    onChange,
    activeColor = 'blue',
    ariaLabel,
}) => {
    const bgClass = checked
        ? activeColor === 'emerald'
            ? 'bg-emerald-600'
            : 'bg-blue-600'
        : 'bg-slate-300 dark:bg-slate-600';

    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={ariaLabel}
            onClick={onChange}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-400/50 ${bgClass}`}
        >
            <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    checked ? 'translate-x-6' : 'translate-x-1'
                }`}
            />
        </button>
    );
};

const Settings = () => {
    const {
        settings,
        localSettings,
        updateSettings,
        updateLocalSettings,
        restoreFromCloud,
        getFullBackupData,
        restoreFromJsonBackup,
        cloudPermissionError,
        getStorageMetrics,
        transactions,
        archivedTransactions,
        archivePastTransactions,
        startNewFinancialYear,
        currentAccess,
        loginSessions,
        currentSessionId,
        revokeLoginSession,
        revokeAllOtherLoginSessions,
        updateLoginSessionLabel,
        clearInactiveLoginHistory,
    } = useApp();
    const { showConfirm, showToast } = useDialog();

    const [activeTab, setActiveTab] = useState<SettingsTabId>('appearance');
    const [newPin, setNewPin] = useState('');
    const [showPinValue, setShowPinValue] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [isRestoringCloud, setIsRestoringCloud] = useState(false);
    const [isArchiving, setIsArchiving] = useState(false);
    const [editingProvider, setEditingProvider] = useState<string | null>(null);
    const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
    const [sessionLabelDraft, setSessionLabelDraft] = useState('');
    const [isRevokingSessions, setIsRevokingSessions] = useState(false);
    const [showAllSessions, setShowAllSessions] = useState(false);

    // Draft interest rate inputs so multi-digit typing never pops up confirm per keystroke
    const savedFirstRate = settings.firstYearInterestRate ?? 6;
    const savedSubsequentRate = settings.subsequentYearInterestRate ?? 12;
    const [firstYearRateInput, setFirstYearRateInput] = useState<string>(String(savedFirstRate));
    const [subsequentRateInput, setSubsequentRateInput] = useState<string>(String(savedSubsequentRate));

    const savedDeshmukhRate = settings.deshmukhSubsidyRate ?? 3;
    const savedDeshmukhLimit = settings.deshmukhMaxPrincipalLimit ?? 300000;
    const [deshmukhRateInput, setDeshmukhRateInput] = useState<string>(String(savedDeshmukhRate));
    const [deshmukhLimitInput, setDeshmukhLimitInput] = useState<string>(String(savedDeshmukhLimit));

    useEffect(() => {
        setFirstYearRateInput(String(savedFirstRate));
    }, [savedFirstRate]);

    useEffect(() => {
        setSubsequentRateInput(String(savedSubsequentRate));
    }, [savedSubsequentRate]);

    useEffect(() => {
        setDeshmukhRateInput(String(savedDeshmukhRate));
    }, [savedDeshmukhRate]);

    useEffect(() => {
        setDeshmukhLimitInput(String(savedDeshmukhLimit));
    }, [savedDeshmukhLimit]);

    const metrics = getStorageMetrics();
    const totalPct = Math.min(100, Math.round((metrics.totalUsed / metrics.totalLimit) * 100));
    const nextSuggestedFY = suggestNextFinancialYear(settings.financialYearStart);
    const activeTxns = transactions.filter(t => !archivedTransactions.some(art => art.id === t.id));
    const activeTxnsEligibleForNextFY = activeTxns.filter(
        t => new Date(t.date) < new Date(nextSuggestedFY.start)
    ).length;
    const archiveCutoffDate = settings.financialYearStart ? new Date(settings.financialYearStart) : null;
    const archiveEligibleCount = archiveCutoffDate
        ? activeTxns.filter(t => new Date(t.date) < archiveCutoffDate).length
        : 0;

    const handleUpdatePin = () => {
        const cleanPin = newPin.trim();
        if (!/^\d{4}$/.test(cleanPin)) {
            showToast('कृपया ४ अंकी संख्यात्मक PIN टाका (उदा. 1234).', 'warning', 'अवैध PIN');
            return;
        }
        updateSettings({ securityPin: cleanPin });
        showToast('Security PIN यशस्वीरित्या अद्ययावत केला!', 'success', 'PIN जतन');
        setNewPin('');
        setShowPinValue(false);
    };

    const handleArchiveTransactions = async () => {
        if (!settings.financialYearStart) {
            showToast('कृपया प्रथम आर्थिक वर्ष सेट करा.', 'warning', 'आर्थिक वर्ष आवश्यक');
            return;
        }
        const cutoffDateStr = format(new Date(settings.financialYearStart), 'dd-MM-yyyy');
        const confirmed = await showConfirm({
            title: 'Archive Past Transactions?',
            titleMr: 'मागील व्यवहार आर्काइव्ह करायचे?',
            message: `This will move all transactions dated before ${cutoffDateStr} to the cloud archive. Active space will be cleared. This action cannot be undone!`,
            messageMr: `हे ${cutoffDateStr} पूर्वीचे सर्व व्यवहार क्लाउड आर्काइव्हमध्ये हलवेल. चालू व्यवहारांची जागा मोकळी होईल. ही क्रिया पूर्ववत करता येणार नाही!`,
            icon: '📦',
            confirmText: 'Archive / आर्काइव्ह',
            confirmTextMr: 'आर्काइव्ह करा',
            confirmColor: 'amber'
        });

        if (confirmed) {
            setIsArchiving(true);
            try {
                const result = await archivePastTransactions();
                if (result.success) {
                    showToast(`यशस्वी! ${result.count} व्यवहार आर्काइव्ह केले आहेत. अ‍ॅप रिफ्रेश होत आहे...`, 'success', 'आर्काइव्ह पूर्ण', 1200);
                    setTimeout(() => window.location.reload(), 900);
                } else {
                    showToast(result.message || 'व्यवहार आर्काइव्ह करताना त्रुटी आली.', 'error');
                }
            } catch (e) {
                console.error(e);
                showToast('आर्काइव्ह करताना त्रुटी आली.', 'error');
            } finally {
                setIsArchiving(false);
            }
        }
    };

    const changeTheme = (theme: ThemeMode) => {
        updateLocalSettings({ theme });
    };

    const handleFYUpdate = (field: 'start' | 'end', value: string) => {
        if (field === 'start') updateSettings({ financialYearStart: value });
        else updateSettings({ financialYearEnd: value });
    };

    const handleStartNextFinancialYear = async () => {
        const confirmed = await showConfirm({
            title: `Start Financial Year ${nextSuggestedFY.label}?`,
            titleMr: `नवीन आर्थिक वर्ष (${nextSuggestedFY.label}) सुरू करायचे?`,
            message: `This will set FY to ${nextSuggestedFY.start} - ${nextSuggestedFY.end} and archive ${activeTxnsEligibleForNextFY} older transactions year-wise.`,
            messageMr: `आर्थिक वर्ष ${format(new Date(nextSuggestedFY.start), 'dd-MM-yyyy')} ते ${format(new Date(nextSuggestedFY.end), 'dd-MM-yyyy')} केले जाईल.${activeTxnsEligibleForNextFY > 0 ? ` तसेच ${activeTxnsEligibleForNextFY} मागील व्यवहार वर्षनिहाय Cloud आर्काइव्हमध्ये हलवले जातील.` : ''} सर्व सभासद शिल्लक (कर्ज, बचत, शेअर्स, FD, बँक शिल्लक) व जुने धान हंगाम सुरक्षित राहतील.`,
            icon: '📅',
            confirmText: `Start ${nextSuggestedFY.label}`,
            confirmTextMr: `नवीन वर्ष ${nextSuggestedFY.label} सुरू करा`,
            confirmColor: 'green'
        });
        if (!confirmed) return;
        setIsArchiving(true);
        try {
            const res = await startNewFinancialYear(nextSuggestedFY.start, nextSuggestedFY.end, true);
            if (res.success) {
                showToast(
                    `नवीन आर्थिक वर्ष ${nextSuggestedFY.label} सुरू झाले! (${res.archivedCount} व्यवहार वर्षनिहाय आर्काइव्ह केले)`,
                    'success',
                    'नवीन वर्ष सेट'
                );
            } else {
                showToast(res.message || 'नवीन आर्थिक वर्ष सुरू करताना त्रुटी आली.', 'error');
            }
        } finally {
            setIsArchiving(false);
        }
    };

    const isInterestRateDirty =
        parseFloat(firstYearRateInput) !== savedFirstRate ||
        parseFloat(subsequentRateInput) !== savedSubsequentRate;

    const handleSaveInterestRates = async () => {
        const firstVal = parseFloat(firstYearRateInput);
        const subVal = parseFloat(subsequentRateInput);
        if (
            !Number.isFinite(firstVal) || firstVal < 0 || firstVal > 100 ||
            !Number.isFinite(subVal) || subVal < 0 || subVal > 100
        ) {
            showToast('व्याज दर 0 ते 100% च्या दरम्यान असावा.', 'warning', 'अवैध व्याज दर');
            return;
        }

        const confirmed = await showConfirm({
            title: 'Save Loan Interest Rates?',
            titleMr: 'कर्ज व्याज दर जतन करायचे?',
            message: `Set First Year rate to ${firstVal}% and Subsequent Years rate to ${subVal}%?`,
            messageMr: `पहिल्या वर्षाचा दर ${firstVal}% व नंतरच्या वर्षांचा दर ${subVal}% करायचा? हा बदल फक्त भविष्यातील कर्ज गणनेवर लागू होईल.`,
            icon: '⚠️',
            confirmText: 'Save Rates',
            confirmTextMr: 'दर सेव्ह करा',
            confirmColor: 'blue'
        });

        if (confirmed) {
            updateSettings({
                firstYearInterestRate: firstVal,
                subsequentYearInterestRate: subVal,
            });
            showToast(`व्याज दर (${firstVal}% / ${subVal}%) जतन केले!`, 'success', 'व्याज धोरण अपडेट');
        }
    };

    const isDeshmukhDirty =
        parseFloat(deshmukhRateInput) !== savedDeshmukhRate ||
        parseInt(deshmukhLimitInput, 10) !== savedDeshmukhLimit;

    const handleSaveDeshmukhSettings = async () => {
        const rateVal = parseFloat(deshmukhRateInput);
        const limitVal = parseInt(deshmukhLimitInput, 10);
        if (!Number.isFinite(rateVal) || rateVal < 0 || rateVal > 100) {
            showToast('डॉ. देशमुख व्याज सवलत दर 0 ते 100% च्या दरम्यान असावा.', 'warning', 'अवैध सवलत दर');
            return;
        }
        if (!Number.isFinite(limitVal) || limitVal < 1000) {
            showToast('कमाल पात्र कर्ज मर्यादा किमान ₹1,000 असावी.', 'warning', 'अवैध कर्ज मर्यादा');
            return;
        }

        const confirmed = await showConfirm({
            title: 'Save Govt Scheme Subsidy Rules?',
            titleMr: 'डॉ. देशमुख व्याज सवलत नियम जतन करायचे?',
            message: `Set default subsidy rate to ${rateVal}% and principal limit to ₹${limitVal.toLocaleString('en-IN')}? FY-specific rates remain preserved.`,
            messageMr: `डिफॉल्ट व्याज सवलत दर ${rateVal}% व कमाल पात्र मुद्दल मर्यादा ₹${limitVal.toLocaleString('en-IN')} करायची? आधी सेव्ह केलेले वर्षनिहाय विशेष दर सुरक्षित राहतील.`,
            icon: '🌾',
            confirmText: 'Save Rules',
            confirmTextMr: 'नियम सेव्ह करा',
            confirmColor: 'green'
        });

        if (confirmed) {
            updateSettings({
                deshmukhSubsidyRate: rateVal,
                deshmukhMaxPrincipalLimit: limitVal,
            });
            showToast(`Govt Schemes धोरण (${rateVal}% / ₹${limitVal.toLocaleString('en-IN')}) जतन केले!`, 'success', 'योजना नियम अपडेट');
        }
    };

    const handleResetDeshmukhDefaults = async () => {
        const confirmed = await showConfirm({
            title: 'Reset to Official 3% / ₹3,00,000?',
            titleMr: 'अधिकृत ३% दर व ₹३ लाख मर्यादेवर आणायचे?',
            message: 'Restore default rate 3% and principal cap ₹3,00,000.',
            messageMr: 'डिफॉल्ट दर 3% व कमाल पात्र मुद्दल ₹3,00,000 पुन्हा सेट करायचे?',
            icon: '♻️',
            confirmText: 'Reset Default',
            confirmTextMr: 'डिफॉल्ट लागू करा',
            confirmColor: 'blue'
        });
        if (confirmed) {
            updateSettings({
                deshmukhSubsidyRate: 3,
                deshmukhMaxPrincipalLimit: 300000,
            });
            showToast('डिफॉल्ट 3% व ₹3,00,000 मर्यादा जतन केली!', 'success');
        }
    };

    const handleRemoveDeshmukhFYOverride = (fyKey: string) => {
        const nextMap = { ...(settings.deshmukhRatesByFY || {}) };
        delete nextMap[fyKey];
        updateSettings({ deshmukhRatesByFY: nextMap });
        showToast(`${fyKey} साठीचा विशेष सवलत दर काढला (आता डिफॉल्ट ${savedDeshmukhRate}% लागू राहील).`, 'info', 'FY दर रीसेट');
    };

    const toggleAutoBackup = () => {
        updateSettings({ autoBackupOnLogout: !settings.autoBackupOnLogout });
    };

    const toggleAI = () => {
        updateLocalSettings({ enableAI: !localSettings.enableAI });
    };

    const handleDownloadBackup = () => {
        setIsLoading(true);
        setTimeout(async () => {
            const backupData = getFullBackupData();
            const fileName = `Society_Ilada_Backup_${format(new Date(), 'dd-MM-yyyy')}.json`;
            const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
            await downloadBlob(blob, fileName);
            updateSettings({ lastBackupDate: backupData.timestamp });
            setIsLoading(false);
            showToast('पूर्ण १९ विभागांचा JSON बॅकअप डाउनलोड झाला!', 'success', 'बॅकअप पूर्ण');
        }, 400);
    };

    const handleUploadBackup = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const data = JSON.parse(e.target?.result as string);
                const check = validateAndNormalizeBackup(data);
                if (!check.isValid) {
                    showToast(check.error || "Invalid Backup File: 'members' list is missing.", 'error', 'अवैध फाइल');
                    return;
                }

                const { membersCount, transactionsCount, archivedCount, paddyTokensCount, staffSalariesCount, banksCount } = check.summary;
                const confirmed = await showConfirm({
                    title: 'Restore Data from JSON File?',
                    titleMr: 'JSON फाईलवरून डेटा रिस्टोर करायचा?',
                    message: `This will replace current data with ${membersCount} members, ${transactionsCount} txns, ${paddyTokensCount} tokens.`,
                    messageMr: `हे सध्याचा सर्व डेटा बदलून ${membersCount} सभासद, ${transactionsCount} व्यवहार${archivedCount > 0 ? `, ${archivedCount} आर्काइव्ह` : ''}${banksCount > 0 ? `, ${banksCount} बँक खाती` : ''}${staffSalariesCount > 0 ? `, ${staffSalariesCount} पगार नोंदी` : ''} व ${paddyTokensCount} धान टोकन रिस्टोर करेल (आणि Cloud वर सेव्ह करेल).`,
                    icon: '💾',
                    confirmText: 'Restore / रिस्टोर',
                    confirmTextMr: 'रिस्टोर करा',
                    confirmColor: 'red'
                });

                if (confirmed) {
                    setIsLoading(true);
                    const ok = await restoreFromJsonBackup(data);
                    setIsLoading(false);
                    if (ok) {
                        showToast('संपूर्ण डेटा यशस्वीरित्या रिस्टोअर व Cloud वर सिंक झाला!', 'success', 'रिस्टोअर पूर्ण');
                    }
                }
            } catch (err) {
                showToast('वैध JSON बॅकअप फाइल निवडा.', 'error', 'फाइल वाचता आली नाही');
                console.error(err);
            }
        };
        reader.readAsText(file);
        event.target.value = '';
    };

    const handleCloudRestore = async () => {
        const confirmed = await showConfirm({
            title: 'Restore from Cloud?',
            titleMr: 'Cloud वरून पुनर्संचयित करा?',
            message: 'Current data will be REPLACED. This action cannot be undone.',
            messageMr: 'सध्याचा डेटा बदलला जाईल. ही क्रिया पूर्ववत करता येणार नाही.',
            icon: '☁️',
            confirmText: 'Restore',
            confirmTextMr: 'पुनर्संचयित करा',
            confirmColor: 'amber'
        });

        if (confirmed) {
            setIsRestoringCloud(true);
            setIsLoading(true);
            const success = await restoreFromCloud();
            if (success) {
                showToast('क्लाउड डेटा रिस्टोअर पूर्ण झाले! अ‍ॅप पुन्हा सुरू होत आहे...', 'success', 'रिस्टोअर पूर्ण', 1200);
                setTimeout(() => window.location.reload(), 900);
            } else {
                setIsRestoringCloud(false);
                setIsLoading(false);
            }
        }
    };

    const lastBackupStr = settings.lastBackupDate
        ? format(new Date(settings.lastBackupDate), 'dd-MM-yyyy HH:mm a')
        : 'कधीही नाही (Never)';

    const formatKB = (bytes: number) => `${(bytes / 1024).toFixed(2)} KB`;

    const selectedProviderId: AiProviderId =
        (settings.selectedAiProvider as AiProviderId) || 'gemini';
    const activeProviderMeta =
        AI_PROVIDERS.find(p => p.id === selectedProviderId) || AI_PROVIDERS[0];

    const navTabs: Array<{
        id: SettingsTabId;
        label: string;
        sublabel: string;
        icon: React.ReactNode;
        badge?: string;
        badgeColor?: string;
    }> = [
        {
            id: 'appearance',
            label: 'दृश्य व भाषा',
            sublabel: 'Theme, Numerals & Labels',
            icon: <Palette size={18} />,
        },
        {
            id: 'financial',
            label: 'आर्थिक वर्ष व व्याज',
            sublabel: 'FY Dates & Loan Policy',
            icon: <CalendarRange size={18} />,
            badge: settings.interestRatesLocked ? 'Locked' : undefined,
            badgeColor: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
        },
        {
            id: 'backup',
            label: 'डेटा, बॅकअप व क्लाउड',
            sublabel: 'JSON, Cloud & Storage',
            icon: <HardDrive size={18} />,
            badge: `${totalPct}%`,
            badgeColor:
                totalPct > 75
                    ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
        },
        {
            id: 'security',
            label: 'सुरक्षा व प्रवेश',
            sublabel: 'PIN & Google Access',
            icon: <ShieldCheck size={18} />,
        },
        {
            id: 'ai_about',
            label: 'AI व App माहिती',
            sublabel: 'Mitra AI, Bot & Version',
            icon: <Bot size={18} />,
            badge: localSettings.enableAI ? 'ON' : 'OFF',
            badgeColor: localSettings.enableAI
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300',
        },
    ];

    const renderStorageBar = (title: string, size: number, limit: number) => {
        const pct = Math.min(100, Math.round((size / limit) * 100));
        let barColor = 'bg-emerald-500';
        if (pct > 80) barColor = 'bg-red-500';
        else if (pct > 50) barColor = 'bg-amber-500';

        return (
            <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap justify-between items-baseline gap-x-2 gap-y-0.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <span className="break-words">{title}</span>
                    <span className="shrink-0 text-[11px]">{formatKB(size)} / {formatKB(limit)} ({pct}%)</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-2.5 overflow-hidden">
                    <div className={`${barColor} h-2.5 rounded-full transition-all duration-500`} style={{ width: `${pct}%` }}></div>
                </div>
            </div>
        );
    };

    const currentFyBadgeLabel = settings.financialYearStart && settings.financialYearEnd
        ? `${format(new Date(settings.financialYearStart), 'yyyy')}-${format(new Date(settings.financialYearEnd), 'yy')}`
        : '2026-27';

    return (
        <div className="w-full min-w-0 max-w-5xl mx-auto px-3 py-4 sm:p-5 md:p-6 relative pb-24 space-y-4 overflow-x-clip">
            {isLoading && !isRestoringCloud && (
                <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center backdrop-blur-sm">
                    <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl shadow-2xl flex flex-col items-center animate-fade-in border border-slate-200 dark:border-slate-700">
                        <Loader2 className="w-16 h-16 text-blue-600 dark:text-blue-400 animate-spin mb-4" />
                        <p className="text-xl font-bold text-slate-800 dark:text-white">Processing Data...</p>
                    </div>
                </div>
            )}

            {/* Header Bar (Sticky + auto frosted blur on scroll) */}
            <StickyPageHeader
                className="-mx-3 sm:-mx-5 md:-mx-6 px-3 sm:px-5 md:px-6 -mt-4 sm:-mt-5 md:-mt-6 pt-3 sm:pt-4 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                defaultClassName="bg-white dark:bg-slate-800 border-b border-slate-200/80 dark:border-slate-700 shadow-sm sm:rounded-b-2xl"
                scrolledClassName="bg-white/75 dark:bg-slate-800/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md sm:rounded-b-2xl"
            >
                <div>
                    <h2 className="text-xl md:text-2xl font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
                        <Sliders className="text-blue-600 dark:text-blue-400" size={22} />
                        सेटिंग्ज (App Settings)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        भाषा, आर्थिक वर्ष, व्याज दर, क्लाउड बॅकअप व सुरक्षा नियंत्रण एकाच ठिकाणी
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        FY {currentFyBadgeLabel}
                    </span>
                    <span className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                        Cloud: {totalPct}%
                    </span>
                    {archiveEligibleCount > 0 && (
                        <button
                            type="button"
                            onClick={() => setActiveTab('backup')}
                            className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 transition"
                        >
                            📦 {archiveEligibleCount} आर्काइव्ह बाकी
                        </button>
                    )}
                </div>
            </StickyPageHeader>

            {/* Global Critical Firestore Error Banner (always visible) */}
            {cloudPermissionError && (
                <div className="bg-red-50 dark:bg-red-900/30 p-4 rounded-2xl border-2 border-red-500 shadow-lg">
                    <div className="flex items-center gap-3 text-red-700 dark:text-red-400 mb-3">
                        <AlertTriangle size={24} />
                        <h3 className="text-base md:text-lg font-black uppercase">Firebase Rules Error!</h3>
                    </div>
                    <p className="text-xs md:text-sm text-red-800 dark:text-red-300 mb-3 font-bold">
                        कृपया Firestore read/write परवानग्या तपासा किंवा खालील नियम वापरा:
                    </p>
                    <div className="bg-slate-900 text-green-400 p-3.5 rounded-xl font-mono text-xs relative overflow-x-auto">
                        <pre>{`allow read, write: if true;`}</pre>
                        <button
                            type="button"
                            onClick={() => {
                                navigator.clipboard.writeText('allow read, write: if true;');
                                showToast('Firestore rule कॉपी केला!', 'success');
                            }}
                            className="absolute top-2 right-2 p-2 bg-slate-800 rounded-lg text-slate-300 hover:text-white"
                            title="Copy Rule"
                        >
                            <Copy size={15} />
                        </button>
                    </div>
                </div>
            )}

            {/* Mobile Wrapped Pill Tabs (All 5 tabs visible at once, zero horizontal clipping) */}
            <div className="lg:hidden w-full flex flex-wrap gap-1.5">
                {navTabs.map(tab => {
                    const isActive = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold border transition-all ${
                                isActive
                                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600 shadow-md'
                                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                        >
                            {tab.icon}
                            <span>{tab.label}</span>
                            {tab.badge && (
                                <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black ${
                                    isActive ? 'bg-white/20 text-white' : tab.badgeColor
                                }`}>
                                    {tab.badge}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Main Desktop 2-Column / Mobile 1-Column Shell */}
            <div className="w-full min-w-0 grid grid-cols-1 lg:grid-cols-[250px_1fr] gap-5 items-start">
                {/* Desktop Left Tab Navigation */}
                <aside className="hidden lg:flex flex-col gap-1.5 bg-white dark:bg-slate-800 p-2.5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 sticky top-28">
                    {navTabs.map(tab => {
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between gap-2 ${
                                    isActive
                                        ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-md'
                                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60'
                                }`}
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className={`p-1.5 rounded-lg shrink-0 ${
                                        isActive
                                            ? 'bg-white/15 text-white'
                                            : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                                    }`}>
                                        {tab.icon}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-bold text-xs truncate">{tab.label}</div>
                                        <div className={`text-[10px] truncate ${
                                            isActive ? 'text-slate-300 dark:text-blue-100' : 'text-slate-400'
                                        }`}>
                                            {tab.sublabel}
                                        </div>
                                    </div>
                                </div>
                                {tab.badge && (
                                    <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                                        isActive ? 'bg-white/20 text-white' : tab.badgeColor
                                    }`}>
                                        {tab.badge}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </aside>

                {/* Active Tab Content */}
                <div className="w-full min-w-0 space-y-4">
                    {/* TAB 1: APPEARANCE & LANGUAGE */}
                    {activeTab === 'appearance' && (
                        <>
                            {/* Theme Card (Local) */}
                            <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h3 className="font-bold text-base md:text-lg text-slate-800 dark:text-white flex items-center gap-2">
                                            <Monitor size={19} className="text-blue-600" />
                                            रंगसंगती व थीम (Display Theme)
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                            दिवसा व रात्रीच्या सोयीसाठी थीम निवडा
                                        </p>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                                        स्थानिक (हा डिव्हाइस)
                                    </span>
                                </div>

                                <div className="grid grid-cols-3 gap-3">
                                    {[
                                        { id: 'light' as ThemeMode, label: 'Light', mr: 'उजेड', icon: <Sun size={20} /> },
                                        { id: 'dark' as ThemeMode, label: 'Dark', mr: 'गडद', icon: <Moon size={20} /> },
                                        { id: 'system' as ThemeMode, label: 'System', mr: 'सिस्टम', icon: <Monitor size={20} /> },
                                    ].map(t => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => changeTheme(t.id)}
                                            className={`p-3.5 rounded-xl border flex flex-col items-center gap-1.5 transition-all ${
                                                localSettings.theme === t.id
                                                    ? 'bg-blue-50 border-blue-500 text-blue-700 dark:bg-blue-900/30 dark:border-blue-400 dark:text-blue-300 shadow-sm font-bold'
                                                    : 'border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/40'
                                            }`}
                                        >
                                            {t.icon}
                                            <span className="text-xs font-bold">{t.label}</span>
                                            <span className="text-[10px] opacity-75">{t.mr}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Dashboard Layout Style Card (Cloud Synced) */}
                            <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h3 className="font-bold text-base md:text-lg text-slate-800 dark:text-white flex items-center gap-2">
                                            <LayoutDashboard size={19} className="text-indigo-600" />
                                            Dashboard स्टाइल (Layout Mode)
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                            तुमच्या सोयीनुसार पारंपारिक, आधुनिक किंवा कॉम्पॅक्ट डॅशबोर्ड निवडा
                                        </p>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold border border-emerald-200 dark:border-emerald-800">
                                        ☁️ Cloud Sync
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    {[
                                        {
                                            id: 'classic' as DashboardStyle,
                                            label: 'पारंपारिक (Classic)',
                                            desc: 'मूळ साधा व ओळखीचा डॅशबोर्ड',
                                            icon: <LayoutDashboard size={20} />
                                        },
                                        {
                                            id: 'modern' as DashboardStyle,
                                            label: 'आधुनिक (Modern)',
                                            desc: 'ट्रेंड चार्ट, साठा प्रगती पट्टी व अलर्ट्स',
                                            icon: <Sparkles size={20} />
                                        },
                                        {
                                            id: 'compact' as DashboardStyle,
                                            label: 'कॉम्पॅक्ट (Quick)',
                                            desc: 'मोबाईलसाठी झटपट मोठी बटणे व ४ मुख्य आकडे',
                                            icon: <Smartphone size={20} />
                                        }
                                    ].map(mode => {
                                        const isActive = (settings.dashboardStyle || 'classic') === mode.id;
                                        return (
                                            <button
                                                key={mode.id}
                                                type="button"
                                                onClick={() => {
                                                    updateSettings({ dashboardStyle: mode.id });
                                                    showToast(
                                                        `Dashboard स्टाइल "${mode.label}" वर बदलली आहे!`,
                                                        'success',
                                                        'Dashboard अपडेट'
                                                    );
                                                }}
                                                className={`p-3.5 rounded-xl border text-left flex flex-col gap-1.5 transition-all ${
                                                    isActive
                                                        ? 'bg-indigo-50 border-indigo-500 text-indigo-700 dark:bg-indigo-900/30 dark:border-indigo-400 dark:text-indigo-200 shadow-sm'
                                                        : 'border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/40'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between w-full">
                                                    {mode.icon}
                                                    {isActive && (
                                                        <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                                                            सक्रिय
                                                        </span>
                                                    )}
                                                </div>
                                                <span className="text-sm font-bold">{mode.label}</span>
                                                <span className="text-[11px] opacity-80 leading-snug">{mode.desc}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Language & Numerals Card (Cloud Synced) */}
                            <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h3 className="font-bold text-base md:text-lg text-slate-800 dark:text-white">
                                            भाषा व अंक प्रणाली (Language &amp; Numerals)
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                            संपूर्ण संस्थेसाठी अंक व नावांची भाषा ठरवा
                                        </p>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold border border-emerald-200 dark:border-emerald-800">
                                        ☁️ Cloud Sync
                                    </span>
                                </div>

                                {/* Global Numerals */}
                                <div className="p-4 bg-emerald-50/70 dark:bg-emerald-900/20 rounded-xl border border-emerald-200 dark:border-emerald-800 space-y-3">
                                    <div>
                                        <h4 className="font-bold text-slate-800 dark:text-white text-sm">
                                            App अंक भाषा (Global Numerals)
                                        </h4>
                                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                            Dashboard, सभासद, व्यवहार, खर्च, पगार, NCL व रिपोर्ट्समध्ये अंक कसे दिसावेत ते निवडा
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                updateSettings({
                                                    appNumeralLanguage: 'mr',
                                                    salarySettings: {
                                                        ...(settings.salarySettings || {}),
                                                        defaultNumeralStyle: 'mr'
                                                    }
                                                });
                                                showToast('संपूर्ण App चे अंक मराठी (१,२३४) केले आहेत!', 'success', 'अंक भाषा बदल');
                                            }}
                                            className={`p-3 rounded-xl border text-left transition numerals-en ${
                                                (settings.appNumeralLanguage || 'mr') === 'mr'
                                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow'
                                                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:bg-emerald-100/50'
                                            }`}
                                        >
                                            <div className="font-black text-sm">मराठी अंक (१,२३४)</div>
                                            <div className={`text-[10px] ${(settings.appNumeralLanguage || 'mr') === 'mr' ? 'text-emerald-100' : 'text-slate-500'}`}>
                                                ₹२०,००० • १४२५ • २०२६
                                            </div>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                updateSettings({
                                                    appNumeralLanguage: 'en',
                                                    salarySettings: {
                                                        ...(settings.salarySettings || {}),
                                                        defaultNumeralStyle: 'en'
                                                    }
                                                });
                                                showToast('संपूर्ण App चे अंक इंग्रजी (1,234) केले आहेत!', 'success', 'अंक भाषा बदल');
                                            }}
                                            className={`p-3 rounded-xl border text-left transition numerals-en ${
                                                settings.appNumeralLanguage === 'en'
                                                    ? 'bg-blue-600 text-white border-blue-600 shadow'
                                                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:bg-blue-100/50'
                                            }`}
                                        >
                                            <div className="font-black text-sm">इंग्रजी अंक (1,234)</div>
                                            <div className={`text-[10px] ${settings.appNumeralLanguage === 'en' ? 'text-blue-100' : 'text-slate-500'}`}>
                                                ₹20,000 • 1425 • 2026
                                            </div>
                                        </button>
                                    </div>
                                </div>

                                {/* Member Name Language */}
                                <div className="space-y-2">
                                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">
                                        सभासदांच्या नावांची व रिपोर्ट टॅब्सची भाषा (Member Names Language)
                                    </label>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        {[
                                            { val: 'mr' as const, label: 'मराठी (Default)', desc: 'मराठी नावे व टॅब शीर्षके' },
                                            { val: 'en' as const, label: 'English (इंग्रजी)', desc: 'English Names & Tab Titles' },
                                        ].map(opt => (
                                            <button
                                                key={opt.val}
                                                type="button"
                                                onClick={() => {
                                                    updateSettings({ memberNameLanguage: opt.val });
                                                    showToast(`नावांची भाषा ${opt.val === 'mr' ? 'मराठी' : 'English'} केली आहे!`, 'success');
                                                }}
                                                className={`p-3 rounded-xl border text-left transition ${
                                                    (settings.memberNameLanguage || 'mr') === opt.val
                                                        ? 'bg-indigo-600 text-white border-indigo-600 shadow'
                                                        : 'bg-slate-50 dark:bg-slate-900/40 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
                                                }`}
                                            >
                                                <div className="font-bold text-xs">{opt.label}</div>
                                                <div className={`text-[10px] mt-0.5 ${(settings.memberNameLanguage || 'mr') === opt.val ? 'text-indigo-100' : 'text-slate-400'}`}>
                                                    {opt.desc}
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Custom Column Labels Card */}
                            <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="font-bold text-base text-slate-800 dark:text-white flex items-center gap-2">
                                        <Sliders size={18} className="text-indigo-500" />
                                        रकान्यांची सानुकूल नावे (Custom Column Labels)
                                    </h3>
                                    {settings.columnLabelOverrides && Object.keys(settings.columnLabelOverrides).length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                updateSettings({ columnLabelOverrides: {} });
                                                showToast('सर्व रकान्यांची नावे मूळ (Default) केली!', 'info', 'रिसेट पूर्ण');
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-300 text-xs font-bold"
                                        >
                                            सर्व रिसेट करा
                                        </button>
                                    )}
                                </div>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Society Mitra चॅटमधून (उदा. &quot;&apos;गांव&apos; रकान्याचे नाव &apos;मु.पो.&apos; कर&quot;) बदललेले सर्व रकाने येथे दिसतात.
                                </p>
                                {settings.columnLabelOverrides && Object.keys(settings.columnLabelOverrides).length > 0 ? (
                                    <div className="flex flex-wrap gap-2">
                                        {Object.entries(settings.columnLabelOverrides).map(([orig, renamed]) => (
                                            <div
                                                key={orig}
                                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 text-xs"
                                            >
                                                <span className="text-slate-500 line-through">{orig}</span>
                                                <span className="font-bold text-indigo-700 dark:text-indigo-300">→ {renamed}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const next = { ...(settings.columnLabelOverrides || {}) };
                                                        delete next[orig];
                                                        updateSettings({ columnLabelOverrides: next });
                                                        showToast(`"${orig}" मूळ नाव पुन्हा सेट केले!`, 'info');
                                                    }}
                                                    className="text-slate-400 hover:text-red-600 font-bold"
                                                    title="मूळ नाव परत आणा"
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-slate-400 italic">अद्याप कोणताही रकाना बदललेला नाही.</p>
                                )}
                            </div>
                        </>
                    )}

                    {/* TAB 2: FINANCIAL YEAR & LOAN INTEREST POLICY */}
                    {activeTab === 'financial' && (
                        <>
                            {/* Current Financial Year Card */}
                            <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                                <h3 className="font-bold text-base md:text-lg flex items-center gap-2 text-slate-800 dark:text-white">
                                    <CalendarRange size={20} className="text-blue-600" />
                                    चालू आर्थिक वर्ष (Current Financial Year)
                                </h3>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold mb-1.5 text-slate-600 dark:text-slate-300">
                                            सुरुवातीची तारीख (FY Start Date)
                                        </label>
                                        <input
                                            type="date"
                                            value={settings.financialYearStart}
                                            onChange={(e) => handleFYUpdate('start', e.target.value)}
                                            className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold mb-1.5 text-slate-600 dark:text-slate-300">
                                            शेवटची तारीख (FY End Date)
                                        </label>
                                        <input
                                            type="date"
                                            value={settings.financialYearEnd}
                                            onChange={(e) => handleFYUpdate('end', e.target.value)}
                                            className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold"
                                        />
                                    </div>
                                </div>

                                <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                                        <div className="font-bold text-sm">प्रत्येक नवीन वर्षाची व्यवस्था (Multi-Year Ready)</div>
                                        <p className="text-[11px] leading-relaxed">
                                            नवीन आर्थिक वर्ष <b>{nextSuggestedFY.label}</b> सुरू केल्यास मागील व्यवहार वर्षनिहाय Cloud आर्काइव्हमध्ये स्वतंत्र जतन होतात (रिपोर्ट्स व व्याज गणनेसाठी कायम उपलब्ध), सर्व सभासदांचे कर्ज/बचत/शेअर्स/FD व बँक शिल्लक पुढील वर्षी कायम राहते, आणि प्रत्येक धान हंगाम स्वतंत्र तुकड्यांत साठवला जातो.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleStartNextFinancialYear}
                                        disabled={isArchiving}
                                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm shrink-0 disabled:opacity-50 transition"
                                    >
                                        {isArchiving ? 'प्रक्रिया सुरू...' : `${nextSuggestedFY.label} वर्ष सुरू करा`}
                                    </button>
                                </div>
                            </div>

                            {/* Loan Interest Policy Card */}
                            <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <h3 className="font-bold text-base md:text-lg flex items-center gap-2 text-slate-800 dark:text-white">
                                            <Percent size={20} className="text-emerald-600" />
                                            कर्ज व्याज धोरण (Loan Interest Policy)
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                            सदस्यांच्या कर्जावरील व्याज दर सेट करा (फक्त भविष्यातील गणनेसाठी)
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <span className={`text-xs font-bold ${settings.interestRatesLocked ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                            {settings.interestRatesLocked ? '🔒 Locked' : '🔓 Unlocked'}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                if (!settings.interestRatesLocked) {
                                                    updateSettings({ interestRatesLocked: true });
                                                    showToast('व्याज दर Lock व Cloud Sync केले!', 'success');
                                                } else {
                                                    const confirmed = await showConfirm({
                                                        title: 'Unlock Interest Rates?',
                                                        titleMr: 'व्याज दर Unlock करायचे?',
                                                        message: 'Changes will affect all future loan calculations.',
                                                        messageMr: 'बदल केल्यास भविष्यातील सर्व कर्ज गणनेवर परिणाम होईल.',
                                                        icon: '🔓',
                                                        confirmText: 'Unlock',
                                                        confirmTextMr: 'Unlock करा',
                                                        confirmColor: 'amber'
                                                    });
                                                    if (confirmed) {
                                                        updateSettings({ interestRatesLocked: false });
                                                    }
                                                }
                                            }}
                                            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 ${
                                                settings.interestRatesLocked
                                                    ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-900/50'
                                                    : 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 hover:bg-green-200 dark:hover:bg-green-900/50'
                                            }`}
                                        >
                                            {settings.interestRatesLocked ? <><Unlock size={14} /> Unlock</> : <><Lock size={14} /> Lock</>}
                                        </button>
                                    </div>
                                </div>

                                {settings.interestRatesLocked && (
                                    <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-xl border border-red-200 dark:border-red-800 flex items-center gap-2.5 text-xs">
                                        <Lock size={18} className="text-red-600 dark:text-red-400 shrink-0" />
                                        <div>
                                            <p className="font-bold text-red-700 dark:text-red-300">व्याज दर Lock आहेत</p>
                                            <p className="text-red-600 dark:text-red-400">दर बदलण्यासाठी वरील &quot;Unlock&quot; बटण दाबा.</p>
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className={`p-4 rounded-xl border transition-all ${
                                        settings.interestRatesLocked
                                            ? 'bg-slate-100 dark:bg-slate-700/50 border-slate-300 dark:border-slate-600 opacity-70'
                                            : 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800'
                                    }`}>
                                        <label className="block text-sm font-bold mb-0.5 text-slate-700 dark:text-slate-200">
                                            पहिल्या आर्थिक वर्षाचा व्याज दर (%)
                                        </label>
                                        <p className="text-[10px] text-slate-500 mb-2">First Financial Year Interest Rate (Default: 6%)</p>
                                        <input
                                            type="number"
                                            min="0"
                                            max="100"
                                            step="0.5"
                                            disabled={settings.interestRatesLocked}
                                            value={firstYearRateInput}
                                            onChange={e => setFirstYearRateInput(e.target.value)}
                                            className={`w-full p-2.5 border dark:border-slate-600 rounded-xl text-center text-xl font-black transition-all ${
                                                settings.interestRatesLocked
                                                    ? 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                                                    : 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                                            }`}
                                        />
                                    </div>

                                    <div className={`p-4 rounded-xl border transition-all ${
                                        settings.interestRatesLocked
                                            ? 'bg-slate-100 dark:bg-slate-700/50 border-slate-300 dark:border-slate-600 opacity-70'
                                            : 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800'
                                    }`}>
                                        <label className="block text-sm font-bold mb-0.5 text-slate-700 dark:text-slate-200">
                                            नंतरच्या वर्षांचा व्याज दर (%)
                                        </label>
                                        <p className="text-[10px] text-slate-500 mb-2">Subsequent Years Interest Rate (Default: 12%)</p>
                                        <input
                                            type="number"
                                            min="0"
                                            max="100"
                                            step="0.5"
                                            disabled={settings.interestRatesLocked}
                                            value={subsequentRateInput}
                                            onChange={e => setSubsequentRateInput(e.target.value)}
                                            className={`w-full p-2.5 border dark:border-slate-600 rounded-xl text-center text-xl font-black transition-all ${
                                                settings.interestRatesLocked
                                                    ? 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                                                    : 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                                            }`}
                                        />
                                    </div>
                                </div>

                                {!settings.interestRatesLocked && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                            नवीन आकडे टाईप केल्यानंतर खालील बटणाने जतन करा:
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleSaveInterestRates}
                                            className={`px-4 py-2 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 ${
                                                isInterestRateDirty
                                                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                                    : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                                            }`}
                                        >
                                            <Check size={14} /> व्याज दर सेव्ह करा (Save Rates)
                                        </button>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                                    <div className="p-3 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                                        <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                                        <span><strong>सूचना:</strong> व्याज दर बदलल्यास फक्त भविष्यातील गणनांवर परिणाम होईल. जुन्या व्याजाची पुनर्गणना होणार नाही.</span>
                                    </div>

                                    <div className={`p-3 rounded-xl border flex items-start gap-2 text-xs ${
                                        settings.interestRatesLocked
                                            ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
                                            : 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                                    }`}>
                                        <span className="text-base leading-none">{settings.interestRatesLocked ? '☁️' : '📱'}</span>
                                        <div>
                                            {settings.interestRatesLocked ? (
                                                <>
                                                    <p className="font-bold">Cloud Sync सक्षम आहे</p>
                                                    <p className="text-[11px] opacity-90">व्याज दर सर्व डिव्हाइसवर sync होतील.</p>
                                                </>
                                            ) : (
                                                <>
                                                    <p className="font-bold">Local-Only मोड</p>
                                                    <p className="text-[11px] opacity-90">बदल फक्त या डिव्हाइसवर राहतील. Lock केल्यावर Cloud वर sync होतील.</p>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Govt Scheme (Dr. P. Deshmukh) Subsidy Policy Card */}
                            <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <h3 className="font-bold text-base md:text-lg flex items-center gap-2 text-slate-800 dark:text-white">
                                            <Sliders size={20} className="text-emerald-600" />
                                            डॉ. पंजाबराव देशमुख व्याज सवलत धोरण (Govt Schemes)
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                            डिफॉल्ट व्याज सवलत दर व पात्र कर्ज मर्यादा ठरवा (वर्षागणिक वेगळा दर Reports मध्येही बदलता येतो)
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleResetDeshmukhDefaults}
                                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition"
                                    >
                                        डिफॉल्ट (3% / ₹3 लाख)
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="p-4 rounded-xl border bg-emerald-50/70 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800">
                                        <label className="block text-sm font-bold mb-0.5 text-slate-700 dark:text-slate-200">
                                            डिफॉल्ट व्याज सवलत दर (%)
                                        </label>
                                        <p className="text-[10px] text-slate-500 mb-2">Dr. P. Deshmukh Subsidy Rate (Default: 3%)</p>
                                        <input
                                            type="number"
                                            min="0"
                                            max="100"
                                            step="0.25"
                                            value={deshmukhRateInput}
                                            onChange={e => setDeshmukhRateInput(e.target.value)}
                                            className="w-full min-w-0 p-2.5 border dark:border-slate-600 rounded-xl text-center text-xl font-black bg-white dark:bg-slate-700 text-slate-900 dark:text-white"
                                        />
                                    </div>

                                    <div className="p-4 rounded-xl border bg-teal-50/70 dark:bg-teal-900/20 border-teal-200 dark:border-teal-800">
                                        <label className="block text-sm font-bold mb-0.5 text-slate-700 dark:text-slate-200">
                                            कमाल पात्र पीक कर्ज मर्यादा (₹)
                                        </label>
                                        <p className="text-[10px] text-slate-500 mb-2">Max Eligible Principal Limit (Default: ₹3,00,000)</p>
                                        <input
                                            type="number"
                                            min="1000"
                                            step="10000"
                                            value={deshmukhLimitInput}
                                            onChange={e => setDeshmukhLimitInput(e.target.value)}
                                            className="w-full min-w-0 p-2.5 border dark:border-slate-600 rounded-xl text-center text-xl font-black bg-white dark:bg-slate-700 text-slate-900 dark:text-white"
                                        />
                                    </div>
                                </div>

                                {settings.deshmukhRatesByFY && Object.keys(settings.deshmukhRatesByFY).length > 0 && (
                                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                                            आर्थिक वर्षनिहाय विशेष सवलत दर (FY Overrides):
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                            {Object.entries(settings.deshmukhRatesByFY)
                                                .sort(([a], [b]) => b.localeCompare(a))
                                                .map(([fy, rate]) => (
                                                    <span
                                                        key={fy}
                                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold border border-emerald-200 dark:border-emerald-800"
                                                    >
                                                        <span>{fy}: {rate}%</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRemoveDeshmukhFYOverride(fy)}
                                                            className="px-1 rounded hover:bg-emerald-200 dark:hover:bg-emerald-800 text-emerald-900 dark:text-emerald-100"
                                                            title={`${fy} विशेष दर काढून डिफॉल्टवर आणा`}
                                                        >
                                                            ✕
                                                        </button>
                                                    </span>
                                                ))}
                                        </div>
                                    </div>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                        जुनी आर्थिक वर्षे सुरक्षित राहण्यासाठी रिपोर्टमधूनही स्वतंत्र FY दर सेव्ह करता येतो.
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleSaveDeshmukhSettings}
                                        className={`px-4 py-2 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 ${
                                            isDeshmukhDirty
                                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                                        }`}
                                    >
                                        <Check size={14} /> योजना नियम सेव्ह करा
                                    </button>
                                </div>
                            </div>
                        </>
                    )}

                    {/* TAB 3: DATA, BACKUP & CLOUD */}
                    {activeTab === 'backup' && (
                        <>
                            {/* Cloud Storage Metrics & Archive */}
                            <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 p-4 sm:p-5 space-y-4">
                                <div>
                                    <h3 className="font-bold text-base md:text-lg flex items-center gap-2 text-slate-800 dark:text-white">
                                        <HardDrive size={20} className="text-emerald-600" />
                                        Cloud Database Space Used
                                    </h3>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 italic">
                                        Firebase Firestore मधील प्रत्येक फाईलची क्षमता 1 MB (1024 KB) आहे. आता सर्व मोठे विभाग (सभासद, वर्षनिहाय व्यवहार आर्काइव्ह व प्रत्येक धान हंगाम) <b>कॉम्पॅक्ट डेटा + ऑटो-शार्डिंग</b> द्वारे अनेक लहान फाईल्समध्ये आपोआप विभागले जातात, त्यामुळे कितीही वर्षे व कितीही हजार टोकन वाढले तरी मर्यादा कधीच अडणार नाही.
                                    </p>
                                </div>

                                <div className="space-y-4">
                                    {renderStorageBar(metrics.core.name, metrics.core.size, metrics.core.limit)}
                                    {renderStorageBar(metrics.members.name, metrics.members.size, metrics.members.limit)}
                                    {renderStorageBar(metrics.txn.name, metrics.txn.size, metrics.txn.limit)}
                                    {renderStorageBar(metrics.archive.name, metrics.archive.size, metrics.archive.limit)}
                                    {metrics.archive.perYear && metrics.archive.perYear.length > 0 && (
                                        <div className="flex flex-wrap gap-2 pl-2 -mt-2">
                                            {metrics.archive.perYear.map(yr => (
                                                <span
                                                    key={yr.fyKey}
                                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                                >
                                                    FY {yr.fyLabel}: {formatKB(yr.size)} / {formatKB(yr.limit)} ({yr.chunkCount} तुकडे • {yr.count} व्यवहार)
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                    {renderStorageBar(metrics.paddy.name, metrics.paddy.size, metrics.paddy.limit)}
                                    {renderStorageBar(metrics.paddyTokens.name, metrics.paddyTokens.size, metrics.paddyTokens.limit)}
                                    {metrics.paddyTokens.savedBytes && metrics.paddyTokens.savedBytes > 1024 ? (
                                        <div className="pl-2 -mt-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                            कॉम्पॅक्ट स्टोरेज बचत: {formatKB(metrics.paddyTokens.savedBytes)} जागा वाचली (मूळ {formatKB(metrics.paddyTokens.rawSize || metrics.paddyTokens.size)} → Cloud {formatKB(metrics.paddyTokens.size)})
                                        </div>
                                    ) : null}
                                    {metrics.paddyTokens.perSeason.length > 0 && (
                                        <div className="flex flex-wrap gap-2 pl-2">
                                            {metrics.paddyTokens.perSeason.map(ps => (
                                                <span
                                                    key={ps.season}
                                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                                >
                                                    हंगाम {ps.season}: {formatKB(ps.size)} / {formatKB(ps.limit)} ({ps.chunkCount || 1} तुकडे • {ps.profileCount} शेतकरी, {ps.tokenCount} टोकन)
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    <div className="border-t dark:border-slate-700 pt-3 flex flex-wrap justify-between items-center gap-2 text-xs sm:text-sm font-bold text-slate-800 dark:text-white">
                                        <span>एकूण साठवलेला डेटा (Total Space Used)</span>
                                        <span className={metrics.totalUsed > 3500000 ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'}>
                                            {formatKB(metrics.totalUsed)} / {formatKB(metrics.totalLimit)} ({totalPct}%)
                                        </span>
                                    </div>
                                </div>

                                {archiveCutoffDate && archiveEligibleCount > 0 && (
                                    <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 rounded-xl flex flex-col md:flex-row justify-between items-center gap-4">
                                        <div className="flex-1">
                                            <h4 className="font-black text-amber-800 dark:text-amber-300 text-sm flex items-center gap-2">
                                                <Archive size={16} /> मागील आर्थिक वर्षाचे व्यवहार आर्काइव्ह करा
                                            </h4>
                                            <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                                                आर्थिक वर्ष सुरू होण्यापूर्वीचे (Cutoff तारीख: {format(archiveCutoffDate, 'dd-MM-yyyy')}) एकूण <b>{archiveEligibleCount}</b> व्यवहार शिल्लक आहेत जे वेगळे केले जाऊ शकतात.
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleArchiveTransactions}
                                            disabled={isArchiving}
                                            className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black shadow-md transition-all flex items-center gap-2 shrink-0 disabled:opacity-50"
                                        >
                                            {isArchiving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'आर्काइव्ह करा (Archive)'}
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* JSON Backup & Cloud Restore Grid */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                {/* Local JSON Backup */}
                                <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 flex flex-col justify-between space-y-4">
                                    <div className="space-y-3">
                                        <h3 className="font-bold text-base flex items-center gap-2 text-slate-800 dark:text-white">
                                            <Download size={19} className="text-blue-600" /> स्थानिक JSON बॅकअप व रिस्टोअर
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                            सर्व १९ विभागांची (सभासद, व्यवहार, आर्काइव्ह, बँक, ऑडिट, पगार, धान खरेदी, टोकन व कस्टम टेबल्स) पूर्ण `.json` फाईल डाउनलोड किंवा रिस्टोअर करा.
                                        </p>

                                        <div className="p-3.5 bg-slate-50 dark:bg-slate-700/30 rounded-xl border dark:border-slate-600 space-y-3">
                                            <p className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5 break-all">
                                                <Check size={15} className="text-green-600 shrink-0" />
                                                <span>Last JSON Backup:</span> <b>{lastBackupStr}</b>
                                            </p>
                                            <div className="flex items-center justify-between pt-2.5 border-t dark:border-slate-600 gap-2">
                                                <div>
                                                    <p className="font-bold text-slate-800 dark:text-white text-xs">Auto Backup on Logout</p>
                                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">लॉगआउटवर आपोआप JSON फाईल सेव्ह होईल</p>
                                                </div>
                                                <ToggleSwitch
                                                    checked={settings.autoBackupOnLogout || false}
                                                    onChange={toggleAutoBackup}
                                                    activeColor="emerald"
                                                    ariaLabel="Auto Backup on Logout"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-2.5">
                                        <button
                                            type="button"
                                            onClick={handleDownloadBackup}
                                            disabled={isLoading}
                                            className="w-full p-3.5 border border-blue-200 dark:border-blue-800 rounded-xl bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition disabled:opacity-50 flex items-center justify-between font-bold text-xs text-blue-700 dark:text-blue-300"
                                        >
                                            <span className="flex items-center gap-2"><Download size={18} /> Download Complete JSON Backup</span>
                                            <Download size={16} className="opacity-70" />
                                        </button>

                                        <div>
                                            <input
                                                type="file"
                                                accept=".json"
                                                onChange={handleUploadBackup}
                                                disabled={isLoading}
                                                className="hidden"
                                                id="upload-json-backup"
                                            />
                                            <label
                                                htmlFor="upload-json-backup"
                                                className="w-full p-3.5 border border-amber-200 dark:border-amber-800 rounded-xl bg-amber-50 dark:bg-amber-900/20 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition flex items-center justify-between cursor-pointer font-bold text-xs text-amber-700 dark:text-amber-300"
                                            >
                                                <span className="flex items-center gap-2"><Upload size={18} /> Upload &amp; Restore JSON Backup</span>
                                                <Upload size={16} className="opacity-70" />
                                            </label>
                                        </div>
                                    </div>
                                </div>

                                {/* Sync from Cloud */}
                                <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 flex flex-col justify-between space-y-4">
                                    <div className="space-y-3">
                                        <h3 className="font-bold text-base flex items-center gap-2 text-slate-800 dark:text-white">
                                            <CloudDownload size={19} className="text-indigo-600" /> Cloud डेटा पुनर्संचयित (Sync)
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                                            दुसऱ्या डिव्हाइसवर बदल केले असल्यास किंवा स्थानिक डेटा पुन्हा ताज्या Firebase Cloud प्रतीनुसार आणायचा असल्यास येथून थेट Cloud डेटा लोड करा.
                                        </p>
                                        <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 text-[11px] text-indigo-800 dark:text-indigo-300 flex items-start gap-2">
                                            <AlertCircle size={15} className="shrink-0 mt-0.5" />
                                            <span>सध्याचा स्थानिक डेटा Cloud वरील ताज्या डेटाने बदलला जाईल.</span>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleCloudRestore}
                                        disabled={isLoading}
                                        className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm shadow-md transition flex items-center justify-center gap-2.5 ${
                                            isRestoringCloud
                                                ? 'bg-indigo-400 cursor-not-allowed text-white'
                                                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                        }`}
                                    >
                                        {isRestoringCloud ? <RefreshCw size={18} className="animate-spin" /> : <CloudDownload size={18} />}
                                        {isRestoringCloud ? 'Cloud मधून लोड होत आहे...' : 'Cloud वरून रिस्टोअर करा (Restore from Cloud)'}
                                    </button>
                                </div>
                            </div>
                        </>
                    )}

                    {/* TAB 4: SECURITY & ACCESS */}
                    {activeTab === 'security' && (
                        <>
                            {/* Security PIN Card */}
                            <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h3 className="font-bold text-base md:text-lg flex items-center gap-2 text-slate-800 dark:text-white">
                                            <Lock size={19} className="text-rose-600" />
                                            Security PIN (हटवण्यासाठी सुरक्षा पिन)
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                            नोंदी Delete करताना विचारला जाणारा ४ अंकी पिन सेट करा
                                        </p>
                                    </div>
                                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                        settings.securityPin
                                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                            : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                    }`}>
                                        {settings.securityPin ? 'कस्टम PIN सेट आहे' : 'डीफॉल्ट PIN: 1234'}
                                    </span>
                                </div>

                                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                                    <div className="relative flex-1">
                                        <input
                                            type={showPinValue ? 'text' : 'password'}
                                            inputMode="numeric"
                                            maxLength={4}
                                            value={newPin}
                                            onChange={e => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                            placeholder="नवीन ४ अंकी PIN लिहा"
                                            className="w-full p-2.5 pr-10 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white font-mono text-sm tracking-widest"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPinValue(v => !v)}
                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                            title={showPinValue ? 'लपवा' : 'दाखवा'}
                                        >
                                            {showPinValue ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleUpdatePin}
                                        className="px-5 py-2.5 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white rounded-xl font-bold text-xs transition shrink-0"
                                    >
                                        PIN अद्ययावत करा (Update)
                                    </button>
                                </div>
                            </div>

                            {/* User Access & Google Login Manager */}
                            {currentAccess?.isAdmin ? (
                                <>
                                    <UserAccessManager />

                                    {/* Login History & Remote Device Logout Card */}
                                    {(() => {
                                        const otherActiveSessions = loginSessions.filter(
                                            s => s.status === 'active' && s.sessionId !== currentSessionId
                                        );
                                        const activeCount = loginSessions.filter(s => s.status === 'active').length;
                                        const inactiveCount = loginSessions.filter(
                                            s => s.status !== 'active' && s.sessionId !== currentSessionId
                                        ).length;
                                        const visibleSessions = showAllSessions
                                            ? loginSessions
                                            : loginSessions.slice(0, 6);

                                        return (
                                            <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                    <div>
                                                        <h3 className="font-bold text-base md:text-lg flex items-center gap-2 text-slate-800 dark:text-white">
                                                            <History size={19} className="text-indigo-600 dark:text-indigo-400" />
                                                            Login हिस्ट्री व सक्रिय डिव्हाइस (PC / मोबाईल)
                                                        </h3>
                                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                                            कोणत्या PC किंवा मोबाईलवर App लॉगिन आहे ते पहा आणि एका क्लिकमध्ये इतर डिव्हाइसवरून Logout करा
                                                        </p>
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                                            सक्रिय: {activeCount} डिव्हाइस
                                                        </span>
                                                        {otherActiveSessions.length > 0 && (
                                                            <button
                                                                type="button"
                                                                disabled={isRevokingSessions}
                                                                onClick={async () => {
                                                                    const ok = await showConfirm({
                                                                        title: 'Logout Other Devices',
                                                                        titleMr: 'इतर सर्व डिव्हाइस लॉगआउट करायची?',
                                                                        message: `Log out ${otherActiveSessions.length} other active device(s)?`,
                                                                        messageMr: `सध्याचे हे डिव्हाइस सोडून इतर ${otherActiveSessions.length} सक्रिय डिव्हाइसवरून App तात्काळ लॉगआउट होईल. पुढे जायचे का?`,
                                                                        icon: '📱',
                                                                        confirmText: 'Logout All Others',
                                                                        confirmTextMr: 'होय, सर्व Logout करा',
                                                                        cancelTextMr: 'रद्द करा',
                                                                        confirmColor: 'red',
                                                                    });
                                                                    if (!ok) return;
                                                                    setIsRevokingSessions(true);
                                                                    try {
                                                                        const count = await revokeAllOtherLoginSessions();
                                                                        showToast(
                                                                            `${count} इतर डिव्हाइसवरून लॉगआउट आदेश पाठवला!`,
                                                                            'success',
                                                                            'रिमोट लॉगआउट'
                                                                        );
                                                                    } finally {
                                                                        setIsRevokingSessions(false);
                                                                    }
                                                                }}
                                                                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
                                                            >
                                                                <LogOut size={13} /> इतर सर्व Logout ({otherActiveSessions.length})
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                {visibleSessions.length === 0 ? (
                                                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                                                        सध्याच्या सेशनची नोंद तयार होत आहे...
                                                    </div>
                                                ) : (
                                                    <div className="space-y-2.5">
                                                        {visibleSessions.map(sess => {
                                                            const isThisDevice = sess.sessionId === currentSessionId;
                                                            const isActive = sess.status === 'active';
                                                            const isEditingLabel = editingSessionId === sess.sessionId;
                                                            const DeviceIcon =
                                                                sess.deviceCategory === 'mobile'
                                                                    ? Smartphone
                                                                    : sess.deviceCategory === 'tablet'
                                                                    ? Tablet
                                                                    : Monitor;
                                                            const roleLabel =
                                                                sess.role === 'admin'
                                                                    ? 'Admin'
                                                                    : sess.role === 'limited_entry'
                                                                    ? 'Limited'
                                                                    : 'Member';

                                                            return (
                                                                <div
                                                                    key={sess.sessionId}
                                                                    className={`p-3 rounded-xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                                                        isThisDevice
                                                                            ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800'
                                                                            : isActive
                                                                            ? 'bg-slate-50/80 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700'
                                                                            : 'bg-slate-50/40 dark:bg-slate-900/20 border-slate-200/70 dark:border-slate-800 opacity-80'
                                                                    }`}
                                                                >
                                                                    <div className="flex items-start gap-3 min-w-0">
                                                                        <div
                                                                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                                                                                isThisDevice
                                                                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
                                                                                    : isActive
                                                                                    ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300'
                                                                                    : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                                                            }`}
                                                                        >
                                                                            <DeviceIcon size={18} />
                                                                        </div>
                                                                        <div className="min-w-0 space-y-1">
                                                                            {isEditingLabel ? (
                                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                                    <input
                                                                                        type="text"
                                                                                        value={sessionLabelDraft}
                                                                                        onChange={e => setSessionLabelDraft(e.target.value)}
                                                                                        placeholder="उदा. ऑफिस संगणक / सचिवाचा फोन"
                                                                                        maxLength={40}
                                                                                        className="px-2.5 py-1 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                                                                                    />
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={async () => {
                                                                                            await updateLoginSessionLabel(sess.sessionId, sessionLabelDraft);
                                                                                            setEditingSessionId(null);
                                                                                            showToast('डिव्हाइसचे नाव जतन झाले!', 'success');
                                                                                        }}
                                                                                        className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                                                                                    >
                                                                                        <Check size={12} /> जतन
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => setEditingSessionId(null)}
                                                                                        className="p-1 text-slate-500 hover:text-slate-700"
                                                                                        aria-label="रद्द करा"
                                                                                    >
                                                                                        <X size={14} />
                                                                                    </button>
                                                                                </div>
                                                                            ) : (
                                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                                    <span className="font-bold text-xs sm:text-sm text-slate-800 dark:text-white break-words">
                                                                                        {sess.customLabel || sess.deviceLabel}
                                                                                    </span>
                                                                                    {isThisDevice && (
                                                                                        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                                                                                            ✓ हे सध्याचे डिव्हाइस
                                                                                        </span>
                                                                                    )}
                                                                                    {sess.status === 'active' ? (
                                                                                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300 text-[10px] font-bold">
                                                                                            ● सक्रिय
                                                                                        </span>
                                                                                    ) : sess.status === 'revoked' ? (
                                                                                        <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 text-[10px] font-bold">
                                                                                            रिमोट लॉगआउट
                                                                                        </span>
                                                                                    ) : (
                                                                                        <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300 text-[10px] font-bold">
                                                                                            लॉगआउट
                                                                                        </span>
                                                                                    )}
                                                                                    {sess.deviceModel && (
                                                                                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 text-[10px] font-mono font-bold">
                                                                                            {sess.deviceModel}
                                                                                        </span>
                                                                                    )}
                                                                                </div>
                                                                            )}

                                                                            {sess.customLabel && (
                                                                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                                                                    {sess.deviceLabel}
                                                                                </div>
                                                                            )}

                                                                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                                                                <span className="font-mono text-slate-700 dark:text-slate-300">
                                                                                    {sess.userEmail} ({roleLabel})
                                                                                </span>
                                                                                <span className="inline-flex items-center gap-1">
                                                                                    <Clock size={10} /> लॉगिन: {format(new Date(sess.loginAt), 'dd-MM-yy hh:mm a')}
                                                                                </span>
                                                                                <span>
                                                                                    सक्रिय: {format(new Date(sess.lastSeenAt), 'dd-MM-yy hh:mm a')}
                                                                                </span>
                                                                                {sess.loggedOutAt && sess.status !== 'active' && (
                                                                                    <span>
                                                                                        बंद: {format(new Date(sess.loggedOutAt), 'dd-MM-yy hh:mm a')}
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>

                                                                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                                                                        {!isEditingLabel && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setEditingSessionId(sess.sessionId);
                                                                                    setSessionLabelDraft(sess.customLabel || '');
                                                                                }}
                                                                                className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-bold flex items-center gap-1"
                                                                                title="डिव्हाइसला ओळखण्यासाठी नाव द्या"
                                                                            >
                                                                                <Edit3 size={12} /> नाव द्या
                                                                            </button>
                                                                        )}
                                                                        {isActive && !isThisDevice && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={async () => {
                                                                                    const label = sess.customLabel || sess.deviceLabel;
                                                                                    const ok = await showConfirm({
                                                                                        title: 'Remote Device Logout',
                                                                                        titleMr: 'या डिव्हाइसवरून Logout करायचे?',
                                                                                        message: `Force logout "${label}"?`,
                                                                                        messageMr: `"${label}" (${sess.userEmail}) हा सेशन तात्काळ बंद करून त्या डिव्हाइसवरून लॉगआउट करायचे का?`,
                                                                                        icon: '🔒',
                                                                                        confirmText: 'Logout Device',
                                                                                        confirmTextMr: 'होय, Logout करा',
                                                                                        cancelTextMr: 'रद्द',
                                                                                        confirmColor: 'red',
                                                                                    });
                                                                                    if (!ok) return;
                                                                                    await revokeLoginSession(sess.sessionId);
                                                                                    showToast(`"${label}" वरून रिमोट लॉगआउट पाठवला आहे.`, 'success', 'सेशन बंद');
                                                                                }}
                                                                                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-900/30 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[11px] font-bold flex items-center gap-1 transition"
                                                                            >
                                                                                <LogOut size={12} /> Logout करा
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}

                                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t dark:border-slate-700">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        {loginSessions.length > 6 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowAllSessions(s => !s)}
                                                                className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                                                            >
                                                                {showAllSessions
                                                                    ? 'कमी नोंदी पहा'
                                                                    : `सर्व ${loginSessions.length} लॉगिन नोंदी पहा`}
                                                            </button>
                                                        )}
                                                        {inactiveCount > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    const ok = await showConfirm({
                                                                        title: 'Clear Inactive History',
                                                                        titleMr: 'जुनी लॉगआउट हिस्ट्री साफ करायची?',
                                                                        message: `Remove ${inactiveCount} inactive session entries?`,
                                                                        messageMr: `अलीकडील ${inactiveCount} बंद झालेल्या (Logged out / Revoked) लॉगिन नोंदी काढायच्या का? (सक्रिय डिव्हाइस राहतील.)`,
                                                                        icon: '🧹',
                                                                        confirmText: 'Clear',
                                                                        confirmTextMr: 'होय, साफ करा',
                                                                        cancelTextMr: 'रद्द',
                                                                        confirmColor: 'amber',
                                                                    });
                                                                    if (ok) {
                                                                        await clearInactiveLoginHistory();
                                                                        showToast('जुनी निष्क्रिय Login हिस्ट्री साफ केली.', 'info');
                                                                    }
                                                                }}
                                                                className="text-xs font-bold text-slate-500 hover:text-rose-600 dark:text-slate-400 inline-flex items-center gap-1"
                                                            >
                                                                <Trash2 size={12} /> जुनी हिस्ट्री साफ करा ({inactiveCount})
                                                            </button>
                                                        )}
                                                    </div>
                                                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                                        टीप: काही मोबाईल ब्राउझर गोपनीयतेमुळे अचूक मॉडेल लपवतात; आपण &quot;नाव द्या&quot; ने डिव्हाइस ओळख ठेवू शकता.
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </>
                            ) : (
                                <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs text-slate-500 text-center">
                                    वापरकर्ता प्रवेश व Google Sign-In नियंत्रण फक्त मुख्य Admin साठी उपलब्ध आहे.
                                </div>
                            )}
                        </>
                    )}

                    {/* TAB 5: SOCIETY MITRA AI & APP INFORMATION */}
                    {activeTab === 'ai_about' && (
                        <>
                            {/* Unified Society Mitra AI Configuration */}
                            <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h3 className="font-bold text-base md:text-lg flex items-center gap-2 text-slate-800 dark:text-white">
                                            <Bot size={20} className="text-blue-600" />
                                            Society Mitra AI सहाय्यक
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                            डिव्हाइसवरील AI विंडो, पारदर्शकता व API Key व्यवस्था एकाच ठिकाणी
                                        </p>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                                        Visual: Local | API: Cloud
                                    </span>
                                </div>

                                {/* Enable AI Toggle */}
                                <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-100 dark:border-blue-800 flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-3">
                                        <div className={`p-2 rounded-xl ${localSettings.enableAI ? 'bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400' : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400'}`}>
                                            <Bot size={22} />
                                        </div>
                                        <div>
                                            <h4 className="font-bold text-slate-800 dark:text-white text-sm">Society Mitra (AI) चालू / बंद</h4>
                                            <p className="text-[11px] text-slate-500 dark:text-slate-400">या डिव्हाइसवर AI असिस्टंट बटण दाखवा किंवा लपवा</p>
                                        </div>
                                    </div>
                                    <ToggleSwitch
                                        checked={localSettings.enableAI}
                                        onChange={toggleAI}
                                        activeColor="blue"
                                        ariaLabel="Enable Society Mitra AI"
                                    />
                                </div>

                                {/* Transparency & Blur */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700">
                                        <label className="block text-xs font-bold mb-2 text-slate-700 dark:text-slate-300 flex items-center justify-between">
                                            <span className="flex items-center gap-1.5"><Sliders size={14} /> AI Window Transparency</span>
                                            <span className="text-blue-600">{localSettings.aiTransparency}%</span>
                                        </label>
                                        <input
                                            type="range"
                                            min="10"
                                            max="100"
                                            step="5"
                                            value={localSettings.aiTransparency}
                                            onChange={e => updateLocalSettings({ aiTransparency: Number(e.target.value) })}
                                            className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                        />
                                    </div>
                                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700">
                                        <label className="block text-xs font-bold mb-2 text-slate-700 dark:text-slate-300">
                                            Glass Blur Strength
                                        </label>
                                        <div className="flex flex-wrap gap-1.5">
                                            {(['none', 'sm', 'md', 'xl', '2xl'] as const).map(lvl => (
                                                <button
                                                    key={lvl}
                                                    type="button"
                                                    onClick={() => updateLocalSettings({ aiBlurStrength: lvl })}
                                                    className={`px-3 py-1 text-xs font-bold rounded-full border transition ${
                                                        localSettings.aiBlurStrength === lvl
                                                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600'
                                                    }`}
                                                >
                                                    {lvl.toUpperCase()}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* AI Provider & Unified Key Form */}
                                <div className="space-y-3 pt-1 border-t dark:border-slate-700">
                                    <div>
                                        <label className="block text-xs font-bold mb-1.5 text-slate-700 dark:text-slate-300">
                                            AI Provider निवडा
                                        </label>
                                        <select
                                            value={selectedProviderId}
                                            onChange={e => updateSettings({ selectedAiProvider: e.target.value as AiProviderId })}
                                            className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold"
                                        >
                                            {AI_PROVIDERS.map(p => (
                                                <option key={p.id} value={p.id}>{p.selectLabel}</option>
                                            ))}
                                        </select>
                                    </div>

                                    {(() => {
                                        const currentVal = settings[activeProviderMeta.field] || '';
                                        const isLockedReadOnly = Boolean(currentVal) && editingProvider !== activeProviderMeta.id;
                                        return (
                                            <div className="p-4 bg-slate-50 dark:bg-slate-700/30 rounded-xl border dark:border-slate-600">
                                                <div className="flex items-center justify-between mb-3">
                                                    <div className="flex items-center gap-2">
                                                        <div className={`w-2.5 h-2.5 rounded-full ${currentVal ? 'bg-green-500 animate-pulse' : 'bg-slate-300'}`}></div>
                                                        <h4 className="font-bold text-slate-800 dark:text-white text-sm">{activeProviderMeta.title}</h4>
                                                    </div>
                                                    <a
                                                        href={activeProviderMeta.keyUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-xs text-blue-600 dark:text-blue-400 underline font-semibold"
                                                    >
                                                        Get Key
                                                    </a>
                                                </div>
                                                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                                    <input
                                                        type={isLockedReadOnly ? 'password' : 'text'}
                                                        className={`flex-1 min-w-0 w-full p-2.5 border dark:border-slate-600 rounded-xl text-sm font-mono ${
                                                            isLockedReadOnly
                                                                ? 'bg-green-50 dark:bg-green-900/20 border-green-500'
                                                                : 'bg-white dark:bg-slate-700'
                                                        } text-slate-900 dark:text-white`}
                                                        value={currentVal}
                                                        onChange={e => updateSettings({ [activeProviderMeta.field]: e.target.value })}
                                                        placeholder={activeProviderMeta.placeholder}
                                                        readOnly={isLockedReadOnly}
                                                    />
                                                    {isLockedReadOnly ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingProvider(activeProviderMeta.id)}
                                                            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl font-bold transition text-xs shrink-0"
                                                        >
                                                            Edit
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (currentVal.trim()) {
                                                                    setEditingProvider(null);
                                                                    showToast(activeProviderMeta.successLabel, 'success');
                                                                } else {
                                                                    showToast('कृपया वैध API Key टाका.', 'warning');
                                                                }
                                                            }}
                                                            className="bg-green-600 hover:bg-green-700 text-white px-4 py-2.5 rounded-xl font-bold transition text-xs shrink-0"
                                                        >
                                                            Save
                                                        </button>
                                                    )}
                                                </div>
                                                {isLockedReadOnly && (
                                                    <div className="mt-2 flex items-center gap-1.5 text-green-600 dark:text-green-400 text-xs font-medium">
                                                        <CheckCircle2 size={14} /> Configured • बदलण्यासाठी Edit दाबा
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                                        💡 टीप: सध्या Society Mitra चॅटसाठी Google Gemini सक्रिय आहे.
                                    </p>
                                </div>
                            </div>

                            {/* App Information Card */}
                            <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4">
                                <h3 className="font-bold text-base md:text-lg flex items-center gap-2 text-slate-800 dark:text-white">
                                    <Smartphone size={19} className="text-indigo-600" />
                                    App माहिती (About)
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 rounded-xl border border-blue-200 dark:border-blue-800">
                                        <p className="text-xs text-slate-600 dark:text-slate-400 mb-1 font-semibold">Web Deployment</p>
                                        <a
                                            href="https://society-ilada1425.vercel.app/"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-blue-600 dark:text-blue-400 font-mono text-sm font-bold hover:underline inline-flex items-center gap-1.5 break-all"
                                        >
                                            society-ilada1425.vercel.app
                                            <ExternalLink size={14} />
                                        </a>
                                    </div>

                                    <div className="p-4 bg-gradient-to-r from-sky-50 to-cyan-50 dark:from-sky-900/20 dark:to-cyan-900/20 rounded-xl border border-sky-200 dark:border-sky-800">
                                        <div className="flex items-center justify-between gap-2 mb-1">
                                            <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5 font-semibold">
                                                <Bot size={14} className="text-sky-600 dark:text-sky-400" />
                                                Official Telegram Bot
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    navigator.clipboard.writeText('@society_mitra_bot');
                                                    showToast('@society_mitra_bot कॉपी केले!', 'success');
                                                }}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/80 dark:bg-slate-800 border border-sky-200 dark:border-sky-700 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 transition"
                                                title="Copy Bot Username"
                                            >
                                                <Copy size={12} /> Copy
                                            </button>
                                        </div>
                                        <a
                                            href="https://t.me/society_mitra_bot"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-sky-700 dark:text-sky-300 font-mono font-bold text-sm hover:underline inline-flex items-center gap-1.5 numerals-en"
                                        >
                                            @society_mitra_bot
                                            <ExternalLink size={14} />
                                        </a>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                            सभासद बचत, कर्ज, धान टोकन व Admin आढावा Telegram वर पाहण्यासाठी
                                        </p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="p-3.5 bg-slate-50 dark:bg-slate-700/30 rounded-xl border dark:border-slate-700">
                                        <p className="text-xs text-slate-500 dark:text-slate-400">Version</p>
                                        <p className="font-bold text-slate-800 dark:text-white text-sm">1.0.0</p>
                                    </div>
                                    <div className="p-3.5 bg-slate-50 dark:bg-slate-700/30 rounded-xl border dark:border-slate-700">
                                        <p className="text-xs text-slate-500 dark:text-slate-400">Platform</p>
                                        <p className="font-bold text-slate-800 dark:text-white text-sm">Web + Android</p>
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default Settings;
