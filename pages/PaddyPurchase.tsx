import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { format } from 'date-fns';
import {
    ShoppingBag, Save, Copy, Share2, Trash2, Edit, Plus, Settings, X,
    Archive, Check, Calculator, ShieldCheck, Warehouse, Lock, Unlock,
    ChevronUp, ChevronDown, Calendar, CalendarOff, Filter, Download, FileSpreadsheet,
    RotateCcw, Image as ImageIcon, MessageSquare, Users, Package, Receipt,
    ArrowUp, ArrowDown, Send, ArrowLeftRight
} from 'lucide-react';
import SearchInput from '../components/SearchInput';
import StickyPageHeader from '../components/StickyPageHeader';
import { PaddyPurchaseRecord, PaddySeason, PaddyShareSectionKey, PaddyStockShift, PaddyStorageLocation } from '../types';
import { computePaddyStockSummary } from '../utils/paddyStockUtils';
import {
    PADDY_LOCATION_LABELS_MR,
    applyPaddyStockShifts,
    getCapacityStatus,
    validatePaddyStockShift
} from '../utils/paddyStockShiftUtils';
import {
    DEFAULT_PADDY_SHARE_SECTION_ORDER,
    PADDY_SHARE_SECTION_LABELS,
    normalizePaddyShareSectionOrder,
    movePaddyShareSection,
    buildPaddyShareSectionsText,
    formatWhatsAppDate,
    generateNoPurchaseShareText,
    NoPurchaseTemplateKey
} from '../utils/paddyShareUtils';
import { Share } from '@capacitor/share';
import html2canvas from 'html2canvas';
import * as XLSX from 'xlsx';
import { downloadBlob } from '../utils/downloadUtils';

interface ComputedPaddyStats {
    tribalMembers: number;
    nonTribalMembers: number;
    totalMembers: number;
    totalGodown: number;
    totalGodownW: number;
    totalShed: number;
    totalShedW: number;
    totalOpen: number;
    totalOpenW: number;
    totalRecBags: number;
    totalRecWeight: number;
    totalNew: number;
    totalNewW: number;
    totalUsed: number;
    totalUsedW: number;
    derivedOldBags: number;
    derivedOldWeight: number;
}

const isRecordOnOrBefore = (candidate: PaddyPurchaseRecord, target: PaddyPurchaseRecord) => {
    if (candidate.date !== target.date) return candidate.date < target.date;
    return (candidate.timestamp || 0) <= (target.timestamp || 0);
};

const computePaddyStats = (
    record: PaddyPurchaseRecord,
    allRecords: PaddyPurchaseRecord[],
    mode: 'cumulative' | 'daily' = 'cumulative'
): ComputedPaddyStats => {
    const relevantRecords =
        mode === 'cumulative' && allRecords.length > 0
            ? allRecords.filter(r => r.season === record.season && isRecordOnOrBefore(r, record))
            : [record];

    const tribalMembers = relevantRecords.reduce((sum, r) => sum + (r.tribalMembers || 0), 0);
    const nonTribalMembers = relevantRecords.reduce((sum, r) => sum + (r.nonTribalMembers || 0), 0);
    const totalMembers = tribalMembers + nonTribalMembers;

    const totalGodown = relevantRecords.reduce((sum, r) => sum + (r.godownBags || 0), 0);
    const totalGodownW = relevantRecords.reduce((sum, r) => sum + (r.godownWeight || 0), 0);
    const totalShed = relevantRecords.reduce((sum, r) => sum + (r.shedBags || 0), 0);
    const totalShedW = relevantRecords.reduce((sum, r) => sum + (r.shedWeight || 0), 0);
    const totalOpen = relevantRecords.reduce((sum, r) => sum + (r.openBags || 0), 0);
    const totalOpenW = relevantRecords.reduce((sum, r) => sum + (r.openWeight || 0), 0);

    const totalNew = relevantRecords.reduce((sum, r) => sum + (r.newBags || 0), 0);
    const totalNewW = relevantRecords.reduce((sum, r) => sum + (r.newWeight || 0), 0);

    const totalUsed = relevantRecords.reduce((sum, r) => sum + (r.usedOnceBags || 0), 0);
    const totalUsedW = relevantRecords.reduce((sum, r) => sum + (r.usedOnceWeight || 0), 0);

    const derivedOldBags = mode === 'daily'
        ? (record.oldBags || 0)
        : (totalGodown + totalShed + totalOpen) - totalNew - totalUsed;
    const derivedOldWeight = mode === 'daily'
        ? (record.oldWeight || 0)
        : (totalGodownW + totalShedW + totalOpenW) - totalNewW - totalUsedW;

    const totalRecBags = mode === 'daily'
        ? totalNew + derivedOldBags + totalUsed
        : totalGodown + totalShed + totalOpen;
    const totalRecWeight = mode === 'daily'
        ? totalNewW + derivedOldWeight + totalUsedW
        : totalGodownW + totalShedW + totalOpenW;

    return {
        tribalMembers, nonTribalMembers, totalMembers,
        totalGodown, totalGodownW,
        totalShed, totalShedW,
        totalOpen, totalOpenW,
        totalRecBags, totalRecWeight,
        totalNew, totalNewW,
        totalUsed, totalUsedW,
        derivedOldBags, derivedOldWeight
    };
};

