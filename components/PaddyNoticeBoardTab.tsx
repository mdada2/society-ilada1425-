import React, { useMemo, useRef, useState } from 'react';
import {
  Printer,
  FileText,
  Image as ImageIcon,
  Share2,
  Save,
  Plus,
  Minus,
  X,
  Trash2,
  ArrowUp,
  ArrowDown,
  Check,
  History,
  Calendar,
  Sparkles,
  FileCheck2,
  Clock,
  Copy,
  Edit3,
  FileSpreadsheet,
  RotateCcw
} from 'lucide-react';
import {
  Member,
  PaddyDailyNoticeEntry,
  PaddyFarmerProfile,
  PaddyNoticeRecord,
  PaddyScheduleNoticeRow,
  PaddyTokenRecord
} from '../types';
import { useDialog } from '../context/DialogContext';
import SearchInput from './SearchInput';
import FitPreviewBox from './FitPreviewBox';
import { downloadBlob } from '../utils/downloadUtils';
import {
  buildSavedNoticeExportData,
  getAvailableVillagesFromNotices
} from '../utils/savedNoticeExcelUtils';
import {
  buildSavedNoticesWorkbook,
  buildSingleNoticeWorkbook,
  sanitizeExcelFilePart,
  workbookToXlsxBlob
} from '../utils/savedNoticeExcelBuilder';
import {
  exportElementAsJpg,
  exportElementAsPdf,
  formatNoticeDateDMY,
  printNoticeElement,
  toNoticeMarathiDigits
} from '../utils/noticeExportUtils';
import {
  buildDailyNoticeWhatsappText,
  buildDefaultScheduleNoticeTemplate,
  buildScheduleNoticeWhatsappText,
  computeDailyNoticeTotals,
  computeSavedNoticeComparisonSummary,
  DEFAULT_BAGS_PER_HECTOR,
  evaluateNoticeEntryComparison,
  getFarmerSuggestionsForNotice,
  NoticeFarmerSuggestion,
  resolveScheduleRowDates,
  suggestBagsFromHector,
  summarizeFarmerPriorNotices,
  summarizeFarmerTokensInSeason
} from '../utils/paddyNoticeUtils';

interface PaddyNoticeBoardTabProps {
  selectedSeason: string;
  seasonName: string;
  bagWeightQtl: number;
  seasonLimitPerHa?: number;
  profiles: PaddyFarmerProfile[];
  tokens: PaddyTokenRecord[];
  members: Member[];
  notices: PaddyNoticeRecord[];
  societyName: string;
  isAdminUser: boolean;
  onAddNotice: (notice: PaddyNoticeRecord) => void;
  onUpdateNotice: (notice: PaddyNoticeRecord) => void;
  onDeleteNotice: (id: string) => void;
  onQuickCreateToken?: (farmer: {
    paddyFarmerId: string;
    farmerName: string;
    village: string;
    bags?: number;
    noticeDate?: string;
  }) => void;
}

type NoticeSubTab = 'daily' | 'schedule' | 'history';

interface PaddyPosterHeaderBannerProps {
  backgroundColor: string;
  eyebrowColor: string;
  societyName: string;
  seasonName: string;
  title: string;
  titleFontSize?: string;
  subtitleNode?: React.ReactNode;
}

/** Symmetric poster header banner framed with golden paddy stalks on both flanks rising from the gold bar (html2canvas-safe table layout). */
const PaddyPosterHeaderBanner: React.FC<PaddyPosterHeaderBannerProps> = ({
  backgroundColor,
  eyebrowColor,
  societyName,
  seasonName,
  title,
  titleFontSize = '22px',
  subtitleNode
}) => (
  <div
    style={{
      display: 'table',
      width: '100%',
      backgroundColor,
      color: '#ffffff',
      padding: '0 14px',
      borderBottom: '4px solid #f59e0b'
    }}
  >
    <div style={{ display: 'table-row' }}>
      <div style={{ display: 'table-cell', width: '92px', verticalAlign: 'bottom', textAlign: 'left', paddingTop: '10px', lineHeight: 0 }}>
        <img
          src="./paddy-poster-left.png"
          alt="धान पीक"
          width={88}
          height={88}
          style={{ width: '88px', height: '88px', display: 'inline-block', verticalAlign: 'bottom' }}
        />
      </div>
      <div style={{ display: 'table-cell', verticalAlign: 'middle', textAlign: 'center', padding: '16px 10px' }}>
        <div style={{ fontSize: '13px', fontWeight: 700, color: eyebrowColor }}>
          {societyName} • {seasonName}
        </div>
        <div style={{ fontSize: titleFontSize, fontWeight: 900, marginTop: '4px', color: '#ffffff', whiteSpace: 'nowrap' }}>
          {title}
        </div>
        {subtitleNode}
      </div>
      <div style={{ display: 'table-cell', width: '92px', verticalAlign: 'bottom', textAlign: 'right', paddingTop: '10px', lineHeight: 0 }}>
        <img
          src="./paddy-poster-right.png"
          alt="धान पीक"
          width={88}
          height={88}
          style={{ width: '88px', height: '88px', display: 'inline-block', verticalAlign: 'bottom' }}
        />
      </div>
    </div>
  </div>
);

