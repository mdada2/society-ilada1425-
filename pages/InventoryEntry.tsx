import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import StickyPageHeader from '../components/StickyPageHeader';
import { format } from 'date-fns';
import {
    PackagePlus, Save, Trash2, Edit, X, Archive, History,
    ShieldCheck, Calendar, Warehouse, Package, Truck, ArrowRightLeft
} from 'lucide-react';
import { GunnyInwardSource, InventoryAdjustment } from '../types';
import {
    computePaddyStockSummary,
    doesAdjustmentMatchSeason,
    getAdjustmentSignedDelta,
    getSeasonCodeForDate
} from '../utils/paddyStockUtils';

const ITEM_LABELS: Record<InventoryAdjustment['item'], string> = {
    NewBags: 'नवीन पोती (New Bags)',
    OldBags: 'जुनी पोती (Old Bags)',
    UsedOnceBags: 'एकदा वापरलेली पोती (Used Once)',
    DamagedBags: 'फाटका निरोपयोगी बारदाना (Torn/Unusable)',
    PaddyGodown: 'गोडाऊन धान (Paddy in Godown)',
    PaddyShed: 'शेड धान (Paddy in Shed)',
    PaddyOpen: 'उघड्यावरील धान (Paddy in Open)',
};

const INWARD_SOURCE_LABELS: Record<GunnyInwardSource, string> = {
    procurement_center: 'खरेदी केंद्र स्तरावर',
    govt_supplied: 'शासनाकडील पुरविलेला बारदाना',
    ho_etender: 'प्रधान कार्यालय खरेदी (ई-टेंडर)',
    milling_center: 'भरडाई केंद्राकडून अंतर्गत आवक',
    rice_mill: 'राईसमिल कडून अंतर्गत आवक',
};

const TYPE_LABELS: Record<InventoryAdjustment['type'], string> = {
    NewStock: 'नवीन आवक (New Stock)',
    OpeningStock: 'प्रारंभिक साठा (Opening Stock)',
    Damage: 'नुकसान / घट (Damage / Loss)',
    Correction: 'दुरुस्ती (Correction)',
};

