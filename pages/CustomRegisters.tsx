import React, { useEffect, useMemo, useRef, useState } from 'react';
import XLSXStyle from 'xlsx-js-style';
import StickyPageHeader from '../components/StickyPageHeader';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Table2,
  Plus,
  Edit,
  Trash2,
  Columns,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Save,
  X,
  FileSpreadsheet,
  Sparkles,
  Calculator,
  Printer,
  FileText,
  Image as ImageIcon,
  Share2,
  UserCheck,
  Users,
  Calendar
} from 'lucide-react';
import SearchInput from '../components/SearchInput';
import FitPreviewBox from '../components/FitPreviewBox';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import {
  CustomColumnFormula,
  CustomFormulaOp,
  CustomRegister,
  CustomRegisterColumn,
  CustomRegisterRow,
  Member
} from '../types';
import { buildGenericStyledSheet, saveWorkbookBlob } from '../utils/reportExcelBuilders';
import {
  buildCustomColumnsFromLabels,
  computeCustomRegisterTable,
  evaluateCustomRowValues,
  formatFormulaDescription,
  getColumnLetter,
  inferCustomColumnType,
  isCalculableColumn,
  isPercentFormulaCol,
  reorderCustomColumns
} from '../utils/columnLabels';
import {
  exportElementAsJpg,
  exportElementAsPdf,
  printNoticeElement,
  toNoticeMarathiDigits
} from '../utils/noticeExportUtils';
import {
  getFarmerSuggestionsForNotice,
  NoticeFarmerSuggestion,
  suggestBagsFromHector
} from '../utils/paddyNoticeUtils';
import {
  buildCustomRowValuesFromMember,
  computeMemberSnapshot,
  MemberLookupSuggestion,
  searchMembersForCustomRegister
} from '../utils/customRegisterMemberUtils';

const FORMULA_OP_OPTIONS: Array<{ op: CustomFormulaOp; label: string; hint: string }> = [
  { op: 'multiply', label: '✖️ गुणाकार (१ला × २रा)', hint: 'उदा. पोती × दर = रक्कम' },
  { op: 'divide', label: '➗ भागाकार (१ला ÷ २रा)', hint: 'उदा. एकूण रक्कम ÷ पोती = दर' },
  { op: 'percent_of', label: '💯 टक्केवारी रक्कम (१ल्याचे २ऱ्या इतके %)', hint: 'उदा. रक्कम चे १८ % (GST / कमिशन)' },
  { op: 'percent_share', label: '📊 दोन रकान्यांचे % प्रमाण ((१ला ÷ २रा) × 100%)', hint: 'उदा. (जमा ÷ एकूण) × १००%' },
  { op: 'share_of_total', label: '📈 एकूणमधील वाटा % ((१ला ÷ कॉलम बेरीज) × 100%)', hint: 'उदा. प्रत्येक नोंदीचा एकूणमधील % हिस्सा' },
  { op: 'add', label: '➕ बेरीज (१ला + २रा)', hint: 'उदा. मुद्दल + व्याज' },
  { op: 'subtract', label: '➖ वजाबाकी (१ला - २रा)', hint: 'उदा. एकूण - जमा = बाकी' }
];

const buildDefaultFormula = (excludeColId: string, cols: CustomRegisterColumn[]): CustomColumnFormula => {
  const candidates = cols.filter(c => c.id !== excludeColId && isCalculableColumn(c));
  const colAKey = candidates[0]?.key || '';
  if (candidates.length >= 2) {
    return { op: 'multiply', colAKey, colBKey: candidates[1].key };
  }
  return { op: 'multiply', colAKey, constantB: 1 };
};

const sanitizeDraftColumns = (cols: CustomRegisterColumn[]): CustomRegisterColumn[] =>
  cols
    .filter(c => c.label.trim().length > 0)
    .map(c => {
      if (c.type !== 'formula' || !c.formula?.colAKey) {
        return {
          id: c.id,
          key: c.key,
          label: c.label.trim(),
          type: c.type === 'formula' ? 'number' : c.type
        };
      }
      const f = c.formula;
      const cleanFormula: CustomColumnFormula = {
        op: f.op,
        colAKey: f.colAKey
      };
      if (f.op !== 'share_of_total') {
        if (f.colBKey) {
          cleanFormula.colBKey = f.colBKey;
        } else {
          cleanFormula.constantB = Number.isFinite(Number(f.constantB)) ? Number(f.constantB) : 0;
        }
      }
      return {
        id: c.id,
        key: c.key,
        label: c.label.trim(),
        type: 'formula',
        formula: cleanFormula,
        decimals: c.decimals ?? 2,
        ...(f.op === 'percent_share' || f.op === 'share_of_total' ? { suffix: '%' } : {})
      };
    });