const PaddyNoticeBoardTab: React.FC<PaddyNoticeBoardTabProps> = ({
  selectedSeason,
  seasonName,
  bagWeightQtl,
  seasonLimitPerHa,
  profiles,
  tokens,
  members,
  notices,
  societyName,
  isAdminUser,
  onAddNotice,
  onUpdateNotice,
  onDeleteNotice,
  onQuickCreateToken
}) => {
  const { showConfirm, showToast } = useDialog();
  const [subTab, setSubTab] = useState<NoticeSubTab>('daily');
  const [isExporting, setIsExporting] = useState(false);

  // Distinct villages for quick filter/dropdown
  const availableVillages = useMemo(() => {
    const set = new Set<string>();
    profiles.forEach(p => {
      if ((selectedSeason === 'ALL' || p.season === selectedSeason) && p.village?.trim()) {
        set.add(p.village.trim());
      }
    });
    if (set.size === 0) {
      members.forEach(m => {
        if (m.village?.trim()) set.add(m.village.trim());
      });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'mr'));
  }, [profiles, members, selectedSeason]);

  const farmerTokenSummaryMap = useMemo(
    () => summarizeFarmerTokensInSeason(tokens, selectedSeason),
    [tokens, selectedSeason]
  );

  const defaultBagsFactor = useMemo(() => {
    const limit = Number(seasonLimitPerHa);
    const weight = Number(bagWeightQtl) > 0 ? Number(bagWeightQtl) : 0.4;
    if (Number.isFinite(limit) && limit > 0) {
      return Number((limit / weight).toFixed(2));
    }
    return DEFAULT_BAGS_PER_HECTOR;
  }, [seasonLimitPerHa, bagWeightQtl]);

  // --- DAILY VILLAGE NOTICE STATE (PDF 1 FORMAT) ---
  const dailyPreviewRef = useRef<HTMLDivElement>(null);
  const [editingDailyId, setEditingDailyId] = useState<string | null>(null);
  const [dailyVillage, setDailyVillage] = useState<string>(() => availableVillages[0] || 'ईळदा');
  const [dailyDate, setDailyDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [bagsFactor, setBagsFactor] = useState<number>(defaultBagsFactor);
  const [dailyMarathiDate, setDailyMarathiDate] = useState<boolean>(true);
  const [dailyStyle, setDailyStyle] = useState<'classic' | 'poster'>('classic');
  const [dailyEntries, setDailyEntries] = useState<PaddyDailyNoticeEntry[]>([]);
  const [draftNumericValues, setDraftNumericValues] = useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!editingDailyId) {
      setBagsFactor(defaultBagsFactor);
    }
  }, [defaultBagsFactor, selectedSeason, editingDailyId]);

  const priorNoticeMap = useMemo(
    () => summarizeFarmerPriorNotices(notices, selectedSeason, editingDailyId),
    [notices, selectedSeason, editingDailyId]
  );

  // Farmer Search Controls for Daily Notice
  const [pickerVillage, setPickerVillage] = useState<string>('ALL');
  const [pickerSearch, setPickerSearch] = useState<string>('');

  const farmerSuggestions = useMemo(
    () =>
      getFarmerSuggestionsForNotice(
        profiles,
        members,
        tokens,
        selectedSeason,
        pickerSearch,
        pickerVillage
      ).slice(0, 30),
    [profiles, members, tokens, selectedSeason, pickerSearch, pickerVillage]
  );

  const selectedFarmerIdSet = useMemo(
    () => new Set(dailyEntries.map(e => String(e.paddyFarmerId || '').trim().toUpperCase()).filter(Boolean)),
    [dailyEntries]
  );

  const dailyTotals = useMemo(
    () => computeDailyNoticeTotals(dailyEntries, bagWeightQtl),
    [dailyEntries, bagWeightQtl]
  );

  // --- VILLAGE SCHEDULE NOTICE STATE (PDF 2 FORMAT) ---
  const schedulePreviewRef = useRef<HTMLDivElement>(null);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const initialSchedule = useMemo(
    () => buildDefaultScheduleNoticeTemplate(seasonName || 'खरीप 2025-26', availableVillages),
    [seasonName, availableVillages]
  );
  const [schedTitle, setSchedTitle] = useState<string>(initialSchedule.title);
  const [schedBodyText, setSchedBodyText] = useState<string>(initialSchedule.bodyText || '');
  const [schedDateCols, setSchedDateCols] = useState<string[]>(
    initialSchedule.scheduleDateColumns && initialSchedule.scheduleDateColumns.length > 0
      ? initialSchedule.scheduleDateColumns
      : [initialSchedule.scheduleCol1Label || 'दिनांक', initialSchedule.scheduleCol2Label || 'दिनांक']
  );
  const [schedRows, setSchedRows] = useState<PaddyScheduleNoticeRow[]>(initialSchedule.scheduleRows || []);
  const [schedNotes, setSchedNotes] = useState<string[]>(initialSchedule.notesList || []);
  const [schedSignatory, setSchedSignatory] = useState<string>(initialSchedule.signatoryLabel || 'आदेशान्वये');
  const [schedUseMarathi, setSchedUseMarathi] = useState<boolean>(true);
  const [schedStyle, setSchedStyle] = useState<'classic' | 'poster'>('classic');
  const [schedFontScale, setSchedFontScale] = useState<'auto' | 'sm' | 'md' | 'lg'>(
    initialSchedule.fontScale || 'auto'
  );

  // Content-responsive font size: adjusts smoothly by date column count, village length & row count
  const effectiveSchedFontPx = useMemo(() => {
    if (schedFontScale === 'sm') return 12;
    if (schedFontScale === 'md') return 14;
    if (schedFontScale === 'lg') return 16;
    const longestVillage = schedRows.reduce((max, r) => Math.max(max, (r.village || '').length), 0);
    if (schedDateCols.length >= 5 || longestVillage > 28) return 12;
    if (schedDateCols.length >= 4 || longestVillage > 22 || schedRows.length > 16) return 13;
    if (schedDateCols.length === 3 || schedRows.length > 12) return 14;
    return 15;
  }, [schedFontScale, schedDateCols.length, schedRows]);

  const isSchedClassic = schedStyle === 'classic';
  const sheetSchedFontPx =
    isSchedClassic && schedFontScale === 'auto'
      ? Number((effectiveSchedFontPx + 1.5).toFixed(1))
      : effectiveSchedFontPx;

  const handleAddScheduleDateCol = () => {
    if (schedDateCols.length >= 6) {
      showToast('कमाल ६ दिनांक रकाने जोडता येतात.', 'info');
      return;
    }
    setSchedDateCols(prev => [...prev, 'दिनांक']);
    setSchedRows(prev =>
      prev.map(r => {
        const nextDates = [...resolveScheduleRowDates(r, schedDateCols.length), ''];
        return {
          ...r,
          dates: nextDates,
          date1: nextDates[0] || '',
          date2: nextDates[1] || ''
        };
      })
    );
  };

  const handleRemoveScheduleDateCol = (colIdx: number) => {
    if (schedDateCols.length <= 1) {
      showToast('किमान १ दिनांक रकाना ठेवणे आवश्यक आहे.', 'warning');
      return;
    }
    setSchedDateCols(prev => prev.filter((_, i) => i !== colIdx));
    setSchedRows(prev =>
      prev.map(r => {
        const nextDates = resolveScheduleRowDates(r, schedDateCols.length).filter((_, i) => i !== colIdx);
        return {
          ...r,
          dates: nextDates,
          date1: nextDates[0] || '',
          date2: nextDates[1] || ''
        };
      })
    );
  };

  const handleUpdateScheduleCellDate = (rowId: string, colIdx: number, value: string) => {
    setSchedRows(prev =>
      prev.map(r => {
        if (r.id !== rowId) return r;
        const nextDates = resolveScheduleRowDates(r, schedDateCols.length);
        nextDates[colIdx] = value;
        return {
          ...r,
          dates: nextDates,
          date1: colIdx === 0 ? value : nextDates[0] || '',
          date2: colIdx === 1 ? value : nextDates[1] || ''
        };
      })
    );
  };

  // --- HISTORY STATE ---
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'daily_farmers' | 'village_schedule'>('ALL');
  const [historyStartDate, setHistoryStartDate] = useState('');
  const [historyEndDate, setHistoryEndDate] = useState('');
  const [historyVillage, setHistoryVillage] = useState('ALL');
  const [historyPendingOnly, setHistoryPendingOnly] = useState(false);
  const [expandedNoticeId, setExpandedNoticeId] = useState<string | null>(null);
  const historyStartRef = useRef<HTMLInputElement>(null);
  const historyEndRef = useRef<HTMLInputElement>(null);

  const historyVillages = useMemo(
    () => getAvailableVillagesFromNotices(notices, selectedSeason),
    [notices, selectedSeason]
  );

  const savedNoticeExportData = useMemo(
    () =>
      buildSavedNoticeExportData({
        notices,
        farmerTokenSummaryMap,
        bagWeightQtl,
        selectedSeason,
        filters: {
          startDate: historyStartDate,
          endDate: historyEndDate,
          village: historyVillage,
          pendingOnly: historyPendingOnly
        }
      }),
    [notices, farmerTokenSummaryMap, bagWeightQtl, selectedSeason, historyStartDate, historyEndDate, historyVillage, historyPendingOnly]
  );

  const filteredSavedNotices = useMemo(() => {
    const dailyIdSet = new Set(savedNoticeExportData.filteredNotices.map(n => n.id));
    const hasDailyOnlyFilter =
      Boolean(historyStartDate || historyEndDate || historyPendingOnly) || historyVillage !== 'ALL';

    return notices
      .filter(n => {
        if (historyFilter !== 'ALL' && n.noticeType !== historyFilter) return false;
        if (n.noticeType === 'daily_farmers') {
          return dailyIdSet.has(n.id);
        }
        // Keep schedule notices accessible unless user applied daily-specific filters
        if (hasDailyOnlyFilter && historyFilter === 'ALL') return false;
        if (historyStartDate && n.noticeDate && n.noticeDate.slice(0, 10) < historyStartDate) return false;
        if (historyEndDate && n.noticeDate && n.noticeDate.slice(0, 10) > historyEndDate) return false;
        return true;
      })
      .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
  }, [notices, historyFilter, savedNoticeExportData.filteredNotices, historyStartDate, historyEndDate, historyVillage, historyPendingOnly]);

  const handleResetHistoryFilters = () => {
    setHistoryStartDate('');
    setHistoryEndDate('');
    setHistoryVillage('ALL');
    setHistoryPendingOnly(false);
  };

  const handleExportAllSavedNoticesExcel = async () => {
    if (savedNoticeExportData.filteredNotices.length === 0) {
      showToast('Export करण्यासाठी किमान एक दैनिक शेतकरी नोटीस आवश्यक आहे.', 'info');
      return;
    }
    try {
      const wb = buildSavedNoticesWorkbook(savedNoticeExportData, {
        societyName,
        seasonLabel: seasonName || selectedSeason,
        filters: {
          startDate: historyStartDate,
          endDate: historyEndDate,
          village: historyVillage,
          pendingOnly: historyPendingOnly
        }
      });
      const blob = workbookToXlsxBlob(wb);
      const seasonPart = sanitizeExcelFilePart(selectedSeason === 'ALL' ? 'All_Seasons' : selectedSeason);
      const villagePart = historyVillage !== 'ALL' ? `_${sanitizeExcelFilePart(historyVillage)}` : '';
      const modePart = historyPendingOnly ? '_Pending' : '';
      const dateStamp = new Date().toISOString().slice(0, 10);
      const fileName = `Saved_Daily_Notices_${seasonPart}${villagePart}${modePart}_${dateStamp}.xlsx`;
      await downloadBlob(blob, fileName);
      showToast(
        `${savedNoticeExportData.stats.totalNotices} नोटीस (${savedNoticeExportData.stats.uniqueFarmers} अद्वितीय शेतकरी) Excel मध्ये Export झाले.`,
        'success',
        'Excel Export पूर्ण'
      );
    } catch (err) {
      console.error('Saved notices Excel export error:', err);
      showToast('Excel तयार करताना अडचण आली. कृपया पुन्हा प्रयत्न करा.', 'error');
    }
  };

  const handleExportSingleNoticeExcel = async (notice: PaddyNoticeRecord) => {
    try {
      const wb = buildSingleNoticeWorkbook(notice, farmerTokenSummaryMap, bagWeightQtl, {
        societyName,
        seasonLabel: seasonName || notice.season || selectedSeason
      });
      const blob = workbookToXlsxBlob(wb);
      const villagePart = sanitizeExcelFilePart(notice.village || notice.title || 'Daily_Notice');
      const datePart = sanitizeExcelFilePart(notice.noticeDate || new Date().toISOString().slice(0, 10));
      await downloadBlob(blob, `Notice_${villagePart}_${datePart}.xlsx`);
      showToast(`"${notice.village || notice.title}" नोटीस Excel मध्ये Export झाली.`, 'success');
    } catch (err) {
      console.error('Single notice Excel export error:', err);
      showToast('Excel तयार करताना अडचण आली.', 'error');
    }
  };

  // --- DAILY NOTICE HANDLERS ---
  const handleAddSuggestedFarmer = (f: NoticeFarmerSuggestion) => {
    const pidUpper = String(f.paddyFarmerId || '').trim().toUpperCase();
    if (pidUpper && selectedFarmerIdSet.has(pidUpper)) {
      showToast(`"${f.name}" आधीच यादीत घेतलेले आहेत.`, 'info');
      return;
    }
    const newEntry: PaddyDailyNoticeEntry = {
      id: `dne_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      profileId: f.profileId,
      paddyFarmerId: f.paddyFarmerId,
      farmerName: f.name,
      village: f.village,
      hector: f.hector,
      bags: suggestBagsFromHector(f.hector, bagsFactor, 5)
    };
    setDailyEntries(prev => [...prev, newEntry]);
    if (f.village && (!dailyVillage || dailyEntries.length === 0)) {
      setDailyVillage(f.village);
    }

    const prior = pidUpper ? priorNoticeMap.get(pidUpper) : undefined;
    const tokSummary = pidUpper ? farmerTokenSummaryMap.get(pidUpper) : undefined;
    if (tokSummary && tokSummary.tokenCount > 0) {
      showToast(
        `टीप: "${f.name}" यांचे या हंगामात आधीच ${tokSummary.tokenCount} टोकन (${tokSummary.actualBags} पोती) झाले आहेत.`,
        'warning',
        'आधीच टोकन नोंद आहे'
      );
    } else if (prior) {
      showToast(
        `टीप: "${f.name}" आधी ${prior.noticeCount} नोटीसमध्ये (शेवटची दि. ${formatNoticeDateDMY(prior.lastNoticeDate, true)}) घेतले आहेत.`,
        'info',
        'पूर्वीची नोटीस नोंद'
      );
    }
  };

  const handleAddBlankDailyRow = () => {
    setDailyEntries(prev => [
      ...prev,
      {
        id: `dne_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        paddyFarmerId: '',
        farmerName: '',
        village: dailyVillage,
        hector: 0,
        bags: 0
      }
    ]);
  };

  const handleUpdateDailyEntry = (id: string, patch: Partial<PaddyDailyNoticeEntry>) => {
    setDailyEntries(prev => prev.map(e => (e.id === id ? { ...e, ...patch } : e)));
  };

  const handleMoveDailyEntry = (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= dailyEntries.length) return;
    setDailyEntries(prev => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(targetIdx, 0, item);
      return next;
    });
  };

  const handleRecalcAllBags = () => {
    setDailyEntries(prev =>
      prev.map(e => ({
        ...e,
        bags: e.hector > 0 ? suggestBagsFromHector(e.hector, bagsFactor, 5) : e.bags
      }))
    );
    showToast(`सर्व रांगांसाठी ${bagsFactor} पोती/हेक्टर नुसार पोती मोजली!`, 'info');
  };

  const handleSaveDailyNotice = () => {
    if (dailyEntries.length === 0) {
      showToast('कृपया यादीत किमान १ शेतकरी जोडा.', 'warning');
      return;
    }
    const now = Date.now();
    const record: PaddyNoticeRecord = {
      id: editingDailyId || `pnotice_${now}_${Math.random().toString(36).slice(2, 6)}`,
      noticeType: 'daily_farmers',
      season: selectedSeason === 'ALL' ? seasonName : selectedSeason,
      title: dailyVillage.trim() || 'गाव यादी',
      village: dailyVillage.trim() || 'ईळदा',
      noticeDate: dailyDate,
      bagsPerHectorFactor: bagsFactor,
      entries: dailyEntries,
      useMarathiNumerals: dailyMarathiDate,
      visualStyle: dailyStyle,
      createdAt: editingDailyId
        ? notices.find(n => n.id === editingDailyId)?.createdAt || now
        : now,
      updatedAt: now
    };
    if (editingDailyId) {
      onUpdateNotice(record);
      showToast('दैनिक गाव नोटीस अद्ययावत केली!', 'success', 'नोटीस अपडेट');
    } else {
      onAddNotice(record);
      setEditingDailyId(record.id);
      showToast('दैनिक गाव नोटीस जतन केली!', 'success', 'नोटीस जतन');
    }
  };

  const handleNewDailyNotice = () => {
    setEditingDailyId(null);
    setDailyEntries([]);
    setDailyDate(new Date().toISOString().slice(0, 10));
    showToast('नवीन दैनिक नोटीस तयार करण्यासाठी यादी मोकळी केली.', 'info');
  };

  // --- SCHEDULE NOTICE HANDLERS ---
  const handleSaveScheduleNotice = () => {
    if (schedRows.length === 0) {
      showToast('कृपया गावाच्या यादीत किमान १ ओळ ठेवा.', 'warning');
      return;
    }
    const normalizedCols = schedDateCols.map(c => c.trim() || 'दिनांक');
    const normalizedRows: PaddyScheduleNoticeRow[] = schedRows.map(r => {
      const nextDates = resolveScheduleRowDates(r, normalizedCols.length);
      return {
        ...r,
        dates: nextDates,
        date1: nextDates[0] || '',
        date2: nextDates[1] || ''
      };
    });
    const now = Date.now();
    const record: PaddyNoticeRecord = {
      id: editingScheduleId || `psched_${now}_${Math.random().toString(36).slice(2, 6)}`,
      noticeType: 'village_schedule',
      season: selectedSeason === 'ALL' ? seasonName : selectedSeason,
      title: schedTitle.trim() || 'नोटीस',
      noticeDate: new Date().toISOString().slice(0, 10),
      bodyText: schedBodyText,
      scheduleCol1Label: normalizedCols[0] || 'दिनांक',
      scheduleCol2Label: normalizedCols[1] || normalizedCols[0] || 'दिनांक',
      scheduleDateColumns: normalizedCols,
      scheduleRows: normalizedRows,
      notesList: schedNotes.filter(n => n.trim().length > 0),
      signatoryLabel: schedSignatory,
      useMarathiNumerals: schedUseMarathi,
      visualStyle: schedStyle,
      fontScale: schedFontScale,
      createdAt: editingScheduleId
        ? notices.find(n => n.id === editingScheduleId)?.createdAt || now
        : now,
      updatedAt: now
    };
    if (editingScheduleId) {
      onUpdateNotice(record);
      showToast('वेळापत्रक नोटीस अद्ययावत केली!', 'success', 'नोटीस अपडेट');
    } else {
      onAddNotice(record);
      setEditingScheduleId(record.id);
      showToast('वेळापत्रक नोटीस जतन केली!', 'success', 'नोटीस जतन');
    }
  };

  const handleResetScheduleTemplate = () => {
    const tpl = buildDefaultScheduleNoticeTemplate(seasonName || 'खरीप 2025-26', availableVillages);
    setEditingScheduleId(null);
    setSchedTitle(tpl.title);
    setSchedBodyText(tpl.bodyText || '');
    setSchedDateCols(
      tpl.scheduleDateColumns && tpl.scheduleDateColumns.length > 0
        ? tpl.scheduleDateColumns
        : [tpl.scheduleCol1Label || 'दिनांक', tpl.scheduleCol2Label || 'दिनांक']
    );
    setSchedRows(tpl.scheduleRows || []);
    setSchedNotes(tpl.notesList || []);
    setSchedSignatory(tpl.signatoryLabel || 'आदेशान्वये');
    setSchedFontScale(tpl.fontScale || 'auto');
    showToast('मूळ नोटीस फॉरमॅट लोड केला!', 'info');
  };

  // --- EXPORT ACTIONS ---
  const runExportAction = async (
    targetEl: HTMLElement | null,
    mode: 'print' | 'pdf' | 'jpg' | 'whatsapp_jpg' | 'whatsapp_pdf',
    filenameBase: string,
    shareTitle: string,
    shareText: string,
    savedNoticeId?: string | null
  ) => {
    if (!targetEl) return;
    setIsExporting(true);
    try {
      if (mode === 'print') {
        const ok = await printNoticeElement(targetEl, shareTitle);
        if (!ok) showToast('प्रिंट उघडताना त्रुटी आली.', 'error');
      } else if (mode === 'pdf') {
        const res = await exportElementAsPdf(targetEl, filenameBase, { whatsappShare: false });
        if (!res.success) showToast('PDF बनवताना त्रुटी आली.', 'error');
      } else if (mode === 'jpg') {
        const res = await exportElementAsJpg(targetEl, filenameBase, { whatsappShare: false });
        if (!res.success) showToast('JPG डाउनलोड करताना त्रुटी आली.', 'error');
      } else if (mode === 'whatsapp_jpg' || mode === 'whatsapp_pdf') {
        const isPdf = mode === 'whatsapp_pdf';
        const res = isPdf
          ? await exportElementAsPdf(targetEl, filenameBase, {
              whatsappShare: true,
              shareTitle,
              shareText
            })
          : await exportElementAsJpg(targetEl, filenameBase, {
              whatsappShare: true,
              shareTitle,
              shareText
            });
        if (res.success || res.method === 'fallback_download') {
          if (savedNoticeId) {
            const existingNotice = notices.find(item => item.id === savedNoticeId);
            if (existingNotice) {
              onUpdateNotice({
                ...existingNotice,
                whatsappSentCount: (existingNotice.whatsappSentCount || 0) + 1,
                lastWhatsappSentAt: Date.now(),
                lastWhatsappFormat: isPdf ? 'pdf' : 'jpg'
              });
            }
          }
        }
        if (res.method === 'fallback_download') {
          showToast(
            `${isPdf ? 'PDF' : 'JPG'} फाईल डाउनलोड झाली व WhatsApp उघडले — डाउनलोड केलेली ${isPdf ? 'PDF' : 'JPG'} फाईल चॅटमध्ये अटॅच करा!`,
            'success',
            'WhatsApp शेअर तयार',
            5000
          );
        } else if (!res.success) {
          showToast('WhatsApp शेअर करताना त्रुटी आली.', 'error');
        }
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleLoadNoticeForEdit = (n: PaddyNoticeRecord, duplicate = false) => {
    if (n.noticeType === 'daily_farmers') {
      setEditingDailyId(duplicate ? null : n.id);
      setDailyVillage(n.village || n.title || '');
      setDailyDate(duplicate ? new Date().toISOString().slice(0, 10) : n.noticeDate);
      setBagsFactor(n.bagsPerHectorFactor || DEFAULT_BAGS_PER_HECTOR);
      setDailyEntries(n.entries || []);
      setDailyMarathiDate(n.useMarathiNumerals !== false);
      setDailyStyle(n.visualStyle || 'classic');
      setSubTab('daily');
    } else {
      const loadedCols =
        n.scheduleDateColumns && n.scheduleDateColumns.length > 0
          ? n.scheduleDateColumns
          : [n.scheduleCol1Label || 'दिनांक', n.scheduleCol2Label || 'दिनांक'];
      setEditingScheduleId(duplicate ? null : n.id);
      setSchedTitle(n.title || 'नोटीस');
      setSchedBodyText(n.bodyText || '');
      setSchedDateCols(loadedCols);
      setSchedRows(
        (n.scheduleRows || []).map(r => {
          const rowDates = resolveScheduleRowDates(r, loadedCols.length);
          return {
            ...r,
            dates: rowDates,
            date1: rowDates[0] || '',
            date2: rowDates[1] || ''
          };
        })
      );
      setSchedNotes(n.notesList || []);
      setSchedSignatory(n.signatoryLabel || 'आदेशान्वये');
      setSchedUseMarathi(n.useMarathiNumerals !== false);
      setSchedStyle(n.visualStyle || 'classic');
      setSchedFontScale(n.fontScale || 'auto');
      setSubTab('schedule');
    }
    showToast(duplicate ? 'नवीन प्रत तयार केली.' : 'जतन केलेली नोटीस संपादनासाठी उघडली.', 'info');
  };

  const dailyFileSlug = `Notice_${(dailyVillage || 'Village').replace(/\s+/g, '_')}_${dailyDate}`;
  const scheduleFileSlug = `Village_Schedule_Notice_${new Date().toISOString().slice(0, 10)}`;

  return (
    <div className="space-y-4">
      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('daily')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
              subTab === 'daily'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border dark:border-slate-700 hover:bg-emerald-50'
            }`}
          >
            <Printer size={14} /> दैनिक गावनिहाय शेतकरी यादी
          </button>
          <button
            type="button"
            onClick={() => setSubTab('schedule')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
              subTab === 'schedule'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border dark:border-slate-700 hover:bg-indigo-50'
            }`}
          >
            <Calendar size={14} /> गाव खरेदी वेळापत्रक नोटीस
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
              subTab === 'history'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border dark:border-slate-700 hover:bg-slate-100'
            }`}
          >
            <History size={14} /> जतन केलेल्या नोटीस ({notices.length})
          </button>
        </div>

        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          A4 प्रिंट • PDF • आकर्षक JPG पोस्टर • WhatsApp शेअर
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 1. DAILY VILLAGE FARMER NOTICE (PDF 1 FORMAT)                          */}
      {/* ===================================================================== */}
      {subTab === 'daily' && (
        <div className="grid grid-cols-1 2xl:grid-cols-12 gap-5 items-start">
          {/* Left Side: Search + Add Farmers + Inline Editor */}
          <div className="2xl:col-span-5 space-y-4">
            {/* Notice Metadata Controls */}
            <div className="bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    गावाचे नाव (हेडिंग)
                  </label>
                  <input
                    type="text"
                    list="paddy-notice-villages"
                    value={dailyVillage}
                    onChange={e => setDailyVillage(e.target.value)}
                    placeholder="उदा. ईळदा"
                    className="w-full p-2 text-xs font-bold border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white"
                  />
                  <datalist id="paddy-notice-villages">
                    {availableVillages.map(v => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    नोटीस दिनांक (Date Picker)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="date"
                      value={dailyDate}
                      onChange={e => setDailyDate(e.target.value)}
                      className="date-input-with-custom-icon w-full p-2 pr-9 text-xs font-bold border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white dark:[color-scheme:dark]"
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
                      className="absolute right-1.5 p-1 rounded bg-emerald-50 hover:bg-emerald-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-emerald-700 dark:text-emerald-300"
                      title="कॅलेंडरमधून दिनांक निवडा"
                      aria-label="नोटीस दिनांक कॅलेंडर उघडा"
                    >
                      <Calendar size={14} />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    अंदाजे पोती / हेक्टर गुणांक
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={bagsFactor}
                      onChange={e => setBagsFactor(Number(e.target.value) || DEFAULT_BAGS_PER_HECTOR)}
                      className="w-full p-2 text-xs font-bold border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white text-center"
                    />
                    <button
                      type="button"
                      onClick={handleRecalcAllBags}
                      disabled={dailyEntries.length === 0}
                      className="px-2 py-2 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 text-[10px] font-bold whitespace-nowrap disabled:opacity-40"
                      title="निवडलेल्या सर्व शेतकऱ्यांची पोती या गुणांकानुसार पुन्हा मोजा"
                    >
                      पुन्हा मोजा
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDailyStyle('classic')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                      dailyStyle === 'classic'
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    साधी A4 नोटीस (PDF 1)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyStyle('poster')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition ${
                      dailyStyle === 'poster'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                    }`}
                  >
                    <Sparkles size={12} /> आकर्षक WhatsApp पोस्टर
                  </button>
                </div>

                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dailyMarathiDate}
                    onChange={e => setDailyMarathiDate(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  मराठी तारीख अंक (०८/१२/२०२५)
                </label>
              </div>
            </div>

            {/* Farmer Picker Search Box */}
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                  🔍 शेतकरी शोधा व यादीत जोडा ({selectedSeason === 'ALL' ? 'सर्व हंगाम' : selectedSeason})
                </h3>
                <select
                  value={pickerVillage}
                  onChange={e => {
                    const nextVal = e.target.value;
                    setPickerVillage(nextVal);
                    if (nextVal !== 'ALL' && dailyEntries.length === 0) {
                      setDailyVillage(nextVal);
                    }
                  }}
                  className="px-2.5 py-1 text-xs font-bold border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                >
                  <option value="ALL">सर्व गावे ({availableVillages.length})</option>
                  {availableVillages.map(v => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>

              <SearchInput
                placeholder="शेतकऱ्याचे नाव, महामंडळ Farmer ID (TAF...) किंवा गाव शोधा..."
                value={pickerSearch}
                onChangeValue={setPickerSearch}
                inputClassName="w-full pl-9 pr-8 py-2 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700 border dark:border-slate-700 rounded-lg">
                {farmerSuggestions.map(f => {
                  const pidUpper = String(f.paddyFarmerId || '').trim().toUpperCase();
                  const alreadyInList = Boolean(pidUpper) && selectedFarmerIdSet.has(pidUpper);
                  const priorNotice = pidUpper ? priorNoticeMap.get(pidUpper) : undefined;
                  const tokInfo = pidUpper ? farmerTokenSummaryMap.get(pidUpper) : undefined;
                  return (
                    <div
                      key={`${f.profileId}_${f.paddyFarmerId}`}
                      className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-700/40"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs text-slate-800 dark:text-white truncate">
                            {f.name}
                          </span>
                          {f.tokenCount > 0 ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold inline-flex items-center gap-0.5">
                              <FileCheck2 size={10} /> टोकन: {f.tokenCount}{tokInfo?.actualBags ? ` (${tokInfo.actualBags} पोती)` : ''}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[10px] font-bold inline-flex items-center gap-0.5">
                              <Clock size={10} /> टोकन बाकी
                            </span>
                          )}
                          {priorNotice && (
                            <span
                              className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold"
                              title={`शेवटची नोटीस: ${priorNotice.lastVillage} (${formatNoticeDateDMY(priorNotice.lastNoticeDate, true)})`}
                            >
                              📋 आधी नोटीस ({priorNotice.noticeCount}× • {formatNoticeDateDMY(priorNotice.lastNoticeDate, true)})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-2 mt-0.5">
                          <span className="font-mono text-indigo-600 dark:text-indigo-300">
                            {f.paddyFarmerId || 'ID नाही'}
                          </span>
                          <span>• {f.village || '-'}</span>
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            • {f.hector.toFixed(2)} Ha
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAddSuggestedFarmer(f)}
                        className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 ${
                          alreadyInList
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                            : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                        }`}
                      >
                        {alreadyInList ? <><Check size={12} /> यादीत</> : <><Plus size={12} /> घ्या</>}
                      </button>
                    </div>
                  );
                })}
                {farmerSuggestions.length === 0 && (
                  <div className="p-4 text-center text-xs text-slate-400">
                    जुळणारा शेतकरी सापडला नाही. खाली &quot;मॅन्युअल ओळ जोडा&quot; वापरता येईल.
                  </div>
                )}
              </div>
            </div>

            {/* Selected Rows Inline Editor */}
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900/70 border-b dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800 dark:text-white">
                  यादीतील शेतकरी ({dailyEntries.length}) • एकूण {dailyTotals.totalHector.toFixed(2)} Ha • {dailyTotals.totalBags} पोती
                  <span className="ml-1.5 text-emerald-600 dark:text-emerald-400">
                    (≈ {dailyTotals.estimatedQtl} Qtl)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddBlankDailyRow}
                  className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-white text-[11px] font-bold flex items-center gap-1"
                >
                  <Plus size={12} /> मॅन्युअल ओळ
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-900 text-[10px] text-slate-500 uppercase">
                    <tr>
                      <th className="p-2 text-center">अ.क्र.</th>
                      <th className="p-2 text-left">Farmer ID</th>
                      <th className="p-2 text-left">Farmer Name</th>
                      <th className="p-2 text-right w-20">Hector</th>
                      <th className="p-2 text-right w-20">No. Bags</th>
                      <th className="p-2 text-right">कृती</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {dailyEntries.map((entry, idx) => {
                      const entryKey = String(entry.paddyFarmerId || '').trim().toUpperCase();
                      const tokComp = evaluateNoticeEntryComparison(entry, farmerTokenSummaryMap);
                      const priorNotice = entryKey ? priorNoticeMap.get(entryKey) : undefined;
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                          <td className="p-1.5 text-center font-bold">{idx + 1}</td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={entry.paddyFarmerId}
                              onChange={e => handleUpdateDailyEntry(entry.id, { paddyFarmerId: e.target.value })}
                              placeholder="TAF..."
                              className="w-full min-w-[120px] p-1 text-[11px] font-mono border dark:border-slate-600 rounded bg-white dark:bg-slate-900 dark:text-white"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={entry.farmerName}
                              onChange={e => handleUpdateDailyEntry(entry.id, { farmerName: e.target.value })}
                              placeholder="शेतकऱ्याचे नाव"
                              className="w-full min-w-[140px] p-1 text-[11px] font-semibold border dark:border-slate-600 rounded bg-white dark:bg-slate-900 dark:text-white"
                            />
                            {(tokComp.tokenCount > 0 || priorNotice) && (
                              <div className="flex flex-wrap gap-1 mt-0.5">
                                {tokComp.tokenCount > 0 && (
                                  <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold">
                                    ✓ टोकन: {tokComp.actualBags} पोती ({tokComp.actualQtl.toFixed(2)} Qtl)
                                  </span>
                                )}
                                {priorNotice && (
                                  <span className="px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold">
                                    📋 आधीची नोटीस ({formatNoticeDateDMY(priorNotice.lastNoticeDate, true)})
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0"
                              value={
                                `${entry.id}_hector` in draftNumericValues
                                  ? draftNumericValues[`${entry.id}_hector`]
                                  : entry.hector === 0
                                  ? ''
                                  : String(entry.hector)
                              }
                              onFocus={e => e.target.select()}
                              onChange={e => {
                                const raw = e.target.value;
                                setDraftNumericValues(prev => ({ ...prev, [`${entry.id}_hector`]: raw }));
                                handleUpdateDailyEntry(entry.id, {
                                  hector: raw === '' ? 0 : parseFloat(raw) || 0
                                });
                              }}
                              onBlur={() => {
                                setDraftNumericValues(prev => {
                                  const next = { ...prev };
                                  delete next[`${entry.id}_hector`];
                                  return next;
                                });
                              }}
                              className="w-20 p-1 text-[11px] text-right font-mono border dark:border-slate-600 rounded bg-white dark:bg-slate-900 dark:text-white"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="1"
                              min="0"
                              placeholder="0"
                              value={
                                `${entry.id}_bags` in draftNumericValues
                                  ? draftNumericValues[`${entry.id}_bags`]
                                  : entry.bags === 0
                                  ? ''
                                  : String(entry.bags)
                              }
                              onFocus={e => e.target.select()}
                              onChange={e => {
                                const raw = e.target.value;
                                setDraftNumericValues(prev => ({ ...prev, [`${entry.id}_bags`]: raw }));
                                handleUpdateDailyEntry(entry.id, {
                                  bags: raw === '' ? 0 : parseInt(raw, 10) || 0
                                });
                              }}
                              onBlur={() => {
                                setDraftNumericValues(prev => {
                                  const next = { ...prev };
                                  delete next[`${entry.id}_bags`];
                                  return next;
                                });
                              }}
                              className="w-20 p-1 text-[11px] text-right font-mono font-bold border dark:border-slate-600 rounded bg-white dark:bg-slate-900 dark:text-white"
                            />
                          </td>
                          <td className="p-1.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-0.5">
                              {isAdminUser && onQuickCreateToken && entry.farmerName.trim() && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onQuickCreateToken({
                                      paddyFarmerId: entry.paddyFarmerId,
                                      farmerName: entry.farmerName,
                                      village: entry.village || dailyVillage,
                                      bags: entry.bags,
                                      noticeDate: dailyDate
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold mr-1 transition ${
                                    tokComp.tokenCount === 0
                                      ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                  }`}
                                  title="या शेतकऱ्याची नोटीस पोती व दिनांकासह टोकन नोंद उघडा"
                                >
                                  {tokComp.tokenCount === 0 ? '+ टोकन' : '+ अजून'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleMoveDailyEntry(idx, -1)}
                                disabled={idx === 0}
                                className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveDailyEntry(idx, 1)}
                                disabled={idx === dailyEntries.length - 1}
                                className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                              >
                                <ArrowDown size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDailyEntries(prev => prev.filter(x => x.id !== entry.id))}
                                className="p-1 text-red-500 hover:bg-red-50 rounded"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {dailyEntries.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-slate-400">
                          वरील Search बॉक्समधून शेतकरी निवडा — ते लगेच उजव्या नोटीसमध्ये दिसतील.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right Side: Live A4 / Attractive JPG Preview + Action Bar */}
          <div className="2xl:col-span-7 space-y-3">
            {/* Export & Save Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              {isAdminUser && (
                <button
                  type="button"
                  onClick={handleSaveDailyNotice}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                >
                  <Save size={14} /> {editingDailyId ? 'अपडेट सेव्ह करा' : 'नोटीस जतन करा'}
                </button>
              )}
              {editingDailyId && (
                <button
                  type="button"
                  onClick={handleNewDailyNotice}
                  className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 text-slate-800 dark:text-white text-xs font-bold"
                >
                  + नवीन यादी
                </button>
              )}
              <button
                type="button"
                disabled={isExporting || dailyEntries.length === 0}
                onClick={() =>
                  runExportAction(
                    dailyPreviewRef.current,
                    'print',
                    dailyFileSlug,
                    `दैनिक धान खरेदी नोटीस - ${dailyVillage}`,
                    ''
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-40"
              >
                <Printer size={14} /> A4 प्रिंट
              </button>
              <button
                type="button"
                disabled={isExporting || dailyEntries.length === 0}
                onClick={() =>
                  runExportAction(
                    dailyPreviewRef.current,
                    'pdf',
                    dailyFileSlug,
                    `दैनिक धान खरेदी नोटीस - ${dailyVillage}`,
                    ''
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-40"
              >
                <FileText size={14} /> PDF
              </button>
              <button
                type="button"
                disabled={isExporting || dailyEntries.length === 0}
                onClick={() =>
                  runExportAction(
                    dailyPreviewRef.current,
                    'jpg',
                    dailyFileSlug,
                    `दैनिक धान खरेदी नोटीस - ${dailyVillage}`,
                    ''
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-40"
              >
                <ImageIcon size={14} /> JPG
              </button>
              <button
                type="button"
                disabled={isExporting || dailyEntries.length === 0}
                onClick={() =>
                  runExportAction(
                    dailyPreviewRef.current,
                    'whatsapp_jpg',
                    dailyFileSlug,
                    `दैनिक धान खरेदी नोटीस - ${dailyVillage}`,
                    buildDailyNoticeWhatsappText(
                      {
                        village: dailyVillage,
                        title: dailyVillage,
                        noticeDate: dailyDate,
                        entries: dailyEntries,
                        useMarathiNumerals: dailyMarathiDate
                      },
                      societyName,
                      bagWeightQtl
                    ),
                    editingDailyId
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm disabled:opacity-40"
                title="JPG इमेज फॉरमॅटमध्ये WhatsApp वर शेअर करा"
              >
                <Share2 size={14} /> WhatsApp (JPG)
              </button>
              <button
                type="button"
                disabled={isExporting || dailyEntries.length === 0}
                onClick={() =>
                  runExportAction(
                    dailyPreviewRef.current,
                    'whatsapp_pdf',
                    dailyFileSlug,
                    `दैनिक धान खरेदी नोटीस - ${dailyVillage}`,
                    buildDailyNoticeWhatsappText(
                      {
                        village: dailyVillage,
                        title: dailyVillage,
                        noticeDate: dailyDate,
                        entries: dailyEntries,
                        useMarathiNumerals: dailyMarathiDate
                      },
                      societyName,
                      bagWeightQtl
                    ),
                    editingDailyId
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm disabled:opacity-40"
                title="PDF फॉरमॅटमध्ये WhatsApp वर शेअर करा"
              >
                <Share2 size={14} /> WhatsApp (PDF)
              </button>
            </div>

            {/* Live Notice Sheet Frame (always crisp white; auto-fits pane on screen while capturing full single-line sheet) */}
            <div className="bg-slate-200 dark:bg-slate-950 p-3 sm:p-5 rounded-xl border border-slate-300 dark:border-slate-800">
              <FitPreviewBox>
                <div
                  ref={dailyPreviewRef}
                style={{
                  width: 'max-content',
                  minWidth: dailyStyle === 'poster' ? '560px' : '0px',
                  maxWidth: 'none',
                  margin: '0 auto',
                  backgroundColor: '#ffffff',
                  color: '#000000',
                  padding: dailyStyle === 'poster' ? '0' : '24px 28px 28px',
                  fontFamily: "'Noto Sans Devanagari', 'Nirmala UI', 'Mangal', Georgia, serif",
                  borderRadius: dailyStyle === 'poster' ? '12px' : '2px',
                  border: dailyStyle === 'poster' ? '2px solid #065f46' : 'none'
                }}
                className="shadow-md"
              >
                {dailyStyle === 'poster' ? (
                  <div style={{ backgroundColor: '#ffffff', color: '#000000' }}>
                    {/* Attractive Poster Banner (html2canvas-safe table layout + golden paddy medallions) */}
                    <PaddyPosterHeaderBanner
                      backgroundColor="#065f46"
                      eyebrowColor="#d1fae5"
                      societyName={societyName}
                      seasonName={seasonName}
                      title="धान खरेदी दैनिक शेतकरी नोटीस"
                      titleFontSize="22px"
                      subtitleNode={
                        <div
                          style={{
                            marginTop: '10px',
                            display: 'inline-block',
                            backgroundColor: '#047857',
                            padding: '6px 18px',
                            borderRadius: '8px',
                            fontSize: '15px',
                            fontWeight: 800,
                            color: '#ffffff',
                            border: '1px solid #34d399',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          <span style={{ color: '#ffffff' }}>गाव: {dailyVillage || '-'}</span>
                          <span style={{ color: '#fde68a', margin: '0 12px' }}>|</span>
                          <span style={{ color: '#ffffff' }}>दि. {formatNoticeDateDMY(dailyDate, dailyMarathiDate)}</span>
                        </div>
                      }
                    />

                    <div style={{ padding: '16px 20px 18px', backgroundColor: '#ffffff', color: '#000000' }}>
                      {/* Quick Poster Summary Strip */}
                      <div
                        style={{
                          display: 'table',
                          width: '100%',
                          marginBottom: '12px',
                          padding: '8px 12px',
                          backgroundColor: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          borderRadius: '8px',
                          fontSize: '12.5px',
                          fontWeight: 700,
                          color: '#065f46'
                        }}
                      >
                        <div style={{ display: 'table-row' }}>
                          <div style={{ display: 'table-cell', textAlign: 'left', whiteSpace: 'nowrap' }}>
                            शेतकरी संख्या: {dailyTotals.count}
                          </div>
                          <div style={{ display: 'table-cell', textAlign: 'center', whiteSpace: 'nowrap' }}>
                            एकूण हेक्टर: {dailyTotals.totalHector.toFixed(2)} Ha
                          </div>
                          <div style={{ display: 'table-cell', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            एकूण पोती: {dailyTotals.totalBags} (≈ {dailyTotals.estimatedQtl} Qtl)
                          </div>
                        </div>
                      </div>

                      <table
                        className="notice-sheet-table"
                        style={{
                          width: 'auto',
                          margin: '0 auto',
                          borderCollapse: 'collapse',
                          tableLayout: 'auto',
                          fontSize: '13.5px',
                          lineHeight: 1.35
                        }}
                      >
                        <thead>
                          <tr style={{ backgroundColor: '#d1fae5', color: '#064e3b' }}>
                            <th style={{ border: '1px solid #065f46', padding: '8px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, width: 'auto', whiteSpace: 'nowrap' }}>S. N.</th>
                            <th style={{ border: '1px solid #065f46', padding: '8px 12px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, width: 'auto', whiteSpace: 'nowrap' }}>Farmer ID</th>
                            <th style={{ border: '1px solid #065f46', padding: '8px 16px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, width: 'auto', whiteSpace: 'nowrap' }}>Farmer Name</th>
                            <th style={{ border: '1px solid #065f46', padding: '8px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, width: 'auto', whiteSpace: 'nowrap' }}>Hector</th>
                            <th style={{ border: '1px solid #065f46', padding: '8px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, width: 'auto', whiteSpace: 'nowrap' }}>No. Bags</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dailyEntries.map((entry, idx) => (
                            <tr key={entry.id} style={{ backgroundColor: idx % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                              <td style={{ border: '1px solid #64748b', padding: '7px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 700, whiteSpace: 'nowrap', color: '#000000' }}>
                                {idx + 1}
                              </td>
                              <td style={{ border: '1px solid #64748b', padding: '7px 12px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, fontFamily: 'monospace', fontSize: '12.5px', fontWeight: 600, whiteSpace: 'nowrap', color: '#000000' }}>
                                {entry.paddyFarmerId || '-'}
                              </td>
                              <td style={{ border: '1px solid #64748b', padding: '7px 16px', textAlign: 'left', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 700, whiteSpace: 'nowrap', color: '#000000' }}>
                                {entry.farmerName || '-'}
                              </td>
                              <td style={{ border: '1px solid #64748b', padding: '7px 10px', textAlign: 'right', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 600, whiteSpace: 'nowrap', color: '#000000' }}>
                                {Number(entry.hector || 0).toFixed(2)}
                              </td>
                              <td style={{ border: '1px solid #64748b', padding: '7px 10px', textAlign: 'right', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 800, color: '#065f46', whiteSpace: 'nowrap' }}>
                                {entry.bags}
                              </td>
                            </tr>
                          ))}
                          <tr style={{ backgroundColor: '#fef3c7', fontWeight: 900 }}>
                            <td style={{ border: '1px solid #065f46', padding: '8px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, whiteSpace: 'nowrap', color: '#000000' }} colSpan={3}>
                              एकूण (Total)
                            </td>
                            <td style={{ border: '1px solid #065f46', padding: '8px 10px', textAlign: 'right', verticalAlign: 'middle', lineHeight: 1.35, whiteSpace: 'nowrap', color: '#000000' }}>
                              {dailyTotals.totalHector.toFixed(2)}
                            </td>
                            <td style={{ border: '1px solid #065f46', padding: '8px 10px', textAlign: 'right', verticalAlign: 'middle', lineHeight: 1.35, color: '#065f46', whiteSpace: 'nowrap' }}>
                              {dailyTotals.totalBags}
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      <div
                        style={{
                          marginTop: '12px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          color: '#475569',
                          display: 'table',
                          width: '100%'
                        }}
                      >
                        <div style={{ display: 'table-row' }}>
                          <div style={{ display: 'table-cell', textAlign: 'left' }}>
                            टिप: यादीतील शेतकऱ्यांनीच निर्धारित दिवशी धान्य विक्रीस आणावे.
                          </div>
                          <div style={{ display: 'table-cell', textAlign: 'right', color: '#065f46', whiteSpace: 'nowrap' }}>
                            आदेशान्वये • {societyName}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Classic Exact PDF 1 Notice Format (single-line farmer names) */
                  <div style={{ backgroundColor: '#ffffff', color: '#000000' }}>
                    <div
                      style={{
                        textAlign: 'center',
                        fontSize: '21px',
                        fontWeight: 800,
                        marginBottom: '12px',
                        whiteSpace: 'nowrap',
                        color: '#000000'
                      }}
                    >
                      <span style={{ display: 'inline-block', marginRight: '48px', color: '#000000' }}>
                        {dailyVillage || 'ईळदा'}
                      </span>
                      <span style={{ display: 'inline-block', color: '#000000' }}>
                        दि. {formatNoticeDateDMY(dailyDate, dailyMarathiDate)}
                      </span>
                    </div>

                    <table
                      className="notice-sheet-table"
                      style={{
                        width: 'auto',
                        margin: '0 auto',
                        borderCollapse: 'collapse',
                        tableLayout: 'auto',
                        fontSize: '14px',
                        lineHeight: 1.35,
                        border: '1.5px solid #000000'
                      }}
                    >
                      <thead>
                        <tr>
                          <th style={{ border: '1px solid #000000', padding: '7px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 700, width: 'auto', whiteSpace: 'nowrap' }}>S. N.</th>
                          <th style={{ border: '1px solid #000000', padding: '7px 12px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 700, width: 'auto', whiteSpace: 'nowrap' }}>Farmer ID</th>
                          <th style={{ border: '1px solid #000000', padding: '7px 16px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 700, width: 'auto', whiteSpace: 'nowrap' }}>Farmer Name</th>
                          <th style={{ border: '1px solid #000000', padding: '7px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 700, width: 'auto', whiteSpace: 'nowrap' }}>Hector</th>
                          <th style={{ border: '1px solid #000000', padding: '7px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 700, width: 'auto', whiteSpace: 'nowrap' }}>No. Bags</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dailyEntries.map((entry, idx) => (
                          <tr key={entry.id}>
                            <td style={{ border: '1px solid #000000', padding: '6px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, whiteSpace: 'nowrap' }}>{idx + 1}</td>
                            <td style={{ border: '1px solid #000000', padding: '6px 12px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, fontFamily: 'Calibri, sans-serif', fontSize: '13.5px', whiteSpace: 'nowrap' }}>
                              {entry.paddyFarmerId}
                            </td>
                            <td style={{ border: '1px solid #000000', padding: '6px 16px', textAlign: 'left', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 600, fontSize: '15px', whiteSpace: 'nowrap' }}>
                              {entry.farmerName}
                            </td>
                            <td style={{ border: '1px solid #000000', padding: '6px 10px', textAlign: 'right', verticalAlign: 'middle', lineHeight: 1.35, whiteSpace: 'nowrap' }}>
                              {Number(entry.hector || 0).toFixed(2)}
                            </td>
                            <td style={{ border: '1px solid #000000', padding: '6px 10px', textAlign: 'right', verticalAlign: 'middle', lineHeight: 1.35, whiteSpace: 'nowrap' }}>
                              {entry.bags}
                            </td>
                          </tr>
                        ))}
                        <tr>
                          <td style={{ border: '1px solid #000000', padding: '7px 10px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, whiteSpace: 'nowrap' }}></td>
                          <td style={{ border: '1px solid #000000', padding: '7px 12px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, whiteSpace: 'nowrap' }}></td>
                          <td style={{ border: '1px solid #000000', padding: '7px 16px', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1.35, whiteSpace: 'nowrap' }}></td>
                          <td style={{ border: '1px solid #000000', padding: '7px 10px', textAlign: 'right', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {dailyTotals.totalHector.toFixed(2)}
                          </td>
                          <td style={{ border: '1px solid #000000', padding: '7px 10px', textAlign: 'right', verticalAlign: 'middle', lineHeight: 1.35, fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {dailyTotals.totalBags}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                </div>
              </FitPreviewBox>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. VILLAGE SCHEDULE NOTICE BUILDER (PDF 2 FORMAT)                      */}
      {/* ===================================================================== */}
      {subTab === 'schedule' && (
        <div className="grid grid-cols-1 2xl:grid-cols-12 gap-5 items-start">
          {/* Left Side Editor */}
          <div className="2xl:col-span-5 space-y-4">
            <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-800 dark:text-white">
                  नोटीस मजकूर व गाव वेळापत्रक संपादक
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetScheduleTemplate}
                    className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold hover:bg-slate-300"
                  >
                    मूळ टेम्पलेट लोड करा
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSchedStyle('classic')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                      schedStyle === 'classic'
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    साधी A4 नोटीस (PDF 2)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSchedStyle('poster')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition ${
                      schedStyle === 'poster'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                    }`}
                  >
                    <Sparkles size={12} /> आकर्षक WhatsApp पोस्टर
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={schedUseMarathi}
                      onChange={e => setSchedUseMarathi(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    मराठी अंक (१, २ • ०२/०१/२०२६)
                  </label>
                  <div className="flex items-center gap-1 bg-white dark:bg-slate-800 border dark:border-slate-700 rounded-lg px-1.5 py-0.5">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">अक्षरे:</span>
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'sm', label: 'लहान' },
                        { id: 'md', label: 'मध्यम' },
                        { id: 'lg', label: 'मोठे' }
                      ] as const
                    ).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSchedFontScale(opt.id)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition ${
                          schedFontScale === opt.id
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">शीर्षक</label>
                  <input
                    type="text"
                    value={schedTitle}
                    onChange={e => setSchedTitle(e.target.value)}
                    className="w-full p-2 text-xs font-bold border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">तळटीप स्वाक्षरी</label>
                  <input
                    type="text"
                    value={schedSignatory}
                    onChange={e => setSchedSignatory(e.target.value)}
                    className="w-full p-2 text-xs font-bold border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">सुचना परिच्छेद</label>
                <textarea
                  rows={4}
                  value={schedBodyText}
                  onChange={e => setSchedBodyText(e.target.value)}
                  className="w-full p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* Editable Village Schedule Table */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    गावाची यादी ({schedRows.length}) • दिनांक रकाने ({schedDateCols.length})
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRemoveScheduleDateCol(schedDateCols.length - 1)}
                      disabled={schedDateCols.length <= 1}
                      className="px-2 py-1 rounded-lg bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-200 text-[11px] font-bold flex items-center gap-1 disabled:opacity-40"
                      title="शेवटचा दिनांक रकाना काढून टाका"
                    >
                      <Minus size={11} /> दिनांक काढा
                    </button>
                    <button
                      type="button"
                      onClick={handleAddScheduleDateCol}
                      disabled={schedDateCols.length >= 6}
                      className="px-2 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-200 text-[11px] font-bold flex items-center gap-1 disabled:opacity-40"
                      title="नवीन दिनांक रकाना जोडा"
                    >
                      <Plus size={11} /> दिनांक रकाना
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSchedRows(prev => [
                          ...prev,
                          {
                            id: `srow_${Date.now()}_${prev.length}`,
                            village: '',
                            date1: '',
                            date2: '',
                            dates: schedDateCols.map(() => '')
                          }
                        ])
                      }
                      className="px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-200 text-[11px] font-bold flex items-center gap-1"
                    >
                      <Plus size={12} /> गाव जोडा
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto border dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-900 text-[10px]">
                      <tr>
                        <th className="p-1.5 text-center w-10">अ.क्र</th>
                        <th className="p-1.5 text-left min-w-[130px]">गाव</th>
                        {schedDateCols.map((colLabel, colIdx) => (
                          <th key={colIdx} className="p-1.5 text-left min-w-[132px]">
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={colLabel}
                                onChange={e =>
                                  setSchedDateCols(prev =>
                                    prev.map((lbl, idx) => (idx === colIdx ? e.target.value : lbl))
                                  )
                                }
                                placeholder={`दिनांक ${colIdx + 1}`}
                                className="w-full bg-transparent font-bold outline-none border-b border-transparent focus:border-indigo-400"
                              />
                              {schedDateCols.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveScheduleDateCol(colIdx)}
                                  className="p-0.5 rounded text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/40 shrink-0"
                                  title="हा दिनांक रकाना काढा"
                                >
                                  <X size={11} />
                                </button>
                              )}
                            </div>
                          </th>
                        ))}
                        <th className="p-1.5 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                      {schedRows.map((row, idx) => {
                        const rowDates = resolveScheduleRowDates(row, schedDateCols.length);
                        return (
                          <tr key={row.id}>
                            <td className="p-1.5 text-center font-bold">{idx + 1}</td>
                            <td className="p-1">
                              <input
                                type="text"
                                value={row.village}
                                onChange={e =>
                                  setSchedRows(prev =>
                                    prev.map(r => (r.id === row.id ? { ...r, village: e.target.value } : r))
                                  )
                                }
                                placeholder="गावाचे नाव"
                                className="w-full p-1 text-xs border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 dark:text-white"
                              />
                            </td>
                            {rowDates.map((dateVal, colIdx) => (
                              <td key={colIdx} className="p-1">
                                <div className="relative flex items-center">
                                  <input
                                    type="date"
                                    value={dateVal}
                                    onChange={e =>
                                      handleUpdateScheduleCellDate(row.id, colIdx, e.target.value)
                                    }
                                    className="date-input-with-custom-icon w-full p-1 pr-7 text-[11px] border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 dark:text-white dark:[color-scheme:dark]"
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
                                    className="absolute right-1 p-0.5 rounded text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-slate-700"
                                    title={`दिनांक ${colIdx + 1} निवडा`}
                                  >
                                    <Calendar size={12} />
                                  </button>
                                </div>
                              </td>
                            ))}
                            <td className="p-1 text-center">
                              <button
                                type="button"
                                onClick={() => setSchedRows(prev => prev.filter(r => r.id !== row.id))}
                                className="p-1 text-red-500 hover:bg-red-50 rounded"
                              >
                                <Trash2 size={12} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Tips List */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">टिप नियम</label>
                  <button
                    type="button"
                    onClick={() => setSchedNotes(prev => [...prev, ''])}
                    className="text-[11px] font-bold text-indigo-600 dark:text-indigo-300 hover:underline"
                  >
                    + टिप जोडा
                  </button>
                </div>
                {schedNotes.map((note, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <span className="text-xs font-bold pt-1.5 text-slate-500">{idx + 1})</span>
                    <input
                      type="text"
                      value={note}
                      onChange={e =>
                        setSchedNotes(prev => prev.map((x, i) => (i === idx ? e.target.value : x)))
                      }
                      className="flex-1 p-1.5 text-xs border dark:border-slate-600 rounded bg-white dark:bg-slate-800 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setSchedNotes(prev => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-red-500 hover:bg-red-50 rounded"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Side Schedule Preview & Export */}
          <div className="2xl:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center gap-2 bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              {isAdminUser && (
                <button
                  type="button"
                  onClick={handleSaveScheduleNotice}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                >
                  <Save size={14} /> {editingScheduleId ? 'अपडेट सेव्ह करा' : 'नोटीस जतन करा'}
                </button>
              )}
              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  runExportAction(schedulePreviewRef.current, 'print', scheduleFileSlug, schedTitle, '')
                }
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1"
              >
                <Printer size={14} /> A4 प्रिंट
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  runExportAction(schedulePreviewRef.current, 'pdf', scheduleFileSlug, schedTitle, '')
                }
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1"
              >
                <FileText size={14} /> PDF
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  runExportAction(schedulePreviewRef.current, 'jpg', scheduleFileSlug, schedTitle, '')
                }
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1"
              >
                <ImageIcon size={14} /> JPG
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  runExportAction(
                    schedulePreviewRef.current,
                    'whatsapp_jpg',
                    scheduleFileSlug,
                    schedTitle,
                    buildScheduleNoticeWhatsappText(
                      {
                        title: schedTitle,
                        bodyText: schedBodyText,
                        scheduleRows: schedRows,
                        scheduleDateColumns: schedDateCols,
                        notesList: schedNotes,
                        signatoryLabel: schedSignatory,
                        useMarathiNumerals: schedUseMarathi
                      },
                      societyName
                    ),
                    editingScheduleId
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
              >
                <Share2 size={14} /> WhatsApp (JPG)
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  runExportAction(
                    schedulePreviewRef.current,
                    'whatsapp_pdf',
                    scheduleFileSlug,
                    schedTitle,
                    buildScheduleNoticeWhatsappText(
                      {
                        title: schedTitle,
                        bodyText: schedBodyText,
                        scheduleRows: schedRows,
                        scheduleDateColumns: schedDateCols,
                        notesList: schedNotes,
                        signatoryLabel: schedSignatory,
                        useMarathiNumerals: schedUseMarathi
                      },
                      societyName
                    ),
                    editingScheduleId
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
              >
                <Share2 size={14} /> WhatsApp (PDF)
              </button>
            </div>

            <div className="bg-slate-200 dark:bg-slate-950 p-3 sm:p-5 rounded-xl border border-slate-300 dark:border-slate-800">
              <FitPreviewBox>
                <div
                  ref={schedulePreviewRef}
                  style={{
                    width: 'max-content',
                    minWidth: schedStyle === 'poster' ? '560px' : '720px',
                    maxWidth: 'none',
                    margin: '0 auto',
                    backgroundColor: '#ffffff',
                    color: '#000000',
                    padding: schedStyle === 'poster' ? '0' : '46px 54px 48px',
                    fontFamily: "'Noto Sans Devanagari', 'Nirmala UI', 'Mangal', Georgia, serif",
                    borderRadius: schedStyle === 'poster' ? '12px' : '2px',
                    border: schedStyle === 'poster' ? '2px solid #3730a3' : 'none'
                  }}
                  className="shadow-md"
                >
                  {schedStyle === 'poster' && (
                    <PaddyPosterHeaderBanner
                      backgroundColor="#3730a3"
                      eyebrowColor="#e0e7ff"
                      societyName={societyName}
                      seasonName={seasonName}
                      title={schedTitle || 'नोटीस'}
                      titleFontSize="24px"
                    />
                  )}

                  <div style={{ padding: schedStyle === 'poster' ? '22px 26px 26px' : '0' }}>
                    {isSchedClassic && (
                      <h2
                        style={{
                          textAlign: 'center',
                          fontSize: `${sheetSchedFontPx + 10.5}px`,
                          fontWeight: 800,
                          marginBottom: '22px'
                        }}
                      >
                        {schedTitle || 'नोटीस'}
                      </h2>
                    )}

                    <div
                      style={{
                        fontSize: `${sheetSchedFontPx}px`,
                        lineHeight: isSchedClassic ? 1.75 : 1.6,
                        whiteSpace: 'pre-line',
                        marginBottom: isSchedClassic ? '14px' : '14px',
                        textAlign: 'justify',
                        textIndent: isSchedClassic ? '44px' : '24px',
                        width: '100%',
                        maxWidth: schedDateCols.length >= 4 ? '780px' : '640px',
                        marginLeft: 'auto',
                        marginRight: 'auto'
                      }}
                    >
                      {schedUseMarathi ? toNoticeMarathiDigits(schedBodyText) : schedBodyText}
                    </div>

                    <table
                      className="notice-sheet-table"
                      style={{
                        width: 'auto',
                        minWidth: '100%',
                        margin: isSchedClassic ? '0 auto 24px' : '0 auto 16px',
                        borderCollapse: 'collapse',
                        tableLayout: 'auto',
                        fontSize: `${sheetSchedFontPx}px`,
                        lineHeight: isSchedClassic ? 1.45 : 1.35,
                        border: schedStyle === 'poster' ? '1.5px solid #3730a3' : '1px solid #000000'
                      }}
                    >
                      <thead>
                        <tr style={{ backgroundColor: schedStyle === 'poster' ? '#eef2ff' : '#ffffff', color: schedStyle === 'poster' ? '#312e81' : '#000000' }}>
                          <th
                            style={{
                              border: '1px solid #000000',
                              padding: isSchedClassic
                                ? sheetSchedFontPx <= 13
                                  ? '7px 8px'
                                  : '9px 10px'
                                : sheetSchedFontPx <= 13
                                ? '6px 7px'
                                : '7px 9px',
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              lineHeight: 1.35,
                              width: 'auto',
                              fontWeight: isSchedClassic ? 500 : 700,
                              whiteSpace: 'nowrap'
                            }}
                          >
                            अ.क्र
                          </th>
                          <th
                            style={{
                              border: '1px solid #000000',
                              padding: isSchedClassic
                                ? sheetSchedFontPx <= 13
                                  ? '7px 14px'
                                  : '9px 18px'
                                : sheetSchedFontPx <= 13
                                ? '6px 10px'
                                : '7px 14px',
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              lineHeight: 1.35,
                              fontWeight: isSchedClassic ? 500 : 700,
                              width: 'auto',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            गाव
                          </th>
                          {schedDateCols.map((colLabel, colIdx) => (
                            <th
                              key={colIdx}
                              style={{
                                border: '1px solid #000000',
                                padding: isSchedClassic
                                  ? sheetSchedFontPx <= 13
                                    ? '7px 12px'
                                    : '9px 18px'
                                  : sheetSchedFontPx <= 13
                                  ? '6px 9px'
                                  : '7px 12px',
                                textAlign: 'center',
                                verticalAlign: 'middle',
                                lineHeight: 1.35,
                                fontWeight: isSchedClassic ? 500 : 700,
                                width: 'auto',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {colLabel || 'दिनांक'}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {schedRows.map((row, idx) => {
                          const rowDates = resolveScheduleRowDates(row, schedDateCols.length);
                          return (
                            <tr key={row.id} style={{ backgroundColor: schedStyle === 'poster' && idx % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                              <td
                                style={{
                                  border: '1px solid #000000',
                                  padding: isSchedClassic
                                    ? sheetSchedFontPx <= 13
                                      ? '6px 8px'
                                      : '9px 10px'
                                    : sheetSchedFontPx <= 13
                                    ? '5px 7px'
                                    : '6px 9px',
                                  textAlign: 'center',
                                  verticalAlign: 'middle',
                                  lineHeight: 1.35,
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {schedUseMarathi ? toNoticeMarathiDigits(idx + 1) : idx + 1}
                              </td>
                              <td
                                style={{
                                  border: '1px solid #000000',
                                  padding: isSchedClassic
                                    ? sheetSchedFontPx <= 13
                                      ? '6px 14px'
                                      : '9px 18px'
                                    : sheetSchedFontPx <= 13
                                    ? '5px 10px'
                                    : '6px 14px',
                                  textAlign: 'left',
                                  verticalAlign: 'middle',
                                  lineHeight: 1.35,
                                  fontWeight: isSchedClassic ? 400 : 600,
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {row.village}
                              </td>
                              {rowDates.map((dVal, colIdx) => (
                                <td
                                  key={colIdx}
                                  style={{
                                    border: '1px solid #000000',
                                    padding: isSchedClassic
                                      ? sheetSchedFontPx <= 13
                                        ? '6px 12px'
                                        : '9px 18px'
                                      : sheetSchedFontPx <= 13
                                      ? '5px 9px'
                                      : '6px 12px',
                                    textAlign: 'center',
                                    verticalAlign: 'middle',
                                    lineHeight: 1.35,
                                    whiteSpace: 'nowrap'
                                  }}
                                >
                                  {dVal ? formatNoticeDateDMY(dVal, schedUseMarathi) : '-'}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {schedNotes.length > 0 && (
                      <div
                        style={{
                          fontSize: `${isSchedClassic ? Math.max(13, sheetSchedFontPx - 0.5) : Math.max(12, sheetSchedFontPx - 0.5)}px`,
                          lineHeight: isSchedClassic ? 1.7 : 1.55,
                          marginBottom: isSchedClassic ? '28px' : '18px',
                          width: '100%',
                          maxWidth: schedDateCols.length >= 4 ? '780px' : '640px',
                          marginLeft: 'auto',
                          marginRight: 'auto'
                        }}
                      >
                        <div style={{ fontWeight: 700, textDecoration: 'underline', marginBottom: isSchedClassic ? '10px' : '4px' }}>
                          टिप:-
                        </div>
                        <div style={{ paddingLeft: isSchedClassic ? '46px' : '14px' }}>
                          {schedNotes.map((n, i) => (
                            <div
                              key={i}
                              style={{
                                marginBottom: isSchedClassic ? '10px' : '4px',
                                paddingLeft: isSchedClassic ? '24px' : '0',
                                textIndent: isSchedClassic ? '-22px' : '0'
                              }}
                            >
                              {schedUseMarathi ? toNoticeMarathiDigits(i + 1) : i + 1}){' '}
                              {schedUseMarathi ? toNoticeMarathiDigits(n) : n}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {schedSignatory && (
                      <div
                        style={{
                          textAlign: 'right',
                          fontSize: `${sheetSchedFontPx + 0.5}px`,
                          fontWeight: 700,
                          marginTop: isSchedClassic ? '34px' : '12px',
                          paddingRight: isSchedClassic ? '48px' : '14px'
                        }}
                      >
                        {schedSignatory}
                      </div>
                    )}
                  </div>
                </div>
              </FitPreviewBox>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. SAVED NOTICES HISTORY + DIRECT "+ टोकन नोंदवा"                       */}
      {/* ===================================================================== */}
      {subTab === 'history' && (
        <div className="space-y-3">
          {/* Top Type Tabs + Bulk Excel Export */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'daily_farmers', 'village_schedule'] as const).map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setHistoryFilter(f)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                    historyFilter === f
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-slate-900'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {f === 'ALL' ? 'सर्व नोटीस' : f === 'daily_farmers' ? 'दैनिक शेतकरी यादी' : 'गाव वेळापत्रक'}
                </button>
              ))}
            </div>

            {historyFilter !== 'village_schedule' && (
              <button
                type="button"
                onClick={handleExportAllSavedNoticesExcel}
                disabled={savedNoticeExportData.filteredNotices.length === 0}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
                title="सर्व फिल्टर केलेल्या दैनिक नोटीस व शेतकरी यादी (3-4 Sheets) Excel मध्ये Export करा"
              >
                <FileSpreadsheet size={14} />
                <span>Excel Export</span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-800/60 text-[10px] font-mono">
                  {savedNoticeExportData.stats.totalNotices}
                </span>
              </button>
            )}
          </div>

          {/* Date Range / Village / Pending Filters */}
          {historyFilter !== 'village_schedule' && (
            <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 flex flex-wrap items-end gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  दिनांक पासून
                </label>
                <div className="relative flex items-center">
                  <input
                    ref={historyStartRef}
                    type="date"
                    value={historyStartDate}
                    onChange={e => setHistoryStartDate(e.target.value)}
                    className="date-input-with-custom-icon pl-2.5 pr-8 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    aria-label="सुरुवात दिनांक निवडा"
                    onClick={() => historyStartRef.current?.showPicker?.()}
                    className="absolute right-2 text-slate-500 hover:text-emerald-600 dark:text-slate-400"
                  >
                    <Calendar size={14} />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  दिनांक पर्यंत
                </label>
                <div className="relative flex items-center">
                  <input
                    ref={historyEndRef}
                    type="date"
                    value={historyEndDate}
                    onChange={e => setHistoryEndDate(e.target.value)}
                    className="date-input-with-custom-icon pl-2.5 pr-8 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    aria-label="शेवट दिनांक निवडा"
                    onClick={() => historyEndRef.current?.showPicker?.()}
                    className="absolute right-2 text-slate-500 hover:text-emerald-600 dark:text-slate-400"
                  >
                    <Calendar size={14} />
                  </button>
                </div>
              </div>

              <div className="min-w-[140px]">
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  गाव निवडा
                </label>
                <select
                  value={historyVillage}
                  onChange={e => setHistoryVillage(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-white"
                >
                  <option value="ALL">सर्व गावे ({historyVillages.length})</option>
                  {historyVillages.map(v => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={historyPendingOnly}
                  onChange={e => setHistoryPendingOnly(e.target.checked)}
                  className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                />
                <span>फक्त टोकन बाकी</span>
              </label>

              {(historyStartDate || historyEndDate || historyVillage !== 'ALL' || historyPendingOnly) && (
                <button
                  type="button"
                  onClick={handleResetHistoryFilters}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1"
                >
                  <RotateCcw size={12} /> रीसेट
                </button>
              )}
            </div>
          )}

          {/* KPI Summary Strip */}
          {historyFilter !== 'village_schedule' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-2.5">
                <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">एकूण नोटीस नोंदी</div>
                <div className="text-base font-black text-slate-800 dark:text-white mt-0.5">
                  {savedNoticeExportData.stats.totalEntries}
                </div>
                <div className="text-[10px] text-slate-400">
                  {savedNoticeExportData.stats.totalNotices} जतन नोटीस
                </div>
              </div>
              <div className="bg-indigo-50/70 dark:bg-indigo-900/20 rounded-xl border border-indigo-200 dark:border-indigo-800/60 p-2.5">
                <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">अद्वितीय शेतकरी (Unique)</div>
                <div className="text-base font-black text-indigo-800 dark:text-indigo-200 mt-0.5">
                  {savedNoticeExportData.stats.uniqueFarmers}
                </div>
                <div className="text-[10px] text-indigo-600/80 dark:text-indigo-400">
                  दुहेरी नावे वगळून
                </div>
              </div>
              <div className="bg-emerald-50/70 dark:bg-emerald-900/20 rounded-xl border border-emerald-200 dark:border-emerald-800/60 p-2.5">
                <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">टोकन पूर्ण</div>
                <div className="text-base font-black text-emerald-800 dark:text-emerald-200 mt-0.5">
                  {savedNoticeExportData.stats.tokenizedEntries}
                </div>
                <div className="text-[10px] text-emerald-600/80 dark:text-emerald-400">
                  {savedNoticeExportData.stats.partialEntries > 0
                    ? `${savedNoticeExportData.stats.partialEntries} अर्धवट`
                    : 'खरेदी नोंद झालेली'}
                </div>
              </div>
              <div className="bg-amber-50/70 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800/60 p-2.5">
                <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300">टोकन बाकी (Pending)</div>
                <div className="text-base font-black text-amber-800 dark:text-amber-200 mt-0.5">
                  {savedNoticeExportData.stats.pendingEntries}
                </div>
                <div className="text-[10px] text-amber-600/80 dark:text-amber-400">
                  फॉलो-अप साठी
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 p-2.5">
                <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">प्रत्यक्ष खरेदी पोती</div>
                <div className="text-base font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {savedNoticeExportData.stats.totalActualBags}
                </div>
                <div className="text-[10px] text-slate-400">
                  नोटीस: {savedNoticeExportData.stats.totalNoticeBags} पोती
                </div>
              </div>
            </div>
          )}

          {filteredSavedNotices.length === 0 ? (
            <div className="bg-slate-50 dark:bg-slate-900/40 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">
              अद्याप कोणत्याही जतन केलेल्या नोटीस नाहीत. वरील टॅबमधून नोटीस तयार करून &quot;नोटीस जतन करा&quot; दाबा.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSavedNotices.map(n => {
                const isExpanded = expandedNoticeId === n.id;
                const totals = n.noticeType === 'daily_farmers'
                  ? computeDailyNoticeTotals(n.entries || [], bagWeightQtl)
                  : null;
                const compSummary = n.noticeType === 'daily_farmers'
                  ? computeSavedNoticeComparisonSummary(n.entries || [], farmerTokenSummaryMap)
                  : null;
                return (
                  <div
                    key={n.id}
                    className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden"
                  >
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              n.noticeType === 'daily_farmers'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                            }`}
                          >
                            {n.noticeType === 'daily_farmers' ? 'दैनिक शेतकरी यादी' : 'गाव वेळापत्रक नोटीस'}
                          </span>
                          <span className="font-bold text-sm text-slate-800 dark:text-white">
                            {n.village || n.title}
                          </span>
                          <span className="text-xs font-mono text-slate-500">
                            दि. {formatNoticeDateDMY(n.noticeDate, true)}
                          </span>
                          {(n.whatsappSentCount || 0) > 0 ? (
                            <span
                              className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300 text-[10px] font-bold"
                              title="या नोटीससाठी WhatsApp शेअर नोंदवलेली आहे"
                            >
                              ✓ WhatsApp ({n.whatsappSentCount}x
                              {n.lastWhatsappSentAt
                                ? ` • ${new Date(n.lastWhatsappSentAt).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' })}, ${new Date(n.lastWhatsappSentAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
                                : ''}
                              {n.lastWhatsappFormat ? ` • ${n.lastWhatsappFormat.toUpperCase()}` : ''})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-700/70 dark:text-slate-300 text-[10px] font-semibold">
                              WhatsApp बाकी
                            </span>
                          )}
                          {compSummary && compSummary.totalFarmers > 0 && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                compSummary.pendingFarmers === 0
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                              }`}
                            >
                              {compSummary.pendingFarmers === 0
                                ? `✓ सर्व ${compSummary.totalFarmers} टोकन पूर्ण`
                                : `टोकन: ${compSummary.tokenizedFarmers}/${compSummary.totalFarmers} (${compSummary.pendingFarmers} बाकी)`}
                            </span>
                          )}
                        </div>
                        {totals && (
                          <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap gap-2">
                            <span>
                              नोटीस: {totals.count} शेतकरी • {totals.totalHector.toFixed(2)} Ha • {totals.totalBags} पोती (≈ {totals.estimatedQtl} Qtl)
                            </span>
                            {compSummary && compSummary.totalActualBags > 0 && (
                              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                • प्रत्यक्ष खरेदी: {compSummary.totalActualBags} पोती ({compSummary.totalActualQtl.toFixed(2)} Qtl)
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {n.noticeType === 'daily_farmers' && (
                          <button
                            type="button"
                            onClick={() => setExpandedNoticeId(isExpanded ? null : n.id)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                          >
                            {isExpanded ? 'यादी लपवा' : 'यादी व टोकन पहा'}
                          </button>
                        )}
                        {n.noticeType === 'daily_farmers' && (
                          <button
                            type="button"
                            onClick={() => handleExportSingleNoticeExcel(n)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1"
                            title="ही नोटीस Excel मध्ये डाउनलोड करा"
                          >
                            <FileSpreadsheet size={12} /> Excel
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleLoadNoticeForEdit(n, false)}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center gap-1"
                        >
                          <Edit3 size={12} /> उघडा / प्रिंट
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoadNoticeForEdit(n, true)}
                          className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-1"
                          title="आजच्या तारखेसाठी नवीन प्रत तयार करा"
                        >
                          <Copy size={12} /> कॉपी करा
                        </button>
                        {isAdminUser && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await showConfirm({
                                title: 'Delete Saved Notice',
                                titleMr: 'जतन केलेली नोटीस काढायची?',
                                message: 'Delete this notice record?',
                                messageMr: `"${n.village || n.title}" नोटीस काढून टाकायची का?`,
                                icon: '🗑️',
                                confirmText: 'Delete',
                                confirmTextMr: 'होय, काढा',
                                confirmColor: 'red'
                              });
                              if (ok) {
                                onDeleteNotice(n.id);
                                showToast('नोटीस काढून टाकली.', 'info');
                              }
                            }}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && n.noticeType === 'daily_farmers' && (
                      <div className="border-t dark:border-slate-700 p-3 bg-slate-50 dark:bg-slate-900/40 overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="text-[10px] text-slate-500 uppercase border-b dark:border-slate-700">
                              <th className="p-1.5 text-center">अ.क्र.</th>
                              <th className="p-1.5 text-left">Farmer ID</th>
                              <th className="p-1.5 text-left">शेतकरी</th>
                              <th className="p-1.5 text-right">Hector</th>
                              <th className="p-1.5 text-right">नोटीस पोती</th>
                              <th className="p-1.5 text-right">प्रत्यक्ष टोकन (पोती / Qtl)</th>
                              <th className="p-1.5 text-right">टोकन स्थिती</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                            {(n.entries || [])
                              .filter(entry => {
                                if (!historyPendingOnly) return true;
                                return evaluateNoticeEntryComparison(entry, farmerTokenSummaryMap).status === 'pending';
                              })
                              .map((entry, idx) => {
                              const comp = evaluateNoticeEntryComparison(entry, farmerTokenSummaryMap);
                              return (
                                <tr key={entry.id}>
                                  <td className="p-1.5 text-center font-bold">{idx + 1}</td>
                                  <td className="p-1.5 font-mono text-indigo-600 dark:text-indigo-300">{entry.paddyFarmerId}</td>
                                  <td className="p-1.5 font-semibold text-slate-800 dark:text-white">{entry.farmerName}</td>
                                  <td className="p-1.5 text-right">{Number(entry.hector || 0).toFixed(2)}</td>
                                  <td className="p-1.5 text-right font-bold">{comp.noticedBags}</td>
                                  <td className="p-1.5 text-right">
                                    {comp.tokenCount > 0 ? (
                                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                                        {comp.actualBags} पोती ({comp.actualQtl.toFixed(2)} Qtl)
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                  <td className="p-1.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1 justify-end">
                                      {comp.status === 'completed' ? (
                                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 text-[10px] font-bold">
                                          ✓ पूर्ण ({comp.tokenCount})
                                        </span>
                                      ) : comp.status === 'partial' ? (
                                        <>
                                          <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 text-[10px] font-bold">
                                            ✓ {comp.actualBags}/{comp.noticedBags} पोती
                                          </span>
                                          {isAdminUser && onQuickCreateToken && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onQuickCreateToken({
                                                  paddyFarmerId: entry.paddyFarmerId,
                                                  farmerName: entry.farmerName,
                                                  village: entry.village || n.village || '',
                                                  bags: Math.max(0, comp.noticedBags - comp.actualBags),
                                                  noticeDate: n.noticeDate
                                                })
                                              }
                                              className="px-1.5 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold"
                                            >
                                              + बाकी ({comp.noticedBags - comp.actualBags})
                                            </button>
                                          )}
                                        </>
                                      ) : isAdminUser && onQuickCreateToken ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onQuickCreateToken({
                                              paddyFarmerId: entry.paddyFarmerId,
                                              farmerName: entry.farmerName,
                                              village: entry.village || n.village || '',
                                              bags: entry.bags,
                                              noticeDate: n.noticeDate
                                            })
                                          }
                                          className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold"
                                        >
                                          + टोकन नोंदवा
                                        </button>
                                      ) : (
                                        <span className="text-amber-600 text-[10px] font-bold">बाकी</span>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PaddyNoticeBoardTab;