const InventoryEntry = () => {
    const {
        inventoryAdjustments, addInventoryAdjustment, updateInventoryAdjustment, deleteInventoryAdjustment,
        paddyPurchases, dispatches, paddySeasons, getActiveSeason, settings, currentAccess
    } = useApp();
    const isAdminUser = currentAccess?.isAdmin !== false;
    const activeSeason = getActiveSeason();
    const activeSeasonCode = activeSeason?.code || '';
    const bagWeightQtl = settings.paddySettings?.bagWeightQtl || 0.40;

    // Summary & History season filters
    const [summarySeason, setSummarySeason] = useState<string>('all');
    const [historySeasonFilter, setHistorySeasonFilter] = useState<string>('all');

    // Delete Security State
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [recordToDelete, setRecordToDelete] = useState<string | null>(null);
    const [deletePin, setDeletePin] = useState('');
    const [deleteError, setDeleteError] = useState('');

    // Form State
    const [entryMode, setEntryMode] = useState<'normal' | 'transfer_damaged'>('normal');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
    const [season, setSeason] = useState<string>(activeSeasonCode);
    const [type, setType] = useState<InventoryAdjustment['type']>('NewStock');
    const [correctionDirection, setCorrectionDirection] = useState<'add' | 'deduct'>('add');
    const [item, setItem] = useState<InventoryAdjustment['item']>('NewBags');
    const [quantity, setQuantity] = useState<number | ''>(0);
    const [weight, setWeight] = useState<number | ''>(0);
    const [reason, setReason] = useState('');
    const [truckNumber, setTruckNumber] = useState('');
    const [sourceName, setSourceName] = useState('');
    const [inwardSource, setInwardSource] = useState<GunnyInwardSource | ''>('');
    const [bagConditionLabel, setBagConditionLabel] = useState('');

    // Damaged Transfer Form State
    const [transferFromItem, setTransferFromItem] = useState<'OldBags' | 'UsedOnceBags' | 'NewBags'>('OldBags');
    const [transferQty, setTransferQty] = useState<number | ''>(0);
    const [transferNote, setTransferNote] = useState('');

    const isPaddyItem = item === 'PaddyGodown' || item === 'PaddyShed' || item === 'PaddyOpen';
    const isGunnyItem = !isPaddyItem;
    const damagedBagsTotal = useMemo(() => {
        return inventoryAdjustments
            .filter(a => a.item === 'DamagedBags' && doesAdjustmentMatchSeason(a, summarySeason, paddySeasons))
            .reduce((sum, a) => sum + getAdjustmentSignedDelta(a).bags, 0);
    }, [inventoryAdjustments, summarySeason, paddySeasons]);
    const suggestedWeight = useMemo(() => {
        if (!isPaddyItem || !quantity) return 0;
        return Number((Number(quantity) * bagWeightQtl).toFixed(2));
    }, [isPaddyItem, quantity, bagWeightQtl]);

    const stockSummary = useMemo(() => {
        return computePaddyStockSummary({
            paddyPurchases,
            dispatches,
            inventoryAdjustments,
            paddySeasons,
            seasonCode: summarySeason,
        });
    }, [paddyPurchases, dispatches, inventoryAdjustments, paddySeasons, summarySeason]);

    const filteredHistory = useMemo(() => {
        return [...inventoryAdjustments]
            .filter(a => doesAdjustmentMatchSeason(a, historySeasonFilter, paddySeasons))
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    }, [inventoryAdjustments, historySeasonFilter, paddySeasons]);

    const resetForm = () => {
        setEditingId(null);
        setDate(format(new Date(), 'yyyy-MM-dd'));
        setSeason(activeSeasonCode);
        setType('NewStock');
        setCorrectionDirection('add');
        setItem('NewBags');
        setQuantity(0);
        setWeight(0);
        setReason('');
        setTruckNumber('');
        setSourceName('');
        setInwardSource('');
        setBagConditionLabel('');
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        const effectiveSeason = (season || '').trim() || activeSeasonCode || getSeasonCodeForDate(date, paddySeasons);
        const existingRecord = editingId ? inventoryAdjustments.find(a => a.id === editingId) : undefined;
        const cleanTruck = truckNumber.trim().toUpperCase();
        const cleanSource = sourceName.trim();
        const cleanBagLabel = bagConditionLabel.trim();

        const record: InventoryAdjustment = {
            id: editingId || Date.now().toString(),
            date,
            ...(effectiveSeason ? { season: effectiveSeason } : {}),
            type,
            ...(type === 'Correction' ? { correctionDirection } : {}),
            item,
            quantity: Math.abs(Number(quantity) || 0),
            weight: isPaddyItem && weight ? Math.abs(Number(weight)) : (weight ? Math.abs(Number(weight)) : undefined),
            reason: reason.trim(),
            timestamp: existingRecord?.timestamp || Date.now(),
            ...(isGunnyItem && cleanTruck ? { truckNumber: cleanTruck } : {}),
            ...(isGunnyItem && cleanSource ? { sourceName: cleanSource } : {}),
            ...(isGunnyItem && inwardSource ? { inwardSource } : {}),
            ...(isGunnyItem && cleanBagLabel ? { bagConditionLabel: cleanBagLabel } : {}),
        };

        if (editingId) updateInventoryAdjustment(record);
        else addInventoryAdjustment(record);
        resetForm();
        alert("Inventory Adjustment Saved!");
    };

    const handleDamagedTransferSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const qty = Math.abs(Number(transferQty) || 0);
        if (qty <= 0) {
            alert('कृपया फाटक्यात वर्ग करायची पोती संख्या (0 पेक्षा जास्त) टाका.');
            return;
        }
        const effectiveSeason = (season || '').trim() || activeSeasonCode || getSeasonCodeForDate(date, paddySeasons);
        const now = Date.now();
        const grpId = `tr_${now}`;
        const noteText = transferNote.trim() || `${ITEM_LABELS[transferFromItem]} मधून फाटक्यात वर्ग`;
        const conditionLabel =
            transferFromItem === 'UsedOnceBags'
                ? 'एकदा वापरलेला फाटका'
                : transferFromItem === 'NewBags'
                ? 'नविन SBT फाटका'
                : 'जुना फाटका';

        const deductRecord: InventoryAdjustment = {
            id: `${grpId}_out`,
            date,
            ...(effectiveSeason ? { season: effectiveSeason } : {}),
            type: 'Correction',
            correctionDirection: 'deduct',
            item: transferFromItem,
            quantity: qty,
            reason: noteText,
            isInternalTransfer: true,
            transferGroupId: grpId,
            timestamp: now,
        };

        const damagedRecord: InventoryAdjustment = {
            id: `${grpId}_in`,
            date,
            ...(effectiveSeason ? { season: effectiveSeason } : {}),
            type: 'Correction',
            correctionDirection: 'add',
            item: 'DamagedBags',
            quantity: qty,
            bagConditionLabel: conditionLabel,
            reason: noteText,
            isInternalTransfer: true,
            transferGroupId: grpId,
            timestamp: now + 1,
        };

        addInventoryAdjustment(deductRecord);
        addInventoryAdjustment(damagedRecord);
        setTransferQty(0);
        setTransferNote('');
        alert(`${qty} पोती '${conditionLabel}' मध्ये अचूक वर्ग केली आहेत (एकूण बारदाना बदल: 0)!`);
    };

    const handleEdit = (record: InventoryAdjustment) => {
        setEntryMode('normal');
        setEditingId(record.id);
        setDate(record.date);
        setSeason(record.season || getSeasonCodeForDate(record.date, paddySeasons) || activeSeasonCode);
        setType(record.type);
        setCorrectionDirection(record.correctionDirection || 'add');
        setItem(record.item);
        setQuantity(Math.abs(Number(record.quantity) || 0));
        setWeight(record.weight ? Math.abs(Number(record.weight)) : 0);
        setReason(record.reason || '');
        setTruckNumber(record.truckNumber || '');
        setSourceName(record.sourceName || '');
        setInwardSource(record.inwardSource || '');
        setBagConditionLabel(record.bagConditionLabel || '');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const initiateDelete = (id: string) => {
        setRecordToDelete(id);
        setDeletePin('');
        setDeleteError('');
        setShowDeleteModal(true);
    };

    const confirmDelete = () => {
        if (deletePin === (settings.securityPin || '1234') && recordToDelete) {
            deleteInventoryAdjustment(recordToDelete);
            setShowDeleteModal(false);
            setRecordToDelete(null);
        } else {
            setDeleteError("चुकीचा पिन! (Incorrect PIN)");
        }
    };

    return (
        <div className="p-4 md:p-6 pb-24 space-y-5">
            <StickyPageHeader
                className="-mx-4 md:-mx-6 px-4 md:px-6 -mt-4 md:-mt-6 pt-3 md:pt-4 pb-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2"
                scrolledClassName="bg-slate-50/75 dark:bg-slate-900/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
            >
                <h2 className="text-xl sm:text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                    <PackagePlus className="text-emerald-600 shrink-0" /> Inventory Entry (स्टॉक नोंदणी)
                </h2>
                {activeSeason && (
                    <div className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs">
                        <Calendar size={14} className="text-emerald-600 dark:text-emerald-400" />
                        <span className="font-bold text-slate-600 dark:text-slate-300">सध्याचा हंगाम:</span>
                        <span className="px-2 py-0.5 bg-emerald-600 text-white rounded font-bold">{activeSeason.code}</span>
                        <span className="text-slate-500 dark:text-slate-400">{activeSeason.name}</span>
                    </div>
                )}
            </StickyPageHeader>

            {/* Live Stock & Gunny Bag Summary */}
            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border dark:border-slate-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b dark:border-slate-700 pb-2">
                    <div className="flex flex-wrap items-center gap-2 font-bold text-slate-700 dark:text-slate-200 text-sm">
                        <Warehouse size={16} className="text-emerald-600" />
                        <span>सध्याचा प्रत्यक्ष साठा गोषवारा (Live Stock Summary)</span>
                        {damagedBagsTotal !== 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 text-[11px] font-bold">
                                फाटका निरोपयोगी: {damagedBagsTotal.toLocaleString()}
                            </span>
                        )}
                    </div>
                    {paddySeasons.length > 0 && (
                        <select
                            value={summarySeason}
                            onChange={e => setSummarySeason(e.target.value)}
                            className="px-2.5 py-1 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold"
                        >
                            <option value="all">सर्व हंगाम (एकूण प्रत्यक्ष साठा)</option>
                            {paddySeasons.map(s => (
                                <option key={s.id} value={s.code}>{s.code} - {s.name}</option>
                            ))}
                        </select>
                    )}
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/60">
                        <div className="flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                            <Package size={14} /> नवीन रिकामी पोती
                        </div>
                        <div className="text-lg font-black text-slate-800 dark:text-white">
                            {stockSummary.gunnyBags.newBags.remainingEmpty.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            जमा: {stockSummary.gunnyBags.newBags.receivedNet} | वापर: {stockSummary.gunnyBags.newBags.usedInPurchase}
                        </div>
                    </div>

                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/60">
                        <div className="flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300 mb-1">
                            <Package size={14} /> जुनी रिकामी पोती
                        </div>
                        <div className="text-lg font-black text-slate-800 dark:text-white">
                            {stockSummary.gunnyBags.oldBags.remainingEmpty.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            जमा: {stockSummary.gunnyBags.oldBags.receivedNet} | वापर: {stockSummary.gunnyBags.oldBags.usedInPurchase}
                        </div>
                    </div>

                    <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/60">
                        <div className="flex items-center gap-1 font-bold text-blue-700 dark:text-blue-300 mb-1">
                            <Package size={14} /> एकदा वापरलेली पोती
                        </div>
                        <div className="text-lg font-black text-slate-800 dark:text-white">
                            {stockSummary.gunnyBags.usedOnceBags.remainingEmpty.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            जमा: {stockSummary.gunnyBags.usedOnceBags.receivedNet} | वापर: {stockSummary.gunnyBags.usedOnceBags.usedInPurchase}
                        </div>
                    </div>

                    <div className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800/60">
                        <div className="flex items-center gap-1 font-bold text-indigo-700 dark:text-indigo-300 mb-1">
                            <Warehouse size={14} /> एकूण शिल्लक धान
                        </div>
                        <div className="text-lg font-black text-slate-800 dark:text-white">
                            {stockSummary.closingTotal.bags.toLocaleString()} पोती
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold">
                            {stockSummary.closingTotal.weight.toFixed(2)} Qtl (G:{stockSummary.godown.bags} | S:{stockSummary.shed.bags} | O:{stockSummary.open.bags})
                        </div>
                    </div>
                </div>
            </div>

            {/* Entry Form */}
            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border dark:border-slate-700">
                <div className="flex flex-wrap justify-between items-center gap-3 mb-4 pb-3 border-b dark:border-slate-700">
                    <h3 className="font-bold text-lg text-slate-700 dark:text-white">
                        {editingId
                            ? "Edit Entry (नोंद बदला)"
                            : entryMode === 'transfer_damaged'
                            ? "चांगल्या बारदान्यातून फाटक्यात वर्ग करा (Transfer)"
                            : "New Stock Entry (नवीन स्टॉक/ॲडजस्टमेंट)"}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                        {!editingId && (
                            <div className="flex rounded-lg overflow-hidden border dark:border-slate-600 text-xs font-bold">
                                <button
                                    type="button"
                                    onClick={() => setEntryMode('normal')}
                                    className={`px-3 py-1.5 transition ${
                                        entryMode === 'normal'
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                    }`}
                                >
                                    सामान्य नोंद
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setEntryMode('transfer_damaged')}
                                    className={`px-3 py-1.5 flex items-center gap-1 transition ${
                                        entryMode === 'transfer_damaged'
                                            ? 'bg-rose-600 text-white'
                                            : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                    }`}
                                >
                                    <ArrowRightLeft size={13} /> फाटक्यात वर्ग (Transfer)
                                </button>
                            </div>
                        )}
                        {editingId && (
                            <button onClick={resetForm} className="text-sm text-red-500 hover:underline flex items-center gap-1 font-bold">
                                <X size={14} /> Cancel Edit
                            </button>
                        )}
                    </div>
                </div>

                {!editingId && entryMode === 'transfer_damaged' ? (
                    <form onSubmit={handleDamagedTransferSubmit} className="space-y-4">
                        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                            <b>दुहेरी मोजणी संरक्षण:</b> येथे एकदाच संख्या भरल्यास चांगल्या बारदान्यातून <b>वजा (-)</b> आणि <b>फाटका निरोपयोगी</b> मध्ये <b>जमा (+)</b> अशा दोन्ही नोंदी आपोआप होतात. ही अंतर्गत नोंद <b>"ग" नमुना आवक सपोर्टिंग</b> शीटमध्ये बाहेरचा ट्रक म्हणून दिसणार नाही.
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div>
                                <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">दिनांक (Date)</label>
                                <div className="relative flex items-center">
                                    <input
                                        type="date"
                                        required
                                        value={date}
                                        onChange={e => setDate(e.target.value)}
                                        className="date-input-with-custom-icon w-full p-2 pr-10 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white [color-scheme:light] dark:[color-scheme:dark]"
                                    />
                                    <button
                                        type="button"
                                        onClick={e => {
                                            const inputEl = e.currentTarget.previousElementSibling as HTMLInputElement | null;
                                            if (inputEl?.showPicker) inputEl.showPicker();
                                            else inputEl?.focus();
                                        }}
                                        className="absolute right-1.5 p-1.5 rounded bg-rose-50 hover:bg-rose-100 dark:bg-slate-600 dark:hover:bg-slate-500 text-rose-700 dark:text-rose-200 transition"
                                        title="कॅलेंडरमधून दिनांक निवडा"
                                        aria-label="दिनांक कॅलेंडर उघडा"
                                    >
                                        <Calendar size={15} />
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">हंगाम (Season)</label>
                                {paddySeasons.length > 0 ? (
                                    <select
                                        value={season}
                                        onChange={e => setSeason(e.target.value)}
                                        className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold"
                                    >
                                        <option value="">-- हंगाम निवडा --</option>
                                        {paddySeasons.map(s => (
                                            <option key={s.id} value={s.code}>
                                                {s.code} - {s.name}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <input
                                        type="text"
                                        value={season}
                                        onChange={e => setSeason(e.target.value.toUpperCase())}
                                        placeholder="उदा. 26K"
                                        className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white uppercase"
                                    />
                                )}
                            </div>

                            <div>
                                <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">कोणत्या बारदान्यातून?</label>
                                <select
                                    value={transferFromItem}
                                    onChange={e => setTransferFromItem(e.target.value as 'OldBags' | 'UsedOnceBags' | 'NewBags')}
                                    className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold"
                                >
                                    <option value="OldBags">जुनी योग्य पोती (Old Bags)</option>
                                    <option value="UsedOnceBags">एकदा वापरलेली पोती (Used Once)</option>
                                    <option value="NewBags">नवीन SBT पोती (New Bags)</option>
                                </select>
                            </div>

                            <div>
                                <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">फाटलेली पोती संख्या</label>
                                <input
                                    type="number"
                                    min="1"
                                    required
                                    value={transferQty || ''}
                                    onChange={e => setTransferQty(Number(e.target.value))}
                                    placeholder="उदा. 500"
                                    className="w-full p-2 border border-rose-400 dark:border-rose-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-bold"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">कारण / टिप्पणी (ऐच्छिक)</label>
                            <input
                                type="text"
                                value={transferNote}
                                onChange={e => setTransferNote(e.target.value)}
                                placeholder="उदा. प्रत्यक्ष मोजणीदरम्यान फाटलेली पोती आढळली..."
                                className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm"
                            />
                        </div>

                        {Number(transferQty) > 0 && (
                            <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 text-xs font-bold">
                                <span className="px-2.5 py-1 rounded bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
                                    {ITEM_LABELS[transferFromItem]}: -{Math.abs(Number(transferQty))}
                                </span>
                                <ArrowRightLeft size={14} className="text-slate-400" />
                                <span className="px-2.5 py-1 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                                    फाटका निरोपयोगी ({transferFromItem === 'UsedOnceBags' ? 'एकदा वापरलेला फाटका' : transferFromItem === 'NewBags' ? 'नविन SBT फाटका' : 'जुना फाटका'}): +{Math.abs(Number(transferQty))}
                                </span>
                                <span className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                                    एकूण बारदाना बदल: 0
                                </span>
                            </div>
                        )}

                        <button type="submit" className="w-full bg-rose-600 hover:bg-rose-700 text-white py-3 rounded-lg font-bold transition flex items-center justify-center gap-2 shadow-lg">
                            <ArrowRightLeft size={18} /> फाटक्यात वर्ग करा (Save Transfer)
                        </button>
                    </form>
                ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">दिनांक (Date)</label>
                            <div className="relative flex items-center">
                                <input
                                    type="date"
                                    required
                                    value={date}
                                    onChange={e => setDate(e.target.value)}
                                    className="date-input-with-custom-icon w-full p-2 pr-10 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white [color-scheme:light] dark:[color-scheme:dark]"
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
                                    className="absolute right-1.5 p-1.5 rounded bg-blue-50 hover:bg-blue-100 dark:bg-slate-600 dark:hover:bg-slate-500 text-blue-700 dark:text-blue-200 transition"
                                    title="कॅलेंडरमधून दिनांक निवडा"
                                    aria-label="दिनांक कॅलेंडर उघडा"
                                >
                                    <Calendar size={15} />
                                </button>
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">हंगाम (Season)</label>
                            {paddySeasons.length > 0 ? (
                                <select
                                    value={season}
                                    onChange={e => setSeason(e.target.value)}
                                    className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold"
                                >
                                    <option value="">-- हंगाम निवडा / सर्वसाधारण --</option>
                                    {paddySeasons.map(s => (
                                        <option key={s.id} value={s.code}>
                                            {s.code} - {s.name}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <input
                                    type="text"
                                    value={season}
                                    onChange={e => setSeason(e.target.value.toUpperCase())}
                                    placeholder="उदा. 26K"
                                    className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white uppercase"
                                />
                            )}
                        </div>

                        <div>
                            <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">प्रकार (Adjustment Type)</label>
                            <select
                                value={type}
                                onChange={e => setType(e.target.value as InventoryAdjustment['type'])}
                                className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white"
                            >
                                <option value="NewStock">New Stock Received (नवीन माल आला)</option>
                                <option value="OpeningStock">Opening Stock (सुरुवातीचा साठा)</option>
                                <option value="Damage">Damage / Loss (नुकसान/कमी झाला)</option>
                                <option value="Correction">Correction (दुरुस्ती +/-)</option>
                            </select>
                        </div>
                    </div>

                    {type === 'Correction' && (
                        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3">
                            <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                                दुरुस्ती प्रकार निवडा (स्टॉक वाढवायचा की वजा करायचा?):
                            </span>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => setCorrectionDirection('add')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                                        correctionDirection === 'add'
                                            ? 'bg-emerald-600 text-white border-emerald-600 shadow'
                                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                                    }`}
                                >
                                    + स्टॉक वाढवा (Add)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCorrectionDirection('deduct')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                                        correctionDirection === 'deduct'
                                            ? 'bg-red-600 text-white border-red-600 shadow'
                                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                                    }`}
                                >
                                    - स्टॉक वजा करा (Deduct)
                                </button>
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">वस्तू (Item)</label>
                            <select
                                value={item}
                                onChange={e => setItem(e.target.value as InventoryAdjustment['item'])}
                                className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white"
                            >
                                <optgroup label="Bags (पोते)">
                                    <option value="NewBags">New Bags (नवीन पोते)</option>
                                    <option value="OldBags">Old Bags (वापरण्यास योग्य जुनी पोती)</option>
                                    <option value="UsedOnceBags">Used Once (एकदा वापरलेले)</option>
                                    <option value="DamagedBags">Damaged / Torn (फाटका निरोपयोगी)</option>
                                </optgroup>
                                <optgroup label="Paddy (धान साठा)">
                                    <option value="PaddyGodown">Paddy in Godown (गोडाऊन)</option>
                                    <option value="PaddyShed">Paddy in Shed (शेड)</option>
                                    <option value="PaddyOpen">Paddy in Open (उघड्यावर)</option>
                                </optgroup>
                            </select>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">संख्या (Qty/Bags)</label>
                                <input
                                    type="number"
                                    min="1"
                                    required
                                    value={quantity || ''}
                                    onChange={e => setQuantity(Number(e.target.value))}
                                    className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-bold"
                                />
                            </div>
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                                        वजन (Weight Qtl)
                                    </label>
                                    {isPaddyItem && suggestedWeight > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setWeight(suggestedWeight)}
                                            className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                                            title="प्रति पोते सरासरी वजनानुसार भरा"
                                        >
                                            Auto: {suggestedWeight} Qtl
                                        </button>
                                    )}
                                </div>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    required={isPaddyItem}
                                    placeholder={isPaddyItem ? `${suggestedWeight || 'Qtl'}` : 'Optional'}
                                    value={weight || ''}
                                    onChange={e => setWeight(Number(e.target.value))}
                                    className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white"
                                />
                            </div>
                        </div>
                    </div>

                    {isGunnyItem && (
                        <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 space-y-3">
                            <div className="flex items-center gap-2 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                                <Truck size={15} />
                                <span>बारदाना आवक तपशील ("ग" नमुना सपोर्टिंग व मुख्य अहवालासाठी — ऐच्छिक)</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                                <div>
                                    <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-300">
                                        ट्रक / गाडी नंबर (Truck No.)
                                    </label>
                                    <input
                                        type="text"
                                        value={truckNumber}
                                        onChange={e => setTruckNumber(e.target.value)}
                                        placeholder="उदा. MH 35 AJ 2026"
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold uppercase"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-300">
                                        बारदाना कोठून आला / केंद्र / गोदाम
                                    </label>
                                    <input
                                        type="text"
                                        value={sourceName}
                                        onChange={e => setSourceName(e.target.value)}
                                        placeholder="उदा. श्री कृष्ण एसो. गोंदिया / गोठणगांव"
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-300">
                                        आवक स्रोत ("ग" नमुना स्तंभ)
                                    </label>
                                    <select
                                        value={inwardSource}
                                        onChange={e => setInwardSource(e.target.value as GunnyInwardSource | '')}
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold"
                                    >
                                        <option value="">-- निवडा (ऐच्छिक) --</option>
                                        <option value="procurement_center">खरेदी केंद्र स्तरावर</option>
                                        <option value="govt_supplied">शासनाकडील पुरविलेला</option>
                                        <option value="ho_etender">प्रधान कार्यालय (ई-टेंडर)</option>
                                        <option value="milling_center">भरडाई केंद्राकडून अंतर्गत आवक</option>
                                        <option value="rice_mill">राईसमिल कडून अंतर्गत आवक</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-300">
                                        बारदाना उप-प्रकार / गट
                                    </label>
                                    <input
                                        type="text"
                                        list="gunny-condition-presets"
                                        value={bagConditionLabel}
                                        onChange={e => setBagConditionLabel(e.target.value)}
                                        placeholder={item === 'DamagedBags' ? 'उदा. जुना फाटका / एकदा फाटका' : 'उदा. SBT / उपयुक्त'}
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold"
                                    />
                                    <datalist id="gunny-condition-presets">
                                        <option value="जुना फाटका" />
                                        <option value="एकदा वापरलेला फाटका" />
                                        <option value="नविन SBT" />
                                        <option value="उपयोगी जुना" />
                                    </datalist>
                                </div>
                            </div>
                        </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">कारण / टिप्पणी (Reason / Note)</label>
                        <textarea
                            value={reason}
                            onChange={e => setReason(e.target.value)}
                            placeholder="उदा. फेडरेशनकडून नवीन बारदाना प्राप्त, गोडाऊन प्रत्यक्ष मोजमाप दुरुस्ती..."
                            className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white h-20"
                        />
                    </div>

                    <button type="submit" className="w-full bg-emerald-600 text-white py-3 rounded-lg font-bold hover:bg-emerald-700 transition flex items-center justify-center gap-2 shadow-lg">
                        <Save size={20} /> {editingId ? "Update Entry (नोंद अद्ययावत करा)" : "Save Stock Entry (नोंद जतन करा)"}
                    </button>
                </form>
                )}
            </div>

            {/* History List */}
            <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b dark:border-slate-700 pb-2">
                    <h3 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                        <History size={20} /> History (नोंद इतिहास)
                    </h3>
                    {paddySeasons.length > 0 && (
                        <select
                            value={historySeasonFilter}
                            onChange={e => setHistorySeasonFilter(e.target.value)}
                            className="px-2.5 py-1 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-white text-xs font-bold"
                        >
                            <option value="all">सर्व हंगाम (All Seasons)</option>
                            {paddySeasons.map(s => (
                                <option key={s.id} value={s.code}>{s.code} - {s.name}</option>
                            ))}
                        </select>
                    )}
                </div>

                {filteredHistory.length === 0 ? (
                    <div className="bg-white dark:bg-slate-800 p-8 rounded-xl text-center text-slate-500 border border-dashed dark:border-slate-700">
                        No adjustment records found.
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-2">
                        {filteredHistory.map(a => {
                            const delta = getAdjustmentSignedDelta(a);
                            const isNegative = delta.bags < 0;
                            const effectiveSeason = a.season || getSeasonCodeForDate(a.date, paddySeasons);

                            return (
                                <div key={a.id} className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-sm border dark:border-slate-700 flex justify-between items-center group text-sm">
                                    <div className="flex gap-3 items-center">
                                        <div className={`p-2 rounded-full ${isNegative ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400' : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'}`}>
                                            <Archive size={18} />
                                        </div>
                                        <div>
                                            <div className="font-bold text-slate-800 dark:text-white flex flex-wrap items-center gap-1.5">
                                                <span>{ITEM_LABELS[a.item] || a.item}:</span>
                                                <span className={isNegative ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>
                                                    {isNegative ? '' : '+'}{delta.bags}
                                                </span>
                                                {Boolean(a.weight) && (
                                                    <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                                                        ({isNegative ? '' : '+'}{delta.weight.toFixed(2)} Qtl)
                                                    </span>
                                                )}
                                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                                    ({TYPE_LABELS[a.type] || a.type})
                                                </span>
                                                {effectiveSeason && (
                                                    <span className="px-1.5 py-0.5 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 rounded text-[10px] font-bold">
                                                        {effectiveSeason}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                <span>{format(new Date(a.date), 'dd/MM/yyyy')}</span>
                                                {a.isInternalTransfer && (
                                                    <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                                                        ⇄ अंतर्गत वर्ग (Transfer)
                                                    </span>
                                                )}
                                                {a.truckNumber && (
                                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-mono font-bold text-[10px]">
                                                        🚚 {a.truckNumber}
                                                    </span>
                                                )}
                                                {a.sourceName && (
                                                    <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
                                                        कोठून: {a.sourceName}
                                                    </span>
                                                )}
                                                {a.inwardSource && (
                                                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                                        {INWARD_SOURCE_LABELS[a.inwardSource]}
                                                    </span>
                                                )}
                                                {a.bagConditionLabel && (
                                                    <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                                        ({a.bagConditionLabel})
                                                    </span>
                                                )}
                                                <span>— {a.reason || 'तपशील नाही'}</span>
                                            </div>
                                        </div>
                                    </div>
                                    {isAdminUser && (
                                        <div className="flex gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                                            <button onClick={() => handleEdit(a)} className="p-1.5 text-slate-400 hover:text-amber-500 transition" title="बदल करा"><Edit size={16} /></button>
                                            <button onClick={() => initiateDelete(a.id)} className="p-1.5 text-slate-400 hover:text-red-500 transition" title="हटवा"><Trash2 size={16} /></button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Delete Confirmation Modal */}
            {showDeleteModal && (
                <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[110] backdrop-blur-sm p-4">
                    <div className="bg-white dark:bg-slate-800 rounded-xl p-4 w-full max-w-sm shadow-2xl border border-red-100 dark:border-red-900 animate-fade-in-up">
                        <div className="text-center mb-2">
                            <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-4 text-red-600">
                                <ShieldCheck size={32} />
                            </div>
                            <h3 className="text-xl font-bold text-slate-800 dark:text-white">Security Check</h3>
                            <p className="text-slate-500 dark:text-slate-400 mt-2 text-sm">Enter Security PIN to delete this record.</p>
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
                                    onClick={() => setShowDeleteModal(false)}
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
        </div>
    );
};

export default InventoryEntry;
