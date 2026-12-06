import React, { useEffect, useMemo, useState } from 'react';
import XLSXStyle from 'xlsx-js-style';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Table2,
  Plus,
  Edit,
  Trash2,
  Download,
  Search,
  Columns,
  ArrowLeft,
  Save,
  X,
  FileSpreadsheet,
  Sparkles,
  Calculator
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import {
  CustomColumnFormula,
  CustomFormulaOp,
  CustomRegister,
  CustomRegisterColumn,
  CustomRegisterRow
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
  isPercentFormulaCol
} from '../utils/columnLabels';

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
    settings,
    currentAccess
  } = useApp();
  const isAdminUser = currentAccess?.isAdmin !== false;
  const { showConfirm, showToast } = useDialog();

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

  const openNewTableModal = () => {
    setEditingRegisterId(null);
    setTableTitle('');
    setTableDesc('');
    setDraftColumns(
      buildCustomColumnsFromLabels(['दिनांक', 'नाव / तपशील', 'संख्या', 'रक्कम (₹)', 'शेरा'])
    );
    setNewColLabel('');
    setNewColType('text');
    setShowTableModal(true);
  };

  const openEditTableModal = (reg: CustomRegister) => {
    setEditingRegisterId(reg.id);
    setTableTitle(reg.title);
    setTableDesc(reg.description || '');
    setDraftColumns(reg.columns.map(c => ({ ...c })));
    setNewColLabel('');
    setNewColType('text');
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

    if (editingRegisterId) {
      const existing = customRegisters.find(r => r.id === editingRegisterId);
      if (!existing) return;
      const recalculatedRows = existing.rows.map(r => ({
        ...r,
        values: evaluateCustomRowValues(cleanCols, r.values)
      }));
      updateCustomRegister({
        ...existing,
        title,
        description: tableDesc.trim() || undefined,
        columns: cleanCols,
        rows: recalculatedRows,
        updatedAt: Date.now()
      });
      setShowTableModal(false);
      showToast(`"${title}" टेबल व रकाने अपडेट झाले!`, 'success', 'टेबल अपडेट');
    } else {
      const newReg: CustomRegister = {
        id: `creg_${Date.now()}`,
        title,
        description: tableDesc.trim() || undefined,
        columns: cleanCols,
        rows: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      addCustomRegister(newReg);
      setShowTableModal(false);
      selectRegister(newReg.id);
      showToast(`नवीन टेबल "${title}" तयार झाले!`, 'success', 'टेबल तयार');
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

  const openNewRowModal = () => {
    if (!activeRegister) return;
    const initVals: Record<string, string | number> = {};
    activeRegister.columns.forEach(c => {
      if (c.type === 'formula') return;
      initVals[c.key] = c.type === 'date' ? format(new Date(), 'yyyy-MM-dd') : '';
    });
    setEditingRowId(null);
    setRowValues(initVals);
    setShowRowModal(true);
  };

  const openEditRowModal = (row: CustomRegisterRow) => {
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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700">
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
      </div>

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
                      onClick={openNewRowModal}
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
                  <div className="relative max-w-xs flex-1 min-w-[180px]">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="टेबलमध्ये शोधा..."
                      value={rowSearch}
                      onChange={e => setRowSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none"
                    />
                  </div>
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

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label className="block text-xs font-bold text-slate-500">रकाने (Columns — A, B, C...)</label>
                  <span className="text-[11px] text-indigo-600 dark:text-indigo-300 font-medium">
                    अक्षरे (A, B, C) वरून सूत्रात रकाना निवडा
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
                      <div className="flex items-center gap-2">
                        <span
                          className="w-6 h-6 shrink-0 rounded-md bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 font-mono text-xs font-black flex items-center justify-center"
                          title={`रकाना ${colLetter}`}
                        >
                          {colLetter}
                        </span>
                        <input
                          type="text"
                          value={col.label}
                          onChange={e => {
                            const val = e.target.value;
                            setDraftColumns(prev => prev.map((c, i) => (i === idx ? { ...c, label: val } : c)));
                          }}
                          className="flex-1 p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 dark:text-white font-medium"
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
                          className="p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 dark:text-white"
                        >
                          <option value="text">मजकूर (Text)</option>
                          <option value="number">संख्या (Number)</option>
                          <option value="date">दिनांक (Date)</option>
                          <option value="formula">गणना / सूत्र (Formula)</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setDraftColumns(prev => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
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
                  ) : (
                    <input
                      type={col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'}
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
    </div>
  );
};

export default CustomRegisters;