const CustomRegisters: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    customRegisters,
    addCustomRegister,
    updateCustomRegister,
    deleteCustomRegister,
    addCustomRegisterRow,
    updateCustomRegisterRow,
    deleteCustomRegisterRow,
    paddyFarmerProfiles,
    paddyTokens,
    members,
    getActiveSeason,
    settings,
    currentAccess
  } = useApp();
  const isAdminUser = currentAccess?.isAdmin !== false;
  const { showConfirm, showToast } = useDialog();
  const activeSeasonCode = getActiveSeason()?.code || settings.paddySettings?.currentSeason || 'ALL';

  const [selectedId, setSelectedId] = useState<string>(
    () => searchParams.get('id') || customRegisters[0]?.id || ''
  );
  const [rowSearch, setRowSearch] = useState('');

  // Sync ?id query param cleanly when opened directly or created from Society Mitra
  useEffect(() => {
    const paramId = searchParams.get('id');
    if (paramId && customRegisters.some(r => r.id === paramId)) {
      setSelectedId(paramId);
    } else if (!selectedId && customRegisters.length > 0) {
      setSelectedId(customRegisters[0].id);
    } else if (selectedId && !customRegisters.some(r => r.id === selectedId)) {
      setSelectedId(customRegisters[0]?.id || '');
    }
  }, [searchParams, customRegisters, selectedId]);

  const activeRegister = useMemo(
    () => customRegisters.find(r => r.id === selectedId) || customRegisters[0] || null,
    [customRegisters, selectedId]
  );

  const selectRegister = (id: string) => {
    setSelectedId(id);
    setRowSearch('');
    const next = new URLSearchParams();
    next.set('id', id);
    setSearchParams(next, { replace: true });
  };

  // --- Create / Edit Table Modal State ---
  const [showTableModal, setShowTableModal] = useState(false);
  const [editingRegisterId, setEditingRegisterId] = useState<string | null>(null);
  const [tableTitle, setTableTitle] = useState('');
  const [tableDesc, setTableDesc] = useState('');
  const [draftColumns, setDraftColumns] = useState<CustomRegisterColumn[]>([]);
  const [newColLabel, setNewColLabel] = useState('');
  const [newColType, setNewColType] = useState<CustomRegisterColumn['type']>('text');
  const [showTableMemberPicker, setShowTableMemberPicker] = useState(false);
  const [tableMemberSearch, setTableMemberSearch] = useState('');
  const [queuedTableMembers, setQueuedTableMembers] = useState<Member[]>([]);

  const tableMemberSuggestions = useMemo(() => {
    if (!showTableModal || !showTableMemberPicker) return [];
    return searchMembersForCustomRegister(members, tableMemberSearch, settings, 12);
  }, [showTableModal, showTableMemberPicker, members, tableMemberSearch, settings]);

  const toggleQueuedTableMember = (member: Member) => {
    setQueuedTableMembers(prev =>
      prev.some(m => m.id === member.id)
        ? prev.filter(m => m.id !== member.id)
        : [...prev, member]
    );
  };

  const openNewTableModal = () => {
    setEditingRegisterId(null);
    setTableTitle('');
    setTableDesc('');
    setDraftColumns(
      buildCustomColumnsFromLabels(['दिनांक', 'नाव / तपशील', 'संख्या', 'रक्कम (₹)', 'शेरा'])
    );
    setNewColLabel('');
    setNewColType('text');
    setShowTableMemberPicker(false);
    setTableMemberSearch('');
    setQueuedTableMembers([]);
    setShowTableModal(true);
  };

  const handleApplyPaddyNoticePreset = () => {
    const base = Date.now();
    if (!tableTitle.trim()) {
      setTableTitle('ईळदा - दैनिक धान खरेदी नोटीस');
    }
    if (!tableDesc.trim()) {
      setTableDesc(`दि. ${toNoticeMarathiDigits(format(new Date(), 'dd/MM/yyyy'))}`);
    }
    setDraftColumns([
      { id: `col_${base}_1`, key: `c_${base}_farmer_id`, label: 'Farmer ID', type: 'text' },
      { id: `col_${base}_2`, key: `c_${base}_farmer_name`, label: 'Farmer Name', type: 'farmer' },
      { id: `col_${base}_3`, key: `c_${base}_hector`, label: 'Hector', type: 'number', decimals: 2 },
      { id: `col_${base}_4`, key: `c_${base}_bags`, label: 'No. Bags', type: 'number', decimals: 0 }
    ]);
    showToast('शेतकरी Search व हेक्टर/पोती रकान्यांसह धान नोटीस टेम्पलेट तयार केले!', 'success');
  };

  const handleApplyMemberLoanPreset = () => {
    const base = Date.now();
    if (!tableTitle.trim()) {
      setTableTitle('सभासद कर्ज व खाते नोंदवही');
    }
    if (!tableDesc.trim()) {
      setTableDesc(`दि. ${toNoticeMarathiDigits(format(new Date(), 'dd/MM/yyyy'))}`);
    }
    const principalKey = `c_${base}_principal`;
    const interestKey = `c_${base}_interest`;
    setDraftColumns([
      { id: `col_${base}_1`, key: `c_${base}_member_no`, label: 'सभासद क्र.', type: 'text' },
      { id: `col_${base}_2`, key: `c_${base}_member_name`, label: 'सभासदाचे नाव', type: 'member' },
      { id: `col_${base}_3`, key: `c_${base}_village`, label: 'गाव', type: 'text' },
      { id: `col_${base}_4`, key: principalKey, label: 'कर्ज मुद्दल (₹)', type: 'number', decimals: 0 },
      { id: `col_${base}_5`, key: interestKey, label: 'व्याज (₹)', type: 'number', decimals: 0 },
      {
        id: `col_${base}_6`,
        key: `c_${base}_total_due`,
        label: 'एकूण थकबाकी (₹)',
        type: 'formula',
        decimals: 0,
        formula: { op: 'add', colAKey: principalKey, colBKey: interestKey }
      },
      { id: `col_${base}_7`, key: `c_${base}_shares`, label: 'शेअर्स (₹)', type: 'number', decimals: 0 },
      { id: `col_${base}_8`, key: `c_${base}_remarks`, label: 'शेरा', type: 'text' }
    ]);
    setShowTableMemberPicker(true);
    showToast('सभासद Search, कर्ज मुद्दल, व्याज व एकूण थकबाकी सूत्रासह टेम्पलेट तयार केले!', 'success');
  };

  const openEditTableModal = (reg: CustomRegister) => {
    setEditingRegisterId(reg.id);
    setTableTitle(reg.title);
    setTableDesc(reg.description || '');
    setDraftColumns(reg.columns.map(c => ({ ...c })));
    setNewColLabel('');
    setNewColType('text');
    setShowTableMemberPicker(false);
    setTableMemberSearch('');
    setQueuedTableMembers([]);
    setShowTableModal(true);
  };

  const handleAddDraftColumn = () => {
    const label = newColLabel.trim();
    if (!label) return;
    const [built] = buildCustomColumnsFromLabels([label]);
    built.type = newColType;
    built.key = `c_${Date.now().toString(36)}_${draftColumns.length + 1}`;
    if (newColType === 'formula') {
      built.formula = buildDefaultFormula(built.id, draftColumns);
      built.decimals = 2;
    }
    setDraftColumns(prev => [...prev, built]);
    setNewColLabel('');
    setNewColType('text');
  };

  const moveDraftColumn = (fromIdx: number, direction: -1 | 1) => {
    setDraftColumns(prev => reorderCustomColumns(prev, fromIdx, fromIdx + direction));
  };

  const handleSaveTable = (e: React.FormEvent) => {
    e.preventDefault();
    const title = tableTitle.trim();
    if (!title) {
      showToast('कृपया टेबलचे नाव टाका.', 'warning');
      return;
    }
    const cleanCols = sanitizeDraftColumns(draftColumns);
    if (cleanCols.length === 0) {
      showToast('किमान १ रकाना (Column) आवश्यक आहे.', 'warning');
      return;
    }

    const buildQueuedMemberRows = (cols: CustomRegisterColumn[], startOrder: number): CustomRegisterRow[] => {
      if (queuedTableMembers.length === 0) return [];
      const todayIso = format(new Date(), 'yyyy-MM-dd');
      const nowBase = Date.now();
      return queuedTableMembers.map((m, idx) => {
        const seedVals: Record<string, string | number> = {};
        cols.forEach(c => {
          if (c.type === 'date') seedVals[c.key] = todayIso;
        });
        return {
          id: `crow_${nowBase}_${startOrder + idx}`,
          values: buildCustomRowValuesFromMember(m, cols, settings, seedVals, undefined, todayIso),
          createdAt: nowBase + idx
        };
      });
    };

    if (editingRegisterId) {
      const existing = customRegisters.find(r => r.id === editingRegisterId);
      if (!existing) return;
      const appendedRows = buildQueuedMemberRows(cleanCols, existing.rows.length);
      const combinedRows = [...existing.rows, ...appendedRows];
      const recalculatedRows = computeCustomRegisterTable(cleanCols, combinedRows).evaluatedRows.map(
        (item, idx) => ({
          ...combinedRows[idx],
          values: item.values
        })
      );
      updateCustomRegister({
        ...existing,
        title,
        description: tableDesc.trim() || undefined,
        columns: cleanCols,
        rows: recalculatedRows,
        updatedAt: Date.now()
      });
      setShowTableModal(false);
      showToast(
        appendedRows.length > 0
          ? `"${title}" अपडेट झाले (${appendedRows.length} नवीन सभासद नोंदी जोडल्या)!`
          : `"${title}" टेबल व रकाने अपडेट झाले!`,
        'success',
        'टेबल अपडेट'
      );
    } else {
      const queuedRows = buildQueuedMemberRows(cleanCols, 0);
      const evaluatedInitialRows =
        queuedRows.length > 0
          ? computeCustomRegisterTable(cleanCols, queuedRows).evaluatedRows.map((item, idx) => ({
              ...queuedRows[idx],
              values: item.values
            }))
          : [];
      const newReg: CustomRegister = {
        id: `creg_${Date.now()}`,
        title,
        description: tableDesc.trim() || undefined,
        columns: cleanCols,
        rows: evaluatedInitialRows,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      addCustomRegister(newReg);
      setShowTableModal(false);
      selectRegister(newReg.id);
      showToast(
        evaluatedInitialRows.length > 0
          ? `नवीन टेबल "${title}" (${evaluatedInitialRows.length} सभासद नोंदींसह) तयार झाले!`
          : `नवीन टेबल "${title}" तयार झाले!`,
        'success',
        'टेबल तयार'
      );
    }
  };

  const handleDeleteTable = async (reg: CustomRegister) => {
    const confirmed = await showConfirm({
      title: 'Delete Custom Table',
      titleMr: 'कस्टम टेबल काढून टाका',
      message: `Delete "${reg.title}" with ${reg.rows.length} entries permanently?`,
      messageMr: `टेबल "${reg.title}" (${reg.rows.length} नोंदींसह) कायमचे काढायचे का?`,
      icon: '🗑️',
      confirmText: 'Delete',
      confirmTextMr: 'होय, काढा',
      cancelText: 'Cancel',
      cancelTextMr: 'रद्द करा',
      confirmColor: 'red',
      requirePin: settings.securityPin || '1234',
      pinLabelMr: 'कस्टम टेबल काढण्यासाठी Security PIN टाका'
    });
    if (!confirmed) return;
    deleteCustomRegister(reg.id);
    showToast(`टेबल "${reg.title}" काढून टाकले!`, 'success', 'डिलीट पूर्ण');
  };

  // --- Add / Edit Row Modal State ---
  const [showRowModal, setShowRowModal] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [rowValues, setRowValues] = useState<Record<string, string | number>>({});
  const [activeFarmerColKey, setActiveFarmerColKey] = useState<string | null>(null);
  const [activeMemberColKey, setActiveMemberColKey] = useState<string | null>(null);
  const [rowMemberQuickQuery, setRowMemberQuickQuery] = useState('');

  // --- Poster / Print / WhatsApp Share Modal State ---
  const [showPosterModal, setShowPosterModal] = useState(false);
  const [posterTheme, setPosterTheme] = useState<'emerald' | 'indigo' | 'classic'>('emerald');
  const [posterSubtitle, setPosterSubtitle] = useState('');
  const [posterShowSociety, setPosterShowSociety] = useState(true);
  const [posterUseMarathiDigits, setPosterUseMarathiDigits] = useState(true);
  const [isPosterExporting, setIsPosterExporting] = useState(false);
  const posterPreviewRef = useRef<HTMLDivElement>(null);

  const activeFarmerQuery = activeFarmerColKey ? String(rowValues[activeFarmerColKey] ?? '') : '';
  const rowFarmerSuggestions = useMemo(() => {
    if (!activeFarmerColKey || !showRowModal) return [];
    return getFarmerSuggestionsForNotice(
      paddyFarmerProfiles,
      members,
      paddyTokens,
      activeSeasonCode,
      activeFarmerQuery,
      'ALL'
    ).slice(0, 12);
  }, [activeFarmerColKey, showRowModal, paddyFarmerProfiles, members, paddyTokens, activeSeasonCode, activeFarmerQuery]);

  const activeMemberQuery = activeMemberColKey ? String(rowValues[activeMemberColKey] ?? '') : '';
  const rowMemberSuggestions = useMemo(() => {
    if (!activeMemberColKey || !showRowModal) return [];
    return searchMembersForCustomRegister(members, activeMemberQuery, settings, 12);
  }, [activeMemberColKey, showRowModal, members, activeMemberQuery, settings]);

  const rowQuickMemberSuggestions = useMemo(() => {
    if (!showRowModal || !rowMemberQuickQuery.trim()) return [];
    return searchMembersForCustomRegister(members, rowMemberQuickQuery, settings, 10);
  }, [showRowModal, rowMemberQuickQuery, members, settings]);

  const handleSelectMemberForRow = (
    targetColKey: string | undefined,
    item: MemberLookupSuggestion
  ) => {
    if (!activeRegister) return;
    setRowValues(prev =>
      buildCustomRowValuesFromMember(
        item.member,
        activeRegister.columns,
        settings,
        prev,
        targetColKey
      )
    );
    setActiveMemberColKey(null);
    setRowMemberQuickQuery('');
    showToast(
      `${item.member.name} (कर्ज: ₹${item.snapshot.totalLoanDue.toLocaleString('en-IN')}) माहिती रकान्यांत भरली!`,
      'info'
    );
  };

  const handleSelectFarmerForRow = (targetColKey: string, f: NoticeFarmerSuggestion) => {
    if (!activeRegister) return;
    setRowValues(prev => {
      const next: Record<string, string | number> = { ...prev, [targetColKey]: f.name };
      activeRegister.columns.forEach(c => {
        if (c.key === targetColKey || c.type === 'formula') return;
        const lbl = c.label.toLowerCase();
        if (/(farmer\s*id|महामंडळ.*id|paddy.*id)/i.test(lbl) || lbl.trim() === 'id') {
          if (f.paddyFarmerId) next[c.key] = f.paddyFarmerId;
        } else if (/(hector|hectare|हेक्टर|धान\s*क्षेत्र|क्षेत्र|आराजी)/i.test(lbl)) {
          next[c.key] = Number(f.hector.toFixed(2));
        } else if (/(bags|पोती|पोते)/i.test(lbl) && (!prev[c.key] || Number(prev[c.key]) === 0)) {
          next[c.key] = suggestBagsFromHector(f.hector);
        } else if (/(गांव|गाव|village)/i.test(lbl) && f.village) {
          next[c.key] = f.village;
        } else if (/(सभासद\s*क्र|member\s*no)/i.test(lbl) && f.memberNo) {
          next[c.key] = f.memberNo;
        }
      });
      return next;
    });
    setActiveFarmerColKey(null);
    showToast(`${f.name} (${f.paddyFarmerId || f.village}) माहिती रकान्यांत भरली!`, 'info');
  };

  const openPosterModal = () => {
    if (!activeRegister) return;
    setPosterSubtitle(
      activeRegister.description || `दि. ${format(new Date(), 'dd/MM/yyyy')}`
    );
    setShowPosterModal(true);
  };

  const handleOpenNewRowModalWithReset = () => {
    setActiveFarmerColKey(null);
    setActiveMemberColKey(null);
    setRowMemberQuickQuery('');
    openNewRowModal();
  };

  const openNewRowModal = () => {
    if (!activeRegister) return;
    const initVals: Record<string, string | number> = {};
    activeRegister.columns.forEach(c => {
      if (c.type === 'formula') return;
      initVals[c.key] = c.type === 'date' ? format(new Date(), 'yyyy-MM-dd') : '';
    });
    setActiveFarmerColKey(null);
    setActiveMemberColKey(null);
    setRowMemberQuickQuery('');
    setEditingRowId(null);
    setRowValues(initVals);
    setShowRowModal(true);
  };

  const openEditRowModal = (row: CustomRegisterRow) => {
    setActiveFarmerColKey(null);
    setActiveMemberColKey(null);
    setRowMemberQuickQuery('');
    setEditingRowId(row.id);
    setRowValues({ ...row.values });
    setShowRowModal(true);
  };

  const modalPreviewValues = useMemo(() => {
    if (!activeRegister) return {} as Record<string, string | number>;
    return evaluateCustomRowValues(activeRegister.columns, rowValues);
  }, [activeRegister, rowValues]);

  const handleSaveRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRegister) return;
    const cleanedValues: Record<string, string | number> = {};
    activeRegister.columns.forEach(c => {
      if (c.type === 'formula') return;
      const raw = rowValues[c.key];
      if (c.type === 'number') {
        const num = Number(raw);
        cleanedValues[c.key] = raw === '' || raw === undefined || isNaN(num) ? 0 : num;
      } else {
        cleanedValues[c.key] = String(raw ?? '').trim();
      }
    });
    const evaluatedValues = evaluateCustomRowValues(activeRegister.columns, cleanedValues);

    if (editingRowId) {
      const existingRow = activeRegister.rows.find(r => r.id === editingRowId);
      updateCustomRegisterRow(activeRegister.id, {
        id: editingRowId,
        values: evaluatedValues,
        createdAt: existingRow?.createdAt || Date.now(),
        updatedAt: Date.now()
      });
      showToast('नोंद अपडेट झाली!', 'success', 'अपडेट पूर्ण');
    } else {
      addCustomRegisterRow(activeRegister.id, {
        id: `crow_${Date.now()}`,
        values: evaluatedValues,
        createdAt: Date.now()
      });
      showToast('नवीन नोंद जतन झाली!', 'success', 'नोंद जतन');
    }
    setShowRowModal(false);
  };

  const handleDeleteRow = async (row: CustomRegisterRow) => {
    if (!activeRegister) return;
    const confirmed = await showConfirm({
      title: 'Delete Entry',
      titleMr: 'नोंद काढून टाका',
      message: 'Remove this row from the custom table?',
      messageMr: 'ही नोंद टेबलमधून काढून टाकायची का?',
      icon: '🗑️',
      confirmText: 'Delete',
      confirmTextMr: 'होय, काढा',
      cancelText: 'Cancel',
      cancelTextMr: 'रद्द करा',
      confirmColor: 'red',
      requirePin: settings.securityPin || '1234',
      pinLabelMr: 'नोंद काढण्यासाठी Security PIN टाका'
    });
    if (!confirmed) return;
    deleteCustomRegisterRow(activeRegister.id, row.id);
    showToast('नोंद काढून टाकली!', 'success', 'डिलीट पूर्ण');
  };

  const filteredRows = useMemo(() => {
    if (!activeRegister) return [];
    const q = rowSearch.trim().toLowerCase();
    if (!q) return activeRegister.rows;
    return activeRegister.rows.filter(r =>
      activeRegister.columns.some(c => String(r.values[c.key] ?? '').toLowerCase().includes(q))
    );
  }, [activeRegister, rowSearch]);

  const { evaluatedRows, totals: numericTotals, averages: numericAverages } = useMemo(() => {
    if (!activeRegister) {
      return {
        evaluatedRows: [] as Array<{ row: CustomRegisterRow; values: Record<string, string | number> }>,
        totals: {} as Record<string, number>,
        averages: {} as Record<string, number>
      };
    }
    return computeCustomRegisterTable(activeRegister.columns, filteredRows);
  }, [activeRegister, filteredRows]);

  const hasCalculableCol = Boolean(activeRegister?.columns.some(isCalculableColumn));

  const formatCellNumber = (val: unknown, col: CustomRegisterColumn): string => {
    const n = Number(val) || 0;
    const formatted = n.toLocaleString('en-IN', { maximumFractionDigits: col.decimals ?? 2 });
    return isPercentFormulaCol(col) ? `${formatted}%` : col.suffix ? `${formatted} ${col.suffix}` : formatted;
  };

  const handleExportExcel = async () => {
    if (!activeRegister) return;
    const wb = XLSXStyle.utils.book_new();
    const headers = [
      'अ.क्र.',
      ...activeRegister.columns.map(c => (isPercentFormulaCol(c) && !c.label.includes('%') ? `${c.label} (%)` : c.label))
    ];
    const rows = evaluatedRows.map(({ values }, idx) => [
      idx + 1,
      ...activeRegister.columns.map(c => {
        const val = values[c.key];
        if (isCalculableColumn(c)) return Number((Number(val) || 0).toFixed(c.decimals ?? 2));
        if (c.type === 'date' && typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
          return `${val.slice(8, 10)}-${val.slice(5, 7)}-${val.slice(0, 4)}`;
        }
        return String(val ?? '-');
      })
    ]);
    const totalsRow = hasCalculableCol
      ? [
          '',
          ...activeRegister.columns.map((c, idx) =>
            isCalculableColumn(c)
              ? Number((numericTotals[c.key] || 0).toFixed(c.decimals ?? 2))
              : idx === 0
              ? `एकूण (${evaluatedRows.length})`
              : ''
          )
        ]
      : undefined;

    const ws = buildGenericStyledSheet({
      title: activeRegister.title,
      subtitle: `${activeRegister.description || 'कस्टम नोंदवही'} | तारीख: ${format(new Date(), 'dd-MM-yyyy')}`,
      headers,
      rows,
      totalsRow,
      alignments: [
        'center',
        ...activeRegister.columns.map(c => (isCalculableColumn(c) ? 'right' : c.type === 'date' ? 'center' : 'left'))
      ] as any,
      colWidths: [8, ...activeRegister.columns.map(() => 18)]
    });
    XLSXStyle.utils.book_append_sheet(wb, ws, 'Custom_Register');
    const safeTitle = activeRegister.title.replace(/[^\w\u0900-\u097f]+/g, '_');
    await saveWorkbookBlob(wb, `${safeTitle}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  };

  return (
    <div className="p-4 md:p-6 pb-24 space-y-5">
      {/* Header (Sticky + auto frosted blur on scroll) */}
      <StickyPageHeader
        className="-mx-4 md:-mx-6 px-4 md:px-6 -mt-4 md:-mt-6 pt-3 md:pt-4 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        defaultClassName="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shadow-sm"
        scrolledClassName="bg-white/75 dark:bg-slate-800/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 transition"
            title="मागे जा"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
              <Table2 className="text-indigo-600 dark:text-indigo-400" />
              कस्टम नोंदवही व टेबल्स
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              तुमच्या सोसायटीसाठी हवी तशी नवीन डायनॅमिक टेबल्स तयार करा — स्वतः किंवा Society Mitra कडून!
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openNewTableModal}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm transition self-start sm:self-auto"
        >
          <Plus size={16} /> नवीन कस्टम टेबल तयार करा
        </button>
      </StickyPageHeader>

      {customRegisters.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
            <Sparkles size={28} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-white">अद्याप कोणतेही कस्टम टेबल नाही</h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
              वरील बटणावरून नवीन टेबल बनवा किंवा खालील उजव्या कोपऱ्यातील <b>Society Mitra</b> ला सांगा:
              <br />
              <span className="italic text-indigo-600 dark:text-indigo-300">
                &quot;&apos;खत वाटप नोंद&apos; नावाचे नवीन टेबल बनव — तारीख, शेतकरी नाव, पोती, रक्कम&quot;
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={openNewTableModal}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-2 shadow-sm"
          >
            <Plus size={16} /> पहिले टेबल बनवा
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          {/* Sidebar List of Registers */}
          <div className="lg:col-span-1 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
              सर्व टेबल्स ({customRegisters.length})
            </h2>
            <div className="space-y-2">
              {customRegisters.map(reg => {
                const isSelected = reg.id === activeRegister?.id;
                return (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => selectRegister(reg.id)}
                    className={`w-full text-left p-3 rounded-xl border transition ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-900/30 border-indigo-400 dark:border-indigo-600 shadow-sm'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                    }`}
                  >
                    <div className="font-bold text-sm text-slate-800 dark:text-white truncate">
                      {reg.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center justify-between">
                      <span>{reg.columns.length} रकाने • {reg.rows.length} नोंदी</span>
                      <span>{format(new Date(reg.createdAt), 'dd-MM-yy')}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Table View */}
          {activeRegister && (
            <div className="lg:col-span-3 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 border-b dark:border-slate-700 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-800 dark:text-white">
                      {activeRegister.title}
                    </h2>
                    {activeRegister.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {activeRegister.description}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenNewRowModalWithReset}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                    >
                      <Plus size={14} /> नवीन नोंद
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditTableModal(activeRegister)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1"
                    >
                      <Columns size={14} /> रकाने सुधारा
                    </button>
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                    >
                      <FileSpreadsheet size={14} /> Excel
                    </button>
                    <button
                      type="button"
                      onClick={openPosterModal}
                      disabled={evaluatedRows.length === 0}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm disabled:opacity-40"
                      title="A4 प्रिंट, PDF, आकर्षक JPG पोस्टर आणि WhatsApp शेअर"
                    >
                      <Share2 size={14} /> प्रिंट / आकर्षक JPG / WhatsApp
                    </button>
                    {isAdminUser && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTable(activeRegister)}
                        className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-300"
                        title="हे टेबल काढा"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SearchInput
                    placeholder="टेबलमध्ये शोधा..."
                    value={rowSearch}
                    onChangeValue={setRowSearch}
                    containerClassName="max-w-xs flex-1 min-w-[180px]"
                    inputClassName="w-full pl-8 pr-8 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none"
                    leftIconSize={14}
                  />
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {activeRegister.columns
                      .filter(c => c.type === 'formula' && c.formula)
                      .map(c => (
                        <span
                          key={c.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700 font-medium"
                        >
                          <Calculator size={11} />
                          <b>{c.label}</b> = {formatFormulaDescription(c, activeRegister.columns)}
                        </span>
                      ))}
                    {!activeRegister.columns.some(c => c.type === 'formula') && (
                      <button
                        type="button"
                        onClick={() => openEditTableModal(activeRegister)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 font-bold transition"
                      >
                        <Calculator size={12} /> गुणाकार / भागाकार / टक्केवारी (Formula) जोडा
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[65vh]">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2.5 w-12">अ.क्र.</th>
                      {activeRegister.columns.map((col, colIdx) => (
                        <th
                          key={col.id}
                          title={col.type === 'formula' ? formatFormulaDescription(col, activeRegister.columns) : undefined}
                          className={`px-3 py-2.5 whitespace-nowrap ${isCalculableColumn(col) ? 'text-right' : ''}`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-mono text-[10px] font-black">
                              {getColumnLetter(colIdx)}
                            </span>
                            <span>{col.label}</span>
                            {col.type === 'formula' && (
                              <span className="px-1 py-0.2 rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold lowercase">
                                fx
                              </span>
                            )}
                          </span>
                        </th>
                      ))}
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">कृती</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {evaluatedRows.map(({ row, values }, idx) => (
                      <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40">
                        <td className="px-3 py-2.5 text-xs text-slate-500">{idx + 1}</td>
                        {activeRegister.columns.map(col => {
                          const raw = values[col.key];
                          let disp = String(raw ?? '-');
                          if (isCalculableColumn(col)) {
                            disp = formatCellNumber(raw, col);
                          } else if (col.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(disp)) {
                            disp = `${disp.slice(8, 10)}-${disp.slice(5, 7)}-${disp.slice(0, 4)}`;
                          }
                          return (
                            <td
                              key={col.id}
                              className={`px-3 py-2.5 whitespace-nowrap ${
                                isCalculableColumn(col) ? 'text-right font-mono font-bold' : ''
                              } ${col.type === 'formula' ? 'text-indigo-700 dark:text-indigo-300 bg-indigo-50/30 dark:bg-indigo-900/10' : ''}`}
                            >
                              {disp || '-'}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {isAdminUser ? (
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditRowModal(row)}
                                className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded"
                                title="Edit"
                              >
                                <Edit size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(row)}
                                className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                                title="Delete"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">नोंद</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {evaluatedRows.length === 0 && (
                      <tr>
                        <td colSpan={activeRegister.columns.length + 2} className="p-8 text-center text-slate-400">
                          अद्याप नोंद नाही. वरील &quot;+ नवीन नोंद&quot; बटणावर क्लिक करा.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {evaluatedRows.length > 0 && hasCalculableCol && (
                    <tfoot className="bg-slate-100/90 dark:bg-slate-900/90 font-bold text-xs border-t-2 border-slate-200 dark:border-slate-700">
                      <tr>
                        <td className="px-3 py-2.5">{evaluatedRows.length}</td>
                        {activeRegister.columns.map((col, idx) => (
                          <td
                            key={col.id}
                            className={`px-3 py-2.5 whitespace-nowrap ${
                              isCalculableColumn(col) ? 'text-right font-mono text-indigo-700 dark:text-indigo-300' : ''
                            }`}
                          >
                            {isCalculableColumn(col)
                              ? formatCellNumber(numericTotals[col.key] || 0, col)
                              : idx === 0
                              ? 'एकूण'
                              : ''}
                          </td>
                        ))}
                        <td />
                      </tr>
                      {evaluatedRows.length > 1 && (
                        <tr className="bg-slate-50/90 dark:bg-slate-800/80 text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-700">
                          <td className="px-3 py-1.5">—</td>
                          {activeRegister.columns.map((col, idx) => (
                            <td
                              key={col.id}
                              className={`px-3 py-1.5 whitespace-nowrap ${
                                isCalculableColumn(col) ? 'text-right font-mono' : ''
                              }`}
                            >
                              {isCalculableColumn(col)
                                ? formatCellNumber(numericAverages[col.key] || 0, col)
                                : idx === 0
                                ? 'सरासरी'
                                : ''}
                            </td>
                          ))}
                          <td />
                        </tr>
                      )}
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Table Modal */}
      {showTableModal && (
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
            <div className="px-4 py-3 bg-indigo-600 text-white flex justify-between items-center">
              <h3 className="font-bold text-base">
                {editingRegisterId ? 'टेबल व रकाने सुधारा' : 'नवीन कस्टम टेबल तयार करा'}
              </h3>
              <button type="button" onClick={() => setShowTableModal(false)} className="p-1 rounded hover:bg-white/15">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveTable} className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">टेबलचे नाव *</label>
                <input
                  type="text"
                  required
                  value={tableTitle}
                  onChange={e => setTableTitle(e.target.value)}
                  placeholder="उदा. खत वाटप नोंदवही"
                  className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">तपशील (ऐच्छिक)</label>
                <input
                  type="text"
                  value={tableDesc}
                  onChange={e => setTableDesc(e.target.value)}
                  placeholder="उदा. खरीप २०२५-२६ हंगामासाठी"
                  className="w-full p-2 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white"
                />
              </div>

              {!editingRegisterId && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                    तयार टेम्पलेट (Search व सूत्रासह):
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleApplyMemberLoanPreset}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm"
                    >
                      📋 सभासद कर्ज व खाते नोंदवही
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyPaddyNoticePreset}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm"
                    >
                      🌾 धान खरेदी गाव नोटीस (PDF 1)
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label className="block text-xs font-bold text-slate-500">रकाने (Columns — A, B, C...)</label>
                  <span className="text-[11px] text-indigo-600 dark:text-indigo-300 font-medium">
                    ↑ ↓ ने रकाना मागे-पुढे करा • अक्षरे (A, B, C) वरून सूत्र निवडा
                  </span>
                </div>
                {draftColumns.map((col, idx) => {
                  const colLetter = getColumnLetter(idx);
                  const candidateCols = draftColumns
                    .map((c, cIdx) => ({ col: c, letter: getColumnLetter(cIdx) }))
                    .filter(item => item.col.id !== col.id && isCalculableColumn(item.col));
                  const f = col.formula;
                  const useConstantB = f ? !f.colBKey : true;
                  return (
                    <div key={col.id} className="space-y-2 p-2 rounded-xl border dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50">
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2">
                        <span
                          className="w-6 h-6 shrink-0 rounded-md bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 font-mono text-xs font-black flex items-center justify-center"
                          title={`रकाना ${colLetter}`}
                        >
                          {colLetter}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveDraftColumn(idx, -1)}
                            className="p-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-900/40 disabled:opacity-30 disabled:pointer-events-none transition"
                            title="रकाना मागे / वर सरकवा"
                            aria-label={`रकाना ${col.label || colLetter} मागे सरकवा`}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draftColumns.length - 1}
                            onClick={() => moveDraftColumn(idx, 1)}
                            className="p-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-900/40 disabled:opacity-30 disabled:pointer-events-none transition"
                            title="रकाना पुढे / खाली सरकवा"
                            aria-label={`रकाना ${col.label || colLetter} पुढे सरकवा`}
                          >
                            <ArrowDown size={13} />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={col.label}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftColumns(prev => prev.map((c, i) => (i === idx ? { ...c, label: val } : c)));
                          }}
                          className="flex-1 min-w-[120px] p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 dark:text-white font-medium"
                        />
                        <select
                          value={col.type}
                          onChange={e => {
                            const t = e.target.value as CustomRegisterColumn['type'];
                            setDraftColumns(prev =>
                              prev.map((c, i) => {
                                if (i !== idx) return c;
                                if (t === 'formula') {
                                  return {
                                    ...c,
                                    type: 'formula',
                                    formula: c.formula || buildDefaultFormula(c.id, prev),
                                    decimals: c.decimals ?? 2
                                  };
                                }
                                return { ...c, type: t };
                              })
                            );
                          }}
                          className="p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 dark:text-white max-w-[165px] sm:max-w-none"
                        >
                          <option value="text">मजकूर (Text)</option>
                          <option value="member">सभासद शोध (Member Search)</option>
                          <option value="farmer">शेतकरी शोध (Farmer Search)</option>
                          <option value="number">संख्या (Number)</option>
                          <option value="date">दिनांक (Date)</option>
                          <option value="formula">गणना / सूत्र (Formula)</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setDraftColumns(prev => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded shrink-0"
                          title="रकाना काढा"
                        >
                          <X size={15} />
                        </button>
                      </div>

                      {col.type === 'formula' && (
                        <div className="p-2.5 rounded-lg bg-indigo-50/80 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 space-y-2 text-xs">
                          {candidateCols.length === 0 ? (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                              ⚠️ सूत्र वापरण्यासाठी आधी किमान १ &quot;संख्या (Number)&quot; रकाना तयार करा.
                            </p>
                          ) : (
                            <>
                              <div>
                                <label className="block text-[10px] font-bold text-indigo-700 dark:text-indigo-300 mb-1">
                                  गणनेचा प्रकार (गुणाकार / भागाकार / टक्केवारी)
                                </label>
                                <select
                                  value={f?.op || 'multiply'}
                                  onChange={e => {
                                    const op = e.target.value as CustomFormulaOp;
                                    setDraftColumns(prev =>
                                      prev.map((c, i) => {
                                        if (i !== idx) return c;
                                        const baseF = c.formula || buildDefaultFormula(c.id, prev);
                                        return { ...c, formula: { ...baseF, op } };
                                      })
                                    );
                                  }}
                                  className="w-full p-1.5 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 dark:text-white font-semibold"
                                >
                                  {FORMULA_OP_OPTIONS.map(opt => (
                                    <option key={opt.op} value={opt.op}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 mb-1">१ला रकाना</label>
                                  <select
                                    value={f?.colAKey || candidateCols[0]?.col.key || ''}
                                    onChange={e => {
                                      const colAKey = e.target.value;
                                      setDraftColumns(prev =>
                                        prev.map((c, i) =>
                                          i === idx && c.formula ? { ...c, formula: { ...c.formula, colAKey } } : c
                                        )
                                      );
                                    }}
                                    className="w-full p-1.5 rounded-lg border dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white"
                                  >
                                    {candidateCols.map(cand => (
                                      <option key={cand.col.key} value={cand.col.key}>
                                        [{cand.letter}] {cand.col.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {f?.op !== 'share_of_total' && (
                                  <div>
                                    <div className="flex items-center justify-between mb-1">
                                      <label className="text-[10px] font-bold text-slate-500">
                                        {f?.op === 'percent_of' ? 'टक्के (%) किंवा २रा रकाना' : '२रा रकाना / संख्या'}
                                      </label>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDraftColumns(prev =>
                                            prev.map((c, i) => {
                                              if (i !== idx || !c.formula) return c;
                                              if (useConstantB) {
                                                const otherCol =
                                                  candidateCols.find(cc => cc.col.key !== c.formula!.colAKey)?.col.key ||
                                                  candidateCols[0]?.col.key ||
                                                  '';
                                                return {
                                                  ...c,
                                                  formula: { ...c.formula, colBKey: otherCol, constantB: undefined }
                                                };
                                              }
                                              return {
                                                ...c,
                                                formula: {
                                                  ...c.formula,
                                                  colBKey: undefined,
                                                  constantB: c.formula.op === 'percent_of' ? 10 : 1
                                                }
                                              };
                                            })
                                          );
                                        }}
                                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300 underline"
                                      >
                                        {useConstantB ? 'दुसरा रकाना निवडा' : 'ठराविक संख्या / % टाका'}
                                      </button>
                                    </div>
                                    {!useConstantB ? (
                                      <select
                                        value={f?.colBKey || ''}
                                        onChange={e => {
                                          const colBKey = e.target.value;
                                          setDraftColumns(prev =>
                                            prev.map((c, i) =>
                                              i === idx && c.formula
                                                ? { ...c, formula: { ...c.formula, colBKey, constantB: undefined } }
                                                : c
                                            )
                                          );
                                        }}
                                        className="w-full p-1.5 rounded-lg border dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white"
                                      >
                                        {candidateCols.map(cand => (
                                          <option key={cand.col.key} value={cand.col.key}>
                                            [{cand.letter}] {cand.col.label}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <input
                                        type="number"
                                        step="any"
                                        value={f?.constantB ?? 0}
                                        onChange={e => {
                                          const constantB = e.target.value === '' ? 0 : Number(e.target.value);
                                          setDraftColumns(prev =>
                                            prev.map((c, i) =>
                                              i === idx && c.formula
                                                ? { ...c, formula: { ...c.formula, colBKey: undefined, constantB } }
                                                : c
                                            )
                                          );
                                        }}
                                        placeholder={f?.op === 'percent_of' ? 'उदा. 18 (%)' : 'उदा. 2300'}
                                        className="w-full p-1.5 rounded-lg border dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono"
                                      />
                                    )}
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                                <span className="text-indigo-700 dark:text-indigo-300 font-bold">
                                  सूत्राचे रूप: [{colLetter}] {col.label || 'हा रकाना'} = {formatFormulaDescription(col, draftColumns)}
                                </span>
                                <span className="text-slate-500 dark:text-slate-400 italic">
                                  {FORMULA_OP_OPTIONS.find(o => o.op === f?.op)?.hint}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                <div className="flex items-center gap-2 pt-2 border-t dark:border-slate-700">
                  <input
                    type="text"
                    value={newColLabel}
                    onChange={e => {
                      const val = e.target.value;
                      setNewColLabel(val);
                      if (newColType !== 'formula') {
                        setNewColType(inferCustomColumnType(val));
                      }
                    }}
                    placeholder="नवीन रकान्याचे नाव..."
                    className="flex-1 p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 dark:text-white"
                  />
                  <select
                    value={newColType}
                    onChange={e => setNewColType(e.target.value as CustomRegisterColumn['type'])}
                    className="p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 dark:text-white"
                  >
                    <option value="text">मजकूर</option>
                    <option value="member">सभासद शोध (Member Search)</option>
                    <option value="farmer">शेतकरी शोध (Farmer Search)</option>
                    <option value="number">संख्या</option>
                    <option value="date">दिनांक</option>
                    <option value="formula">गणना / सूत्र (× ÷ %)</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddDraftColumn}
                    className="px-3 py-2 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 text-xs font-bold"
                  >
                    + जोडा
                  </button>
                </div>
              </div>

              {/* Optional Member Search & Auto-Fill Picker during Table Creation / Editing */}
              <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-blue-800 dark:text-blue-200 flex items-center gap-1.5">
                      <Users size={14} /> आवश्यकता भासल्यास सभासद Search करून माहिती भरा (ऐच्छिक)
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      सभासद निवडल्यास नाव, स.क्र., गाव, कर्ज मुद्दल, व्याज, एकूण थकबाकी व शेअर्स आपोआप टेबलमध्ये जोडले जातील.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTableMemberPicker(p => !p)}
                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0 shadow-sm"
                  >
                    {showTableMemberPicker
                      ? '▲ बंद करा'
                      : `🔍 सभासद जोडा${queuedTableMembers.length > 0 ? ` (${queuedTableMembers.length})` : ''}`}
                  </button>
                </div>

                {queuedTableMembers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {queuedTableMembers.map(m => {
                      const snap = computeMemberSnapshot(m, settings);
                      return (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 shadow-xs"
                        >
                          <span className="truncate max-w-[140px]">{m.name}</span>
                          {snap.totalLoanDue > 0 && (
                            <span className="text-[10px] font-mono text-rose-600 dark:text-rose-300">
                              ₹{snap.totalLoanDue.toLocaleString('en-IN')}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleQueuedTableMember(m)}
                            className="text-slate-400 hover:text-red-500"
                            title="काढा"
                          >
                            <X size={12} />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {showTableMemberPicker && (
                  <div className="space-y-1.5 pt-1">
                    <SearchInput
                      value={tableMemberSearch}
                      onChangeValue={setTableMemberSearch}
                      placeholder="सभासदाचे नाव, क्र. (उदा. 101) किंवा गाव शोधा..."
                      inputClassName="w-full pl-9 pr-8 py-2 text-xs border border-blue-200 dark:border-blue-700 rounded-xl bg-white dark:bg-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="max-h-48 overflow-y-auto rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                      {tableMemberSuggestions.length === 0 ? (
                        <div className="p-3 text-center text-xs text-slate-500">जुळणारा सभासद सापडला नाही.</div>
                      ) : (
                        tableMemberSuggestions.map(({ member, snapshot }) => {
                          const isAdded = queuedTableMembers.some(q => q.id === member.id);
                          return (
                            <button
                              key={member.id}
                              type="button"
                              onClick={() => toggleQueuedTableMember(member)}
                              className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition ${
                                isAdded
                                  ? 'bg-blue-50/90 dark:bg-blue-900/30'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-slate-800 dark:text-white truncate">
                                  {member.name}
                                </div>
                                <div className="text-[10px] text-slate-500 flex flex-wrap gap-1.5">
                                  <span className="font-mono text-indigo-600 dark:text-indigo-300">स.क्र. {member.memberNo}</span>
                                  <span>• {member.village || '-'}</span>
                                  <span>• कर्ज: ₹{snapshot.totalLoanDue.toLocaleString('en-IN')}</span>
                                  {snapshot.shareBalance > 0 && (
                                    <span>• शेअर्स: ₹{snapshot.shareBalance.toLocaleString('en-IN')}</span>
                                  )}
                                </div>
                              </div>
                              <span
                                className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${
                                  isAdded
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-200'
                                }`}
                              >
                                {isAdded ? '✓ निवडले' : '+ जोडा'}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t dark:border-slate-700">
                <button type="button" onClick={() => setShowTableModal(false)} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">
                  रद्द
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5">
                  <Save size={15} /> जतन करा
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Row Modal */}
      {showRowModal && activeRegister && (
        <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
            <div className="px-4 py-3 bg-blue-600 text-white flex justify-between items-center">
              <h3 className="font-bold text-base">
                {editingRowId ? 'नोंद संपादित करा' : `${activeRegister.title} — नवीन नोंद`}
              </h3>
              <button type="button" onClick={() => setShowRowModal(false)} className="p-1 rounded hover:bg-white/15">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveRow} className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3 text-sm">
              <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 space-y-1.5">
                <div className="text-[11px] font-bold text-blue-800 dark:text-blue-200 flex items-center gap-1">
                  <Users size={13} /> ऐच्छिक: सभासद Search करून रकाने भरा (नाव, कर्ज, व्याज इ.)
                </div>
                <SearchInput
                  value={rowMemberQuickQuery}
                  onChangeValue={setRowMemberQuickQuery}
                  placeholder="सभासदाचे नाव, क्र. किंवा गाव टाइप करा..."
                  inputClassName="w-full pl-9 pr-8 py-2 text-xs border border-blue-200 dark:border-blue-700 rounded-xl bg-white dark:bg-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
                {rowMemberQuickQuery.trim().length > 0 && rowQuickMemberSuggestions.length > 0 && (
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-blue-200 dark:border-blue-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {rowQuickMemberSuggestions.map(item => (
                      <button
                        key={item.member.id}
                        type="button"
                        onClick={() => handleSelectMemberForRow(undefined, item)}
                        className="w-full text-left px-3 py-2 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-slate-800 dark:text-white truncate">
                            {item.member.name}
                          </div>
                          <div className="text-[10px] text-slate-500 flex flex-wrap gap-1.5">
                            <span className="font-mono text-indigo-600 dark:text-indigo-300">स.क्र. {item.member.memberNo}</span>
                            <span>• {item.member.village || '-'}</span>
                            <span>• कर्ज: ₹{item.snapshot.totalLoanDue.toLocaleString('en-IN')}</span>
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold">
                          भरा
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {rowMemberQuickQuery.trim().length > 0 && rowQuickMemberSuggestions.length === 0 && (
                  <div className="text-[11px] text-slate-500 px-1">जुळणारा सभासद सापडला नाही.</div>
                )}
              </div>

              {activeRegister.columns.map((col, colIdx) => (
                <div key={col.id}>
                  <label className="block text-xs font-bold text-slate-500 mb-1">
                    <span className="inline-block mr-1 px-1 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-mono text-[10px]">
                      {getColumnLetter(colIdx)}
                    </span>
                    {col.label}
                    {col.type === 'formula' && col.formula && (
                      <span className="ml-1.5 text-[10px] font-normal text-indigo-600 dark:text-indigo-300">
                        (आपोआप: {formatFormulaDescription(col, activeRegister.columns)})
                      </span>
                    )}
                  </label>
                  {col.type === 'formula' ? (
                    <div className="w-full p-2.5 border border-indigo-200 dark:border-indigo-700 rounded-xl bg-indigo-50/70 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-200 font-mono font-bold flex items-center justify-between">
                      <span className="text-[11px] font-sans font-semibold opacity-80">fx आपोआप मोजले जाईल</span>
                      <span>
                        {col.formula?.op === 'share_of_total'
                          ? 'जतन केल्यावर मोजले जाईल (%)'
                          : formatCellNumber(modalPreviewValues[col.key] ?? 0, col)}
                      </span>
                    </div>
                  ) : col.type === 'farmer' ? (
                    <div className="relative space-y-1.5">
                      <div className="relative">
                        <input
                          type="text"
                          value={rowValues[col.key] ?? ''}
                          onFocus={() => {
                            setActiveFarmerColKey(col.key);
                            setActiveMemberColKey(null);
                          }}
                          onChange={e => {
                            setActiveFarmerColKey(col.key);
                            setActiveMemberColKey(null);
                            setRowValues(prev => ({ ...prev, [col.key]: e.target.value }));
                          }}
                          placeholder="शेतकऱ्याचे नाव किंवा TAF... ID शोधा"
                          className="w-full p-2.5 pr-24 border border-emerald-300 dark:border-emerald-700 rounded-xl bg-emerald-50/40 dark:bg-slate-900 dark:text-white font-semibold"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-0.5 pointer-events-none">
                          <UserCheck size={12} /> ऑटो-फिल
                        </span>
                      </div>
                      {activeFarmerColKey === col.key && rowFarmerSuggestions.length > 0 && (
                        <div className="max-h-48 overflow-y-auto rounded-xl border border-emerald-200 dark:border-emerald-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                          {rowFarmerSuggestions.map(f => (
                            <button
                              key={`${f.profileId}_${f.paddyFarmerId}`}
                              type="button"
                              onClick={() => handleSelectFarmerForRow(col.key, f)}
                              className="w-full text-left px-3 py-2 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-slate-800 dark:text-white truncate">
                                  {f.name}
                                </div>
                                <div className="text-[10px] text-slate-500 flex flex-wrap gap-1.5">
                                  <span className="font-mono text-indigo-600 dark:text-indigo-300">{f.paddyFarmerId}</span>
                                  <span>• {f.village || '-'}</span>
                                  <span>• {f.hector.toFixed(2)} Ha</span>
                                </div>
                              </div>
                              <span className="shrink-0 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                                निवडा
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : col.type === 'member' ? (
                    <div className="relative space-y-1.5">
                      <div className="relative">
                        <input
                          type="text"
                          value={rowValues[col.key] ?? ''}
                          onFocus={() => {
                            setActiveMemberColKey(col.key);
                            setActiveFarmerColKey(null);
                          }}
                          onChange={e => {
                            setActiveMemberColKey(col.key);
                            setActiveFarmerColKey(null);
                            setRowValues(prev => ({ ...prev, [col.key]: e.target.value }));
                          }}
                          placeholder="सभासदाचे नाव, क्र. किंवा गाव शोधा"
                          className="w-full p-2.5 pr-28 border border-blue-300 dark:border-blue-700 rounded-xl bg-blue-50/40 dark:bg-slate-900 dark:text-white font-semibold"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-blue-700 dark:text-blue-300 flex items-center gap-0.5 pointer-events-none">
                          <UserCheck size={12} /> सभासद ऑटो-फिल
                        </span>
                      </div>
                      {activeMemberColKey === col.key && rowMemberSuggestions.length > 0 && (
                        <div className="max-h-48 overflow-y-auto rounded-xl border border-blue-200 dark:border-blue-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                          {rowMemberSuggestions.map(item => (
                            <button
                              key={item.member.id}
                              type="button"
                              onClick={() => handleSelectMemberForRow(col.key, item)}
                              className="w-full text-left px-3 py-2 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-slate-800 dark:text-white truncate">
                                  {item.member.name}
                                </div>
                                <div className="text-[10px] text-slate-500 flex flex-wrap gap-1.5">
                                  <span className="font-mono text-indigo-600 dark:text-indigo-300">स.क्र. {item.member.memberNo}</span>
                                  <span>• {item.member.village || '-'}</span>
                                  <span>• कर्ज: ₹{item.snapshot.totalLoanDue.toLocaleString('en-IN')}</span>
                                </div>
                              </div>
                              <span className="shrink-0 px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold">
                                निवडा
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : col.type === 'date' ? (
                    <div className="relative flex items-center">
                      <input
                        type="date"
                        value={rowValues[col.key] ?? ''}
                        onChange={e => setRowValues(prev => ({ ...prev, [col.key]: e.target.value }))}
                        className="date-input-with-custom-icon w-full p-2.5 pr-10 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white [color-scheme:light] dark:[color-scheme:dark]"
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
                        className="absolute right-2 p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-blue-700 dark:text-blue-200 transition"
                        title="कॅलेंडरमधून दिनांक निवडा"
                        aria-label={`${col.label} कॅलेंडर उघडा`}
                      >
                        <Calendar size={16} />
                      </button>
                    </div>
                  ) : (
                    <input
                      type={col.type === 'number' ? 'number' : 'text'}
                      step={col.type === 'number' ? 'any' : undefined}
                      value={rowValues[col.key] ?? ''}
                      onChange={e => setRowValues(prev => ({ ...prev, [col.key]: e.target.value }))}
                      className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white"
                    />
                  )}
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-3 border-t dark:border-slate-700">
                <button type="button" onClick={() => setShowRowModal(false)} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">
                  रद्द
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5">
                  <Save size={15} /> जतन करा
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Attractive JPG / A4 Print / WhatsApp Poster Modal */}
      {showPosterModal && activeRegister && (
        <div className="fixed inset-0 z-[125] bg-black/70 backdrop-blur-sm flex justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="my-auto bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl border dark:border-slate-700 overflow-hidden modal-viewport-safe flex flex-col">
            <div className="px-4 py-3 bg-emerald-700 text-white flex justify-between items-center">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Sparkles size={18} /> {activeRegister.title} — A4 प्रिंट व आकर्षक JPG पोस्टर
                </h3>
                <p className="text-[11px] opacity-85">WhatsApp ग्रुपवर पाठवण्यासाठी उच्च गुणवत्तेची JPG इमेज किंवा A4 प्रिंट/PDF</p>
              </div>
              <button type="button" onClick={() => setShowPosterModal(false)} className="p-1 rounded hover:bg-white/15">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
              {/* Customization Bar */}
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl border dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPosterTheme('emerald')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                      posterTheme === 'emerald'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    🌿 हिरवा कृषी पोस्टर
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosterTheme('indigo')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                      posterTheme === 'indigo'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    🏛️ रॉयल इंडिगो पोस्टर
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosterTheme('classic')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                      posterTheme === 'classic'
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    📄 साधी A4 नोटीस
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <input
                    type="text"
                    value={posterSubtitle}
                    onChange={e => setPosterSubtitle(e.target.value)}
                    placeholder="उप-मथळा / गाव व दिनांक"
                    className="p-1.5 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white font-semibold"
                  />
                  <label className="flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={posterShowSociety}
                      onChange={e => setPosterShowSociety(e.target.checked)}
                    />
                    संस्था नाव
                  </label>
                  <label className="flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={posterUseMarathiDigits}
                      onChange={e => setPosterUseMarathiDigits(e.target.checked)}
                    />
                    मराठी अंक
                  </label>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isPosterExporting}
                  onClick={async () => {
                    setIsPosterExporting(true);
                    try {
                      await printNoticeElement(posterPreviewRef.current, activeRegister.title);
                    } finally {
                      setIsPosterExporting(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer size={14} /> A4 प्रिंट
                </button>
                <button
                  type="button"
                  disabled={isPosterExporting}
                  onClick={async () => {
                    setIsPosterExporting(true);
                    try {
                      const slug = activeRegister.title.replace(/[^\w\u0900-\u097f]+/g, '_');
                      await exportElementAsPdf(posterPreviewRef.current, `${slug}_${format(new Date(), 'yyyy-MM-dd')}`);
                    } finally {
                      setIsPosterExporting(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <FileText size={14} /> PDF डाउनलोड
                </button>
                <button
                  type="button"
                  disabled={isPosterExporting}
                  onClick={async () => {
                    setIsPosterExporting(true);
                    try {
                      const slug = activeRegister.title.replace(/[^\w\u0900-\u097f]+/g, '_');
                      await exportElementAsJpg(posterPreviewRef.current, `${slug}_${format(new Date(), 'yyyy-MM-dd')}`);
                    } finally {
                      setIsPosterExporting(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <ImageIcon size={14} /> आकर्षक JPG डाउनलोड
                </button>
                <button
                  type="button"
                  disabled={isPosterExporting}
                  onClick={async () => {
                    setIsPosterExporting(true);
                    try {
                      const slug = activeRegister.title.replace(/[^\w\u0900-\u097f]+/g, '_');
                      const summaryText = `📋 *${activeRegister.title}*${posterSubtitle ? `\n📅 ${posterSubtitle}` : ''}\n📊 एकूण नोंदी: ${evaluatedRows.length}\n🏛️ ${settings.societyName}`;
                      const res = await exportElementAsJpg(posterPreviewRef.current, `${slug}_${format(new Date(), 'yyyy-MM-dd')}`, {
                        whatsappShare: true,
                        shareTitle: activeRegister.title,
                        shareText: summaryText
                      });
                      if (res.method === 'fallback_download') {
                        showToast('JPG फाईल डाउनलोड झाली व WhatsApp उघडले — डाउनलोड केलेला फोटो चॅटमध्ये अटॅच करा!', 'success', 'WhatsApp शेअर तयार', 5000);
                      }
                    } finally {
                      setIsPosterExporting(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                >
                  <Share2 size={14} /> WhatsApp (JPG)
                </button>
                <button
                  type="button"
                  disabled={isPosterExporting}
                  onClick={async () => {
                    setIsPosterExporting(true);
                    try {
                      const slug = activeRegister.title.replace(/[^\w\u0900-\u097f]+/g, '_');
                      const summaryText = `📋 *${activeRegister.title}*${posterSubtitle ? `\n📅 ${posterSubtitle}` : ''}\n📊 एकूण नोंदी: ${evaluatedRows.length}\n🏛️ ${settings.societyName}`;
                      const res = await exportElementAsPdf(posterPreviewRef.current, `${slug}_${format(new Date(), 'yyyy-MM-dd')}`, {
                        whatsappShare: true,
                        shareTitle: activeRegister.title,
                        shareText: summaryText
                      });
                      if (res.method === 'fallback_download') {
                        showToast('PDF फाईल डाउनलोड झाली व WhatsApp उघडले — डाउनलोड केलेली PDF चॅटमध्ये अटॅच करा!', 'success', 'WhatsApp शेअर तयार', 5000);
                      }
                    } finally {
                      setIsPosterExporting(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                >
                  <Share2 size={14} /> WhatsApp (PDF)
                </button>
              </div>

              {/* Crisp White Poster / A4 Sheet (Single-line cells, auto-fits preview without clipping) */}
              <div className="bg-slate-200 dark:bg-slate-950 p-3 sm:p-5 rounded-xl border border-slate-300 dark:border-slate-800">
                <FitPreviewBox>
                  <div
                    ref={posterPreviewRef}
                  style={{
                    width: 'max-content',
                    minWidth: posterTheme === 'classic' ? '0px' : '500px',
                    maxWidth: 'none',
                    margin: '0 auto',
                    backgroundColor: '#ffffff',
                    color: '#000000',
                    fontFamily: "'Noto Sans Devanagari', 'Nirmala UI', 'Mangal', Georgia, serif",
                    borderRadius: posterTheme === 'classic' ? '2px' : '12px',
                    border:
                      posterTheme === 'emerald'
                        ? '2px solid #065f46'
                        : posterTheme === 'indigo'
                        ? '2px solid #3730a3'
                        : 'none',
                    padding: posterTheme === 'classic' ? '24px 28px' : '0'
                  }}
                >
                  {posterTheme !== 'classic' ? (
                    <div
                      style={{
                        backgroundColor: posterTheme === 'emerald' ? '#065f46' : '#312e81',
                        color: '#ffffff',
                        padding: '18px 24px',
                        textAlign: 'center',
                        borderBottom: '4px solid #f59e0b'
                      }}
                    >
                      {posterShowSociety && (
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#d1fae5' }}>
                          {settings.societyName}
                        </div>
                      )}
                      <div style={{ fontSize: '21px', fontWeight: 900, marginTop: '4px', color: '#ffffff' }}>
                        {activeRegister.title}
                      </div>
                      {posterSubtitle && (
                        <div
                          style={{
                            marginTop: '10px',
                            display: 'inline-block',
                            backgroundColor: posterTheme === 'emerald' ? '#047857' : '#4338ca',
                            padding: '5px 16px',
                            borderRadius: '8px',
                            fontSize: '14px',
                            fontWeight: 700,
                            color: '#ffffff',
                            border: posterTheme === 'emerald' ? '1px solid #34d399' : '1px solid #818cf8'
                          }}
                        >
                          <span style={{ color: '#ffffff' }}>
                            {posterUseMarathiDigits ? toNoticeMarathiDigits(posterSubtitle) : posterSubtitle}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ textAlign: 'center', marginBottom: '14px', color: '#000000' }}>
                      {posterShowSociety && (
                        <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '2px', color: '#000000' }}>
                          {settings.societyName}
                        </div>
                      )}
                      <div style={{ fontSize: '20px', fontWeight: 900, color: '#000000' }}>{activeRegister.title}</div>
                      {posterSubtitle && (
                        <div style={{ fontSize: '14px', fontWeight: 700, marginTop: '4px', color: '#000000' }}>
                          {posterUseMarathiDigits ? toNoticeMarathiDigits(posterSubtitle) : posterSubtitle}
                        </div>
                      )}
                    </div>
                  )}

                  <div style={{ padding: posterTheme === 'classic' ? '0' : '16px 20px 18px', backgroundColor: '#ffffff', color: '#000000' }}>
                    <table
                      className="notice-sheet-table"
                      style={{
                        width: 'auto',
                        margin: '0 auto',
                        borderCollapse: 'collapse',
                        tableLayout: 'auto',
                        fontSize: '13.5px',
                        lineHeight: 1.35,
                        border: '1.5px solid #000000'
                      }}
                    >
                      <thead>
                        <tr
                          style={{
                            backgroundColor:
                              posterTheme === 'emerald'
                                ? '#d1fae5'
                                : posterTheme === 'indigo'
                                ? '#e0e7ff'
                                : '#f1f5f9',
                            color: '#000000'
                          }}
                        >
                          <th style={{ border: '1px solid #000000', padding: '7px 8px', textAlign: 'center', verticalAlign: 'middle', width: 'auto', whiteSpace: 'nowrap' }}>अ.क्र.</th>
                          {activeRegister.columns.map(col => (
                            <th
                              key={col.id}
                              style={{
                                border: '1px solid #000000',
                                padding: '7px 12px',
                                textAlign: 'center',
                                verticalAlign: 'middle',
                                width: 'auto',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {col.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {evaluatedRows.map(({ row, values }, idx) => (
                          <tr key={row.id} style={{ backgroundColor: posterTheme !== 'classic' && idx % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                            <td style={{ border: '1px solid #000000', padding: '6px 8px', textAlign: 'center', verticalAlign: 'middle', fontWeight: 700, whiteSpace: 'nowrap', color: '#000000' }}>
                              {posterUseMarathiDigits ? toNoticeMarathiDigits(idx + 1) : idx + 1}
                            </td>
                            {activeRegister.columns.map(col => {
                              const raw = values[col.key];
                              let disp = String(raw ?? '-');
                              if (isCalculableColumn(col)) {
                                disp = formatCellNumber(raw, col);
                              } else if (col.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(disp)) {
                                disp = `${disp.slice(8, 10)}/${disp.slice(5, 7)}/${disp.slice(0, 4)}`;
                              }
                              const outText =
                                posterUseMarathiDigits && (col.type === 'date' || col.type === 'number' || col.type === 'formula')
                                  ? toNoticeMarathiDigits(disp)
                                  : disp || '-';
                              const isIdCol =
                                col.type === 'text' && /(^|\s)(id|farmer\s*id|क्र|क्रमांक)$/i.test(col.label.trim());
                              const alignVal = isCalculableColumn(col)
                                ? 'right'
                                : col.type === 'date' || isIdCol
                                ? 'center'
                                : 'left';
                              return (
                                <td
                                  key={col.id}
                                  style={{
                                    border: '1px solid #000000',
                                    padding: '6px 12px',
                                    textAlign: alignVal,
                                    verticalAlign: 'middle',
                                    fontWeight: col.type === 'farmer' || isCalculableColumn(col) ? 700 : 500,
                                    whiteSpace: 'nowrap',
                                    color: '#000000'
                                  }}
                                >
                                  {outText}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                        {evaluatedRows.length > 0 && hasCalculableCol && (
                          <tr
                            style={{
                              backgroundColor: posterTheme === 'classic' ? '#ffffff' : '#fef3c7',
                              fontWeight: 900
                            }}
                          >
                            <td style={{ border: '1px solid #000000', padding: '7px 8px', textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap', color: '#000000' }}>
                              {posterUseMarathiDigits ? toNoticeMarathiDigits(evaluatedRows.length) : evaluatedRows.length}
                            </td>
                            {activeRegister.columns.map((col, cIdx) => {
                              const val = isCalculableColumn(col)
                                ? formatCellNumber(numericTotals[col.key] || 0, col)
                                : cIdx === 0
                                ? 'एकूण'
                                : '';
                              return (
                                <td
                                  key={col.id}
                                  style={{
                                    border: '1px solid #000000',
                                    padding: '7px 12px',
                                    textAlign: isCalculableColumn(col) ? 'right' : 'center',
                                    verticalAlign: 'middle',
                                    whiteSpace: 'nowrap',
                                    color: '#000000'
                                  }}
                                >
                                  {posterUseMarathiDigits ? toNoticeMarathiDigits(val) : val}
                                </td>
                              );
                            })}
                          </tr>
                        )}
                      </tbody>
                    </table>

                    {posterTheme !== 'classic' && (
                      <div
                        style={{
                          marginTop: '10px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          color: '#475569',
                          display: 'table',
                          width: '100%'
                        }}
                      >
                        <div style={{ display: 'table-row' }}>
                          <div style={{ display: 'table-cell', textAlign: 'left', whiteSpace: 'nowrap' }}>
                            एकूण नोंदी: {posterUseMarathiDigits ? toNoticeMarathiDigits(evaluatedRows.length) : evaluatedRows.length}
                          </div>
                          <div style={{ display: 'table-cell', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {settings.societyName}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  </div>
                </FitPreviewBox>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomRegisters;
