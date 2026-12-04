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
  Sparkles
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { CustomRegister, CustomRegisterColumn, CustomRegisterRow } from '../types';
import { buildGenericStyledSheet, saveWorkbookBlob } from '../utils/reportExcelBuilders';
import { buildCustomColumnsFromLabels, inferCustomColumnType } from '../utils/columnLabels';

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
    settings
  } = useApp();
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
    const cleanCols = draftColumns.filter(c => c.label.trim().length > 0);
    if (cleanCols.length === 0) {
      showToast('किमान १ रकाना (Column) आवश्यक आहे.', 'warning');
      return;
    }

    if (editingRegisterId) {
      const existing = customRegisters.find(r => r.id === editingRegisterId);
      if (!existing) return;
      updateCustomRegister({
        ...existing,
        title,
        description: tableDesc.trim() || undefined,
        columns: cleanCols,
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

  const handleSaveRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRegister) return;
    const cleanedValues: Record<string, string | number> = {};
    activeRegister.columns.forEach(c => {
      const raw = rowValues[c.key];
      if (c.type === 'number') {
        const num = Number(raw);
        cleanedValues[c.key] = raw === '' || raw === undefined || isNaN(num) ? 0 : num;
      } else {
        cleanedValues[c.key] = String(raw ?? '').trim();
      }
    });

    if (editingRowId) {
      const existingRow = activeRegister.rows.find(r => r.id === editingRowId);
      updateCustomRegisterRow(activeRegister.id, {
        id: editingRowId,
        values: cleanedValues,
        createdAt: existingRow?.createdAt || Date.now(),
        updatedAt: Date.now()
      });
      showToast('नोंद अपडेट झाली!', 'success', 'अपडेट पूर्ण');
    } else {
      addCustomRegisterRow(activeRegister.id, {
        id: `crow_${Date.now()}`,
        values: cleanedValues,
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

  const numericTotals = useMemo(() => {
    if (!activeRegister) return {} as Record<string, number>;
    const totals: Record<string, number> = {};
    activeRegister.columns.forEach(c => {
      if (c.type === 'number') {
        totals[c.key] = filteredRows.reduce((s, r) => s + (Number(r.values[c.key]) || 0), 0);
      }
    });
    return totals;
  }, [activeRegister, filteredRows]);

  const handleExportExcel = async () => {
    if (!activeRegister) return;
    const wb = XLSXStyle.utils.book_new();
    const headers = ['अ.क्र.', ...activeRegister.columns.map(c => c.label)];
    const rows = filteredRows.map((r, idx) => [
      idx + 1,
      ...activeRegister.columns.map(c => {
        const val = r.values[c.key];
        if (c.type === 'number') return Number(val) || 0;
        if (c.type === 'date' && typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
          return `${val.slice(8, 10)}-${val.slice(5, 7)}-${val.slice(0, 4)}`;
        }
        return String(val ?? '-');
      })
    ]);
    const hasNumCol = activeRegister.columns.some(c => c.type === 'number');
    const totalsRow = hasNumCol
      ? [
          '',
          ...activeRegister.columns.map((c, idx) =>
            c.type === 'number' ? Number((numericTotals[c.key] || 0).toFixed(2)) : idx === 0 ? `एकूण (${filteredRows.length})` : ''
          )
        ]
      : undefined;

    const ws = buildGenericStyledSheet({
      title: activeRegister.title,
      subtitle: `${activeRegister.description || 'कस्टम नोंदवही'} | तारीख: ${format(new Date(), 'dd-MM-yyyy')}`,
      headers,
      rows,
      totalsRow,
      alignments: ['center', ...activeRegister.columns.map(c => (c.type === 'number' ? 'right' : c.type === 'date' ? 'center' : 'left'))] as any,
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
                    <button
                      type="button"
                      onClick={() => handleDeleteTable(activeRegister)}
                      className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-300"
                      title="हे टेबल काढा"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="relative max-w-xs">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="टेबलमध्ये शोधा..."
                    value={rowSearch}
                    onChange={e => setRowSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto max-h-[65vh]">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-xs text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2.5 w-12">अ.क्र.</th>
                      {activeRegister.columns.map(col => (
                        <th
                          key={col.id}
                          className={`px-3 py-2.5 whitespace-nowrap ${col.type === 'number' ? 'text-right' : ''}`}
                        >
                          {col.label}
                        </th>
                      ))}
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">कृती</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {filteredRows.map((row, idx) => (
                      <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40">
                        <td className="px-3 py-2.5 text-xs text-slate-500">{idx + 1}</td>
                        {activeRegister.columns.map(col => {
                          const raw = row.values[col.key];
                          let disp = String(raw ?? '-');
                          if (col.type === 'number') {
                            const n = Number(raw) || 0;
                            disp = n.toLocaleString('en-IN');
                          } else if (col.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(disp)) {
                            disp = `${disp.slice(8, 10)}-${disp.slice(5, 7)}-${disp.slice(0, 4)}`;
                          }
                          return (
                            <td
                              key={col.id}
                              className={`px-3 py-2.5 whitespace-nowrap ${
                                col.type === 'number' ? 'text-right font-mono font-bold' : ''
                              }`}
                            >
                              {disp || '-'}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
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
                        </td>
                      </tr>
                    ))}
                    {filteredRows.length === 0 && (
                      <tr>
                        <td colSpan={activeRegister.columns.length + 2} className="p-8 text-center text-slate-400">
                          अद्याप नोंद नाही. वरील &quot;+ नवीन नोंद&quot; बटणावर क्लिक करा.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {filteredRows.length > 0 && activeRegister.columns.some(c => c.type === 'number') && (
                    <tfoot className="bg-slate-100/90 dark:bg-slate-900/90 font-bold text-xs border-t-2 border-slate-200 dark:border-slate-700">
                      <tr>
                        <td className="px-3 py-2.5">{filteredRows.length}</td>
                        {activeRegister.columns.map((col, idx) => (
                          <td
                            key={col.id}
                            className={`px-3 py-2.5 whitespace-nowrap ${
                              col.type === 'number' ? 'text-right font-mono text-indigo-700 dark:text-indigo-300' : ''
                            }`}
                          >
                            {col.type === 'number'
                              ? (numericTotals[col.key] || 0).toLocaleString('en-IN')
                              : idx === 0
                              ? 'एकूण'
                              : ''}
                          </td>
                        ))}
                        <td />
                      </tr>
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

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-500">रकाने (Columns)</label>
                {draftColumns.map((col, idx) => (
                  <div key={col.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={col.label}
                      onChange={e => {
                        const val = e.target.value;
                        setDraftColumns(prev => prev.map((c, i) => (i === idx ? { ...c, label: val } : c)));
                      }}
                      className="flex-1 p-2 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white font-medium"
                    />
                    <select
                      value={col.type}
                      onChange={e => {
                        const t = e.target.value as CustomRegisterColumn['type'];
                        setDraftColumns(prev => prev.map((c, i) => (i === idx ? { ...c, type: t } : c)));
                      }}
                      className="p-2 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="text">मजकूर (Text)</option>
                      <option value="number">संख्या (Number)</option>
                      <option value="date">दिनांक (Date)</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setDraftColumns(prev => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}

                <div className="flex items-center gap-2 pt-2 border-t dark:border-slate-700">
                  <input
                    type="text"
                    value={newColLabel}
                    onChange={e => {
                      const val = e.target.value;
                      setNewColLabel(val);
                      setNewColType(inferCustomColumnType(val));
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
              {activeRegister.columns.map(col => (
                <div key={col.id}>
                  <label className="block text-xs font-bold text-slate-500 mb-1">{col.label}</label>
                  <input
                    type={col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'}
                    step={col.type === 'number' ? 'any' : undefined}
                    value={rowValues[col.key] ?? ''}
                    onChange={e => setRowValues(prev => ({ ...prev, [col.key]: e.target.value }))}
                    className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white"
                  />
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