const PaddyPurchase = () => {
    const {
        paddyPurchases, dispatches, inventoryAdjustments, addPaddyPurchase, updatePaddyPurchase,
        deletePaddyPurchase, paddySeasons, addPaddySeason, setActiveSeason,
        getActiveSeason, getPurchasesBySeason, getSuggestedSeason,
        paddyTokens, members,
        paddyCommissionConfigs, upsertPaddyCommissionConfig,
        settings, updateSettings, currentAccess
    } = useApp();
    const isAdminUser = currentAccess?.isAdmin !== false;
    const { showToast, showConfirm } = useDialog();

    // Settings & Calculator UI State
    const [showSettings, setShowSettings] = useState(false);
    const [showCalculator, setShowCalculator] = useState(false);
    const [showSeasonModal, setShowSeasonModal] = useState(false);
    const [showMspModal, setShowMspModal] = useState(false);
    const [seasonFilter, setSeasonFilter] = useState<string>('all');

    // Search & Date Filter State for Recent Records
    const [searchQuery, setSearchQuery] = useState('');
    const [filterStartDate, setFilterStartDate] = useState('');
    const [filterEndDate, setFilterEndDate] = useState('');
    const [showAllRecords, setShowAllRecords] = useState(false);
    const [isRecordsExpanded, setIsRecordsExpanded] = useState(false);

    // Ref for Single Card Image Download
    const singleCardRef = useRef<HTMLDivElement>(null);

    // Synced Paddy Settings
    const godownCapacity = settings.paddySettings?.godownCapacity || 10000;
    const shedCapacity = settings.paddySettings?.shedCapacity || 5000;
    const bagWeightQtl = settings.paddySettings?.bagWeightQtl || 0.40;
    const defaultCenterName = settings.paddySettings?.defaultCenterName || 'ईळदा';
    const shareHeader = settings.paddySettings?.shareHeader || '_*Online खरेदी*_';
    const defaultShareMode = settings.paddySettings?.defaultShareMode || 'cumulative';
    const shareSectionOrder = useMemo(
        () => normalizePaddyShareSectionOrder(settings.paddySettings?.shareSectionOrder),
        [settings.paddySettings?.shareSectionOrder]
    );

    // Smart Calculator States
    const [calcArea, setCalcArea] = useState<string>('1.00');
    const [calcRate, setCalcRate] = useState<string>('40');
    const [calcPrice, setCalcPrice] = useState<string>('2300');

    // Delete Security State
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [recordToDelete, setRecordToDelete] = useState<string | null>(null);
    const [shiftToDelete, setShiftToDelete] = useState<PaddyStockShift | null>(null);
    const [deletePin, setDeletePin] = useState('');
    const [deleteError, setDeleteError] = useState('');

    // Edit Settings State
    const [isEditingCapacities, setIsEditingCapacities] = useState(false);
    const [tempGodownCap, setTempGodownCap] = useState<number | ''>('');
    const [tempShedCap, setTempShedCap] = useState<number | ''>('');
    const [tempBagWeight, setTempBagWeight] = useState<number | ''>(0.40);
    const [tempDefaultCenter, setTempDefaultCenter] = useState<string>('ईळदा');
    const [tempShareHeader, setTempShareHeader] = useState<string>('_*Online खरेदी*_');
    const [tempDefaultShareMode, setTempDefaultShareMode] = useState<'cumulative' | 'daily'>('cumulative');
    const [tempShareSectionOrder, setTempShareSectionOrder] = useState<PaddyShareSectionKey[]>(
        () => [...DEFAULT_PADDY_SHARE_SECTION_ORDER]
    );
    const [tempMspCommon, setTempMspCommon] = useState<number | ''>(2300);
    const [tempMspGradeA, setTempMspGradeA] = useState<number | ''>(2320);
    const [tempLimitPerHa, setTempLimitPerHa] = useState<number | ''>(40);

    // Edit Mode & Text Edit States
    const [editingId, setEditingId] = useState<string | null>(null);
    const [expandedTextId, setExpandedTextId] = useState<string | null>(null);
    const [editedTextMap, setEditedTextMap] = useState<Record<string, string>>({});
    const [textModeMap, setTextModeMap] = useState<Record<string, 'cumulative' | 'daily'>>({});
    const [savedTextFeedbackId, setSavedTextFeedbackId] = useState<string | null>(null);
    const [showSectionReorderInModal, setShowSectionReorderInModal] = useState(false);

    // No Purchase (Holiday / Closed Day) WhatsApp Notice Modal States
    const [showNoPurchaseModal, setShowNoPurchaseModal] = useState(false);
    const [noPurchaseDate, setNoPurchaseDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
    const [noPurchaseCenter, setNoPurchaseCenter] = useState(() => defaultCenterName);
    const [noPurchaseReason, setNoPurchaseReason] = useState('');
    const [noPurchaseTemplate, setNoPurchaseTemplate] = useState<NoPurchaseTemplateKey>('office');
    const [noPurchaseDayWord, setNoPurchaseDayWord] = useState<'उद्या' | 'आज'>('उद्या');
    const [noPurchaseText, setNoPurchaseText] = useState('');

    // Single Card Image Preview Modal State
    const [previewCardRecord, setPreviewCardRecord] = useState<PaddyPurchaseRecord | null>(null);
    const [previewCardMode, setPreviewCardMode] = useState<'cumulative' | 'daily'>('cumulative');

    // Season Creation State
    const [newSeasonType, setNewSeasonType] = useState<'kharif' | 'rabi'>('kharif');
    const [newSeasonYear, setNewSeasonYear] = useState(new Date().getFullYear().toString());
    const [newSeasonStartDate, setNewSeasonStartDate] = useState('');
    const [newSeasonEndDate, setNewSeasonEndDate] = useState('');
    const [newSeasonMspCommon, setNewSeasonMspCommon] = useState<string>('2300');
    const [newSeasonMspGradeA, setNewSeasonMspGradeA] = useState<string>('2320');
    const [newSeasonActivate, setNewSeasonActivate] = useState<boolean>(true);
    const [seasonModalSuggestedHint, setSeasonModalSuggestedHint] = useState<string>('');

    useEffect(() => {
        const year = parseInt(newSeasonYear);
        if (isNaN(year)) return;
        if (newSeasonType === 'kharif') {
            setNewSeasonStartDate(`${year}-11-01`);
            setNewSeasonEndDate(`${year + 1}-03-31`);
        } else {
            setNewSeasonStartDate(`${year}-05-01`);
            setNewSeasonEndDate(`${year}-07-31`);
        }
    }, [newSeasonType, newSeasonYear]);

    const activeSeason = getActiveSeason();
    const currentSeasonCode = activeSeason?.code || '';
    const suggestedSeason = !activeSeason ? getSuggestedSeason() : null;

    const activeSeasonConfig = useMemo(
        () => paddyCommissionConfigs.find(c => c.season === currentSeasonCode),
        [paddyCommissionConfigs, currentSeasonCode]
    );
    const currentMspCommon =
        activeSeasonConfig?.mspCommonPerQtl || settings.paddySettings?.mspCommonPerQtl || 2300;
    const currentMspGradeA =
        activeSeasonConfig?.mspGradeAPerQtl || settings.paddySettings?.mspGradeAPerQtl || (currentMspCommon + 20);
    const currentLimitPerHa =
        activeSeasonConfig?.paddyLimitQtlPerHa && activeSeasonConfig.paddyLimitQtlPerHa > 0
            ? activeSeasonConfig.paddyLimitQtlPerHa
            : 40;
    const currentBagsPerHa = Number((currentLimitPerHa / (bagWeightQtl > 0 ? bagWeightQtl : 0.40)).toFixed(2));

    useEffect(() => {
        setCalcPrice(String(currentMspCommon));
    }, [currentMspCommon]);

    useEffect(() => {
        setCalcRate(String(currentLimitPerHa));
    }, [currentLimitPerHa, currentSeasonCode]);

    // Form State (using number | '' so zero is hidden / easily clearable)
    const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
    const [centerName, setCenterName] = useState(defaultCenterName);
    const [remarks, setRemarks] = useState('');

    const [tribalMembers, setTribalMembers] = useState<number | ''>('');
    const [nonTribalMembers, setNonTribalMembers] = useState<number | ''>('');

    const [newBags, setNewBags] = useState<number | ''>('');
    const [newWeight, setNewWeight] = useState<number | ''>('');
    const [oldBags, setOldBags] = useState<number | ''>('');
    const [oldWeight, setOldWeight] = useState<number | ''>('');
    const [usedOnceBags, setUsedOnceBags] = useState<number | ''>('');
    const [usedOnceWeight, setUsedOnceWeight] = useState<number | ''>('');

    // Cloud-Synced Bag Row Lock States
    const isNewLocked = Boolean(settings.paddySettings?.bagRowLocks?.newBags);
    const isOldLocked = Boolean(settings.paddySettings?.bagRowLocks?.oldBags);
    const isUsedOnceLocked = settings.paddySettings?.bagRowLocks?.usedOnceBags ?? true;

    // Stock Shift modal state (location transfers without altering historical purchases)
    const stockShifts = settings.paddySettings?.stockShifts || [];
    const [showShiftModal, setShowShiftModal] = useState(false);
    const [shiftDate, setShiftDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
    const [shiftFrom, setShiftFrom] = useState<PaddyStorageLocation>('open');
    const [shiftTo, setShiftTo] = useState<PaddyStorageLocation>('shed');
    const [shiftBags, setShiftBags] = useState<number | ''>('');
    const [shiftRemarks, setShiftRemarks] = useState('');
    const shiftDateRef = useRef<HTMLInputElement>(null);

    // Close the topmost open Paddy modal when the user presses Escape
    useEffect(() => {
        if (
            !showDeleteModal &&
            !showShiftModal &&
            !showNoPurchaseModal &&
            !showMspModal &&
            !showCalculator &&
            !showSettings
        ) {
            return;
        }
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (showDeleteModal) {
                setShowDeleteModal(false);
                setShiftToDelete(null);
                setRecordToDelete(null);
            } else if (showShiftModal) {
                setShowShiftModal(false);
            } else if (showNoPurchaseModal) {
                setShowNoPurchaseModal(false);
            } else if (showMspModal) {
                setShowMspModal(false);
            } else if (showCalculator) {
                setShowCalculator(false);
            } else if (showSettings) {
                setShowSettings(false);
            }
            if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [showDeleteModal, showShiftModal, showNoPurchaseModal, showMspModal, showCalculator, showSettings]);

    const toggleBagRowLock = (rowKey: 'newBags' | 'oldBags' | 'usedOnceBags') => {
        const currentLocks = {
            newBags: isNewLocked,
            oldBags: isOldLocked,
            usedOnceBags: isUsedOnceLocked,
        };
        const nextLocks = {
            ...currentLocks,
            [rowKey]: !currentLocks[rowKey],
        };
        updateSettings({
            paddySettings: {
                ...settings.paddySettings,
                godownCapacity,
                shedCapacity,
                bagRowLocks: nextLocks,
            }
        });
    };

    const [godownBags, setGodownBags] = useState(0);
    const [godownWeight, setGodownWeight] = useState(0);
    const [shedBags, setShedBags] = useState(0);
    const [shedWeight, setShedWeight] = useState(0);
    const [openBags, setOpenBags] = useState(0);
    const [openWeight, setOpenWeight] = useState(0);

    const formTotalMembers = (Number(tribalMembers) || 0) + (Number(nonTribalMembers) || 0);
    const formTotalBags = (Number(newBags) || 0) + (Number(oldBags) || 0) + (Number(usedOnceBags) || 0);
    const formTotalWeight = (Number(newWeight) || 0) + (Number(oldWeight) || 0) + (Number(usedOnceWeight) || 0);

    const dateTokensSummary = useMemo(() => {
        if (!currentSeasonCode || !date) {
            return { tokenCount: 0, uniqueFarmerCount: 0, tribalCount: 0, nonTribalCount: 0, unclassifiedCount: 0, totalBags: 0, totalWeightQtl: 0 };
        }
        const memberCategoryById = new Map<string, string>();
        members.forEach(m => memberCategoryById.set(m.id, m.category));

        const matching = paddyTokens.filter(
            t => t.season === currentSeasonCode && t.purchaseDate === date
        );
        const farmerGroups = new Map<string, { isTribal?: boolean }>();
        let totalBags = 0;
        let totalWeightQtl = 0;

        matching.forEach(t => {
            totalBags += Number(t.bags) || 0;
            totalWeightQtl += Number(t.weightQtl) || 0;
            const key = (t.paddyFarmerId || t.farmerName || t.id).trim().toLowerCase();
            let resolvedTribal = t.isTribal;
            if (resolvedTribal === undefined && t.memberId) {
                const cat = memberCategoryById.get(t.memberId);
                if (cat) resolvedTribal = cat === 'ST';
            }
            const existing = farmerGroups.get(key);
            if (!existing || (existing.isTribal === undefined && resolvedTribal !== undefined)) {
                farmerGroups.set(key, { isTribal: resolvedTribal });
            }
        });

        let tribalCount = 0;
        let nonTribalCount = 0;
        let unclassifiedCount = 0;
        farmerGroups.forEach(g => {
            if (g.isTribal === true) tribalCount++;
            else if (g.isTribal === false) nonTribalCount++;
            else unclassifiedCount++;
        });

        return {
            tokenCount: matching.length,
            uniqueFarmerCount: farmerGroups.size,
            tribalCount,
            nonTribalCount,
            unclassifiedCount,
            totalBags,
            totalWeightQtl
        };
    }, [paddyTokens, members, currentSeasonCode, date]);

    // Unique center names for autocomplete & quick chips
    const uniqueCenters = useMemo(() => {
        const set = new Set<string>([defaultCenterName]);
        paddyPurchases.forEach(p => {
            if (p.centerName?.trim()) set.add(p.centerName.trim());
        });
        return Array.from(set);
    }, [paddyPurchases, defaultCenterName]);

    const formatDateDisplay = (dateStr: string) => {
        try { return format(new Date(dateStr), 'dd-MM-yyyy'); } catch { return dateStr; }
    };

    const generateShareText = (
        r: PaddyPurchaseRecord,
        allRecords: PaddyPurchaseRecord[] = [],
        mode: 'cumulative' | 'daily' = 'cumulative',
        sectionOrderOverride?: PaddyShareSectionKey[]
    ) => {
        let formattedDate = r.date;
        try { formattedDate = formatWhatsAppDate(r.date); } catch { /* fallback */ }
        const pad = (num: number) => num < 10 && num >= 0 ? `0${num}` : num;

        const stats = computePaddyStats(r, allRecords, mode);
        const headerLine = mode === 'daily' ? `${shareHeader} (दैनिक)` : shareHeader;
        const remarksLine = r.remarks?.trim() ? `\n\n> *टीप:-* ${r.remarks.trim()}` : '';
        const sectionBlock = buildPaddyShareSectionsText(
            sectionOrderOverride || shareSectionOrder,
            stats,
            pad
        );

        return `${headerLine}
\`खरेदी केंद्राचे नाव:-${r.centerName}\`
दिनांक:- ${formattedDate}
> *आदि सभासद*  :- *${pad(stats.tribalMembers)}*
> *गैर आदि सभा*  :- *${pad(stats.nonTribalMembers)}*
> *एकूण सभासद* :- *${pad(stats.totalMembers)}*

* नविन पोते  :- ${pad(stats.totalNew)}
* वजन        :- ${stats.totalNewW.toFixed(2)}
* जुने पोते    :- ${pad(stats.derivedOldBags)}
* वजन        :- ${stats.derivedOldWeight.toFixed(2)}
* एकदा वापरलेला :- ${pad(stats.totalUsed)}
* वजन               :- ${stats.totalUsedW.toFixed(2)}

${sectionBlock}${remarksLine}`;
    };

    const getEffectiveText = (r: PaddyPurchaseRecord) => {
        if (editedTextMap[r.id] !== undefined) return editedTextMap[r.id];
        if (r.customShareText !== undefined && r.customShareText !== '') return r.customShareText;
        const mode = textModeMap[r.id] || defaultShareMode;
        return generateShareText(r, paddyPurchases, mode);
    };

    const toggleTextFormat = (record: PaddyPurchaseRecord) => {
        if (expandedTextId === record.id) {
            setExpandedTextId(null);
            return;
        }
        setExpandedTextId(record.id);
        const mode = textModeMap[record.id] || defaultShareMode;
        if (!textModeMap[record.id]) {
            setTextModeMap(prev => ({ ...prev, [record.id]: mode }));
        }
        if (editedTextMap[record.id] === undefined) {
            const initial = record.customShareText?.trim()
                ? record.customShareText
                : generateShareText(record, paddyPurchases, mode);
            setEditedTextMap(prev => ({ ...prev, [record.id]: initial }));
        }
    };

    const handleTextModeSwitch = (record: PaddyPurchaseRecord, newMode: 'cumulative' | 'daily') => {
        setTextModeMap(prev => ({ ...prev, [record.id]: newMode }));
        const fresh = generateShareText(record, paddyPurchases, newMode);
        setEditedTextMap(prev => ({ ...prev, [record.id]: fresh }));
    };

    const handleSaveEditedText = (record: PaddyPurchaseRecord) => {
        const textToSave = editedTextMap[record.id] ?? getEffectiveText(record);
        updatePaddyPurchase({ ...record, customShareText: textToSave });
        setSavedTextFeedbackId(record.id);
        setTimeout(() => setSavedTextFeedbackId(null), 2000);
        showToast('कस्टम शेअर मॅसेज सेव्ह झाला!', 'success', 'जतन झाले');
    };

    const handleResetEditedText = (record: PaddyPurchaseRecord) => {
        const mode = textModeMap[record.id] || defaultShareMode;
        const fresh = generateShareText(record, paddyPurchases, mode);
        setEditedTextMap(prev => ({ ...prev, [record.id]: fresh }));
        if (record.customShareText) {
            updatePaddyPurchase({ ...record, customShareText: '' });
        }
        showToast('मॅसेज मूळ स्वरूपात रिसेट केला!', 'info', 'रिसेट');
    };

    const persistShareSectionOrder = (nextOrder: PaddyShareSectionKey[], record?: PaddyPurchaseRecord) => {
        const normalized = normalizePaddyShareSectionOrder(nextOrder);
        updateSettings({
            paddySettings: {
                ...settings.paddySettings,
                godownCapacity,
                shedCapacity,
                shareSectionOrder: normalized,
            }
        });
        setTempShareSectionOrder(normalized);
        if (record) {
            const mode = textModeMap[record.id] || defaultShareMode;
            const fresh = generateShareText(record, paddyPurchases, mode, normalized);
            setEditedTextMap(prev => ({ ...prev, [record.id]: fresh }));
        }
    };

    const handleMoveShareSectionInModal = (
        record: PaddyPurchaseRecord,
        key: PaddyShareSectionKey,
        direction: 'up' | 'down'
    ) => {
        const nextOrder = movePaddyShareSection(shareSectionOrder, key, direction);
        if (nextOrder.join('|') === shareSectionOrder.join('|')) return;
        persistShareSectionOrder(nextOrder, record);
    };

    const openNoPurchaseModal = () => {
        const initialDate = date || format(new Date(), 'yyyy-MM-dd');
        const initialCenter = (centerName || defaultCenterName).trim() || 'ईळदा';
        setNoPurchaseDate(initialDate);
        setNoPurchaseCenter(initialCenter);
        setNoPurchaseReason('');
        setNoPurchaseTemplate('office');
        setNoPurchaseDayWord('उद्या');
        setNoPurchaseText(
            generateNoPurchaseShareText({
                shareHeader,
                centerName: initialCenter,
                dateStr: initialDate,
                reason: '',
                template: 'office',
                dayWord: 'उद्या',
            })
        );
        setShowNoPurchaseModal(true);
    };

    const syncNoPurchaseText = (
        nextDate: string,
        nextCenter: string,
        nextReason: string,
        nextTemplate: NoPurchaseTemplateKey = noPurchaseTemplate,
        nextDayWord: 'उद्या' | 'आज' = noPurchaseDayWord
    ) => {
        setNoPurchaseDate(nextDate);
        setNoPurchaseCenter(nextCenter);
        setNoPurchaseReason(nextReason);
        setNoPurchaseTemplate(nextTemplate);
        setNoPurchaseDayWord(nextDayWord);
        setNoPurchaseText(
            generateNoPurchaseShareText({
                shareHeader,
                centerName: nextCenter,
                dateStr: nextDate,
                reason: nextReason,
                template: nextTemplate,
                dayWord: nextDayWord,
            })
        );
    };

    const handleCopyNoPurchase = () => {
        navigator.clipboard.writeText(noPurchaseText);
        showToast('खरेदी बंद मेसेज कॉपी झाला!', 'success', 'कॉपी पूर्ण');
    };

    const handleWhatsAppNoPurchase = () => {
        const url = `https://wa.me/?text=${encodeURIComponent(noPurchaseText)}`;
        window.open(url, '_blank', 'noopener,noreferrer');
    };

    const handleShareNoPurchase = async () => {
        try {
            await Share.share({
                title: `खरेदी नाही - ${noPurchaseCenter || defaultCenterName}`,
                text: noPurchaseText,
                dialogTitle: 'Share No Purchase Notice'
            });
        } catch (error) {
            console.error('Error sharing no-purchase notice:', error);
            navigator.clipboard.writeText(noPurchaseText);
            showToast('खरेदी बंद मेसेज कॉपी झाला!', 'success', 'कॉपी पूर्ण');
        }
    };

    const handleCopy = (r: PaddyPurchaseRecord) => {
        const text = getEffectiveText(r);
        navigator.clipboard.writeText(text);
        showToast('माहिती क्लिपबोर्डवर कॉपी झाली!', 'success', 'कॉपी पूर्ण');
    };

    const handleShare = async (r: PaddyPurchaseRecord) => {
        const shareText = getEffectiveText(r);
        try {
            await Share.share({
                title: `Paddy Purchase - ${r.centerName}`,
                text: shareText,
                dialogTitle: 'Share Paddy Purchase Record'
            });
        } catch (error) {
            console.error('Error sharing:', error);
            navigator.clipboard.writeText(shareText);
            showToast('माहिती क्लिपबोर्डवर कॉपी झाली!', 'success', 'कॉपी पूर्ण');
        }
    };

    // Generic Image Capture Helper
    const captureElementAsImage = async (
        element: HTMLElement | null,
        filenamePrefix: string,
        imageFormat: 'jpeg' | 'png' = 'jpeg'
    ) => {
        if (!element) return;
        try {
            const canvas = await html2canvas(element, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff',
                logging: false
            });

            const mimeType = imageFormat === 'png' ? 'image/png' : 'image/jpeg';
            const quality = imageFormat === 'png' ? undefined : 0.92;

            canvas.toBlob(async (blob) => {
                if (blob) {
                    const filename = `${filenamePrefix}_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.${imageFormat}`;
                    await downloadBlob(blob, filename);
                }
            }, mimeType, quality);
        } catch (error) {
            console.error('Image Download Error:', error);
            alert('इमेज डाउनलोड करताना त्रुटी आली. कृपया पुन्हा प्रयत्न करा.');
        }
    };

    // --- CALCULATOR LOGIC ---
    const calculatedStats = useMemo(() => {
        const area = parseFloat(calcArea) || 0;
        const rate = parseFloat(calcRate) || 0;
        const price = parseFloat(calcPrice) || 0;

        const weight = area * rate;
        const bags = weight > 0 && bagWeightQtl > 0 ? Math.ceil(weight / bagWeightQtl) : 0;
        const amount = weight * price;

        return {
            weight,
            bags,
            amount,
            hasInput: calcArea !== '' && calcRate !== '' && calcPrice !== ''
        };
    }, [calcArea, calcRate, calcPrice, bagWeightQtl]);

    const openEditSettings = () => {
        setTempGodownCap(godownCapacity);
        setTempShedCap(shedCapacity);
        setTempBagWeight(bagWeightQtl);
        setTempDefaultCenter(defaultCenterName);
        setTempShareHeader(shareHeader);
        setTempDefaultShareMode(defaultShareMode);
        setTempShareSectionOrder([...shareSectionOrder]);
        setTempMspCommon(currentMspCommon);
        setTempMspGradeA(currentMspGradeA);
        setTempLimitPerHa(currentLimitPerHa);
        setIsEditingCapacities(true);
    };

    const saveSeasonMspConfig = (seasonCode: string, commonRate: number, gradeARate: number, limitPerHa?: number) => {
        if (!seasonCode) return;
        const existingCfg =
            paddyCommissionConfigs.find(c => c.season === seasonCode) || paddyCommissionConfigs[0];
        const nextLimit =
            limitPerHa !== undefined && Number.isFinite(limitPerHa) && limitPerHa > 0
                ? Number(limitPerHa.toFixed(2))
                : existingCfg?.paddyLimitQtlPerHa;
        upsertPaddyCommissionConfig({
            ...(existingCfg || {}),
            season: seasonCode,
            mspCommonPerQtl: commonRate,
            mspGradeAPerQtl: gradeARate,
            commissionPerQtl: existingCfg?.commissionPerQtl ?? 31,
            hamaliMode: existingCfg?.hamaliMode ?? 'per_bag',
            hamaliRate: existingCfg?.hamaliRate ?? 8,
            transportPerQtl: existingCfg?.transportPerQtl ?? 0,
            godownRentPerQtl: existingCfg?.godownRentPerQtl ?? 0,
            otherPerQtl: existingCfg?.otherPerQtl ?? 0,
            ...(nextLimit !== undefined ? { paddyLimitQtlPerHa: nextLimit } : {}),
            updatedAt: Date.now()
        });
    };

    const handleSaveCapacities = () => {
        const nextMspCommon = Number(tempMspCommon) > 0 ? Math.round(Number(tempMspCommon)) : currentMspCommon;
        const nextMspGradeA = Number(tempMspGradeA) > 0 ? Math.round(Number(tempMspGradeA)) : (nextMspCommon + 20);
        const nextLimitPerHa = Number(tempLimitPerHa) > 0 ? Number(Number(tempLimitPerHa).toFixed(2)) : currentLimitPerHa;
        updateSettings({
            paddySettings: {
                ...settings.paddySettings,
                godownCapacity: Number(tempGodownCap) || 0,
                shedCapacity: Number(tempShedCap) || 0,
                bagWeightQtl: Number(tempBagWeight) > 0 ? Number(tempBagWeight) : 0.40,
                defaultCenterName: tempDefaultCenter.trim() || 'ईळदा',
                shareHeader: tempShareHeader.trim() || '_*Online खरेदी*_',
                defaultShareMode: tempDefaultShareMode,
                shareSectionOrder: normalizePaddyShareSectionOrder(tempShareSectionOrder),
                mspCommonPerQtl: nextMspCommon,
                mspGradeAPerQtl: nextMspGradeA
            }
        });
        if (currentSeasonCode) {
            saveSeasonMspConfig(currentSeasonCode, nextMspCommon, nextMspGradeA, nextLimitPerHa);
        }
        setCalcPrice(String(nextMspCommon));
        setCalcRate(String(nextLimitPerHa));
        if (!editingId && tempDefaultCenter.trim()) {
            setCenterName(tempDefaultCenter.trim());
        }
        setIsEditingCapacities(false);
        showToast('क्षमता, आणेवारी मर्यादा व दर सेटिंग्ज सेव्ह झाल्या!', 'success', 'सेटिंग्ज सेव्ह');
    };

    const openMspQuickModal = () => {
        setTempMspCommon(currentMspCommon);
        setTempMspGradeA(currentMspGradeA);
        setTempLimitPerHa(currentLimitPerHa);
        setShowMspModal(true);
    };

    const handleSaveQuickMsp = (e: React.FormEvent) => {
        e.preventDefault();
        const nextCommon = Number(tempMspCommon) > 0 ? Math.round(Number(tempMspCommon)) : 2300;
        const nextGradeA = Number(tempMspGradeA) > 0 ? Math.round(Number(tempMspGradeA)) : (nextCommon + 20);
        const nextLimit = Number(tempLimitPerHa) > 0 ? Number(Number(tempLimitPerHa).toFixed(2)) : currentLimitPerHa;
        const targetCode = currentSeasonCode || suggestedSeason?.code || '';
        if (targetCode) {
            saveSeasonMspConfig(targetCode, nextCommon, nextGradeA, nextLimit);
        }
        setCalcRate(String(nextLimit));
        updateSettings({
            paddySettings: {
                ...settings.paddySettings,
                godownCapacity: settings.paddySettings?.godownCapacity || 10000,
                shedCapacity: settings.paddySettings?.shedCapacity || 5000,
                mspCommonPerQtl: nextCommon,
                mspGradeAPerQtl: nextGradeA
            }
        });
        setCalcPrice(String(nextCommon));
        setShowMspModal(false);
        showToast(`MSP दर सेव्ह झाले (सामान्य ₹${nextCommon} / ग्रेड-A ₹${nextGradeA})`, 'success', 'MSP अपडेट');
    };

    // Calculate stocks excluding current editing record (includes Inventory Adjustments)
    const currentStocks = useMemo(() => {
        const seasonPurchases = currentSeasonCode
            ? paddyPurchases.filter(p => p.season === currentSeasonCode)
            : paddyPurchases;

        const purchasesSum = seasonPurchases
            .filter(p => p.id !== editingId)
            .reduce((acc, p) => ({
                newBags: acc.newBags + (p.newBags || 0),
                newWeight: acc.newWeight + (p.newWeight || 0),
                oldBags: acc.oldBags + (p.oldBags || 0),
                oldWeight: acc.oldWeight + (p.oldWeight || 0),
                usedOnceBags: acc.usedOnceBags + (p.usedOnceBags || 0),
                usedOnceWeight: acc.usedOnceWeight + (p.usedOnceWeight || 0),
                tribalMembers: acc.tribalMembers + (p.tribalMembers || 0),
                nonTribalMembers: acc.nonTribalMembers + (p.nonTribalMembers || 0),
                grossBags: acc.grossBags + (p.godownBags || 0) + (p.shedBags || 0) + (p.openBags || 0),
                grossWeight: acc.grossWeight + (p.godownWeight || 0) + (p.shedWeight || 0) + (p.openWeight || 0),
            }), {
                newBags: 0, newWeight: 0, oldBags: 0, oldWeight: 0,
                usedOnceBags: 0, usedOnceWeight: 0,
                tribalMembers: 0, nonTribalMembers: 0, grossBags: 0, grossWeight: 0
            });

        const summary = computePaddyStockSummary({
            paddyPurchases,
            dispatches,
            inventoryAdjustments,
            paddySeasons,
            seasonCode: currentSeasonCode || 'all',
            excludePurchaseId: editingId,
        });

        const shifted = applyPaddyStockShifts(
            {
                godown: Math.max(0, summary.godown.bags),
                shed: Math.max(0, summary.shed.bags),
                open: Math.max(0, summary.open.bags),
            },
            stockShifts,
            currentSeasonCode || 'all',
            bagWeightQtl
        );

        return {
            godown: shifted.godown,
            godownWeight: Math.max(0, Number((summary.godown.weight + shifted.godownWeightDelta).toFixed(2))),
            shed: shifted.shed,
            shedWeight: Math.max(0, Number((summary.shed.weight + shifted.shedWeightDelta).toFixed(2))),
            open: shifted.open,
            openWeight: Math.max(0, Number((summary.open.weight + shifted.openWeightDelta).toFixed(2))),
            shiftCount: shifted.relevantShifts.length,
            totalShiftBags: shifted.totalShiftBags,
            seasonShifts: shifted.relevantShifts,
            newBags: purchasesSum.newBags,
            newWeight: purchasesSum.newWeight,
            oldBags: purchasesSum.oldBags,
            oldWeight: purchasesSum.oldWeight,
            usedOnceBags: purchasesSum.usedOnceBags,
            usedOnceWeight: purchasesSum.usedOnceWeight,
            tribalMembers: purchasesSum.tribalMembers,
            nonTribalMembers: purchasesSum.nonTribalMembers,
            grossBags: purchasesSum.grossBags,
            grossWeight: purchasesSum.grossWeight,
        };
    }, [paddyPurchases, dispatches, inventoryAdjustments, paddySeasons, currentSeasonCode, editingId, stockShifts, bagWeightQtl]);

    const handleSaveStockShift = () => {
        const bagsNum = Math.round(Number(shiftBags) || 0);
        const validation = validatePaddyStockShift(
            { fromLocation: shiftFrom, toLocation: shiftTo, bags: bagsNum },
            { godown: currentStocks.godown, shed: currentStocks.shed, open: currentStocks.open }
        );
        if (!validation.ok) {
            showToast(validation.errorMr || 'अवैध स्थलांतर नोंद.', 'warning');
            return;
        }
        const newShift: PaddyStockShift = {
            id: `shift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            date: shiftDate || format(new Date(), 'yyyy-MM-dd'),
            season: currentSeasonCode || 'all',
            fromLocation: shiftFrom,
            toLocation: shiftTo,
            bags: bagsNum,
            weightQtl: Number((bagsNum * bagWeightQtl).toFixed(2)),
            remarks: shiftRemarks.trim() || undefined,
            createdAt: Date.now()
        };
        updateSettings({
            paddySettings: {
                ...settings.paddySettings,
                godownCapacity,
                shedCapacity,
                stockShifts: [newShift, ...stockShifts]
            }
        });
        setShiftBags('');
        setShiftRemarks('');
        showToast(
            `${bagsNum} पोती ${PADDY_LOCATION_LABELS_MR[shiftFrom]} → ${PADDY_LOCATION_LABELS_MR[shiftTo]} स्थलांतरित झाली!`,
            'success',
            'साठा स्थलांतर जतन'
        );
    };

    const handleDeleteStockShift = (shift: PaddyStockShift) => {
        setRecordToDelete(null);
        setShiftToDelete(shift);
        setDeletePin('');
        setDeleteError('');
        setShowDeleteModal(true);
    };

    const remainingGodown = Math.max(0, godownCapacity - currentStocks.godown);
    const remainingShed = Math.max(0, shedCapacity - currentStocks.shed);

    // Auto-allocate storage logic: Godown -> Shed -> Open
    useEffect(() => {
        const totalInputBags = formTotalBags;
        const toGodown = Math.min(totalInputBags, remainingGodown);
        const leftAfterGodown = totalInputBags - toGodown;
        const toShed = Math.min(leftAfterGodown, remainingShed);
        const toOpen = leftAfterGodown - toShed;

        setGodownBags(toGodown);
        setGodownWeight(toGodown * bagWeightQtl);
        setShedBags(toShed);
        setShedWeight(toShed * bagWeightQtl);
        setOpenBags(toOpen);
        setOpenWeight(toOpen * bagWeightQtl);
    }, [newBags, oldBags, usedOnceBags, remainingGodown, remainingShed, formTotalBags, bagWeightQtl]);

    const resetForm = () => {
        setEditingId(null);
        setDate(format(new Date(), 'yyyy-MM-dd'));
        setCenterName(defaultCenterName);
        setRemarks('');
        setTribalMembers('');
        setNonTribalMembers('');
        setNewBags('');
        setNewWeight('');
        setOldBags('');
        setOldWeight('');
        setUsedOnceBags('');
        setUsedOnceWeight('');
    };

    const handleEdit = (record: PaddyPurchaseRecord) => {
        setEditingId(record.id);
        setDate(record.date);
        setCenterName(record.centerName);
        setRemarks(record.remarks || '');
        setTribalMembers(record.tribalMembers || '');
        setNonTribalMembers(record.nonTribalMembers || '');
        setNewBags(record.newBags || '');
        setNewWeight(record.newWeight || '');
        setOldBags(record.oldBags || '');
        setOldWeight(record.oldWeight || '');
        setUsedOnceBags(record.usedOnceBags || '');
        setUsedOnceWeight(record.usedOnceWeight || '');

        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const initiateDelete = (id: string) => {
        setRecordToDelete(id);
        setDeletePin('');
        setDeleteError('');
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (deletePin === settings.securityPin) {
            if (shiftToDelete) {
                updateSettings({
                    paddySettings: {
                        ...settings.paddySettings,
                        godownCapacity,
                        shedCapacity,
                        stockShifts: stockShifts.filter(s => s.id !== shiftToDelete.id)
                    }
                });
                setShowDeleteModal(false);
                setShiftToDelete(null);
                showToast('स्थलांतर नोंद काढून टाकली!', 'success', 'डिलीट पूर्ण');
                return;
            }
            if (recordToDelete) {
                deletePaddyPurchase(recordToDelete);
                setShowDeleteModal(false);
                setRecordToDelete(null);
                showToast('खरेदी नोंद काढून टाकली!', 'success', 'डिलीट पूर्ण');
                return;
            }
        }
        setDeleteError("चुकीचा पिन! (Incorrect PIN)");
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (!currentSeasonCode && !suggestedSeason) {
            alert("कृपया प्रथम हंगाम तयार करा! (Please create a season first!)");
            setShowSeasonModal(true);
            return;
        }

        const existingRecord = editingId ? paddyPurchases.find(p => p.id === editingId) : undefined;
        const nBags = Number(newBags) || 0;
        const nWeight = Number(newWeight) || 0;
        const oBags = Number(oldBags) || 0;
        const oWeight = Number(oldWeight) || 0;
        const uBags = Number(usedOnceBags) || 0;
        const uWeight = Number(usedOnceWeight) || 0;

        const record: PaddyPurchaseRecord = {
            id: editingId || Date.now().toString(),
            date,
            centerName: centerName.trim() || defaultCenterName,
            tribalMembers: Number(tribalMembers) || 0,
            nonTribalMembers: Number(nonTribalMembers) || 0,
            season: currentSeasonCode || suggestedSeason?.code || '',
            newBags: nBags,
            newWeight: nWeight,
            oldBags: oBags,
            oldWeight: oWeight,
            usedOnceBags: uBags,
            usedOnceWeight: uWeight,
            godownBags, godownWeight, shedBags, shedWeight, openBags, openWeight,
            remarks: remarks.trim() || undefined,
            customShareText: existingRecord?.customShareText,
            bagWeightQtl,

            // Storage Cumulative
            cumulativeGodownBags: (currentStocks.godown || 0) + godownBags,
            cumulativeGodownWeight: (currentStocks.godownWeight || 0) + godownWeight,
            cumulativeShedBags: (currentStocks.shed || 0) + shedBags,
            cumulativeShedWeight: (currentStocks.shedWeight || 0) + shedWeight,
            cumulativeOpenBags: openBags,
            cumulativeOpenWeight: openWeight,

            // Bag Type Cumulative
            cumulativeNewBags: (currentStocks.newBags || 0) + nBags,
            cumulativeNewWeight: (currentStocks.newWeight || 0) + nWeight,
            cumulativeOldBags: (currentStocks.oldBags || 0) + oBags,
            cumulativeOldWeight: (currentStocks.oldWeight || 0) + oWeight,
            cumulativeUsedOnceBags: (currentStocks.usedOnceBags || 0) + uBags,
            cumulativeUsedOnceWeight: (currentStocks.usedOnceWeight || 0) + uWeight,

            timestamp: existingRecord?.timestamp || Date.now()
        };

        if (editingId) {
            updatePaddyPurchase(record);
            setEditedTextMap(prev => {
                const copy = { ...prev };
                delete copy[record.id];
                return copy;
            });
        } else {
            addPaddyPurchase(record);
        }
        resetForm();
        alert("नोंद यशस्वीरित्या सेव्ह झाली! (Record Saved Successfully)");
    };

    const openNewSeasonModal = () => {
        setSeasonModalSuggestedHint('');
        setNewSeasonType('kharif');
        setNewSeasonYear(new Date().getFullYear().toString());
        setNewSeasonMspCommon(String(currentMspCommon));
        setNewSeasonMspGradeA(String(currentMspGradeA));
        setNewSeasonActivate(true);
        setShowSeasonModal(true);
    };

    const handleQuickCreateSeason = () => {
        if (!suggestedSeason) return;
        setSeasonModalSuggestedHint(`सुचवलेला हंगाम ${suggestedSeason.code} (${suggestedSeason.name}) सुरू करण्यासाठी खाली यंदाचा MSP धान दर तपासा:`);
        setNewSeasonType(suggestedSeason.type);
        setNewSeasonYear(suggestedSeason.startDate.slice(0, 4));
        setNewSeasonStartDate(suggestedSeason.startDate);
        setNewSeasonEndDate(suggestedSeason.endDate);
        setNewSeasonMspCommon(String(currentMspCommon));
        setNewSeasonMspGradeA(String(currentMspGradeA));
        setNewSeasonActivate(true);
        setShowSeasonModal(true);
    };

    const handleCreateSeason = () => {
        const year = parseInt(newSeasonYear);
        if (isNaN(year)) {
            alert("कृपया योग्य वर्ष टाका! (Please enter a valid year!)");
            return;
        }

        const code = newSeasonType === 'kharif' ? `${year.toString().slice(-2)}K` : `${year.toString().slice(-2)}R`;
        const name = newSeasonType === 'kharif'
            ? `खरीप ${year}-${(year + 1).toString().slice(-2)}`
            : `रब्बी ${year}`;

        if (paddySeasons.some(s => s.code === code)) {
            alert(`हंगाम "${code}" आधीच अस्तित्वात आहे! (Season "${code}" already exists!)`);
            return;
        }

        const shouldActivate = paddySeasons.length === 0 || newSeasonActivate;
        const mspCommon = Math.max(0, Math.round(Number(newSeasonMspCommon) || 0)) || 2300;
        const mspGradeA = Math.max(0, Math.round(Number(newSeasonMspGradeA) || 0)) || (mspCommon + 20);

        const newSeason: PaddySeason = {
            id: Date.now().toString(),
            code, name,
            type: newSeasonType,
            startDate: newSeasonStartDate,
            endDate: newSeasonEndDate,
            isActive: shouldActivate,
            createdAt: Date.now()
        };

        addPaddySeason(newSeason);
        saveSeasonMspConfig(code, mspCommon, mspGradeA);
        if (shouldActivate) {
            updateSettings({
                paddySettings: {
                    ...settings.paddySettings,
                    godownCapacity: settings.paddySettings?.godownCapacity || 10000,
                    shedCapacity: settings.paddySettings?.shedCapacity || 5000,
                    currentSeason: code,
                    mspCommonPerQtl: mspCommon,
                    mspGradeAPerQtl: mspGradeA
                }
            });
            setCalcPrice(String(mspCommon));
        }
        setShowSeasonModal(false);
        alert(`हंगाम "${code}" (MSP: सामान्य ₹${mspCommon} / ग्रेड-A ₹${mspGradeA}) यशस्वीरित्या तयार झाला!`);
    };

    // Filtered & Sorted Purchases
    const filteredPurchases = useMemo(() => {
        let list = seasonFilter === 'all' ? paddyPurchases : getPurchasesBySeason(seasonFilter);

        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase().trim();
            list = list.filter(p =>
                (p.centerName || '').toLowerCase().includes(q) ||
                (p.remarks || '').toLowerCase().includes(q) ||
                (p.date || '').includes(q) ||
                (p.season || '').toLowerCase().includes(q)
            );
        }

        if (filterStartDate) {
            list = list.filter(p => p.date >= filterStartDate);
        }
        if (filterEndDate) {
            list = list.filter(p => p.date <= filterEndDate);
        }

        return [...list].sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            return (b.timestamp || 0) - (a.timestamp || 0);
        });
    }, [seasonFilter, paddyPurchases, getPurchasesBySeason, searchQuery, filterStartDate, filterEndDate]);

    const visibleRecords = showAllRecords ? filteredPurchases : filteredPurchases.slice(0, 100);
    const activeTextRecord = useMemo(
        () => (expandedTextId ? paddyPurchases.find(p => p.id === expandedTextId) || null : null),
        [paddyPurchases, expandedTextId]
    );

    const getLocalIsoOffset = (daysOffset = 0) => {
        const d = new Date();
        d.setDate(d.getDate() + daysOffset);
        return format(d, 'yyyy-MM-dd');
    };
    const quickTodayIso = getLocalIsoOffset(0);
    const quickYesterdayIso = getLocalIsoOffset(-1);
    const quickLast7Iso = getLocalIsoOffset(-6);
    const quickMonthStartIso = format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), 'yyyy-MM-dd');
    const applyQuickDatePreset = (startIso: string, endIso: string) => {
        if (filterStartDate === startIso && filterEndDate === endIso) {
            setFilterStartDate('');
            setFilterEndDate('');
            return;
        }
        setFilterStartDate(startIso);
        setFilterEndDate(endIso);
    };

    // Excel Export Handler
    const handleExportExcel = async () => {
        if (filteredPurchases.length === 0) {
            alert("डाउनलोड करण्यासाठी कोणतीही नोंद उपलब्ध नाही.");
            return;
        }

        const headers = [
            'अ.क्र.', 'दिनांक', 'हंगाम', 'खरेदी केंद्र',
            'आदि सभासद', 'गैर आदि सभासद', 'एकूण सभासद',
            'नवीन पोते', 'नवीन वजन (Qtl)',
            'जुने पोते', 'जुने वजन (Qtl)',
            'एकदा वापरलेला पोते', 'एकदा वापरलेला वजन (Qtl)',
            'एकूण पोते', 'एकूण वजन (Qtl)',
            'गोदाम पोते', 'शेड पोते', 'उघड्यावर पोते', 'विशेष टीप (Remarks)'
        ];

        const rows = filteredPurchases.map((r, idx) => {
            const totMem = (r.tribalMembers || 0) + (r.nonTribalMembers || 0);
            const totBags = (r.newBags || 0) + (r.oldBags || 0) + (r.usedOnceBags || 0);
            const totWeight = (r.newWeight || 0) + (r.oldWeight || 0) + (r.usedOnceWeight || 0);
            return [
                idx + 1,
                formatDateDisplay(r.date),
                r.season || '-',
                r.centerName,
                r.tribalMembers || 0,
                r.nonTribalMembers || 0,
                totMem,
                r.newBags || 0,
                Number((r.newWeight || 0).toFixed(2)),
                r.oldBags || 0,
                Number((r.oldWeight || 0).toFixed(2)),
                r.usedOnceBags || 0,
                Number((r.usedOnceWeight || 0).toFixed(2)),
                totBags,
                Number(totWeight.toFixed(2)),
                r.godownBags || 0,
                r.shedBags || 0,
                r.openBags || 0,
                r.remarks || ''
            ];
        });

        // Summary Totals Row
        const sumCol = (colIdx: number) => rows.reduce((s, row) => s + (Number(row[colIdx]) || 0), 0);
        rows.push([
            '', 'एकूण (Total)', '', `${filteredPurchases.length} नोंदी`,
            sumCol(4), sumCol(5), sumCol(6),
            sumCol(7), Number(sumCol(8).toFixed(2)),
            sumCol(9), Number(sumCol(10).toFixed(2)),
            sumCol(11), Number(sumCol(12).toFixed(2)),
            sumCol(13), Number(sumCol(14).toFixed(2)),
            sumCol(15), sumCol(16), sumCol(17), ''
        ]);

        const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Paddy Purchase');
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        });
        const filename = `Paddy_Purchase_${seasonFilter === 'all' ? 'All' : seasonFilter}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
        await downloadBlob(blob, filename);
    };

    // Data-driven Bag Type Configuration to eliminate repetitive JSX
    const bagRowsConfig = [
        {
            key: 'new',
            label: 'नविन पोते (New)',
            bags: newBags,
            weight: newWeight,
            setBags: setNewBags,
            setWeight: setNewWeight,
            isLocked: isNewLocked,
            toggleLock: () => toggleBagRowLock('newBags'),
        },
        {
            key: 'old',
            label: 'जुने पोते (Old)',
            bags: oldBags,
            weight: oldWeight,
            setBags: setOldBags,
            setWeight: setOldWeight,
            isLocked: isOldLocked,
            toggleLock: () => toggleBagRowLock('oldBags'),
        },
        {
            key: 'usedOnce',
            label: 'एकदा वापरलेला (Used Once)',
            bags: usedOnceBags,
            weight: usedOnceWeight,
            setBags: setUsedOnceBags,
            setWeight: setUsedOnceWeight,
            isLocked: isUsedOnceLocked,
            toggleLock: () => toggleBagRowLock('usedOnceBags'),
        },
    ];

    return (
        <div className="p-4 md:p-6 pb-24 relative">
            {/* Sticky Header (activates frosted blur automatically on scroll) */}
            <StickyPageHeader
                className="-mx-4 md:-mx-6 px-4 md:px-6 -mt-4 md:-mt-6 pt-3 md:pt-4 pb-2.5 mb-3 flex flex-wrap justify-between items-center gap-2"
                scrolledClassName="bg-slate-50/70 dark:bg-slate-900/70 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
            >
                <h2 className="text-lg sm:text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2 min-w-0">
                    <ShoppingBag className="text-amber-600 shrink-0" size={20} />
                    <span className="truncate">Paddy Purchase (धान खरेदी)</span>
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={openNoPurchaseModal}
                        className="px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
                        title="खरेदी बंद असलेल्या दिवसाचा लहानसा WhatsApp मेसेज तयार करा"
                    >
                        <CalendarOff size={15} />
                        <span>खरेदी बंद मेसेज</span>
                    </button>
                    <Link
                        to="/paddy-farmers"
                        className="px-3 py-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
                        title="शेतकरीनिहाय गोषवारा व टोकन पेमेंट ट्रॅकर उघडा"
                    >
                        <Users size={15} />
                        <span className="hidden sm:inline">शेतकरी व टोकन</span>
                    </Link>
                    <Link
                        to="/paddy-billing"
                        className="px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
                        title="कमिशन, हमाली व संस्था बिले उघडा"
                    >
                        <Receipt size={15} />
                        <span className="hidden sm:inline">कमिशन व बिले</span>
                    </Link>
                    <button
                        onClick={() => { setShowCalculator(!showCalculator); setShowSettings(false); }}
                        className={`p-2 rounded-full transition-all ${showCalculator ? 'bg-blue-600 text-white shadow-lg' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600'}`}
                        title="खरेदी गणकयंत्र"
                    >
                        <Calculator size={20} />
                    </button>
                    <button
                        onClick={() => {
                            if (!showSettings) {
                                setTempGodownCap(godownCapacity);
                                setTempShedCap(shedCapacity);
                                setTempBagWeight(bagWeightQtl);
                                setTempDefaultCenter(defaultCenterName);
                                setTempShareHeader(shareHeader);
                                setTempDefaultShareMode(defaultShareMode);
                                setTempShareSectionOrder([...shareSectionOrder]);
                                setTempMspCommon(currentMspCommon);
                                setTempMspGradeA(currentMspGradeA);
                                setTempLimitPerHa(currentLimitPerHa);
                            }
                            setShowSettings(!showSettings);
                            setShowCalculator(false);
                        }}
                        className={`p-2 rounded-full transition-all ${showSettings ? 'bg-blue-600 text-white shadow-lg' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600'}`}
                        title="Paddy & Storage Settings"
                    >
                        <Settings size={20} />
                    </button>
                </div>
            </StickyPageHeader>

            {/* SEASON SELECTOR & MANAGEMENT */}
            <div className="mb-4 p-4 bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-900/20 dark:to-teal-900/20 rounded-xl border border-emerald-200 dark:border-emerald-800 shadow-sm">
                <div className="flex flex-wrap items-center gap-3 justify-between">
                    <div className="flex items-center gap-3">
                        <Calendar className="text-emerald-600 dark:text-emerald-400" size={20} />
                        <span className="text-sm font-bold text-slate-700 dark:text-slate-300">हंगाम (Season):</span>

                        {activeSeason ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="px-3 py-1 bg-emerald-600 text-white rounded-full text-sm font-bold shadow-md">
                                    {activeSeason.code}
                                </span>
                                <span className="text-xs text-slate-600 dark:text-slate-400">
                                    {activeSeason.name}
                                </span>
                                <button
                                    type="button"
                                    onClick={openMspQuickModal}
                                    className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/40 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-full text-[11px] font-bold flex items-center gap-1 transition"
                                    title="या हंगामाचा शासकीय MSP धान दर बदला"
                                >
                                    MSP: ₹{currentMspCommon} / ₹{currentMspGradeA} <Edit size={11} />
                                </button>
                            </div>
                        ) : suggestedSeason ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="px-3 py-1 bg-amber-500 text-white rounded-full text-sm font-bold shadow-md animate-pulse">
                                    {suggestedSeason.code}
                                </span>
                                <button
                                    onClick={handleQuickCreateSeason}
                                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition shadow-sm"
                                >
                                    <Plus size={14} className="inline mr-1" />
                                    हंगाम सुरू करा (MSP सेट करा)
                                </button>
                            </div>
                        ) : (
                            <span className="text-xs text-red-600 dark:text-red-400 font-bold">
                                कोणताही हंगाम नाही!
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        {paddySeasons.length > 0 && (
                            <select
                                value={currentSeasonCode}
                                onChange={(e) => setActiveSeason(e.target.value)}
                                className="px-3 py-1 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                            >
                                {paddySeasons.map(s => (
                                    <option key={s.id} value={s.code}>
                                        {s.code} - {s.name}
                                    </option>
                                ))}
                            </select>
                        )}
                        <button
                            onClick={openNewSeasonModal}
                            className="px-3 py-1 bg-slate-800 dark:bg-emerald-600 hover:bg-slate-700 dark:hover:bg-emerald-700 text-white rounded-lg text-sm font-bold transition shadow-sm flex items-center gap-1"
                        >
                            <Plus size={16} />
                            नवीन हंगाम
                        </button>
                    </div>
                </div>
            </div>

            {/* TOP SEASON SUMMARY DASHBOARD */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
                <div className="p-3.5 bg-white dark:bg-slate-800 rounded-xl border dark:border-slate-700 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                        <span>एकूण खरेदी ({currentSeasonCode || 'सर्व'})</span>
                        <ShoppingBag size={14} className="text-amber-500" />
                    </div>
                    <p className="text-lg font-black text-slate-800 dark:text-white">
                        {currentStocks.grossBags.toLocaleString()} पोते
                    </p>
                    <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {currentStocks.grossWeight.toFixed(2)} Qtl
                    </p>
                </div>

                <div className="p-3.5 bg-white dark:bg-slate-800 rounded-xl border dark:border-slate-700 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                        <span>एकूण सभासद</span>
                        <Users size={14} className="text-blue-500" />
                    </div>
                    <p className="text-lg font-black text-slate-800 dark:text-white">
                        {(currentStocks.tribalMembers + currentStocks.nonTribalMembers).toLocaleString()}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        आदि: {currentStocks.tribalMembers} | गैर: {currentStocks.nonTribalMembers}
                    </p>
                </div>

                <div className="p-3.5 bg-white dark:bg-slate-800 rounded-xl border dark:border-slate-700 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                        <span>शिल्लक साठा (Net Stock)</span>
                        <button
                            type="button"
                            onClick={() => setShowShiftModal(true)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/40 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold transition"
                            title="जुन्या खरेदी नोंदी न बदलता गोदाम / शेड / उघड्यावरील साठा स्थलांतरित करा"
                        >
                            <ArrowLeftRight size={11} /> स्थलांतर
                            {currentStocks.shiftCount > 0 && (
                                <span className="px-1 rounded bg-indigo-600 text-white text-[9px] font-mono">
                                    {currentStocks.shiftCount}
                                </span>
                            )}
                        </button>
                    </div>
                    <p className="text-lg font-black text-indigo-600 dark:text-indigo-400">
                        {(currentStocks.godown + currentStocks.shed + currentStocks.open).toLocaleString()} पोते
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                        गो: {currentStocks.godown} | शे: {currentStocks.shed} | उ: {currentStocks.open}
                    </p>
                </div>

                <div className="p-3.5 bg-white dark:bg-slate-800 rounded-xl border dark:border-slate-700 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                        <span>पोते प्रकार (खरेदी)</span>
                        <Package size={14} className="text-purple-500" />
                    </div>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-1 space-y-0.5">
                        <span className="block">नवीन: {currentStocks.newBags} | जुने: {currentStocks.oldBags}</span>
                        <span className="block text-slate-500 dark:text-slate-400">एकदा वापरलेला: {currentStocks.usedOnceBags}</span>
                    </p>
                </div>
            </div>

            {/* QUICK MSP RATE EDIT MODAL */}
            {showMspModal && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-5 border dark:border-slate-700">
                        <div className="flex justify-between items-center mb-3">
                            <h3 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
                                <Calendar className="text-amber-600" size={20} />
                                हंगाम {currentSeasonCode || suggestedSeason?.code} — MSP धान दर सेटिंग
                            </h3>
                            <button onClick={() => setShowMspModal(false)} className="text-slate-400 hover:text-red-500 transition">
                                <X size={22} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveQuickMsp} className="space-y-4">
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                दरवर्षी बदलणारा शासकीय धान दर येथे सेव्ह करा. हा दर खरेदी गणकयंत्र, टोकन नोंद व Excel Import मध्ये आपोआप वापरला जाईल.
                            </p>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-amber-700 dark:text-amber-400 mb-1">सामान्य धान MSP (₹/Qtl)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        required
                                        value={tempMspCommon === '' ? '' : tempMspCommon}
                                        onChange={e => setTempMspCommon(e.target.value === '' ? '' : Number(e.target.value))}
                                        onFocus={e => e.target.select()}
                                        className="w-full p-2.5 border border-amber-400 dark:border-amber-700 rounded-lg bg-amber-50 dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-lg outline-none focus:ring-2 focus:ring-amber-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-amber-700 dark:text-amber-400 mb-1">ग्रेड-A / अव्वल (₹/Qtl)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        required
                                        value={tempMspGradeA === '' ? '' : tempMspGradeA}
                                        onChange={e => setTempMspGradeA(e.target.value === '' ? '' : Number(e.target.value))}
                                        onFocus={e => e.target.select()}
                                        className="w-full p-2.5 border border-amber-400 dark:border-amber-700 rounded-lg bg-amber-50 dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-lg outline-none focus:ring-2 focus:ring-amber-500"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                                    हेक्टरी शासकीय उत्पादन मर्यादा / आणेवारी (Qtl/Ha)
                                </label>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0.01"
                                        required
                                        value={tempLimitPerHa === '' ? '' : tempLimitPerHa}
                                        onChange={e => setTempLimitPerHa(e.target.value === '' ? '' : Number(e.target.value))}
                                        onFocus={e => e.target.select()}
                                        placeholder="उदा. 34.22"
                                        className="flex-1 p-2.5 border border-emerald-400 dark:border-emerald-700 rounded-lg bg-emerald-50 dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-lg outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                    <span className="px-2.5 py-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold whitespace-nowrap">
                                        ≈ {((Number(tempLimitPerHa) || 0) / (bagWeightQtl > 0 ? bagWeightQtl : 0.4)).toFixed(2)} पोती/Ha
                                    </span>
                                </div>
                                <p className="text-[10px] text-slate-500 mt-1">
                                    खरेदी गणकयंत्र, ७/१२ मर्यादा व दैनिक शेतकरी नोटीसमध्ये आपोआप लागू (मागील हंगाम सुरक्षित राहतात).
                                </p>
                            </div>
                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowMspModal(false)}
                                    className="flex-1 px-4 py-2.5 border dark:border-slate-600 rounded-lg font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                                >
                                    रद्द करा
                                </button>
                                <button
                                    type="submit"
                                    className="flex-1 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold transition shadow-md"
                                >
                                    MSP दर जतन करा
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* SEASON CREATION MODAL */}
            {showSeasonModal && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-5 border dark:border-slate-700 max-h-[92vh] overflow-y-auto">
                        <div className="flex justify-between items-center mb-3">
                            <h3 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                                <Calendar className="text-emerald-600" />
                                नवीन हंगाम तयार करा
                            </h3>
                            <button onClick={() => setShowSeasonModal(false)} className="text-slate-400 hover:text-red-500 transition">
                                <X size={24} />
                            </button>
                        </div>

                        {seasonModalSuggestedHint && (
                            <div className="mb-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-800 dark:text-amber-300">
                                {seasonModalSuggestedHint}
                            </div>
                        )}

                        <div className="space-y-3.5">
                            <div>
                                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">हंगाम प्रकार (Season Type)</label>
                                <div className="grid grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setNewSeasonType('kharif')}
                                        className={`p-3 rounded-lg border-2 font-bold transition ${newSeasonType === 'kharif' ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' : 'border-slate-300 dark:border-slate-600 hover:border-emerald-400'}`}
                                    >
                                        खरीप (Kharif)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setNewSeasonType('rabi')}
                                        className={`p-3 rounded-lg border-2 font-bold transition ${newSeasonType === 'rabi' ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' : 'border-slate-300 dark:border-slate-600 hover:border-emerald-400'}`}
                                    >
                                        रब्बी (Rabi)
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">वर्ष (Year)</label>
                                <input
                                    type="number"
                                    value={newSeasonYear}
                                    onChange={(e) => setNewSeasonYear(e.target.value)}
                                    onFocus={(e) => e.target.select()}
                                    className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                                    placeholder="2025"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">सुरुवात (Start)</label>
                                    <input
                                        type="date"
                                        value={newSeasonStartDate}
                                        onChange={(e) => setNewSeasonStartDate(e.target.value)}
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">समाप्ती (End)</label>
                                    <input
                                        type="date"
                                        value={newSeasonEndDate}
                                        onChange={(e) => setNewSeasonEndDate(e.target.value)}
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                                    />
                                </div>
                            </div>

                            {/* Season-wise MSP Rate Setup */}
                            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-800 space-y-2">
                                <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
                                    यंदाचा शासकीय MSP धान दर (₹ / क्विंटल)
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">सामान्य (Common)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={newSeasonMspCommon}
                                            onChange={(e) => setNewSeasonMspCommon(e.target.value)}
                                            onFocus={(e) => e.target.select()}
                                            placeholder="2300"
                                            className="w-full p-2 border border-amber-400 dark:border-amber-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-amber-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">ग्रेड-A / अव्वल</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={newSeasonMspGradeA}
                                            onChange={(e) => setNewSeasonMspGradeA(e.target.value)}
                                            onFocus={(e) => e.target.select()}
                                            placeholder="2320"
                                            className="w-full p-2 border border-amber-400 dark:border-amber-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-amber-500"
                                        />
                                    </div>
                                </div>
                                <p className="text-[10px] text-amber-700 dark:text-amber-400">
                                    * हा दर गणकयंत्र, टोकन नोंद व दर नसलेल्या Excel Import मध्ये आपोआप लागू राहील.
                                </p>
                            </div>

                            {paddySeasons.length > 0 && (
                                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={newSeasonActivate}
                                        onChange={e => setNewSeasonActivate(e.target.checked)}
                                        className="accent-emerald-600"
                                    />
                                    हा नवीन हंगाम लगेच सक्रिय (Active) करा
                                </label>
                            )}

                            <div className="bg-emerald-50 dark:bg-emerald-900/20 p-3 rounded-lg border border-emerald-200 dark:border-emerald-800">
                                <p className="text-sm text-emerald-800 dark:text-emerald-300 font-bold">
                                    हंगाम कोड: <span className="text-lg">{newSeasonType === 'kharif' ? `${newSeasonYear.slice(-2)}K` : `${newSeasonYear.slice(-2)}R`}</span>
                                </p>
                            </div>

                            <div className="flex gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setShowSeasonModal(false)}
                                    className="flex-1 px-4 py-3 border dark:border-slate-600 rounded-lg font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                                >
                                    रद्द करा
                                </button>
                                <button
                                    type="button"
                                    onClick={handleCreateSeason}
                                    className="flex-1 px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold transition shadow-md"
                                >
                                    हंगाम तयार करा
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* QUICK CALCULATOR MODAL */}
            {showCalculator && createPortal(
                <div
                    className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
                    onClick={() => setShowCalculator(false)}
                >
                    <div
                        className="w-full max-w-2xl max-h-[85dvh] flex flex-col bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-blue-200 dark:border-blue-900 overflow-hidden animate-fade-in"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b dark:border-slate-700 bg-white dark:bg-slate-800">
                            <h3 className="font-bold text-sm sm:text-base text-blue-700 dark:text-blue-400 flex items-center gap-2 min-w-0">
                                <Calculator size={18} className="shrink-0" />
                                <span className="truncate">खरेदी गणकयंत्र (Smart Calculator)</span>
                            </h3>
                            <button
                                onClick={() => setShowCalculator(false)}
                                className="shrink-0 p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                                aria-label="बंद करा"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-4">
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1 ml-1">आराजी (Area in Hectare)</label>
                                <input
                                    type="number" step="0.01" placeholder="0"
                                    value={calcArea}
                                    onChange={(e) => setCalcArea(e.target.value)}
                                    onFocus={(e) => e.target.select()}
                                    className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                />
                            </div>
                            <div>
                                <div className="flex flex-wrap items-center justify-between gap-1 mb-1 ml-1">
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase">वजन दर / आणेवारी (Qtl/Ha)</label>
                                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                        हंगाम {currentSeasonCode || 'सक्रिय'}: {currentLimitPerHa} Qtl/Ha (≈ {currentBagsPerHa} पोती)
                                    </span>
                                </div>
                                <input
                                    type="number" step="0.01" placeholder="उदा. 34.22"
                                    value={calcRate}
                                    onChange={(e) => setCalcRate(e.target.value)}
                                    onFocus={(e) => e.target.select()}
                                    className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                />
                            </div>
                            <div>
                                <div className="flex flex-wrap items-center justify-between gap-1 mb-1 ml-1">
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase">भाव / रक्कम दर (Price per Qtl)</label>
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => setCalcPrice(String(currentMspCommon))}
                                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition ${calcPrice === String(currentMspCommon) ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}
                                        >
                                            सामान्य ₹{currentMspCommon}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setCalcPrice(String(currentMspGradeA))}
                                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition ${calcPrice === String(currentMspGradeA) ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}
                                        >
                                            ग्रेड-A ₹{currentMspGradeA}
                                        </button>
                                    </div>
                                </div>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₹</span>
                                    <input
                                        type="number" placeholder="0"
                                        value={calcPrice}
                                        onChange={(e) => setCalcPrice(e.target.value)}
                                        onFocus={(e) => e.target.select()}
                                        className="w-full p-3 pl-8 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-slate-900 dark:to-blue-950 p-3 rounded-2xl border border-blue-100 dark:border-blue-900 flex flex-col justify-center gap-3 shadow-inner">
                            <div className="text-center">
                                <span className="text-xs text-blue-600 dark:text-blue-300 font-bold uppercase tracking-wider">एकूण वजन (Total Weight)</span>
                                <p className={`text-3xl font-black transition-all duration-300 ${calculatedStats.hasInput ? 'text-blue-800 dark:text-white scale-100' : 'text-slate-300 dark:text-slate-700 opacity-30'}`}>
                                    {calculatedStats.weight.toFixed(2)} <span className="text-sm font-normal">Qtl</span>
                                </p>
                            </div>

                            <div className="h-px bg-blue-200 dark:bg-blue-800 w-1/2 mx-auto"></div>

                            <div className="text-center">
                                <span className="text-xs text-blue-600 dark:text-blue-300 font-bold uppercase tracking-wider">अपेक्षित पोते ({bagWeightQtl.toFixed(2)} Qtl/Bag)</span>
                                <p className={`text-3xl font-black transition-all duration-300 ${calculatedStats.hasInput ? 'text-blue-800 dark:text-white scale-100' : 'text-slate-300 dark:text-slate-700 opacity-30'}`}>
                                    {calculatedStats.bags} <span className="text-sm font-normal">Bags</span>
                                </p>
                            </div>

                            <div className="h-px bg-blue-200 dark:bg-blue-800 w-1/2 mx-auto"></div>

                            <div className="text-center">
                                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider">एकूण रक्कम (Total Amount)</span>
                                <p className={`text-3xl font-black transition-all duration-300 ${calculatedStats.hasInput ? 'text-emerald-700 dark:text-emerald-400 scale-105' : 'text-slate-300 dark:text-slate-700 opacity-30'}`}>
                                    <span className="text-sm font-normal mr-1">₹</span>
                                    {calculatedStats.amount.toLocaleString()}
                                </p>
                            </div>
                        </div>
                    </div>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Settings Modal */}
            {showSettings && createPortal(
                <div
                    className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
                    onClick={() => setShowSettings(false)}
                >
                    <div
                        className="w-full max-w-3xl max-h-[85dvh] flex flex-col bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden animate-fade-in"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b dark:border-slate-700 bg-white dark:bg-slate-800">
                            <h3 className="font-bold text-sm sm:text-base text-slate-800 dark:text-white flex items-center gap-2 min-w-0">
                                <Archive size={18} className="text-amber-600 shrink-0" />
                                <span className="truncate">धान खरेदी व साठवणूक सेटिंग्ज</span>
                            </h3>
                            <button
                                onClick={() => setShowSettings(false)}
                                className="shrink-0 p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                                aria-label="बंद करा"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Godown Setting */}
                        <div className="p-4 bg-blue-50 dark:bg-blue-900/10 rounded-xl border border-blue-100 dark:border-blue-900">
                            <label className="block text-sm font-bold text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-2">
                                <Archive size={16} /> Max Godown Capacity (Bags)
                            </label>
                            {isEditingCapacities ? (
                                <input
                                    type="number"
                                    value={tempGodownCap === '' || tempGodownCap === 0 ? '' : tempGodownCap}
                                    onChange={(e) => setTempGodownCap(e.target.value === '' ? '' : Number(e.target.value))}
                                    onFocus={(e) => e.target.select()}
                                    placeholder="0"
                                    className="w-full p-2 border border-blue-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                                />
                            ) : (
                                <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                                    {godownCapacity} Bags
                                </div>
                            )}
                            <div className="mt-2 text-[10px] text-slate-500 uppercase font-bold flex justify-between items-center gap-2">
                                <span>Stock: {currentStocks.godown}</span>
                                {(() => {
                                    const cap = isEditingCapacities ? (Number(tempGodownCap) || 0) : godownCapacity;
                                    const status = getCapacityStatus(currentStocks.godown, cap);
                                    return status.isOver ? (
                                        <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 font-bold">
                                            +{status.over} जास्त (Over)
                                        </span>
                                    ) : (
                                        <span className="text-green-600">Free: {status.free}</span>
                                    );
                                })()}
                            </div>
                        </div>

                        {/* Shed Setting */}
                        <div className="p-4 bg-purple-50 dark:bg-purple-900/10 rounded-xl border border-purple-100 dark:border-purple-900">
                            <label className="block text-sm font-bold text-purple-800 dark:text-purple-300 mb-2 flex items-center gap-2">
                                <Warehouse size={16} /> Max Shed Capacity (Bags)
                            </label>
                            {isEditingCapacities ? (
                                <input
                                    type="number"
                                    value={tempShedCap === '' || tempShedCap === 0 ? '' : tempShedCap}
                                    onChange={(e) => setTempShedCap(e.target.value === '' ? '' : Number(e.target.value))}
                                    onFocus={(e) => e.target.select()}
                                    placeholder="0"
                                    className="w-full p-2 border border-purple-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                                />
                            ) : (
                                <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                                    {shedCapacity} Bags
                                </div>
                            )}
                            <div className="mt-2 text-[10px] text-slate-500 uppercase font-bold flex justify-between items-center gap-2">
                                <span>Stock: {currentStocks.shed}</span>
                                {(() => {
                                    const cap = isEditingCapacities ? (Number(tempShedCap) || 0) : shedCapacity;
                                    const status = getCapacityStatus(currentStocks.shed, cap);
                                    return status.isOver ? (
                                        <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 font-bold">
                                            +{status.over} जास्त (Over)
                                        </span>
                                    ) : (
                                        <span className="text-green-600">Free: {status.free}</span>
                                    );
                                })()}
                            </div>
                        </div>

                        {/* Bag Weight & Center Name */}
                        <div className="p-4 bg-amber-50 dark:bg-amber-900/10 rounded-xl border border-amber-100 dark:border-amber-900">
                            <label className="block text-sm font-bold text-amber-800 dark:text-amber-300 mb-2">
                                १ पोत्याचे वजन (Qtl per Bag)
                            </label>
                            {isEditingCapacities ? (
                                <input
                                    type="number" step="0.01"
                                    value={tempBagWeight === '' || tempBagWeight === 0 ? '' : tempBagWeight}
                                    onChange={(e) => setTempBagWeight(e.target.value === '' ? '' : Number(e.target.value))}
                                    onFocus={(e) => e.target.select()}
                                    placeholder="0.40"
                                    className="w-full p-2 border border-amber-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                                />
                            ) : (
                                <div className="w-full p-2 border dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                                    {bagWeightQtl.toFixed(2)} Qtl ({Math.round(bagWeightQtl * 100)} Kg)
                                </div>
                            )}
                        </div>

                        {/* Default Center & Share Config */}
                        <div className="p-4 bg-emerald-50 dark:bg-emerald-900/10 rounded-xl border border-emerald-100 dark:border-emerald-900 space-y-2">
                            <div>
                                <label className="block text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-1">
                                    डीफॉल्ट खरेदी केंद्र & शेअर शीर्षक
                                </label>
                                {isEditingCapacities ? (
                                    <div className="space-y-2">
                                        <input
                                            type="text"
                                            value={tempDefaultCenter}
                                            onChange={(e) => setTempDefaultCenter(e.target.value)}
                                            placeholder="केंद्राचे नाव"
                                            className="w-full p-2 border border-emerald-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-bold"
                                        />
                                        <input
                                            type="text"
                                            value={tempShareHeader}
                                            onChange={(e) => setTempShareHeader(e.target.value)}
                                            placeholder="शेअर मेसेज शीर्षक"
                                            className="w-full p-2 border border-emerald-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono"
                                        />
                                        <select
                                            value={tempDefaultShareMode}
                                            onChange={(e) => setTempDefaultShareMode(e.target.value as 'cumulative' | 'daily')}
                                            className="w-full p-2 border border-emerald-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                                        >
                                            <option value="cumulative">डीफॉल्ट शेअर: एकूण संचित (Cumulative)</option>
                                            <option value="daily">डीफॉल्ट शेअर: फक्त आजची (Daily Only)</option>
                                        </select>
                                    </div>
                                ) : (
                                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300 space-y-1">
                                        <div>केंद्र: {defaultCenterName}</div>
                                        <div>शीर्षक: <span className="font-mono">{shareHeader}</span></div>
                                        <div>मोड: {defaultShareMode === 'cumulative' ? 'एकूण संचित (Cumulative)' : 'फक्त आजची (Daily)'}</div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* WhatsApp Share Section Order Config */}
                        <div className="p-4 bg-sky-50 dark:bg-sky-900/10 rounded-xl border border-sky-200 dark:border-sky-800 md:col-span-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                <label className="text-sm font-bold text-sky-800 dark:text-sky-300">
                                    WhatsApp मेसेज क्रम (वर / खाली सरकवा)
                                </label>
                                {isEditingCapacities && (
                                    <button
                                        type="button"
                                        onClick={() => setTempShareSectionOrder([...DEFAULT_PADDY_SHARE_SECTION_ORDER])}
                                        className="text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:underline flex items-center gap-1"
                                    >
                                        <RotateCcw size={12} /> मूळ क्रम
                                    </button>
                                )}
                            </div>
                            {isEditingCapacities ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {tempShareSectionOrder.map((key, idx) => (
                                        <div
                                            key={key}
                                            className="flex items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 rounded-lg"
                                        >
                                            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                                                {idx + 1}. {PADDY_SHARE_SECTION_LABELS[key]}
                                            </span>
                                            <div className="flex items-center gap-1 shrink-0">
                                                <button
                                                    type="button"
                                                    disabled={idx === 0}
                                                    onClick={() => setTempShareSectionOrder(prev => movePaddyShareSection(prev, key, 'up'))}
                                                    className="p-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-35"
                                                    title="वर सरकवा"
                                                    aria-label={`${PADDY_SHARE_SECTION_LABELS[key]} वर सरकवा`}
                                                >
                                                    <ArrowUp size={13} />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={idx === tempShareSectionOrder.length - 1}
                                                    onClick={() => setTempShareSectionOrder(prev => movePaddyShareSection(prev, key, 'down'))}
                                                    className="p-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-35"
                                                    title="खाली सरकवा"
                                                    aria-label={`${PADDY_SHARE_SECTION_LABELS[key]} खाली सरकवा`}
                                                >
                                                    <ArrowDown size={13} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="flex flex-wrap gap-1.5">
                                    {shareSectionOrder.map((key, idx) => (
                                        <span
                                            key={key}
                                            className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                                        >
                                            {idx + 1}. {PADDY_SHARE_SECTION_LABELS[key]}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Season MSP Rate & Yield Limit Setting */}
                        <div className="p-4 bg-amber-50 dark:bg-amber-900/10 rounded-xl border border-amber-200 dark:border-amber-800 md:col-span-2">
                            <label className="block text-sm font-bold text-amber-800 dark:text-amber-300 mb-2">
                                हंगाम {currentSeasonCode || 'सक्रिय'} — शासकीय धान MSP दर व हेक्टरी मर्यादा (आणेवारी)
                            </label>
                            {isEditingCapacities ? (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div>
                                        <span className="block text-[11px] font-bold text-slate-500 mb-1">सामान्य (Common) ₹/Qtl</span>
                                        <input
                                            type="number"
                                            min="0"
                                            value={tempMspCommon === '' ? '' : tempMspCommon}
                                            onChange={(e) => setTempMspCommon(e.target.value === '' ? '' : Number(e.target.value))}
                                            onFocus={(e) => e.target.select()}
                                            className="w-full p-2 border border-amber-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                                        />
                                    </div>
                                    <div>
                                        <span className="block text-[11px] font-bold text-slate-500 mb-1">ग्रेड-A / अव्वल ₹/Qtl</span>
                                        <input
                                            type="number"
                                            min="0"
                                            value={tempMspGradeA === '' ? '' : tempMspGradeA}
                                            onChange={(e) => setTempMspGradeA(e.target.value === '' ? '' : Number(e.target.value))}
                                            onFocus={(e) => e.target.select()}
                                            className="w-full p-2 border border-amber-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                                        />
                                    </div>
                                    <div>
                                        <span className="block text-[11px] font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                                            हेक्टरी मर्यादा (Qtl/Ha)
                                        </span>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0.01"
                                            value={tempLimitPerHa === '' ? '' : tempLimitPerHa}
                                            onChange={(e) => setTempLimitPerHa(e.target.value === '' ? '' : Number(e.target.value))}
                                            onFocus={(e) => e.target.select()}
                                            placeholder="उदा. 34.22"
                                            className="w-full p-2 border border-emerald-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                                        />
                                        <span className="block text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                                            ≈ {((Number(tempLimitPerHa) || 0) / (Number(tempBagWeight) > 0 ? Number(tempBagWeight) : bagWeightQtl || 0.4)).toFixed(2)} पोती / हेक्टर
                                        </span>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-wrap items-center gap-4 text-sm font-bold text-slate-700 dark:text-slate-200">
                                    <span>सामान्य: <span className="text-amber-700 dark:text-amber-300">₹{currentMspCommon}/Qtl</span></span>
                                    <span>ग्रेड-A: <span className="text-amber-700 dark:text-amber-300">₹{currentMspGradeA}/Qtl</span></span>
                                    <span>मर्यादा: <span className="text-emerald-700 dark:text-emerald-300">{currentLimitPerHa} Qtl/Ha (≈ {currentBagsPerHa} पोती/Ha)</span></span>
                                    <span className="text-[11px] font-normal text-slate-500">(गणकयंत्र, ७/१२ मर्यादा व नोटीसमध्ये आपोआप लागू)</span>
                                </div>
                            )}
                        </div>
                    </div>
                        </div>

                        <div className="shrink-0 flex justify-end gap-2.5 px-4 py-3 border-t dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60">
                            {isEditingCapacities ? (
                                <>
                                    <button onClick={() => setIsEditingCapacities(false)} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition">Cancel</button>
                                    <button onClick={handleSaveCapacities} className="px-5 py-2 text-sm bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-700 shadow-md transition">Save Settings</button>
                                </>
                            ) : (
                                <button onClick={openEditSettings} className="px-5 py-2 text-sm bg-slate-800 dark:bg-blue-600 text-white font-bold rounded-lg hover:bg-slate-700 dark:hover:bg-blue-700 transition flex items-center gap-2">
                                    <Edit size={16} /> Edit Settings
                                </button>
                            )}
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Input Form */}
            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border dark:border-slate-700 mb-6">
                <div className="flex justify-between items-center mb-4 pb-2 border-b dark:border-slate-700">
                    <h3 className="font-bold text-lg text-slate-700 dark:text-white">
                        {editingId ? "Edit Record (माहिती बदला)" : "New Entry (नवीन नोंद)"}
                    </h3>
                    {editingId && (
                        <button onClick={resetForm} className="text-sm text-red-500 hover:underline flex items-center gap-1 font-bold">
                            <X size={14} /> Cancel Edit
                        </button>
                    )}
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">खरेदी केंद्राचे नाव</label>
                            <input
                                type="text"
                                required
                                list="paddy-centers-list"
                                value={centerName}
                                onChange={e => setCenterName(e.target.value)}
                                className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
                            />
                            <datalist id="paddy-centers-list">
                                {uniqueCenters.map(c => <option key={c} value={c} />)}
                            </datalist>
                            {uniqueCenters.length > 1 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                    {uniqueCenters.map(c => (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => setCenterName(c)}
                                            className={`text-[11px] px-2 py-0.5 rounded border transition ${centerName === c ? 'bg-blue-100 border-blue-400 text-blue-800 font-bold' : 'bg-slate-50 border-slate-200 text-slate-600'}`}
                                        >
                                            {c}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                        <div>
                            <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">दिनांक</label>
                            <div className="relative flex items-center">
                                <input
                                    type="date"
                                    required
                                    value={date}
                                    onChange={e => setDate(e.target.value)}
                                    className="date-input-with-custom-icon w-full p-2.5 pr-10 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-blue-500 [color-scheme:light] dark:[color-scheme:dark]"
                                />
                                <button
                                    type="button"
                                    onClick={e => {
                                        const inputEl = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                                        if (inputEl?.showPicker) {
                                            inputEl.showPicker();
                                        } else {
                                            inputEl?.focus();
                                        }
                                    }}
                                    className="absolute right-2 p-1.5 rounded-md bg-blue-50 hover:bg-blue-100 dark:bg-slate-600 dark:hover:bg-slate-500 text-blue-700 dark:text-blue-200 transition"
                                    title="कॅलेंडरमधून दिनांक निवडा"
                                    aria-label="दिनांक कॅलेंडर उघडा"
                                >
                                    <Calendar size={16} />
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Members Input */}
                    <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-lg border dark:border-slate-700">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <h4 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase">Members (सभासद)</h4>
                            {dateTokensSummary.tokenCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setTribalMembers(dateTokensSummary.tribalCount);
                                        setNonTribalMembers(dateTokensSummary.nonTribalCount);
                                    }}
                                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold shadow-sm transition"
                                >
                                    टोकनमधून आकडे भरा (आदि: {dateTokensSummary.tribalCount}, गैर-आदि: {dateTokensSummary.nonTribalCount})
                                </button>
                            )}
                        </div>
                        <div className="grid grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">आदि सभा (Tribal)</label>
                                <input
                                    type="number" min="0" placeholder="0"
                                    value={tribalMembers === '' || tribalMembers === 0 ? '' : tribalMembers}
                                    onChange={e => setTribalMembers(e.target.value === '' ? '' : Number(e.target.value))}
                                    onFocus={e => e.target.select()}
                                    className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">गैर सभा (Non-Tribal)</label>
                                <input
                                    type="number" min="0" placeholder="0"
                                    value={nonTribalMembers === '' || nonTribalMembers === 0 ? '' : nonTribalMembers}
                                    onChange={e => setNonTribalMembers(e.target.value === '' ? '' : Number(e.target.value))}
                                    onFocus={e => e.target.select()}
                                    className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">एकूण सभा (Total)</label>
                                <div className="w-full p-2.5 bg-slate-200 dark:bg-slate-700 rounded-lg font-bold text-center text-slate-800 dark:text-white">{formTotalMembers}</div>
                            </div>
                        </div>
                        {dateTokensSummary.tokenCount > 0 && (
                            <div className="mt-2 text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                                या दिनांकाच्या {dateTokensSummary.tokenCount} टोकन नोंदींमध्ये {dateTokensSummary.uniqueFarmerCount} अद्वितीय शेतकरी ({dateTokensSummary.totalBags} पोती / {dateTokensSummary.totalWeightQtl.toFixed(2)} Qtl) आढळले
                                {dateTokensSummary.unclassifiedCount > 0 ? ` — टीप: ${dateTokensSummary.unclassifiedCount} शेतकऱ्यांचा आदि/गैर-आदि प्रवर्ग टोकनमध्ये नमूद नाही.` : '.'}
                            </div>
                        )}
                    </div>

                    {/* Bag Details */}
                    <div className="p-4 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-200 dark:border-amber-800">
                        <div className="flex justify-between items-center mb-3 text-sm font-bold text-amber-800 dark:text-amber-400 uppercase">
                            <h4>Bag Details (पोते तपशील)</h4>
                            <span className="text-[11px] bg-amber-200 dark:bg-amber-800 px-2.5 py-0.5 rounded-full font-bold">
                                1 Bag = {bagWeightQtl.toFixed(2)} Qtl
                            </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
                            {bagRowsConfig.map((row) => (
                                <div key={row.key} className="flex flex-col gap-1">
                                    <div className="flex justify-between items-center">
                                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">{row.label}</label>
                                        <button
                                            type="button"
                                            onClick={row.toggleLock}
                                            title={row.isLocked ? "अनलॉक करून आकडे टाका" : "लॉक करा (बंद ठेवा)"}
                                            className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 transition ${
                                                row.isLocked
                                                    ? 'text-red-700 bg-red-100 dark:bg-red-900/40 dark:text-red-300'
                                                    : 'text-blue-700 bg-blue-100 dark:bg-blue-900/40 dark:text-blue-300'
                                            }`}
                                        >
                                            {row.isLocked ? <><Lock size={12} /> लॉक (बंद)</> : <><Unlock size={12} /> चालू (Auto)</>}
                                        </button>
                                    </div>
                                    <div className="flex gap-3">
                                        <div className="flex-1">
                                            <input
                                                type="number" min="0" placeholder="0 (पोते)"
                                                readOnly={row.isLocked}
                                                value={row.bags === '' || row.bags === 0 ? '' : row.bags}
                                                onChange={e => {
                                                    const valStr = e.target.value;
                                                    const v = valStr === '' ? '' : Number(valStr);
                                                    row.setBags(v);
                                                    if (!row.isLocked) {
                                                        row.setWeight(v === '' || v === 0 ? '' : Number((v * bagWeightQtl).toFixed(2)));
                                                    }
                                                }}
                                                onFocus={e => !row.isLocked && e.target.select()}
                                                className={`w-full p-2.5 border dark:border-slate-600 rounded-lg font-bold outline-none transition ${
                                                    row.isLocked
                                                        ? 'bg-slate-200 dark:bg-slate-700 cursor-not-allowed opacity-70 text-slate-500'
                                                        : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500'
                                                }`}
                                            />
                                        </div>
                                        <div className="flex-1">
                                            <input
                                                type="number" step="0.01" min="0" placeholder="0.00 (वजन)"
                                                readOnly={row.isLocked}
                                                value={row.weight === '' || row.weight === 0 ? '' : row.weight}
                                                onChange={e => row.setWeight(e.target.value === '' ? '' : Number(e.target.value))}
                                                onFocus={e => !row.isLocked && e.target.select()}
                                                className={`w-full p-2.5 border dark:border-slate-600 rounded-lg font-bold outline-none transition ${
                                                    row.isLocked
                                                        ? 'bg-slate-200 dark:bg-slate-700 cursor-not-allowed opacity-70 text-slate-500'
                                                        : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500'
                                                }`}
                                            />
                                        </div>
                                    </div>
                                </div>
                            ))}

                            <div className="flex flex-col justify-end">
                                <div className="flex gap-4 bg-amber-100 dark:bg-amber-900/40 p-3 rounded-lg items-center font-bold border border-amber-200 dark:border-amber-800">
                                    <div className="flex-1 text-xs sm:text-sm text-amber-900 dark:text-amber-300">एकूण पोते: {formTotalBags}</div>
                                    <div className="flex-1 text-right text-xs sm:text-sm text-amber-900 dark:text-amber-300">एकूण वजन: {formTotalWeight.toFixed(2)} Qtl</div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Storage Allocation with Today's Addition */}
                    <div className="p-4 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg border border-indigo-200 dark:border-indigo-800">
                        <h4 className="text-sm font-bold text-indigo-800 dark:text-indigo-400 uppercase mb-3 flex items-center gap-2">
                            <Archive size={16} /> Storage Allocation (साठवणूक विभागणी)
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {[
                                { label: 'गोदामात खरेदी (Godown)', cumBags: currentStocks.godown + godownBags, cumW: currentStocks.godownWeight + godownWeight, todayB: godownBags, todayW: godownWeight, color: 'text-blue-600 dark:text-blue-400' },
                                { label: 'शेडमध्ये खरेदी (Shed)', cumBags: currentStocks.shed + shedBags, cumW: currentStocks.shedWeight + shedWeight, todayB: shedBags, todayW: shedWeight, color: 'text-purple-600 dark:text-purple-400' },
                                { label: 'उघड्यावर खरेदी (Open)', cumBags: (currentStocks.open || 0) + openBags, cumW: (currentStocks.openWeight || 0) + openWeight, todayB: openBags, todayW: openWeight, color: 'text-amber-600 dark:text-amber-400' },
                            ].map(st => (
                                <div key={st.label}>
                                    <div className="flex justify-between items-center mb-1">
                                        <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-tight">{st.label}</label>
                                        {st.todayB > 0 && (
                                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/40 px-1.5 py-0.5 rounded">
                                                आज: +{st.todayB} ({st.todayW.toFixed(2)} Qtl)
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex gap-1.5">
                                        <div className={`flex-1 bg-white dark:bg-slate-800 p-2 rounded border dark:border-slate-700 text-center text-sm font-bold ${st.color}`}>
                                            {st.cumBags} <span className="text-[9px] font-normal block text-slate-500">Total Bags</span>
                                        </div>
                                        <div className={`flex-1 bg-white dark:bg-slate-800 p-2 rounded border dark:border-slate-700 text-center text-sm font-bold ${st.color}`}>
                                            {st.cumW.toFixed(2)} <span className="text-[9px] font-normal block text-slate-500">Total Qtl</span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Custom Remarks / Note Field */}
                    <div>
                        <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <MessageSquare size={15} className="text-slate-400" /> विशेष टीप / शेरा (Remarks - शेअर मेसेजमध्ये जोडण्यासाठी ऐच्छिक)
                        </label>
                        <input
                            type="text"
                            value={remarks}
                            onChange={e => setRemarks(e.target.value)}
                            placeholder="उदा. उद्या बारदाना वाटप होईल / गाडी क्र..."
                            className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>

                    <button type="submit" className="w-full bg-blue-600 text-white py-3 rounded-lg font-bold hover:bg-blue-700 transition flex items-center justify-center gap-2 shadow-lg">
                        <Save size={20} /> {editingId ? "Update Record (बदल सेव्ह करा)" : "Save Record (नोंद सेव्ह करा)"}
                    </button>
                </form>
            </div>

            {/* RECENT RECORDS + FILTERS + EXPORT */}
            <div className="space-y-4">
                <div className="flex flex-wrap justify-between items-center border-b dark:border-slate-700 pb-3 gap-2">
                    <div>
                        <h3 className="text-xl font-bold text-slate-800 dark:text-white">Recent Records (अलीकडील नोंदी)</h3>
                        <p className="text-xs text-slate-500">
                            एकूण नोंदी: {filteredPurchases.length}
                            {!isRecordsExpanded && filteredPurchases.length > 1 && ' • आत स्क्रोल करून सर्व नोंदी पहा'}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {(paddyPurchases.length > 0 || isRecordsExpanded) && (
                            <button
                                type="button"
                                onClick={() => setIsRecordsExpanded(prev => !prev)}
                                className={`px-3 py-1.5 rounded-lg text-xs md:text-sm font-bold flex items-center gap-1 border transition shadow-sm ${
                                    isRecordsExpanded
                                        ? 'bg-amber-50 dark:bg-amber-900/30 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                                        : 'bg-slate-100 dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600'
                                }`}
                                title={isRecordsExpanded ? 'नोंदी कॉम्पॅक्ट स्क्रोल बॉक्समध्ये ठेवा' : 'सर्व नोंदी व सुरुवात/शेवट दिनांक फिल्टर पसरवून पहा'}
                            >
                                {isRecordsExpanded ? <><ChevronUp size={15} /> कॉम्पॅक्ट बॉक्स</> : <><ChevronDown size={15} /> यादी पसरवा</>}
                            </button>
                        )}
                        <button
                            onClick={handleExportExcel}
                            className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-xs md:text-sm font-medium flex items-center gap-1 transition shadow-sm"
                            title="Excel मध्ये डाउनलोड करा"
                        >
                            <FileSpreadsheet size={16} /> Excel
                        </button>

                        {paddySeasons.length > 0 && (
                            <div className="flex items-center gap-1.5">
                                <Filter size={16} className="text-slate-500" />
                                <select
                                    value={seasonFilter}
                                    onChange={(e) => setSeasonFilter(e.target.value)}
                                    className="px-3 py-1.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs sm:text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none"
                                >
                                    <option value="all">सर्व हंगाम (All Seasons)</option>
                                    {paddySeasons.map(s => (
                                        <option key={s.id} value={s.code}>
                                            {s.code} - {s.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>
                </div>

                {/* Search & Date Range Filter Bar */}
                <div className="space-y-2.5 bg-white dark:bg-slate-800 p-3 rounded-xl border dark:border-slate-700 shadow-sm">
                    {!isRecordsExpanded ? (
                        <div className="flex items-center gap-2">
                            <SearchInput
                                value={searchQuery}
                                onChangeValue={setSearchQuery}
                                placeholder="केंद्राचे नाव, तारीख किंवा टीप शोधा..."
                                containerClassName="flex-1 min-w-0"
                                inputClassName="w-full pl-9 pr-8 py-2 text-xs sm:text-sm border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                                leftIconSize={16}
                            />
                            <div
                                className={`relative shrink-0 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs sm:text-sm font-bold transition cursor-pointer ${
                                    filterStartDate || filterEndDate
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                        : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:bg-blue-50 dark:hover:bg-slate-700'
                                }`}
                                title="कॅलेंडरमधून विशिष्ट तारीख शोधा"
                            >
                                <Calendar size={16} className="shrink-0" />
                                {filterStartDate && filterStartDate === filterEndDate ? (
                                    <>
                                        <span className="sm:hidden text-[11px] font-bold whitespace-nowrap">{formatDateDisplay(filterStartDate).slice(0, 5)}</span>
                                        <span className="hidden sm:inline whitespace-nowrap">{formatDateDisplay(filterStartDate)}</span>
                                    </>
                                ) : (
                                    <span className="hidden sm:inline whitespace-nowrap">तारीख</span>
                                )}
                                <input
                                    type="date"
                                    value={filterStartDate && filterStartDate === filterEndDate ? filterStartDate : ''}
                                    onChange={e => {
                                        const d = e.target.value;
                                        setFilterStartDate(d);
                                        setFilterEndDate(d);
                                    }}
                                    onClick={e => {
                                        try {
                                            (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                                        } catch {
                                            // Native tap handles picker on mobile browsers
                                        }
                                    }}
                                    aria-label="कॅलेंडरमधून तारीख शोधा"
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer [color-scheme:light] dark:[color-scheme:dark]"
                                />
                            </div>
                            {(searchQuery || filterStartDate || filterEndDate) && (
                                <button
                                    type="button"
                                    onClick={() => { setSearchQuery(''); setFilterStartDate(''); setFilterEndDate(''); }}
                                    title="फिल्टर साफ करा"
                                    className="p-2 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-lg hover:bg-red-100 shrink-0"
                                >
                                    <X size={16} />
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                            <div className="sm:col-span-2 relative">
                                <label className="block text-[10px] font-bold text-slate-500 mb-1">नोंद शोधा</label>
                                <SearchInput
                                    value={searchQuery}
                                    onChangeValue={setSearchQuery}
                                    placeholder="केंद्राचे नाव, तारीख किंवा टीप शोधा..."
                                    inputClassName="w-full pl-9 pr-8 py-2 text-xs sm:text-sm border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                                    leftIconSize={16}
                                />
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-slate-500 mb-1">सुरुवात दिनांक (किंवा विशिष्ट तारीख)</label>
                                <input
                                    type="date"
                                    value={filterStartDate}
                                    onChange={e => setFilterStartDate(e.target.value)}
                                    title="सुरुवात दिनांक"
                                    className="w-full px-2.5 py-2 text-xs sm:text-sm border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                />
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-slate-500 mb-1">शेवट दिनांक</label>
                                <div className="flex gap-1.5">
                                    <input
                                        type="date"
                                        value={filterEndDate}
                                        onChange={e => setFilterEndDate(e.target.value)}
                                        title="शेवट दिनांक"
                                        className="flex-1 px-2.5 py-2 text-xs sm:text-sm border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                    />
                                    {(searchQuery || filterStartDate || filterEndDate) && (
                                        <button
                                            type="button"
                                            onClick={() => { setSearchQuery(''); setFilterStartDate(''); setFilterEndDate(''); }}
                                            title="फिल्टर साफ करा"
                                            className="px-2.5 py-2 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-lg hover:bg-red-100 text-xs font-bold shrink-0"
                                        >
                                            <X size={16} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Quick Date Filter Chips */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-700/70">
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 mr-1">
                            <Calendar size={12} /> झटपट दिनांक:
                        </span>
                        {[
                            { label: 'आज', start: quickTodayIso, end: quickTodayIso },
                            { label: 'काल', start: quickYesterdayIso, end: quickYesterdayIso },
                            { label: 'गेले ७ दिवस', start: quickLast7Iso, end: quickTodayIso },
                            { label: 'हा महिना', start: quickMonthStartIso, end: quickTodayIso },
                        ].map(preset => {
                            const isActive = filterStartDate === preset.start && filterEndDate === preset.end;
                            return (
                                <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => applyQuickDatePreset(preset.start, preset.end)}
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                                        isActive
                                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                            : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600 hover:bg-blue-50 dark:hover:bg-slate-700'
                                    }`}
                                >
                                    {preset.label}
                                </button>
                            );
                        })}
                        {(filterStartDate || filterEndDate) && (
                            <button
                                type="button"
                                onClick={() => { setFilterStartDate(''); setFilterEndDate(''); }}
                                className="px-2.5 py-1 rounded-full text-[11px] font-bold border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-300 hover:bg-red-100 transition"
                            >
                                सर्व तारखा
                            </button>
                        )}
                    </div>
                </div>

                {filteredPurchases.length === 0 ? (
                    <p className="text-slate-500 text-center py-8 bg-white dark:bg-slate-800 rounded-xl border dark:border-slate-700">
                        कोणतीही नोंद आढळली नाही. (No records found.)
                    </p>
                ) : (
                    <div
                        className={
                            isRecordsExpanded
                                ? 'space-y-4'
                                : 'max-h-[455px] md:max-h-[325px] overflow-y-auto overscroll-contain space-y-3 sm:space-y-4 pr-1 sm:pr-1.5 p-2 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 shadow-inner'
                        }
                    >
                        {visibleRecords.map(record => {
                            const dailyStats = computePaddyStats(record, paddyPurchases, 'daily');
                            const stats = computePaddyStats(record, paddyPurchases, 'cumulative');

                            return (
                                <div key={record.id} className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border dark:border-slate-700 overflow-hidden">
                                    <div className="p-4 flex justify-between items-start border-b dark:border-slate-700 bg-slate-50 dark:bg-slate-700/50">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2 mb-1">
                                                <h4 className="font-bold text-slate-800 dark:text-white">{record.centerName}</h4>
                                                {record.season && (
                                                    <span className="px-2 py-0.5 bg-emerald-600 text-white rounded text-xs font-bold">
                                                        {record.season}
                                                    </span>
                                                )}
                                                {record.customShareText && (
                                                    <span className="px-2 py-0.5 bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 rounded text-[10px] font-bold">
                                                        Edited Text
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">{formatDateDisplay(record.date)}</p>
                                            {record.remarks && (
                                                <p className="text-xs text-amber-700 dark:text-amber-400 mt-1 font-medium">
                                                    📝 {record.remarks}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap gap-1">
                                            <button onClick={() => { setPreviewCardRecord(record); setPreviewCardMode(defaultShareMode); }} className="p-2 text-slate-500 hover:text-indigo-600 transition" title="सिंगल कार्ड इमेज (Preview / Download JPG)">
                                                <ImageIcon size={18} />
                                            </button>
                                            <button onClick={() => handleCopy(record)} className="p-2 text-slate-500 hover:text-blue-600 transition" title="Copy Info">
                                                <Copy size={18} />
                                            </button>
                                            <button onClick={() => handleShare(record)} className="p-2 text-slate-500 hover:text-green-600 transition" title="Share Info">
                                                <Share2 size={18} />
                                            </button>
                                            {isAdminUser && (
                                                <>
                                                    <button onClick={() => handleEdit(record)} className="p-2 text-slate-500 hover:text-amber-600 transition" title="Edit Entry">
                                                        <Edit size={18} />
                                                    </button>
                                                    <button onClick={() => initiateDelete(record.id)} className="p-2 text-slate-500 hover:text-red-600 transition" title="Delete Entry">
                                                        <Trash2 size={18} />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    {/* Tier 1: Daily Entry Summary */}
                                    <div className="px-4 py-2.5 bg-amber-50/60 dark:bg-amber-900/10 border-b dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <span className="font-bold text-amber-800 dark:text-amber-300">
                                            📅 आजची खरेदी ({formatDateDisplay(record.date)}):
                                        </span>
                                        <div className="flex flex-wrap items-center gap-3 font-bold text-slate-700 dark:text-slate-300">
                                            <span>सभासद: <strong className="text-slate-900 dark:text-white">{dailyStats.totalMembers}</strong> <span className="text-[10px] text-slate-500">(आदि: {dailyStats.tribalMembers}, गैर: {dailyStats.nonTribalMembers})</span></span>
                                            <span>पोते: <strong className="text-amber-700 dark:text-amber-400">{dailyStats.totalRecBags}</strong> ({dailyStats.totalRecWeight.toFixed(2)} Qtl)</span>
                                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                [नवीन: {dailyStats.totalNew} | जुने: {dailyStats.derivedOldBags} | एकदा: {dailyStats.totalUsed}]
                                            </span>
                                        </div>
                                    </div>

                                    {/* Tier 2: Cumulative Summary up to this Date */}
                                    <div className="p-4">
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2">
                                            📊 {formatDateDisplay(record.date)} पर्यंत एकूण संचित खरेदी (Cumulative - Copy/Share साठी)
                                        </p>
                                        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs font-bold text-slate-600 dark:text-slate-300">
                                            <div>
                                                <span className="block text-[10px] text-slate-400 uppercase">Members (एकूण संचित)</span>
                                                {stats.totalMembers} <span className="text-[10px] font-normal text-slate-400">(आ:{stats.tribalMembers}/गै:{stats.nonTribalMembers})</span>
                                            </div>
                                            <div>
                                                <span className="block text-[10px] text-slate-400 uppercase">Total (एकूण संचित)</span>
                                                <span className="text-emerald-700 dark:text-emerald-400 font-black">{stats.totalRecBags} Bags</span> <span className="text-[10px] text-slate-400">/ {stats.totalRecWeight.toFixed(2)} Qtl</span>
                                            </div>
                                            <div>
                                                <span className="block text-[10px] text-blue-500 uppercase">New (नवीन)</span>
                                                {stats.totalNew} <span className="text-[10px] text-slate-400">/ {stats.totalNewW.toFixed(2)}</span>
                                            </div>
                                            <div>
                                                <span className="block text-[10px] text-blue-500 uppercase">Old (जुने)</span>
                                                {stats.derivedOldBags} <span className="text-[10px] text-slate-400">/ {stats.derivedOldWeight.toFixed(2)}</span>
                                            </div>
                                            <div>
                                                <span className="block text-[10px] text-blue-500 uppercase">Used (एकदा)</span>
                                                {stats.totalUsed} <span className="text-[10px] text-slate-400">/ {stats.totalUsedW.toFixed(2)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Text Format Popup Trigger */}
                                    <button
                                        type="button"
                                        onClick={() => toggleTextFormat(record)}
                                        className="w-full text-left px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-blue-50/70 dark:hover:bg-slate-700 transition flex items-center justify-between gap-2 border-t dark:border-slate-700"
                                    >
                                        <span className="flex items-center gap-1.5 min-w-0 truncate">
                                            <MessageSquare size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                                            <span className="truncate">
                                                टेक्स्ट पहा / एडिट करा <span className="hidden sm:inline text-slate-400 font-medium">(View &amp; Edit)</span>
                                            </span>
                                        </span>
                                        <span className="text-[11px] text-blue-600 dark:text-blue-400 font-bold whitespace-nowrap shrink-0">
                                            पॉपअप उघडा ↗
                                        </span>
                                    </button>
                                </div>
                            );
                        })}

                        {!showAllRecords && filteredPurchases.length > 100 && (
                            <button
                                onClick={() => setShowAllRecords(true)}
                                className="w-full py-2.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-white rounded-xl font-bold text-sm transition"
                            >
                                सर्व {filteredPurchases.length} नोंदी पहा (Show All Records)
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* Text View & Edit Popup Modal */}
            {activeTextRecord && (() => {
                const currentModalMode = textModeMap[activeTextRecord.id] || defaultShareMode;
                const isModalTextSaved = savedTextFeedbackId === activeTextRecord.id;
                const modalNode = (
                    <div className="fixed inset-0 z-[120] !mt-0 bg-black/65 backdrop-blur-sm flex justify-center p-3 sm:p-4 overflow-y-auto">
                        <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
                            {/* Header */}
                            <div className="px-4 py-3 sm:p-4 bg-blue-600 text-white flex justify-between items-center gap-2 shrink-0">
                                <div className="min-w-0">
                                    <h3 className="font-bold text-base sm:text-lg flex items-center gap-2 leading-snug">
                                        <MessageSquare size={18} className="shrink-0" />
                                        <span>टेक्स्ट पहा / एडिट करा</span>
                                    </h3>
                                    <p className="text-xs text-blue-100 truncate mt-0.5">
                                        {activeTextRecord.centerName} • दिनांक: {formatDateDisplay(activeTextRecord.date)}
                                        {activeTextRecord.season ? ` • हंगाम ${activeTextRecord.season}` : ''}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setExpandedTextId(null)}
                                    className="p-1.5 rounded-lg hover:bg-white/15 shrink-0 transition"
                                    aria-label="बंद करा"
                                >
                                    <X size={20} />
                                </button>
                            </div>

                            {/* Mode Switch & Reset Bar */}
                            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
                                <div className="flex rounded-lg overflow-hidden border dark:border-slate-700 bg-white dark:bg-slate-800">
                                    <button
                                        type="button"
                                        onClick={() => handleTextModeSwitch(activeTextRecord, 'cumulative')}
                                        className={`px-3 py-1.5 text-xs font-bold transition ${
                                            currentModalMode === 'cumulative'
                                                ? 'bg-emerald-600 text-white'
                                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                        }`}
                                    >
                                        एकूण संचित (Cumulative)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleTextModeSwitch(activeTextRecord, 'daily')}
                                        className={`px-3 py-1.5 text-xs font-bold transition ${
                                            currentModalMode === 'daily'
                                                ? 'bg-blue-600 text-white'
                                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                        }`}
                                    >
                                        फक्त आजची (Daily)
                                    </button>
                                </div>

                                <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                        type="button"
                                        onClick={() => setShowSectionReorderInModal(prev => !prev)}
                                        className={`px-2.5 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1 transition ${
                                            showSectionReorderInModal
                                                ? 'bg-sky-600 text-white border-sky-600'
                                                : 'dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                                        }`}
                                        title="पोते, वजन, गोदाम, शेड, उघडयावर यांचा क्रम बदला"
                                    >
                                        <ArrowUp size={12} /><ArrowDown size={12} className="-ml-1.5" /> क्रम बदला
                                    </button>
                                    {activeTextRecord.customShareText && (
                                        <span className="px-2 py-0.5 bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 rounded text-[10px] font-bold">
                                            Edited
                                        </span>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => handleResetEditedText(activeTextRecord)}
                                        className="px-2.5 py-1.5 text-xs font-bold rounded-lg border dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1 transition"
                                        title="मूळ फॉरमॅट परत आणा"
                                    >
                                        <RotateCcw size={13} /> Reset
                                    </button>
                                </div>
                            </div>

                            {/* Collapsible Section Reorder Bar */}
                            {showSectionReorderInModal && (
                                <div className="px-4 py-2.5 bg-sky-50 dark:bg-sky-950/40 border-b dark:border-slate-700 shrink-0 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[11px] font-bold text-sky-900 dark:text-sky-200">
                                            पोते, वजन, गोदाम, शेड, उघडयावर — वर/खाली सरकवा (आपोआप सेव्ह होते)
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => persistShareSectionOrder(DEFAULT_PADDY_SHARE_SECTION_ORDER, activeTextRecord)}
                                            className="text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:underline flex items-center gap-1"
                                        >
                                            <RotateCcw size={11} /> मूळ क्रम
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                                        {shareSectionOrder.map((key, idx) => (
                                            <div
                                                key={key}
                                                className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800 rounded-lg"
                                            >
                                                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                                    {idx + 1}. {PADDY_SHARE_SECTION_LABELS[key]}
                                                </span>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    <button
                                                        type="button"
                                                        disabled={idx === 0}
                                                        onClick={() => handleMoveShareSectionInModal(activeTextRecord, key, 'up')}
                                                        className="p-1 rounded border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 text-slate-700 dark:text-slate-100 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-35"
                                                        title="वर सरकवा"
                                                        aria-label={`${PADDY_SHARE_SECTION_LABELS[key]} वर सरकवा`}
                                                    >
                                                        <ArrowUp size={12} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={idx === shareSectionOrder.length - 1}
                                                        onClick={() => handleMoveShareSectionInModal(activeTextRecord, key, 'down')}
                                                        className="p-1 rounded border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 text-slate-700 dark:text-slate-100 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-35"
                                                        title="खाली सरकवा"
                                                        aria-label={`${PADDY_SHARE_SECTION_LABELS[key]} खाली सरकवा`}
                                                    >
                                                        <ArrowDown size={12} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Editable Textarea Body */}
                            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 bg-slate-100/70 dark:bg-slate-950/50">
                                <textarea
                                    value={editedTextMap[activeTextRecord.id] ?? getEffectiveText(activeTextRecord)}
                                    onChange={(e) => setEditedTextMap(prev => ({ ...prev, [activeTextRecord.id]: e.target.value }))}
                                    rows={15}
                                    className="w-full min-h-[240px] p-3 sm:p-3.5 border dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-mono text-xs sm:text-sm leading-relaxed outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                                />
                            </div>

                            {/* Sticky Footer Actions */}
                            <div className="shrink-0 px-4 py-3 bg-white dark:bg-slate-800 border-t dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                                <button
                                    type="button"
                                    onClick={() => setExpandedTextId(null)}
                                    className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm hover:bg-slate-200 dark:hover:bg-slate-600 transition"
                                >
                                    बंद करा
                                </button>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => handleSaveEditedText(activeTextRecord)}
                                        className="px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5 transition shadow-sm"
                                    >
                                        {isModalTextSaved ? <><Check size={14} /> सेव्ह झाले!</> : <><Save size={14} /> टेक्स्ट सेव्ह करा</>}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleCopy(activeTextRecord)}
                                        className="px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 transition shadow-sm"
                                    >
                                        <Copy size={14} /> कॉपी
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleShare(activeTextRecord)}
                                        className="px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition shadow-sm"
                                    >
                                        <Share2 size={14} /> शेअर
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                );
                return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
            })()}

            {/* Single Record Card Preview & Download Modal */}
            {previewCardRecord && (() => {
                const cardStats = computePaddyStats(previewCardRecord, paddyPurchases, previewCardMode);
                return (
                    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[110] backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
                        <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-lg shadow-2xl border dark:border-slate-700 overflow-hidden my-auto">
                            <div className="p-4 border-b dark:border-slate-700 flex flex-wrap justify-between items-center gap-2 bg-slate-50 dark:bg-slate-900">
                                <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2 text-base">
                                    <ImageIcon className="text-indigo-600" size={18} /> कार्ड इमेज डाउनलोड (Card Preview)
                                </h3>
                                <div className="flex items-center gap-2">
                                    <div className="flex rounded-lg overflow-hidden border dark:border-slate-600 text-xs font-bold">
                                        <button
                                            onClick={() => setPreviewCardMode('cumulative')}
                                            className={`px-2.5 py-1 ${previewCardMode === 'cumulative' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                                        >
                                            एकूण खरेदी
                                        </button>
                                        <button
                                            onClick={() => setPreviewCardMode('daily')}
                                            className={`px-2.5 py-1 ${previewCardMode === 'daily' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                                        >
                                            फक्त आजची
                                        </button>
                                    </div>
                                    <button onClick={() => setPreviewCardRecord(null)} className="text-slate-400 hover:text-red-500">
                                        <X size={22} />
                                    </button>
                                </div>
                            </div>

                            <div className="p-4 max-h-[65vh] overflow-y-auto bg-slate-100 dark:bg-slate-950">
                                <div ref={singleCardRef} className="bg-white p-5 rounded-xl border-2 border-blue-200 shadow-sm space-y-3 text-slate-900">
                                    <div className="text-center border-b-2 border-blue-500 pb-2">
                                        <h4 className="text-xl font-black text-blue-700">खरेदी केंद्र {previewCardRecord.centerName}</h4>
                                        <p className="text-sm font-bold text-slate-600">
                                            दिनांक: {formatDateDisplay(previewCardRecord.date)} | हंगाम: {previewCardRecord.season || '-'} ({previewCardMode === 'cumulative' ? 'एकूण खरेदी' : 'दैनिक'})
                                        </p>
                                    </div>

                                    <div className="border-l-4 border-orange-500 pl-3 bg-orange-50 py-2 rounded-r text-sm font-bold">
                                        <p className="text-orange-700">आदि सभासद :- {cardStats.tribalMembers}</p>
                                        <p className="text-orange-600">गैर आदि सभा :- {cardStats.nonTribalMembers}</p>
                                        <p className="text-orange-900 text-base">एकूण सभासद :- {cardStats.totalMembers}</p>
                                    </div>

                                    <div className="bg-slate-50 p-3 rounded-lg border text-sm font-bold space-y-1">
                                        <div className="flex justify-between text-blue-700"><span>• नविन पोते:</span><span>{cardStats.totalNew} ({cardStats.totalNewW.toFixed(2)} Qtl)</span></div>
                                        <div className="flex justify-between text-amber-700"><span>• जुने पोते:</span><span>{cardStats.derivedOldBags} ({cardStats.derivedOldWeight.toFixed(2)} Qtl)</span></div>
                                        <div className="flex justify-between text-purple-700"><span>• एकदा वापरलेला:</span><span>{cardStats.totalUsed} ({cardStats.totalUsedW.toFixed(2)} Qtl)</span></div>
                                    </div>

                                    <div className="border-l-4 border-green-600 pl-3 bg-green-100 py-2 rounded-r">
                                        <p className="text-lg font-black text-green-900">एकूण पोते:- {cardStats.totalRecBags} | वजन:- {cardStats.totalRecWeight.toFixed(2)} Qtl</p>
                                    </div>

                                    <div className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
                                        <div className="p-2 bg-indigo-50 rounded border border-indigo-200 text-indigo-800">
                                            <span className="block">गोदाम</span>
                                            <span className="text-sm font-black">{cardStats.totalGodown}</span>
                                            <span className="block text-[10px]">{cardStats.totalGodownW.toFixed(2)} Qtl</span>
                                        </div>
                                        <div className="p-2 bg-teal-50 rounded border border-teal-200 text-teal-800">
                                            <span className="block">शेड</span>
                                            <span className="text-sm font-black">{cardStats.totalShed}</span>
                                            <span className="block text-[10px]">{cardStats.totalShedW.toFixed(2)} Qtl</span>
                                        </div>
                                        <div className="p-2 bg-rose-50 rounded border border-rose-200 text-rose-800">
                                            <span className="block">उघड्यावर</span>
                                            <span className="text-sm font-black">{cardStats.totalOpen}</span>
                                            <span className="block text-[10px]">{cardStats.totalOpenW.toFixed(2)} Qtl</span>
                                        </div>
                                    </div>

                                    {previewCardRecord.remarks && (
                                        <div className="p-2 bg-amber-50 border border-amber-200 rounded text-xs font-bold text-amber-800">
                                            टीप: {previewCardRecord.remarks}
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="p-4 border-t dark:border-slate-700 flex gap-2 bg-slate-50 dark:bg-slate-900">
                                <button
                                    onClick={() => captureElementAsImage(singleCardRef.current, `Paddy_${previewCardRecord.centerName}_${previewCardRecord.date}`, 'jpeg')}
                                    className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-sm flex items-center justify-center gap-1.5 transition"
                                >
                                    <Download size={16} /> Download JPG
                                </button>
                                <button
                                    onClick={() => captureElementAsImage(singleCardRef.current, `Paddy_${previewCardRecord.centerName}_${previewCardRecord.date}`, 'png')}
                                    className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-sm flex items-center justify-center gap-1.5 transition"
                                >
                                    <Download size={16} /> Download PNG
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* No-Purchase / Holiday WhatsApp Message Modal */}
            {showNoPurchaseModal && (() => {
                const reasonPresets = ['', 'रविवार', 'शासकीय सुट्टी', 'सर्व्हर बंद', 'पाऊस', 'बारदाना उपलब्ध नाही'];
                const cleanHeaderPreview = (shareHeader || '_*Online खरेदी*_').replace(/[*_`]/g, '').trim();
                const previewCenter = (noPurchaseCenter || defaultCenterName || 'ईळदा').trim();
                const previewDate = formatWhatsAppDate(noPurchaseDate);
                const noPurchaseNode = (
                    <div className="fixed inset-0 z-[125] !mt-0 bg-black/65 backdrop-blur-sm flex justify-center p-3 sm:p-4 overflow-y-auto">
                        <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl w-full max-w-lg shadow-2xl border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
                            {/* Header */}
                            <div className="px-4 py-3 bg-rose-600 text-white flex justify-between items-center gap-2 shrink-0">
                                <div className="min-w-0">
                                    <h3 className="font-bold text-base sm:text-lg flex items-center gap-2 leading-snug">
                                        <CalendarOff size={18} className="shrink-0" />
                                        <span>खरेदी बंद WhatsApp मेसेज</span>
                                    </h3>
                                    <p className="text-xs text-rose-100 mt-0.5">
                                        ज्या दिवशी धान खरेदी बंद असेल तेव्हा पाठवण्याचा छोटा मेसेज
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowNoPurchaseModal(false)}
                                    className="p-1.5 rounded-lg hover:bg-white/15 shrink-0 transition"
                                    aria-label="बंद करा"
                                >
                                    <X size={20} />
                                </button>
                            </div>

                            {/* Body */}
                            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
                                {/* Message Template Switcher */}
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                                        मेसेज नमुना निवडा
                                    </label>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => syncNoPurchaseText(noPurchaseDate, noPurchaseCenter, noPurchaseReason, 'office', noPurchaseDayWord)}
                                            className={`px-3 py-2 rounded-lg border text-xs font-bold transition ${
                                                noPurchaseTemplate === 'office'
                                                    ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            ऑफिस / ग्रुप मेसेज (३ ओळी)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const d = new Date();
                                                if (noPurchaseDayWord === 'उद्या') d.setDate(d.getDate() + 1);
                                                const autoDate = format(d, 'yyyy-MM-dd');
                                                syncNoPurchaseText(autoDate, noPurchaseCenter, noPurchaseReason, 'farmer_kata_band', noPurchaseDayWord);
                                            }}
                                            className={`px-3 py-2 rounded-lg border text-xs font-bold transition ${
                                                noPurchaseTemplate === 'farmer_kata_band'
                                                    ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            शेतकरी सूचना (काटा बंद)
                                        </button>
                                    </div>
                                </div>

                                {noPurchaseTemplate === 'farmer_kata_band' && (
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">वेळ:</span>
                                        {(['उद्या', 'आज'] as const).map(dw => (
                                            <button
                                                key={dw}
                                                type="button"
                                                onClick={() => {
                                                    const d = new Date();
                                                    if (dw === 'उद्या') d.setDate(d.getDate() + 1);
                                                    const autoDate = format(d, 'yyyy-MM-dd');
                                                    syncNoPurchaseText(autoDate, noPurchaseCenter, noPurchaseReason, noPurchaseTemplate, dw);
                                                }}
                                                className={`px-3 py-1 rounded-full border text-xs font-bold transition ${
                                                    noPurchaseDayWord === dw
                                                        ? 'bg-amber-600 text-white border-amber-600'
                                                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                                }`}
                                            >
                                                {dw}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                                            दिनांक
                                        </label>
                                        <div className="relative flex items-center">
                                            <input
                                                type="date"
                                                value={noPurchaseDate}
                                                onChange={(e) => syncNoPurchaseText(e.target.value, noPurchaseCenter, noPurchaseReason)}
                                                className="date-input-with-custom-icon w-full p-2 pr-10 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-bold [color-scheme:light] dark:[color-scheme:dark]"
                                            />
                                            <button
                                                type="button"
                                                onClick={e => {
                                                    const inputEl = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                                                    if (inputEl?.showPicker) {
                                                        inputEl.showPicker();
                                                    } else {
                                                        inputEl?.focus();
                                                    }
                                                }}
                                                className="absolute right-1.5 p-1 rounded-md bg-rose-50 hover:bg-rose-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-rose-700 dark:text-rose-200 transition"
                                                title="कॅलेंडरमधून दिनांक निवडा"
                                                aria-label="खरेदी बंद दिनांक कॅलेंडर उघडा"
                                            >
                                                <Calendar size={15} />
                                            </button>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                                            खरेदी केंद्राचे नाव
                                        </label>
                                        <input
                                            type="text"
                                            value={noPurchaseCenter}
                                            onChange={(e) => syncNoPurchaseText(noPurchaseDate, e.target.value, noPurchaseReason)}
                                            placeholder="उदा. ईळदा"
                                            className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-bold"
                                        />
                                    </div>
                                </div>

                                {uniqueCenters.length > 1 && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {uniqueCenters.map(c => (
                                            <button
                                                key={c}
                                                type="button"
                                                onClick={() => syncNoPurchaseText(noPurchaseDate, c, noPurchaseReason)}
                                                className={`text-[11px] px-2.5 py-0.5 rounded-full border font-bold transition ${
                                                    noPurchaseCenter === c
                                                        ? 'bg-rose-100 border-rose-400 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200'
                                                        : 'bg-slate-50 border-slate-200 text-slate-600 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300'
                                                }`}
                                            >
                                                {c}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {/* Optional Reason */}
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                                        कारण (ऐच्छिक — रिकामे ठेवल्यास साधा ३ ओळींचा मेसेज राहील)
                                    </label>
                                    <div className="flex flex-wrap gap-1.5 mb-2">
                                        {reasonPresets.map(preset => (
                                            <button
                                                key={preset || 'none'}
                                                type="button"
                                                onClick={() => syncNoPurchaseText(noPurchaseDate, noPurchaseCenter, preset)}
                                                className={`text-[11px] px-2.5 py-1 rounded-full border font-bold transition ${
                                                    noPurchaseReason === preset
                                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                                        : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                                }`}
                                            >
                                                {preset || 'साधा मेसेज'}
                                            </button>
                                        ))}
                                    </div>
                                    <input
                                        type="text"
                                        value={noPurchaseReason}
                                        onChange={(e) => syncNoPurchaseText(noPurchaseDate, noPurchaseCenter, e.target.value)}
                                        placeholder="इतर कारण लिहा (ऐच्छिक)..."
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs sm:text-sm"
                                    />
                                </div>

                                {/* WhatsApp Style Live Bubble Preview */}
                                <div className="p-3 rounded-xl bg-[#efeae2] dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700">
                                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1.5">
                                        WhatsApp Preview
                                    </div>
                                    <div className="inline-block max-w-full bg-[#d9fdd3] text-slate-900 rounded-xl rounded-tr-none px-3 py-2 shadow-sm border border-emerald-200/70 space-y-0.5 text-sm leading-snug">
                                        {noPurchaseTemplate === 'farmer_kata_band' ? (
                                            <div>{noPurchaseText}</div>
                                        ) : (
                                            <>
                                                <div className="font-extrabold italic">{cleanHeaderPreview}</div>
                                                <div>
                                                    <span className="inline-block px-1.5 py-0.5 rounded bg-black/5 font-mono text-[13px]">
                                                        खरेदी केंद्राचे नाव:-{previewCenter}
                                                    </span>
                                                </div>
                                                <div>दिनांक:- {previewDate} ला खरेदी नाही</div>
                                                {noPurchaseReason.trim() && (
                                                    <div className="text-xs text-slate-700 pt-0.5">कारण:- {noPurchaseReason.trim()}</div>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>

                                {/* Editable Raw Text */}
                                <div>
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                            मेसेज टेक्स्ट (आवश्यक असल्यास बदला)
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() => syncNoPurchaseText(noPurchaseDate, noPurchaseCenter, noPurchaseReason)}
                                            className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                                        >
                                            <RotateCcw size={11} /> रिसेट
                                        </button>
                                    </div>
                                    <textarea
                                        value={noPurchaseText}
                                        onChange={(e) => setNoPurchaseText(e.target.value)}
                                        rows={4}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-mono text-xs sm:text-sm leading-relaxed outline-none focus:ring-2 focus:ring-rose-500"
                                    />
                                </div>
                            </div>

                            {/* Footer Actions */}
                            <div className="shrink-0 px-4 py-3 bg-slate-50 dark:bg-slate-900 border-t dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowNoPurchaseModal(false)}
                                    className="px-3 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm hover:bg-slate-300 dark:hover:bg-slate-600 transition"
                                >
                                    बंद करा
                                </button>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={handleCopyNoPurchase}
                                        className="px-3 py-2 text-xs sm:text-sm font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 transition shadow-sm"
                                    >
                                        <Copy size={14} /> कॉपी
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleWhatsAppNoPurchase}
                                        className="px-3 py-2 text-xs sm:text-sm font-bold rounded-lg bg-green-600 hover:bg-green-700 text-white flex items-center gap-1.5 transition shadow-sm"
                                    >
                                        <Send size={14} /> WhatsApp
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleShareNoPurchase}
                                        className="px-3 py-2 text-xs sm:text-sm font-bold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-1.5 transition shadow-sm"
                                    >
                                        <Share2 size={14} /> शेअर
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                );
                return typeof document !== 'undefined' ? createPortal(noPurchaseNode, document.body) : noPurchaseNode;
            })()}

            {/* Delete Confirmation Modal */}
            {showDeleteModal && (
                <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[110] backdrop-blur-sm p-4">
                    <div className="bg-white dark:bg-slate-800 rounded-xl p-5 w-full max-w-sm shadow-2xl border border-red-100 dark:border-red-900 animate-fade-in-up">
                        <div className="text-center mb-3">
                            <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-3 text-red-600">
                                <ShieldCheck size={32} />
                            </div>
                            <h3 className="text-xl font-bold text-slate-800 dark:text-white">Security Check</h3>
                            <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">
                                {shiftToDelete
                                    ? `${shiftToDelete.bags} पोती (${PADDY_LOCATION_LABELS_MR[shiftToDelete.fromLocation]} → ${PADDY_LOCATION_LABELS_MR[shiftToDelete.toLocation]}) ही स्थलांतर नोंद काढण्यासाठी Admin Security PIN टाका.`
                                    : 'ही नोंद काढून टाकण्यासाठी Security PIN टाका.'}
                            </p>
                        </div>

                        <div className="space-y-4">
                            <input
                                type="password"
                                autoFocus
                                className="w-full p-3 text-center text-2xl tracking-widest border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-red-500 outline-none"
                                placeholder="PIN"
                                maxLength={4}
                                value={deletePin}
                                onChange={e => setDeletePin(e.target.value)}
                            />

                            {deleteError && <p className="text-red-500 text-center text-sm font-medium">{deleteError}</p>}

                            <div className="flex gap-3">
                                <button
                                    onClick={() => {
                                        setShowDeleteModal(false);
                                        setShiftToDelete(null);
                                        setRecordToDelete(null);
                                    }}
                                    className="flex-1 py-2 border dark:border-slate-600 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={confirmDelete}
                                    className="flex-1 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-bold"
                                >
                                    Delete
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {/* Stock Shift Modal (Godown / Shed / Open transfers without altering past purchases) */}
            {showShiftModal && createPortal(
                <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border dark:border-slate-700 w-full max-w-lg max-h-[92vh] overflow-y-auto">
                        <div className="p-4 border-b dark:border-slate-700 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-800 z-10">
                            <div>
                                <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2 text-sm sm:text-base">
                                    <ArrowLeftRight size={18} className="text-indigo-600" /> साठा स्थलांतर (Stock Shift)
                                </h3>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    जुन्या खरेदी नोंदी न बदलता फक्त भौतिक साठ्याची जागा बदला ({currentSeasonCode || 'All'})
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowShiftModal(false)}
                                className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg transition"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="p-4 space-y-4">
                            {/* Current Net Stock Strip */}
                            <div className="grid grid-cols-3 gap-2 text-center">
                                {(['godown', 'shed', 'open'] as PaddyStorageLocation[]).map(loc => {
                                    const val = currentStocks[loc];
                                    const cap = loc === 'godown' ? godownCapacity : loc === 'shed' ? shedCapacity : 0;
                                    const st = cap > 0 ? getCapacityStatus(val, cap) : null;
                                    return (
                                        <div
                                            key={loc}
                                            className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700"
                                        >
                                            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                                {PADDY_LOCATION_LABELS_MR[loc]}
                                            </div>
                                            <div className="text-sm font-black text-slate-800 dark:text-white font-mono">
                                                {val.toLocaleString()}
                                            </div>
                                            {st && (
                                                <div className={`text-[9px] font-bold ${st.isOver ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                                    {st.isOver ? `+${st.over} जास्त` : `Free: ${st.free}`}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            {/* New Shift Form */}
                            <div className="bg-indigo-50/50 dark:bg-indigo-950/20 rounded-xl border border-indigo-200/70 dark:border-indigo-900/60 p-3 space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                            स्थलांतर दिनांक
                                        </label>
                                        <div className="relative flex items-center">
                                            <input
                                                ref={shiftDateRef}
                                                type="date"
                                                value={shiftDate}
                                                onChange={e => setShiftDate(e.target.value)}
                                                className="date-input-with-custom-icon w-full pl-2.5 pr-8 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-white"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => shiftDateRef.current?.showPicker?.()}
                                                className="absolute right-2 text-slate-500 hover:text-indigo-600"
                                                aria-label="दिनांक निवडा"
                                            >
                                                <Calendar size={14} />
                                            </button>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                            पोती संख्या {Number(shiftBags) > 0 && (
                                                <span className="text-indigo-600 dark:text-indigo-400 font-mono">
                                                    ({(Number(shiftBags) * bagWeightQtl).toFixed(2)} Qtl)
                                                </span>
                                            )}
                                        </label>
                                        <input
                                            type="number"
                                            min={1}
                                            value={shiftBags}
                                            onChange={e => setShiftBags(e.target.value === '' ? '' : Number(e.target.value))}
                                            placeholder="उदा. 200"
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-white"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                                    <div>
                                        <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                            कुठून (From)
                                        </label>
                                        <select
                                            value={shiftFrom}
                                            onChange={e => setShiftFrom(e.target.value as PaddyStorageLocation)}
                                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-white"
                                        >
                                            {(['open', 'shed', 'godown'] as PaddyStorageLocation[]).map(loc => (
                                                <option key={loc} value={loc}>
                                                    {PADDY_LOCATION_LABELS_MR[loc]} ({currentStocks[loc]})
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShiftFrom(shiftTo);
                                            setShiftTo(shiftFrom);
                                        }}
                                        className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-indigo-600 hover:bg-indigo-50 transition"
                                        title="अदलाबदल करा"
                                    >
                                        <ArrowLeftRight size={14} />
                                    </button>

                                    <div>
                                        <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                            कुठे (To)
                                        </label>
                                        <select
                                            value={shiftTo}
                                            onChange={e => setShiftTo(e.target.value as PaddyStorageLocation)}
                                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-white"
                                        >
                                            {(['godown', 'shed', 'open'] as PaddyStorageLocation[]).map(loc => (
                                                <option key={loc} value={loc}>
                                                    {PADDY_LOCATION_LABELS_MR[loc]} ({currentStocks[loc]})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                        टीप / कारण (ऐच्छिक)
                                    </label>
                                    <input
                                        type="text"
                                        value={shiftRemarks}
                                        onChange={e => setShiftRemarks(e.target.value)}
                                        placeholder="उदा. शेडमध्ये रिकामी जागा असल्याने उघड्यावरून हलवले"
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-white"
                                    />
                                </div>

                                <button
                                    type="button"
                                    onClick={handleSaveStockShift}
                                    className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
                                >
                                    <Save size={14} /> स्थलांतर जतन करा (Cloud Sync)
                                </button>
                            </div>

                            {/* Season Shift History */}
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                                        स्थलांतर इतिहास ({currentStocks.seasonShifts.length})
                                    </h4>
                                    {currentStocks.totalShiftBags > 0 && (
                                        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                                            एकूण हलवलेली: {currentStocks.totalShiftBags.toLocaleString()} पोती
                                        </span>
                                    )}
                                </div>
                                {currentStocks.seasonShifts.length === 0 ? (
                                    <div className="p-4 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-900/40 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                                        या हंगामात अद्याप कोणतीही स्थलांतर नोंद नाही.
                                    </div>
                                ) : (
                                    <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                                        {currentStocks.seasonShifts.map(s => (
                                            <div
                                                key={s.id}
                                                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap font-bold text-slate-800 dark:text-white">
                                                        <span>{PADDY_LOCATION_LABELS_MR[s.fromLocation]}</span>
                                                        <span className="text-indigo-600">→</span>
                                                        <span>{PADDY_LOCATION_LABELS_MR[s.toLocation]}</span>
                                                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-mono text-[10px]">
                                                            {s.bags} पोती ({s.weightQtl.toFixed(2)} Qtl)
                                                        </span>
                                                    </div>
                                                    <div className="text-[10px] text-slate-500 mt-0.5">
                                                        दि. {formatWhatsAppDate(s.date)}
                                                        {s.remarks ? ` • ${s.remarks}` : ''}
                                                    </div>
                                                </div>
                                                {currentAccess?.canEdit !== false && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteStockShift(s)}
                                                        className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg shrink-0"
                                                        title="नोंद काढा"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};

export default PaddyPurchase;
