import React, { useState, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Plus, Trash2, Edit2, Download, Printer, Settings, Check, X, Calculator, Upload, RotateCcw, ExternalLink, ArrowUp, ArrowDown } from 'lucide-react';
import {
  computeMoveNclUpdates,
  computeSnapshotSortUpdates,
  computeVillageResetUpdates,
  DEFAULT_NCL_VILLAGE_ORDER,
  getNextNclSortOrder,
  sortNclRecords
} from '../utils/nclSortUtils';
import SearchInput from '../components/SearchInput';
import StickyPageHeader from '../components/StickyPageHeader';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { NclRecord } from '../types';
import { format } from 'date-fns';
import { downloadBlob } from '../utils/downloadUtils';
import * as XLSX from 'xlsx';
import XLSXStyle from 'xlsx-js-style';

const DEFAULT_NCL_BANK_NAME = 'दि गोंदिया डिस्ट्रिक्ट सेंट्रल को-ऑपरेटिव्ह बँक लि., गोंदिया';
const DEFAULT_NCL_SOCIETY_SUBTITLE = 'आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. न. १४२५ विकास खंड - अर्जुनी/मोर.';
const DEFAULT_NCL_YEAR_LABEL = 'सन २०२६-२०२७ ते २०२८-२०२९ पावेतो कमाल कर्ज मर्यादा पत्रके (NCL)';

const VILLAGE_SORT_ORDER = DEFAULT_NCL_VILLAGE_ORDER;

export default function NclManager() {
  const {
    members,
    nclRecords,
    addNclRecord,
    updateNclRecord,
    deleteNclRecord,
    settings,
    updateSettings,
    updateMember
  } = useApp();
  const { showToast, showConfirm } = useDialog();

  const formatInr = (value: number) => Number(value || 0).toLocaleString('en-IN');

  const handleDeleteRecord = async (record: NclRecord, memberName?: string) => {
    const confirmed = await showConfirm({
      title: 'Remove Member from NCL',
      titleMr: 'NCL यादीतून सभासद काढा',
      message: `Remove ${memberName || 'this member'} from NCL list?`,
      messageMr: `${memberName || 'हा सभासद'} NCL यादीतून काढायचा का?`,
      confirmTextMr: 'काढा',
      cancelTextMr: 'रद्द',
      confirmColor: 'red',
    });
    if (confirmed) {
      deleteNclRecord(record.id);
    }
  };

  const [activeTab, setActiveTab] = useState<'manage' | 'print'>('manage');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingRecord, setEditingRecord] = useState<NclRecord | null>(null);
  const [nclSearchQuery, setNclSearchQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form input string states to prevent React number formatting / leading zero issues
  const [formLandArea, setFormLandArea] = useState('');
  const [formWetPaddy, setFormWetPaddy] = useState('');
  const [formDryPaddy, setFormDryPaddy] = useState('');
  const [formSummerCrop, setFormSummerCrop] = useState('');

  React.useEffect(() => {
    if (editingRecord) {
      setFormLandArea(editingRecord.landArea === 0 ? '' : String(editingRecord.landArea));
      setFormWetPaddy(editingRecord.wetPaddyAcres === 0 ? '' : String(editingRecord.wetPaddyAcres));
      setFormDryPaddy(editingRecord.dryPaddyAcres === 0 ? '' : String(editingRecord.dryPaddyAcres));
      setFormSummerCrop(editingRecord.summerCropAcres === 0 ? '' : String(editingRecord.summerCropAcres));
    }
  }, [editingRecord?.id]);

  // Global NCL Configuration variables
  const ratePerAcre = settings.nclRatePerAcre || 32000;
  const defaultRevenueCircle = settings.nclRevenueCircleDefault || 'कनेरी';
  const nclBankName = settings.nclBankName?.trim() || DEFAULT_NCL_BANK_NAME;
  const nclSocietySubtitle = settings.nclSocietySubtitle?.trim() || DEFAULT_NCL_SOCIETY_SUBTITLE;
  const nclYearLabel = settings.nclYearLabel?.trim() || DEFAULT_NCL_YEAR_LABEL;

  // Config State
  const [rateInput, setRateInput] = useState(ratePerAcre);
  const [circleInput, setCircleInput] = useState(defaultRevenueCircle);
  const [bankNameInput, setBankNameInput] = useState(nclBankName);
  const [societySubtitleInput, setSocietySubtitleInput] = useState(nclSocietySubtitle);
  const [yearLabelInput, setYearLabelInput] = useState(nclYearLabel);
  const [showConfig, setShowConfig] = useState(false);
  const [showPrintHeaderEditor, setShowPrintHeaderEditor] = useState(false);

  const syncConfigInputs = () => {
    setRateInput(ratePerAcre);
    setCircleInput(defaultRevenueCircle);
    setBankNameInput(nclBankName);
    setSocietySubtitleInput(nclSocietySubtitle);
    setYearLabelInput(nclYearLabel);
  };

  // Handle global settings save
  const handleSaveSettings = () => {
    updateSettings({
      nclRatePerAcre: Number(rateInput) || 32000,
      nclRevenueCircleDefault: circleInput.trim() || 'कनेरी',
      nclBankName: bankNameInput.trim() || DEFAULT_NCL_BANK_NAME,
      nclSocietySubtitle: societySubtitleInput.trim() || DEFAULT_NCL_SOCIETY_SUBTITLE,
      nclYearLabel: yearLabelInput.trim() || DEFAULT_NCL_YEAR_LABEL
    });
    setShowConfig(false);
    setShowPrintHeaderEditor(false);
    showToast('NCL शीर्षक, वर्ष व दर सेटिंग्ज जतन केल्या!', 'success', 'सेटिंग्ज अपडेट');
  };

  // Hybrid sort: respects saved manual `sortOrder` first (keeping old Sr. Nos. fixed);
  // falls back to village + Large Farmer + addition timestamp order when unset.
  const sortedNclRecords = useMemo(() => {
    return sortNclRecords(nclRecords, members, VILLAGE_SORT_ORDER);
  }, [nclRecords, members]);

  const isNclSearching = nclSearchQuery.trim().length > 0;

  const handleMoveRecord = (recordId: string, direction: 'up' | 'down') => {
    if (isNclSearching) {
      showToast('शोध (Search) चालू असताना क्रम बदलता येत नाही. कृपया आधी शोध रिकामा करा.', 'info');
      return;
    }
    const updates = computeMoveNclUpdates(sortedNclRecords, recordId, direction);
    updates.forEach(u => updateNclRecord(u));
  };

  const handleResetVillageSort = async () => {
    if (nclRecords.length < 2) return;
    const confirmed = await showConfirm({
      title: 'Reset Village-wise Order',
      titleMr: 'गावनिहाय क्रम पुन्हा लावायचा?',
      message: 'Re-sort all NCL members by village order? Existing serial numbers will change.',
      messageMr: 'सर्व NCL सभासदांचा क्रम पुन्हा गावनिहाय (मोठे कृषक वर) लावायचा का? यामुळे जुने अनुक्रमांक बदलतील.',
      icon: '↕️',
      confirmText: 'Re-sort',
      confirmTextMr: 'होय, क्रम लावा',
      cancelTextMr: 'रद्द',
      confirmColor: 'blue'
    });
    if (!confirmed) return;
    const updates = computeVillageResetUpdates(nclRecords, members, VILLAGE_SORT_ORDER);
    updates.forEach(u => updateNclRecord(u));
    showToast('यादी पुन्हा गावनिहाय क्रमाने लावली आहे.', 'success', 'क्रम अपडेट');
  };

  // Filter NCL records based on search query (Marathi + English name, memberNo, village, revenueCircle)
  const filteredNclRecords = useMemo(() => {
    const q = nclSearchQuery.trim().toLowerCase();
    if (!q) return sortedNclRecords;
    return sortedNclRecords.filter(r => {
      const m = members.find(mem => mem.id === r.memberId);
      if (!m) return false;
      return (
        (m.name || '').toLowerCase().includes(q) ||
        (m.nameEn || '').toLowerCase().includes(q) ||
        String(m.memberNo || '').toLowerCase().includes(q) ||
        (m.village || '').toLowerCase().includes(q) ||
        (r.revenueCircle || '').toLowerCase().includes(q)
      );
    });
  }, [sortedNclRecords, nclSearchQuery, members]);

  // List of members who are NOT already in the NCL list (used by Excel import template)
  const availableMembers = useMemo(() => {
    const existingIds = new Set(nclRecords.map(r => r.memberId));
    return members.filter(m => !existingIds.has(m.id));
  }, [members, nclRecords]);

  // Map memberId -> existing NCL record + current 1-based serial number
  const existingNclByMemberId = useMemo(() => {
    const map = new Map<string, { record: NclRecord; srNo: number }>();
    sortedNclRecords.forEach((rec, idx) => {
      map.set(rec.memberId, { record: rec, srNo: idx + 1 });
    });
    return map;
  }, [sortedNclRecords]);

  // Search all members (Marathi + English name, memberNo, village) so already-added members
  // clearly show their Sr. No. and an Edit shortcut instead of a confusing empty message.
  const searchedMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const matched = members.filter(m =>
      (m.name || '').toLowerCase().includes(q) ||
      (m.nameEn || '').toLowerCase().includes(q) ||
      String(m.memberNo || '').toLowerCase().includes(q) ||
      (m.village || '').toLowerCase().includes(q)
    );
    // Show members NOT yet in NCL first, then already-added members
    return matched
      .sort((a, b) => {
        const aExists = existingNclByMemberId.has(a.id) ? 1 : 0;
        const bExists = existingNclByMemberId.has(b.id) ? 1 : 0;
        return aExists - bExists;
      })
      .slice(0, 12);
  }, [searchQuery, members, existingNclByMemberId]);

  // Add member to NCL list
  const handleAddMember = (memberId: string) => {
    const member = members.find(m => m.id === memberId);
    if (!member) return;

    const landNum = parseFloat(member.landArea) || 0;

    // Lock current order of existing records (if unset) so old Sr. Nos. never shift
    const snapshotUpdates = computeSnapshotSortUpdates(sortedNclRecords);
    snapshotUpdates.forEach(u => updateNclRecord(u));
    const nextOrder = getNextNclSortOrder(
      sortedNclRecords.map((r, i) => ({ ...r, sortOrder: r.sortOrder ?? i + 1 }))
    );

    const newRecord: NclRecord = {
      id: `ncl_${memberId}_${Date.now()}`,
      memberId,
      revenueCircle: defaultRevenueCircle,
      landArea: landNum,
      wetPaddyAcres: landNum,
      dryPaddyAcres: 0,
      summerCropAcres: 0,
      recommendedAcres: landNum,
      recommendedCash: landNum * ratePerAcre,
      inspectorAcres: landNum,
      inspectorCash: landNum * ratePerAcre,
      sortOrder: nextOrder
    };

    addNclRecord(newRecord);
    setSearchQuery('');
    setEditingRecord(newRecord);
  };

  // NCL list stats
  const stats = useMemo(() => {
    let totalLand = 0;
    let totalDemandCash = 0;
    nclRecords.forEach(r => {
      totalLand += r.landArea;
      const totalAcres = r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres;
      totalDemandCash += totalAcres * ratePerAcre;
    });
    return {
      count: nclRecords.length,
      totalLand,
      totalDemandCash
    };
  }, [nclRecords, ratePerAcre]);

  // Save NCL record edits - Automatically sync recommended/inspector values to total demand
  const handleUpdateRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;

    const land = parseFloat(formLandArea) || 0;
    const wet = parseFloat(formWetPaddy) || 0;
    const dry = parseFloat(formDryPaddy) || 0;
    const summer = parseFloat(formSummerCrop) || 0;

    const totalAcres = wet + dry + summer;
    const totalCash = totalAcres * ratePerAcre;

    const updated = {
      ...editingRecord,
      landArea: land,
      wetPaddyAcres: wet,
      dryPaddyAcres: dry,
      summerCropAcres: summer,
      recommendedAcres: totalAcres,
      recommendedCash: totalCash,
      inspectorAcres: totalAcres,
      inspectorCash: totalCash
    };

    updateNclRecord(updated);
    setEditingRecord(null);
  };

  // Export NCL list to Excel matching official Print View format (Bank, Society, Year + 3-row headers + totals)
  const handleExportExcelOfficial = () => {
    const titleRow0 = [nclBankName, ...Array(20).fill('')];
    const titleRow1 = [nclSocietySubtitle, ...Array(20).fill('')];
    const titleRow2 = [nclYearLabel, ...Array(20).fill('')];

    const headerRow0 = [
      'अ. क्र.',
      'सभासदाचे नाव',
      'सभा. क्रमांक',
      'हिस्से जमा रक्कम',
      'गाव',
      'महसूल मंडळ',
      'आराजी (एकर)',
      'सभासदांचे खरीप / रब्बी पिक कर्ज मागणी तपशील', '', '', '', '', '',
      'बागायती पिके व इतर उन्हाळी पिके', '',
      'एकूण कर्ज मागणी', '',
      'संस्थेची कर्ज मर्यादा शिफारस', '',
      'शाखा निरीक्षकाची शिफारस', ''
    ];

    const headerRow1 = [
      '', '', '', '', '', '', '',
      'धान ओलीत', '',
      'धान कोरडवाहू', '',
      'एकूण', '',
      'उन्हाळी पिके', '',
      'एकूण मागणी', '',
      'संस्था', '',
      'शाखा निरीक्षक', ''
    ];

    const headerRow2 = [
      '', '', '', '', '', '', '',
      'आराजी', 'नगदी',
      'आराजी', 'नगदी',
      'आराजी', 'नगदी',
      'आराजी', 'नगदी',
      'आराजी', 'नगदी',
      'आराजी', 'नगदी',
      'आराजी', 'नगदी'
    ];

    const rows: Array<Array<string | number>> = sortedNclRecords.map((r, idx) => {
      const m = members.find(mem => mem.id === r.memberId);
      const paddyTotalAcres = r.wetPaddyAcres + r.dryPaddyAcres;
      const paddyTotalCash = paddyTotalAcres * ratePerAcre;
      const totalDemandAcres = paddyTotalAcres + r.summerCropAcres;
      const totalDemandCash = totalDemandAcres * ratePerAcre;

      return [
        idx + 1,
        m?.name || 'N/A',
        m?.memberNo || 'N/A',
        m?.shareBalance || 0,
        m?.village || 'N/A',
        r.revenueCircle,
        Number(r.landArea.toFixed(2)),
        Number(r.wetPaddyAcres.toFixed(2)),
        Math.round(r.wetPaddyAcres * ratePerAcre),
        Number(r.dryPaddyAcres.toFixed(2)),
        Math.round(r.dryPaddyAcres * ratePerAcre),
        Number(paddyTotalAcres.toFixed(2)),
        Math.round(paddyTotalCash),
        Number(r.summerCropAcres.toFixed(2)),
        Math.round(r.summerCropAcres * ratePerAcre),
        Number(totalDemandAcres.toFixed(2)),
        Math.round(totalDemandCash),
        Number(totalDemandAcres.toFixed(2)),
        Math.round(totalDemandCash),
        Number(totalDemandAcres.toFixed(2)),
        Math.round(totalDemandCash)
      ];
    });

    const hasTotals = rows.length > 0;
    if (hasTotals) {
      const totals = rows.reduce((acc, curr) => {
        for (let col = 6; col < curr.length; col++) {
          acc[col] = (Number(acc[col]) || 0) + (Number(curr[col]) || 0);
        }
        return acc;
      }, ['एकूण', '', '', rows.reduce((s, c) => s + (Number(c[3]) || 0), 0), '', '', ...Array(15).fill(0)] as Array<string | number>);

      const areaCols = new Set([6, 7, 9, 11, 13, 15, 17, 19]);
      for (let col = 6; col < totals.length; col++) {
        const val = Number(totals[col]) || 0;
        totals[col] = areaCols.has(col) ? Number(val.toFixed(2)) : Math.round(val);
      }
      rows.push(totals);
    }

    const aoa = [
      titleRow0,
      titleRow1,
      titleRow2,
      headerRow0,
      headerRow1,
      headerRow2,
      ...rows
    ];

    const ws = XLSXStyle.utils.aoa_to_sheet(aoa);

    const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [
      // Top 3 official title rows matching Print View
      { s: { r: 0, c: 0 }, e: { r: 0, c: 20 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 20 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 20 } },
      // Vertical merges for columns 0..6 across header rows 3..5
      { s: { r: 3, c: 0 }, e: { r: 5, c: 0 } },
      { s: { r: 3, c: 1 }, e: { r: 5, c: 1 } },
      { s: { r: 3, c: 2 }, e: { r: 5, c: 2 } },
      { s: { r: 3, c: 3 }, e: { r: 5, c: 3 } },
      { s: { r: 3, c: 4 }, e: { r: 5, c: 4 } },
      { s: { r: 3, c: 5 }, e: { r: 5, c: 5 } },
      { s: { r: 3, c: 6 }, e: { r: 5, c: 6 } },
      // Header group merges on row 3
      { s: { r: 3, c: 7 }, e: { r: 3, c: 12 } },
      { s: { r: 3, c: 13 }, e: { r: 3, c: 14 } },
      { s: { r: 3, c: 15 }, e: { r: 3, c: 16 } },
      { s: { r: 3, c: 17 }, e: { r: 3, c: 18 } },
      { s: { r: 3, c: 19 }, e: { r: 3, c: 20 } },
      // Sub-header pair merges on row 4
      { s: { r: 4, c: 7 }, e: { r: 4, c: 8 } },
      { s: { r: 4, c: 9 }, e: { r: 4, c: 10 } },
      { s: { r: 4, c: 11 }, e: { r: 4, c: 12 } },
      { s: { r: 4, c: 13 }, e: { r: 4, c: 14 } },
      { s: { r: 4, c: 15 }, e: { r: 4, c: 16 } },
      { s: { r: 4, c: 17 }, e: { r: 4, c: 18 } },
      { s: { r: 4, c: 19 }, e: { r: 4, c: 20 } }
    ];

    const totalRowIndex = aoa.length - 1;
    if (hasTotals) {
      merges.push(
        { s: { r: totalRowIndex, c: 0 }, e: { r: totalRowIndex, c: 2 } },
        { s: { r: totalRowIndex, c: 4 }, e: { r: totalRowIndex, c: 5 } }
      );
    }
    ws['!merges'] = merges;

    const thinBorder = {
      top: { style: 'thin', color: { rgb: '334155' } },
      bottom: { style: 'thin', color: { rgb: '334155' } },
      left: { style: 'thin', color: { rgb: '334155' } },
      right: { style: 'thin', color: { rgb: '334155' } }
    };
    const areaColsSet = new Set([6, 7, 9, 11, 13, 15, 17, 19]);
    const cashColsSet = new Set([3, 8, 10, 12, 14, 16, 18, 20]);

    for (let r = 0; r < aoa.length; r++) {
      for (let c = 0; c < 21; c++) {
        const ref = XLSXStyle.utils.encode_cell({ r, c });
        if (!ws[ref]) ws[ref] = { t: 's', v: '' };

        if (r === 0) {
          ws[ref].s = {
            font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: '0F172A' } },
            alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
          };
        } else if (r === 1) {
          ws[ref].s = {
            font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: '1E293B' } },
            alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
          };
        } else if (r === 2) {
          ws[ref].s = {
            font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '334155' } },
            alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
            border: { bottom: { style: 'medium', color: { rgb: '334155' } } }
          };
        } else if (r >= 3 && r <= 5) {
          ws[ref].s = {
            font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F172A' } },
            fill: { fgColor: { rgb: 'E2E8F0' } },
            alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
            border: thinBorder
          };
        } else if (hasTotals && r === totalRowIndex) {
          const isTextTotal = c <= 2;
          ws[ref].s = {
            font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F172A' } },
            fill: { fgColor: { rgb: 'F1F5F9' } },
            alignment: {
              horizontal: isTextTotal ? 'center' : 'right',
              vertical: 'center'
            },
            border: thinBorder,
            ...(areaColsSet.has(c) ? { numFmt: '0.00' } : cashColsSet.has(c) ? { numFmt: '#,##0' } : {})
          };
        } else {
          const horizontal =
            c === 1 ? 'left' : areaColsSet.has(c) || cashColsSet.has(c) ? 'right' : 'center';
          ws[ref].s = {
            font: { name: 'Calibri', sz: 10, bold: c === 1 || c === 6 || c === 15 || c === 16 },
            alignment: { horizontal, vertical: 'center', wrapText: c === 1 },
            border: thinBorder,
            ...(areaColsSet.has(c) ? { numFmt: '0.00' } : cashColsSet.has(c) ? { numFmt: '#,##0' } : {})
          };
        }
      }
    }

    ws['!rows'] = [
      { hpt: 24 },
      { hpt: 20 },
      { hpt: 18 },
      { hpt: 28 },
      { hpt: 20 },
      { hpt: 18 }
    ];
    ws['!cols'] = [
      { wch: 6 },   // अ.क्र.
      { wch: 24 },  // सभासदाचे नाव
      { wch: 10 },  // सभा. क्रमांक
      { wch: 12 },  // हिस्से जमा रक्कम
      { wch: 12 },  // गाव
      { wch: 11 },  // महसूल मंडळ
      { wch: 10 },  // आराजी (एकर)
      { wch: 8 }, { wch: 11 }, // धान ओलीत
      { wch: 8 }, { wch: 11 }, // धान कोरडवाहू
      { wch: 8 }, { wch: 11 }, // एकूण
      { wch: 8 }, { wch: 11 }, // उन्हाळी पिके
      { wch: 9 }, { wch: 12 }, // एकूण मागणी
      { wch: 9 }, { wch: 12 }, // संस्था
      { wch: 9 }, { wch: 12 }  // शाखा निरीक्षक
    ];

    const wb = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(wb, ws, 'NCL Official Sheet');
    const excelBuffer = XLSXStyle.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    downloadBlob(blob, `NCL_Official_Register_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);
  };

  // Download Import Template pre-filled with all members not currently in the NCL list
  const handleDownloadTemplate = () => {
    const headers = [
      'सभा. क्रमांक',
      'नाव (फक्त माहितीसाठी)',
      'गाव (फक्त माहितीसाठी)',
      'मूळ आराजी एकर (फक्त माहितीसाठी)',
      'धान ओलीत आराजी (एकर)',
      'धान कोरडवाहू आराजी (एकर)',
      'बागा. उन्हाळी आराजी (एकर)',
      'महसूल मंडळ (रिकामे सोडल्यास ' + defaultRevenueCircle + ')'
    ];

    const rows = availableMembers.map(m => [
      m.memberNo,
      m.name,
      m.village,
      parseFloat(m.landArea) || 0,
      '',
      '',
      '',
      ''
    ]);

    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "NCL Import Template");
    const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    downloadBlob(blob, `NCL_Import_Template.xlsx`);
  };

  // Handle excel import upload
  const handleImportExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonRows: any[] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        if (jsonRows.length <= 1) {
          alert('फाइलमध्ये डेटा आढळला नाही.');
          return;
        }

        let importedCount = 0;
        const snapshotUpdates = computeSnapshotSortUpdates(sortedNclRecords);
        snapshotUpdates.forEach(u => updateNclRecord(u));
        let runningOrder = getNextNclSortOrder(
          sortedNclRecords.map((r, idx) => ({ ...r, sortOrder: r.sortOrder ?? idx + 1 }))
        );
        // Skip header row
        for (let i = 1; i < jsonRows.length; i++) {
          const row = jsonRows[i];
          if (!row || row.length === 0) continue;

          const memberNoVal = String(row[0] || '').trim();
          if (!memberNoVal) continue;

          // Find member by number
          const member = members.find(m => String(m.memberNo).trim() === memberNoVal);
          if (!member) continue;

          // Skip if already in NCL list
          const alreadyExists = nclRecords.some(r => r.memberId === member.id);
          if (alreadyExists) continue;

          const wetAcres = parseFloat(row[4]) || 0;
          const dryAcres = parseFloat(row[5]) || 0;
          const summerAcres = parseFloat(row[6]) || 0;
          const circle = String(row[7] || '').trim() || defaultRevenueCircle;

          const landNum = parseFloat(member.landArea) || 0;
          const totalAcres = wetAcres + dryAcres + summerAcres;
          const totalCash = totalAcres * ratePerAcre;

          const newRecord: NclRecord = {
            id: `ncl_${member.id}_${Date.now()}_${i}`,
            memberId: member.id,
            revenueCircle: circle,
            landArea: landNum,
            wetPaddyAcres: wetAcres,
            dryPaddyAcres: dryAcres,
            summerCropAcres: summerAcres,
            recommendedAcres: totalAcres,
            recommendedCash: totalCash,
            inspectorAcres: totalAcres,
            inspectorCash: totalCash,
            sortOrder: runningOrder++
          };

          addNclRecord(newRecord);
          importedCount++;
        }

        alert(`यशस्वीरित्या ${importedCount} सभासदांचा NCL डेटा समाविष्ट केला!`);
        if (fileInputRef.current) fileInputRef.current.value = '';
      } catch (err) {
        alert('एक्सेल फाइल वाचताना त्रुटी आली. कृपया अचूक टेम्पलेट वापरा.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  return (
    <>
      <div className="w-full min-w-0 max-w-7xl mx-auto p-3 sm:p-4 md:p-6 pb-28 sm:pb-32 animate-fade-in no-print overflow-x-clip">
      {/* Page Title & Actions */}
      <StickyPageHeader
        className="-mx-3 sm:-mx-4 md:-mx-6 px-3 sm:px-4 md:px-6 -mt-3 sm:-mt-4 md:-mt-6 pt-3 sm:pt-4 pb-3 mb-4 sm:mb-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-2.5 sm:gap-4"
        scrolledClassName="bg-slate-50/75 dark:bg-slate-900/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
      >
        <div className="min-w-0 w-full lg:w-auto">
          <h1 className="text-lg sm:text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2 leading-snug">
            <FileText className="text-blue-600 shrink-0" size={22} />
            <span className="break-words">कमाल कर्ज मर्यादा पत्रके (NCL)</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            पतसंस्थेच्या सभासदांसाठी आराजीनिहाय (एकर) कर्ज मर्यादा यादी व्यवस्थापन
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full lg:w-auto">
          {/* Active Tab Toggle */}
          <button
            onClick={() => setActiveTab(activeTab === 'manage' ? 'print' : 'manage')}
            className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm transition w-full sm:w-auto ${
              activeTab === 'print'
                ? 'bg-slate-800 text-white dark:bg-white dark:text-slate-900'
                : 'bg-white dark:bg-slate-800 border dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
            }`}
          >
            {activeTab === 'print' ? <Edit2 size={15} className="shrink-0" /> : <Printer size={15} className="shrink-0" />}
            <span className="truncate sm:hidden">{activeTab === 'print' ? 'नोंदणी व्ह्यू' : 'प्रिंट प्रिव्ह्यू'}</span>
            <span className="hidden sm:inline">{activeTab === 'print' ? 'नोंदणी व्ह्यू (Manage)' : 'प्रिंट प्रिव्ह्यू (Print View)'}</span>
          </button>

          {activeTab === 'print' && (
            <button
              onClick={() => window.print()}
              className="px-3 sm:px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 font-semibold text-xs sm:text-sm transition w-full sm:w-auto"
            >
              <Printer size={15} className="shrink-0" /> प्रिंट करा
            </button>
          )}

          {/* Excel Export Dropdown options */}
          <button
            onClick={handleExportExcelOfficial}
            className="px-3 sm:px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 font-semibold text-xs sm:text-sm transition w-full sm:w-auto"
            title="Export Official formatted Sheet"
          >
            <Download size={15} className="shrink-0" />
            <span className="truncate sm:hidden">Official Excel</span>
            <span className="hidden sm:inline">Official Register Excel</span>
          </button>

          {/* Import Template and Uploader buttons */}
          <button
            onClick={handleDownloadTemplate}
            className="px-3 sm:px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white rounded-lg shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 font-semibold text-xs sm:text-sm transition w-full sm:w-auto"
            title="Download Template Sheet"
          >
            <Download size={15} className="shrink-0" />
            <span className="truncate sm:hidden">Template</span>
            <span className="hidden sm:inline">Template Download</span>
          </button>

          <label className={`${activeTab === 'print' ? 'col-span-2 sm:col-span-1' : ''} px-3 sm:px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 font-semibold text-xs sm:text-sm transition cursor-pointer w-full sm:w-auto text-center`}>
            <Upload size={15} className="shrink-0" />
            <span className="truncate">Import Excel</span>
            <input
              type="file"
              ref={fileInputRef}
              accept=".xlsx, .xls"
              onChange={handleImportExcel}
              className="hidden"
            />
          </label>
        </div>
      </StickyPageHeader>

      {activeTab === 'manage' ? (
        <div className="space-y-4 sm:space-y-6 min-w-0">
          {/* Settings & Stats */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-5">
            {/* Global Configuration Card */}
            <div className="col-span-2 md:col-span-1 bg-white dark:bg-slate-800 p-3.5 sm:p-5 rounded-2xl shadow-md border dark:border-slate-700 relative overflow-hidden min-w-0 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start gap-2 mb-2">
                  <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-1.5 text-xs sm:text-sm leading-snug">
                    <Settings className="text-slate-400 shrink-0" size={16} /> NCL दर, मंडळ व वर्ष शीर्षक
                  </h3>
                  <button
                    onClick={() => {
                      if (!showConfig) syncConfigInputs();
                      setShowConfig(!showConfig);
                    }}
                    className="text-xs text-blue-600 hover:underline font-bold shrink-0 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30"
                  >
                    {showConfig ? 'रद्द' : 'बदला'}
                  </button>
                </div>
                {!showConfig ? (
                  <div className="space-y-2 mt-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-2 border-b dark:border-slate-700/50 pb-2">
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold block">प्रति एकर दर:</span>
                        <strong className="text-blue-600 dark:text-blue-400 font-mono text-sm">₹{formatInr(ratePerAcre)}</strong>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold block">महसूल मंडळ:</span>
                        <strong className="text-slate-700 dark:text-slate-200 text-xs">{defaultRevenueCircle}</strong>
                      </div>
                    </div>
                    <div className="pt-0.5">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold block">पत्रक वर्ष / मथळा:</span>
                      <strong className="text-slate-700 dark:text-slate-200 text-[11px] leading-snug block mt-0.5 break-words">{nclYearLabel}</strong>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 mt-3 animate-fade-in">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400 font-bold mb-1">कर्ज दर प्रति एकर (₹)</label>
                        <input
                          type="number"
                          value={rateInput}
                          onChange={e => setRateInput(Number(e.target.value))}
                          className="w-full p-1.5 text-xs border dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 font-bold mb-1">महसूल मंडळ नाव</label>
                        <input
                          type="text"
                          value={circleInput}
                          onChange={e => setCircleInput(e.target.value)}
                          className="w-full p-1.5 text-xs border dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-900"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 font-bold mb-1">बँकेचे नाव (ओळ १)</label>
                      <input
                        type="text"
                        value={bankNameInput}
                        onChange={e => setBankNameInput(e.target.value)}
                        className="w-full p-1.5 text-xs border dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 font-bold mb-1">संस्थेचे नाव व पत्ता (ओळ २)</label>
                      <input
                        type="text"
                        value={societySubtitleInput}
                        onChange={e => setSocietySubtitleInput(e.target.value)}
                        className="w-full p-1.5 text-xs border dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[10px] text-slate-400 font-bold">वर्ष व मथळा (ओळ ३)</label>
                        <button
                          type="button"
                          onClick={() => {
                            setBankNameInput(DEFAULT_NCL_BANK_NAME);
                            setSocietySubtitleInput(DEFAULT_NCL_SOCIETY_SUBTITLE);
                            setYearLabelInput(DEFAULT_NCL_YEAR_LABEL);
                          }}
                          className="text-[10px] text-indigo-600 dark:text-indigo-300 hover:underline flex items-center gap-0.5"
                        >
                          <RotateCcw size={10} /> मूळ शीर्षक
                        </button>
                      </div>
                      <input
                        type="text"
                        value={yearLabelInput}
                        onChange={e => setYearLabelInput(e.target.value)}
                        className="w-full p-1.5 text-xs border dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-900"
                      />
                    </div>
                    <button
                      onClick={handleSaveSettings}
                      className="w-full py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold transition flex items-center justify-center gap-1"
                    >
                      <Check size={12} /> जतन करा
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Total Members Stats */}
            <div className="col-span-1 bg-white dark:bg-slate-800 p-3.5 sm:p-5 rounded-2xl shadow-md border dark:border-slate-700 flex flex-col justify-between min-w-0">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block leading-tight">NCL यादीतील सभासद</span>
                <p className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-white mt-1">{stats.count}</p>
              </div>
              <div className="text-[10px] text-slate-400 mt-1.5 leading-snug">
                एकूण {members.length} सभासदांपैकी समाविष्ट
              </div>
            </div>

            {/* Total Demand / Land */}
            <div className="col-span-1 bg-white dark:bg-slate-800 p-3.5 sm:p-5 rounded-2xl shadow-md border dark:border-slate-700 flex flex-col justify-between min-w-0">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block leading-tight">एकूण जमीन / कर्ज मागणी</span>
                <p className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 leading-tight">
                  {stats.totalLand.toFixed(2)} <span className="text-[11px] font-bold">एकर</span>
                </p>
                <p className="text-xs sm:text-sm font-bold text-blue-600 dark:text-blue-400 mt-0.5 font-mono truncate">
                  ₹{formatInr(stats.totalDemandCash)}
                </p>
              </div>
            </div>
          </div>

          {/* Add Member Card */}
          <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-5 rounded-2xl shadow-md border dark:border-slate-700 space-y-2.5 sm:space-y-3 min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-white">कर्ज मागणी नुसार सभासदाला NCL यादीत जोडा</h3>
            <div className="relative">
              <SearchInput
                placeholder="सभासदाचे नाव, खाते क्र. किंवा गाव शोधा..."
                value={searchQuery}
                onChangeValue={setSearchQuery}
                inputClassName="w-full pl-9 pr-8 py-2 border dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900 outline-none focus:ring-2 focus:ring-blue-500 transition text-xs sm:text-sm text-slate-800 dark:text-slate-100"
                leftIconSize={16}
              />

              {searchQuery.trim() && (
                <div className="absolute top-11 left-0 right-0 border dark:border-slate-700 rounded-xl max-h-72 overflow-y-auto bg-white dark:bg-slate-800 shadow-xl z-30">
                  {searchedMembers.length > 0 ? (
                    searchedMembers.map(m => {
                      const existing = existingNclByMemberId.get(m.id);
                      if (existing) {
                        return (
                          <div
                            key={m.id}
                            className="p-2.5 sm:p-3 bg-emerald-50/60 dark:bg-emerald-950/25 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1.5 text-xs sm:text-sm border-b dark:border-slate-700 last:border-b-0"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-slate-800 dark:text-slate-100">{m.name}</span>
                                <span className="text-xs text-slate-500">({m.village})</span>
                                <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                  ✓ आधीच यादीत (अ.क्र. #{existing.srNo})
                                </span>
                              </div>
                              <span className="text-[11px] text-slate-400">क्र.: {m.memberNo} | जमीन: {m.landArea || '0'} एकर</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRecord(existing.record);
                                setSearchQuery('');
                              }}
                              className="self-start sm:self-center px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition"
                            >
                              <Edit2 size={12} /> संपादन
                            </button>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={m.id}
                          onClick={() => handleAddMember(m.id)}
                          className="p-2.5 sm:p-3 hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 text-xs sm:text-sm border-b dark:border-slate-700 last:border-b-0"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-slate-800 dark:text-slate-200">{m.name}</span>
                            <span className="text-xs text-slate-500 ml-1.5">({m.village})</span>
                          </div>
                          <div className="flex items-center justify-between sm:justify-end gap-2">
                            <span className="text-[11px] text-slate-400">क्र.: {m.memberNo} | जमीन: {m.landArea || '0'} एकर</span>
                            <span className="inline-flex items-center gap-0.5 text-blue-600 font-bold text-[11px] shrink-0">
                              <Plus size={14} /> जोडा
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-3 text-center text-slate-500 dark:text-slate-400 text-xs">
                      &quot;{searchQuery.trim()}&quot; या नावाने कोणताही सभासद संस्थेत आढळला नाही.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Records Table / Mobile Cards */}
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-md border dark:border-slate-700 overflow-hidden min-w-0">
            <div className="p-3.5 sm:p-4 border-b dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5">
              <div className="font-bold text-slate-700 dark:text-slate-300 text-xs sm:text-sm flex items-center gap-2 flex-wrap">
                <span>NCL सभासद यादी</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-[11px] font-bold">
                  {filteredNclRecords.length} नोंदी
                </span>
                {nclRecords.length > 1 && (
                  <button
                    type="button"
                    onClick={handleResetVillageSort}
                    className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-[10px] font-bold inline-flex items-center gap-1 transition"
                    title="सर्व सभासद पुन्हा मूळ गावनिहाय क्रमाने (मोठे कृषक वर) लावा"
                  >
                    <RotateCcw size={11} /> गावनिहाय क्रम लावा
                  </button>
                )}
              </div>
              <SearchInput
                placeholder="यादीतून नाव/क्रमांक/गाव शोधा..."
                value={nclSearchQuery}
                onChangeValue={setNclSearchQuery}
                containerClassName="w-full sm:w-64"
                inputClassName="w-full pl-8 pr-8 py-1.5 text-xs border dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 outline-none focus:ring-1 focus:ring-blue-500 text-slate-800 dark:text-white"
                leftIconSize={12}
                leftIconClassName="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
            </div>

            {/* Mobile Card View (< md) */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-700">
              {filteredNclRecords.length > 0 ? (
                filteredNclRecords.map((r, idx) => {
                  const m = members.find(mem => mem.id === r.memberId);
                  const actualSrNo = existingNclByMemberId.get(r.memberId)?.srNo ?? (idx + 1);
                  const totalAcres = r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres;
                  const totalCash = totalAcres * ratePerAcre;

                  return (
                    <div key={r.id} className="p-3.5 space-y-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-mono text-[10px] font-bold"
                              title={`संपूर्ण NCL यादीतील अ.क्र. ${actualSrNo}`}
                            >
                              #{actualSrNo}
                            </span>
                            {m?.id ? (
                              <Link
                                to={`/members/${m.id}`}
                                title="सभासदाचे प्रोफाईल पहा"
                                className="inline-flex items-center gap-1 font-bold text-sm text-blue-700 dark:text-blue-400 hover:underline break-words"
                              >
                                <span>{m.name}</span>
                                <ExternalLink size={12} className="shrink-0 opacity-70" />
                              </Link>
                            ) : (
                              <p className="font-bold text-sm text-slate-900 dark:text-white break-words">
                                {m?.name || 'N/A'}
                              </p>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            क्र.: {m?.memberNo || 'N/A'} • गाव: {m?.village || 'N/A'} ({r.revenueCircle})
                          </p>
                          <p className="text-[11px] text-slate-400">
                            हिस्से जमा: <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">₹{formatInr(m?.shareBalance || 0)}</span>
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveRecord(r.id, 'up')}
                            disabled={isNclSearching || idx === 0}
                            className="p-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 disabled:opacity-35 disabled:cursor-not-allowed rounded-lg transition"
                            title={isNclSearching ? 'शोध चालू असताना क्रम बदलता येत नाही' : 'वर सरकवा'}
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveRecord(r.id, 'down')}
                            disabled={isNclSearching || idx === filteredNclRecords.length - 1}
                            className="p-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 disabled:opacity-35 disabled:cursor-not-allowed rounded-lg transition"
                            title={isNclSearching ? 'शोध चालू असताना क्रम बदलता येत नाही' : 'खाली सरकवा'}
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            onClick={() => setEditingRecord(r)}
                            className="p-2 text-blue-600 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 rounded-lg transition"
                            title="संपादन करा"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            onClick={() => handleDeleteRecord(r, m?.name)}
                            className="p-2 text-red-600 bg-red-50 dark:bg-red-900/30 hover:bg-red-100 rounded-lg transition"
                            title="काढा"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-slate-50 dark:bg-slate-900/60 p-2 rounded-xl border dark:border-slate-700/60">
                        <div>
                          <span className="text-slate-400 block">आराजी (एकूण)</span>
                          <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{r.landArea} एकर</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">धान ओलीत</span>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                            {r.wetPaddyAcres} ac <span className="text-[10px] text-slate-400">(₹{formatInr(r.wetPaddyAcres * ratePerAcre)})</span>
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">धान कोरडवाहू</span>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                            {r.dryPaddyAcres} ac <span className="text-[10px] text-slate-400">(₹{formatInr(r.dryPaddyAcres * ratePerAcre)})</span>
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">बागायती / उन्हाळी</span>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                            {r.summerCropAcres} ac <span className="text-[10px] text-slate-400">(₹{formatInr(r.summerCropAcres * ratePerAcre)})</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 text-xs">
                        <span className="font-semibold text-emerald-800 dark:text-emerald-300">एकूण कर्ज मागणी:</span>
                        <div className="text-right font-mono">
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">{totalAcres.toFixed(2)} ac</span>
                          <span className="mx-1.5 text-emerald-400">|</span>
                          <span className="font-bold text-slate-800 dark:text-white">₹{formatInr(totalCash)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-6 text-center text-slate-400 text-xs leading-relaxed">
                  यादीमध्ये कोणतेही सभासद जोडलेले नाहीत. कृपया वरील शोध पेटी वापरून सभासद जोडा.
                </div>
              )}
            </div>

            {/* Desktop Table View (>= md) */}
            <div className="hidden md:block overflow-x-auto w-full">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 uppercase text-[10px] font-bold">
                  <tr className="border-b dark:border-slate-700">
                    <th className="p-3">अ. क्र.</th>
                    <th className="p-3">नाव व क्रमांक</th>
                    <th className="p-3">गाव / मंडळ</th>
                    <th className="p-3">आराजी (एकर)</th>
                    <th className="p-3">धान ओलीत (एकर)</th>
                    <th className="p-3">धान कोरडवाहू (एकर)</th>
                    <th className="p-3">बागा. उन्हाळी (एकर)</th>
                    <th className="p-3">एकूण मागणी</th>
                    <th className="p-3 text-center">क्रिया</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-slate-700 text-slate-700 dark:text-slate-300">
                  {filteredNclRecords.length > 0 ? (
                    filteredNclRecords.map((r, idx) => {
                      const m = members.find(mem => mem.id === r.memberId);
                      const actualSrNo = existingNclByMemberId.get(r.memberId)?.srNo ?? (idx + 1);
                      const totalAcres = r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres;
                      const totalCash = totalAcres * ratePerAcre;

                      return (
                        <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                          <td className="p-3 font-mono font-semibold" title={`संपूर्ण NCL यादीतील अ.क्र. ${actualSrNo}`}>
                            {actualSrNo}
                          </td>
                          <td className="p-3">
                            {m?.id ? (
                              <Link
                                to={`/members/${m.id}`}
                                title="सभासदाचे प्रोफाईल पहा"
                                className="inline-flex items-center gap-1 font-bold text-blue-700 dark:text-blue-400 hover:underline group"
                              >
                                <span>{m.name}</span>
                                <ExternalLink size={12} className="shrink-0 opacity-50 group-hover:opacity-100 transition-opacity" />
                              </Link>
                            ) : (
                              <p className="font-bold text-slate-900 dark:text-white">{m?.name || 'N/A'}</p>
                            )}
                            <p className="text-[10px] text-slate-400">क्रमांक: {m?.memberNo || 'N/A'} | हिस्से: ₹{formatInr(m?.shareBalance || 0)}</p>
                          </td>
                          <td className="p-3">
                            <p className="font-medium">{m?.village || 'N/A'}</p>
                            <p className="text-[10px] text-slate-400">मंडळ: {r.revenueCircle}</p>
                          </td>
                          <td className="p-3 font-mono font-bold text-blue-600">{r.landArea} एकर</td>
                          <td className="p-3 font-mono">{r.wetPaddyAcres} ac (₹{formatInr(r.wetPaddyAcres * ratePerAcre)})</td>
                          <td className="p-3 font-mono">{r.dryPaddyAcres} ac (₹{formatInr(r.dryPaddyAcres * ratePerAcre)})</td>
                          <td className="p-3 font-mono">{r.summerCropAcres} ac (₹{formatInr(r.summerCropAcres * ratePerAcre)})</td>
                          <td className="p-3">
                            <p className="font-mono font-bold text-emerald-600">{totalAcres} ac</p>
                            <p className="text-[10px] text-slate-400 font-mono">₹{formatInr(totalCash)}</p>
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleMoveRecord(r.id, 'up')}
                                disabled={isNclSearching || idx === 0}
                                className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed rounded transition"
                                title={isNclSearching ? 'शोध चालू असताना क्रम बदलता येत नाही' : 'वर सरकवा'}
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveRecord(r.id, 'down')}
                                disabled={isNclSearching || idx === filteredNclRecords.length - 1}
                                className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed rounded transition"
                                title={isNclSearching ? 'शोध चालू असताना क्रम बदलता येत नाही' : 'खाली सरकवा'}
                              >
                                <ArrowDown size={13} />
                              </button>
                              <button
                                onClick={() => setEditingRecord(r)}
                                className="p-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-700 rounded transition"
                                title="Edit"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                onClick={() => handleDeleteRecord(r, m?.name)}
                                className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-slate-700 rounded transition"
                                title="Delete"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400 text-sm">यादीमध्ये कोणतेही सभासद जोडलेले नाहीत. कृपया वरील शोध पेटी वापरून सभासद जोडा.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Print Layout preview in application context */
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border dark:border-slate-700 overflow-hidden min-w-0">
          <div className="p-4 sm:p-6 md:p-8 pb-4 text-center font-bold text-slate-800 dark:text-white relative">
            <h2 className="text-sm sm:text-lg leading-snug">{nclBankName}</h2>
            <h3 className="text-xs sm:text-sm mt-1 leading-snug">{nclSocietySubtitle}</h3>
            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
              <h4 className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">{nclYearLabel}</h4>
              <button
                type="button"
                onClick={() => {
                  if (!showPrintHeaderEditor) syncConfigInputs();
                  setShowPrintHeaderEditor(prev => !prev);
                }}
                className="no-print inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/40 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700 text-[11px] font-bold transition"
                title="संस्थेचे नाव किंवा वर्ष बदला"
              >
                <Edit2 size={11} /> {showPrintHeaderEditor ? 'बंद करा' : 'वर्ष / शीर्षक बदला'}
              </button>
            </div>

            {showPrintHeaderEditor && (
              <div className="no-print mt-4 max-w-2xl mx-auto text-left p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    पत्रकाचे शीर्षक व वर्ष बदला (Print व Excel दोन्हीवर दिसेल)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setBankNameInput(DEFAULT_NCL_BANK_NAME);
                      setSocietySubtitleInput(DEFAULT_NCL_SOCIETY_SUBTITLE);
                      setYearLabelInput(DEFAULT_NCL_YEAR_LABEL);
                    }}
                    className="text-[11px] text-indigo-600 dark:text-indigo-300 hover:underline flex items-center gap-1 font-bold"
                  >
                    <RotateCcw size={11} /> मूळ (Default) ठेवा
                  </button>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">बँकेचे नाव (ओळ १)</label>
                  <input
                    type="text"
                    value={bankNameInput}
                    onChange={e => setBankNameInput(e.target.value)}
                    className="w-full p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">संस्थेचे नाव व विकास खंड (ओळ २)</label>
                  <input
                    type="text"
                    value={societySubtitleInput}
                    onChange={e => setSocietySubtitleInput(e.target.value)}
                    className="w-full p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">वर्ष व पत्रकाचा मथळा (ओळ ३)</label>
                  <input
                    type="text"
                    value={yearLabelInput}
                    onChange={e => setYearLabelInput(e.target.value)}
                    placeholder="उदा. सन २०२६-२०२७ ते २०२८-२०२९ पावेतो कमाल कर्ज मर्यादा पत्रके (NCL)"
                    className="w-full p-2 text-xs border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white font-bold"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPrintHeaderEditor(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                  >
                    रद्द
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSettings}
                    className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                  >
                    <Check size={13} /> जतन करा
                  </button>
                </div>
              </div>
            )}

            <p className="md:hidden mt-3 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-lg py-1.5 px-2.5">
              ←→ मोबाईलवर २१ कॉलमचे पूर्ण पत्रक पाहण्यासाठी तक्ता डावीकडे-उजवीकडे स्क्रोल करा
            </p>
          </div>

          <div className="overflow-x-auto w-full px-3 sm:px-6 md:px-8 pb-6">
          <table className="w-full min-w-[960px] text-[10px] border border-collapse border-slate-300 dark:border-slate-600">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-300 dark:border-slate-600">
                <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">अ. क्र.</th>
                <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-1.5 text-left">सभासदाचे नाव</th>
                <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">सभा. क्रमांक</th>
                <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-1.5 text-right">हिस्से जमा रक्कम</th>
                <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">गाव</th>
                <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">महसूल मंडळ</th>
                <th rowSpan={3} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">आराजी (एकर)</th>
                <th colSpan={6} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">सभासदांचे खरीप / रब्बी पिक कर्ज मागणी तपशील</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">बागायती पिके व इतर उन्हाळी पिके</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">एकूण कर्ज मागणी</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">संस्थेची कर्ज मर्यादा शिफारस</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1.5 text-center">शाखा निरीक्षकाची शिफारस</th>
              </tr>
              <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-300 dark:border-slate-600">
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1 text-center">धान ओलीत</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1 text-center">धान कोरडवाहू</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1 text-center">एकूण</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1 text-center">उन्हाळी पिके</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1 text-center">एकूण मागणी</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1 text-center">संस्था</th>
                <th colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1 text-center">शाखा निरीक्षक</th>
              </tr>
              <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-300 dark:border-slate-600">
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">आराजी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">नगदी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">आराजी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">नगदी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">आराजी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">नगदी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">आराजी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">नगदी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">आराजी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">नगदी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">आराजी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">नगदी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">आराजी</th>
                <th className="border border-slate-300 dark:border-slate-600 p-1 text-center">नगदी</th>
              </tr>
            </thead>
            <tbody>
              {sortedNclRecords.map((r, idx) => {
                const m = members.find(mem => mem.id === r.memberId);
                const paddyTotalAcres = r.wetPaddyAcres + r.dryPaddyAcres;
                const paddyTotalCash = paddyTotalAcres * ratePerAcre;
                const totalDemandAcres = paddyTotalAcres + r.summerCropAcres;
                const totalDemandCash = totalDemandAcres * ratePerAcre;

                return (
                  <tr key={r.id} className="border-b border-slate-300 dark:border-slate-600 font-mono text-center">
                    <td className="border border-slate-300 dark:border-slate-600 p-1">{idx + 1}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 text-left font-sans font-bold whitespace-nowrap">{m?.name || 'N/A'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1">{m?.memberNo || 'N/A'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">₹{formatInr(m?.shareBalance || 0)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 font-sans whitespace-nowrap">{m?.village || 'N/A'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 font-sans whitespace-nowrap">{r.revenueCircle}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 font-bold">{r.landArea.toFixed(2)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1">{r.wetPaddyAcres > 0 ? r.wetPaddyAcres.toFixed(2) : '-'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">{r.wetPaddyAcres > 0 ? formatInr(r.wetPaddyAcres * ratePerAcre) : '-'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1">{r.dryPaddyAcres > 0 ? r.dryPaddyAcres.toFixed(2) : '-'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">{r.dryPaddyAcres > 0 ? formatInr(r.dryPaddyAcres * ratePerAcre) : '-'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 font-bold">{paddyTotalAcres > 0 ? paddyTotalAcres.toFixed(2) : '-'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 text-right font-bold">{paddyTotalCash > 0 ? formatInr(paddyTotalCash) : '-'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1">{r.summerCropAcres > 0 ? r.summerCropAcres.toFixed(2) : '-'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">{r.summerCropAcres > 0 ? formatInr(r.summerCropAcres * ratePerAcre) : '-'}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 font-bold text-blue-600">{totalDemandAcres.toFixed(2)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 text-right font-bold text-blue-600">{formatInr(totalDemandCash)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 font-bold text-emerald-600">{totalDemandAcres.toFixed(2)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 text-right font-bold text-emerald-600">{formatInr(totalDemandCash)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 font-bold">{totalDemandAcres.toFixed(2)}</td>
                    <td className="border border-slate-300 dark:border-slate-600 p-1 text-right font-bold">{formatInr(totalDemandCash)}</td>
                  </tr>
                );
              })}

              {/* Grand Total Row */}
              {sortedNclRecords.length > 0 && (
                <tr className="bg-slate-50 dark:bg-slate-900 border-t-2 border-double border-slate-400 font-mono font-bold text-center">
                  <td colSpan={3} className="border border-slate-300 dark:border-slate-600 p-1 font-sans">एकूण</td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">
                    ₹{formatInr(sortedNclRecords.reduce((sum, r) => sum + (members.find(mem => mem.id === r.memberId)?.shareBalance || 0), 0))}
                  </td>
                  <td colSpan={2} className="border border-slate-300 dark:border-slate-600 p-1"></td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1">
                    {sortedNclRecords.reduce((sum, r) => sum + r.landArea, 0).toFixed(2)}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1">
                    {sortedNclRecords.reduce((sum, r) => sum + r.wetPaddyAcres, 0).toFixed(2)}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">
                    {formatInr(sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres * ratePerAcre), 0))}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1">
                    {sortedNclRecords.reduce((sum, r) => sum + r.dryPaddyAcres, 0).toFixed(2)}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">
                    {formatInr(sortedNclRecords.reduce((sum, r) => sum + (r.dryPaddyAcres * ratePerAcre), 0))}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1">
                    {sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres + r.dryPaddyAcres), 0).toFixed(2)}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">
                    {formatInr(sortedNclRecords.reduce((sum, r) => sum + ((r.wetPaddyAcres + r.dryPaddyAcres) * ratePerAcre), 0))}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1">
                    {sortedNclRecords.reduce((sum, r) => sum + r.summerCropAcres, 0).toFixed(2)}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">
                    {formatInr(sortedNclRecords.reduce((sum, r) => sum + (r.summerCropAcres * ratePerAcre), 0))}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1">
                    {sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres), 0).toFixed(2)}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">
                    {formatInr(sortedNclRecords.reduce((sum, r) => sum + ((r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres) * ratePerAcre), 0))}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1">
                    {sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres), 0).toFixed(2)}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">
                    {formatInr(sortedNclRecords.reduce((sum, r) => sum + ((r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres) * ratePerAcre), 0))}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1">
                    {sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres), 0).toFixed(2)}
                  </td>
                  <td className="border border-slate-300 dark:border-slate-600 p-1 text-right">
                    {formatInr(sortedNclRecords.reduce((sum, r) => sum + ((r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres) * ratePerAcre), 0))}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Editing Dialog Modal */}
      {editingRecord && (
        <div className="fixed inset-0 bg-black/50 z-[80] flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleUpdateRecord}
            className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border dark:border-slate-700 w-full max-w-lg overflow-hidden animate-zoom-in"
          >
            <div className="p-3.5 sm:p-4 bg-slate-900 text-white flex justify-between items-center">
              <h3 className="font-bold text-sm sm:text-base">NCL तपशील संपादन (Edit NCL Record)</h3>
              <button type="button" onClick={() => setEditingRecord(null)} className="text-slate-400 hover:text-white p-1">
                <X size={20} />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-3.5 sm:space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="p-3 bg-blue-50 dark:bg-blue-900/30 rounded-lg text-xs">
                <p className="font-bold text-slate-800 dark:text-slate-200">
                  सभासद: {members.find(m => m.id === editingRecord.memberId)?.name}
                </p>
                <p className="text-slate-500 mt-1">
                  गाव: {members.find(m => m.id === editingRecord.memberId)?.village}
                </p>
              </div>

              {(() => {
                const editingMember = members.find(m => m.id === editingRecord.memberId);
                return (
                  <div className="p-3 bg-slate-50 dark:bg-slate-900/40 border dark:border-slate-700/60 rounded-xl space-y-2">
                    <label className="block text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">कृषक प्रकार शॉर्टकट (Farmer Type)</label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (editingMember) {
                            updateMember({ ...editingMember, farmerType: 'Small Farmer' });
                          }
                        }}
                        className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-all ${
                          editingMember?.farmerType !== 'Large Farmer'
                            ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                            : 'bg-white dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        🌾 लघु कृषक (Small)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingMember) {
                            updateMember({ ...editingMember, farmerType: 'Large Farmer' });
                          }
                        }}
                        className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-all ${
                          editingMember?.farmerType === 'Large Farmer'
                            ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                            : 'bg-white dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        🚜 मोठे कृषक (Large)
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">एकूण शेतजमीन / आराजी (एकर)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    required
                    value={formLandArea}
                    onChange={e => setFormLandArea(e.target.value)}
                    className="w-full p-2 border dark:border-slate-700 rounded-lg text-sm bg-slate-50 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">महसूल मंडळ</label>
                  <input
                    type="text"
                    required
                    value={editingRecord.revenueCircle}
                    onChange={e => setEditingRecord({ ...editingRecord, revenueCircle: e.target.value })}
                    className="w-full p-2 border dark:border-slate-700 rounded-lg text-sm bg-slate-50 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="border-t dark:border-slate-700 pt-3.5 sm:pt-4">
                <h4 className="font-bold text-xs text-slate-800 dark:text-slate-200 mb-2">कर्ज मागणी तपशील (आराजी एकर मध्ये)</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <div>
                    <label className="block text-[11px] sm:text-[10px] text-slate-500 font-bold mb-1">धान ओलीत</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={formWetPaddy}
                      onChange={e => setFormWetPaddy(e.target.value)}
                      className="w-full p-2 border dark:border-slate-700 rounded-lg text-sm bg-slate-50 dark:bg-slate-900"
                    />
                    <p className="text-[10px] text-slate-400 mt-1 font-mono">₹{formatInr((parseFloat(formWetPaddy) || 0) * ratePerAcre)}</p>
                  </div>
                  <div>
                    <label className="block text-[11px] sm:text-[10px] text-slate-500 font-bold mb-1">धान कोरडवाहू</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={formDryPaddy}
                      onChange={e => setFormDryPaddy(e.target.value)}
                      className="w-full p-2 border dark:border-slate-700 rounded-lg text-sm bg-slate-50 dark:bg-slate-900"
                    />
                    <p className="text-[10px] text-slate-400 mt-1 font-mono">₹{formatInr((parseFloat(formDryPaddy) || 0) * ratePerAcre)}</p>
                  </div>
                  <div>
                    <label className="block text-[11px] sm:text-[10px] text-slate-500 font-bold mb-1">बागायती/उन्हाळी</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={formSummerCrop}
                      onChange={e => setFormSummerCrop(e.target.value)}
                      className="w-full p-2 border dark:border-slate-700 rounded-lg text-sm bg-slate-50 dark:bg-slate-900"
                    />
                    <p className="text-[10px] text-slate-400 mt-1 font-mono">₹{formatInr((parseFloat(formSummerCrop) || 0) * ratePerAcre)}</p>
                  </div>
                </div>
              </div>

              {/* Read-only / auto calculated recommendation section to match user request */}
              {(() => {
                const totalLocalAcres = (parseFloat(formWetPaddy) || 0) + (parseFloat(formDryPaddy) || 0) + (parseFloat(formSummerCrop) || 0);
                const totalLocalCash = totalLocalAcres * ratePerAcre;
                return (
                  <div className="border-t dark:border-slate-700 pt-3.5 sm:pt-4 bg-slate-50 dark:bg-slate-900/40 p-3 rounded-lg space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-500">संस्थेची शिफारस (आराजी):</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {totalLocalAcres.toFixed(2)} एकर
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-500">संस्थेची शिफारस नगदी:</span>
                      <span className="font-mono font-bold text-blue-600">
                        ₹{formatInr(totalLocalCash)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs border-t dark:border-slate-700 pt-2">
                      <span className="font-semibold text-slate-500">शाखा निरीक्षक शिफारस (आराजी):</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {totalLocalAcres.toFixed(2)} एकर
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-500">शाखा निरीक्षक शिफारस नगदी:</span>
                      <span className="font-mono font-bold text-blue-600">
                        ₹{formatInr(totalLocalCash)}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 text-center font-bold mt-1">
                      (धान ओलीत + धान कोरडवाहू + बागायती/उन्हाळी बेरीज नुसार ऑटो-कॅल्क्युलेटेड)
                    </p>
                  </div>
                );
              })()}
            </div>

            <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-900/60 border-t dark:border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-4 py-2 border dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-400 font-semibold text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                रद्द
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 text-white font-semibold text-sm rounded-lg hover:bg-blue-700 shadow transition"
              >
                बदल जतन करा
              </button>
            </div>
          </form>
        </div>
      )}
      </div>

      {/* Styled Printable NCL Sheet Document */}
      <style>{`
        @media print {
          body {
            background-color: white !important;
            color: black !important;
            font-size: 8px !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .no-print, nav, header, footer, button, .ios-tabbar, #mitra-widget {
            display: none !important;
          }
          .print-only {
            display: block !important;
          }
          .print-sheet {
            display: block !important;
            padding: 20px !important;
            width: 100% !important;
            max-width: 100% !important;
          }
          table {
            border-collapse: collapse !important;
            width: 100% !important;
            font-size: 8px !important;
            color: black !important;
          }
          th, td {
            border: 1px solid #000 !important;
            padding: 4px !important;
            text-align: center !important;
          }
          th {
            background-color: #f2f2f2 !important;
          }
          @page {
            size: landscape;
            margin: 0.5cm;
          }
        }
      `}</style>

      {/* Print sheet replica hidden in standard UI, displayed on window.print() */}
      <div className="hidden print:block print-sheet">
        <div className="text-center font-bold text-black mb-4">
          <h2 className="text-sm">{nclBankName}</h2>
          <h3 className="text-xs mt-0.5">{nclSocietySubtitle}</h3>
          <h4 className="text-[10px] mt-0.5">{nclYearLabel}</h4>
        </div>

        <table className="w-full border border-collapse border-black text-[8px]">
          <thead>
            <tr className="bg-slate-100 border-b border-black">
              <th rowSpan={3} className="border border-black p-1 text-center">अ. क्र.</th>
              <th rowSpan={3} className="border border-black p-1 text-left">सभासदाचे नाव</th>
              <th rowSpan={3} className="border border-black p-1 text-center">सभा. क्रमांक</th>
              <th rowSpan={3} className="border border-black p-1 text-right">हिस्से जमा रक्कम</th>
              <th rowSpan={3} className="border border-black p-1 text-center">गाव</th>
              <th rowSpan={3} className="border border-black p-1 text-center">महसूल मंडळ</th>
              <th rowSpan={3} className="border border-black p-1 text-center">आराजी (एकर)</th>
              <th colSpan={6} className="border border-black p-1 text-center">सभासदांचे खरीप / रब्बी पिक कर्ज मागणी तपशील</th>
              <th colSpan={2} className="border border-black p-1 text-center">बागायती पिके व इतर उन्हाळी पिके</th>
              <th colSpan={2} className="border border-black p-1 text-center">एकूण कर्ज मागणी</th>
              <th colSpan={2} className="border border-black p-1 text-center">संस्थेची कर्ज मर्यादा शिफारस</th>
              <th colSpan={2} className="border border-black p-1 text-center">शाखा निरीक्षकाची शिफारस</th>
            </tr>
            <tr className="bg-slate-100 border-b border-black">
              <th colSpan={2} className="border border-black p-0.5 text-center">धान ओलीत</th>
              <th colSpan={2} className="border border-black p-0.5 text-center">धान कोरडवाहू</th>
              <th colSpan={2} className="border border-black p-0.5 text-center">एकूण</th>
              <th colSpan={2} className="border border-black p-0.5 text-center">उन्हाळी पिके</th>
              <th colSpan={2} className="border border-black p-0.5 text-center">एकूण मागणी</th>
              <th colSpan={2} className="border border-black p-0.5 text-center">संस्था</th>
              <th colSpan={2} className="border border-black p-0.5 text-center">शाखा निरीक्षक</th>
            </tr>
            <tr className="bg-slate-100 border-b border-black">
              <th className="border border-black p-0.5 text-center">आराजी</th>
              <th className="border border-black p-0.5 text-center">नगदी</th>
              <th className="border border-black p-0.5 text-center">आराजी</th>
              <th className="border border-black p-0.5 text-center">नगदी</th>
              <th className="border border-black p-0.5 text-center">आराजी</th>
              <th className="border border-black p-0.5 text-center">नगदी</th>
              <th className="border border-black p-0.5 text-center">आराजी</th>
              <th className="border border-black p-0.5 text-center">नगदी</th>
              <th className="border border-black p-0.5 text-center">आराजी</th>
              <th className="border border-black p-0.5 text-center">नगदी</th>
              <th className="border border-black p-0.5 text-center">आराजी</th>
              <th className="border border-black p-0.5 text-center">नगदी</th>
              <th className="border border-black p-0.5 text-center">आराजी</th>
              <th className="border border-black p-0.5 text-center">नगदी</th>
            </tr>
          </thead>
          <tbody>
            {sortedNclRecords.map((r, idx) => {
              const m = members.find(mem => mem.id === r.memberId);
              const paddyTotalAcres = r.wetPaddyAcres + r.dryPaddyAcres;
              const paddyTotalCash = paddyTotalAcres * ratePerAcre;
              const totalDemandAcres = paddyTotalAcres + r.summerCropAcres;
              const totalDemandCash = totalDemandAcres * ratePerAcre;

              return (
                <tr key={r.id} className="border-b border-black text-center font-mono">
                  <td className="border border-black p-1">{idx + 1}</td>
                  <td className="border border-black p-1 text-left font-sans font-bold">{m?.name || 'N/A'}</td>
                  <td className="border border-black p-1">{m?.memberNo || 'N/A'}</td>
                  <td className="border border-black p-1 text-right">₹{formatInr(m?.shareBalance || 0)}</td>
                  <td className="border border-black p-1 font-sans">{m?.village || 'N/A'}</td>
                  <td className="border border-black p-1 font-sans">{r.revenueCircle}</td>
                  <td className="border border-black p-1 font-bold">{r.landArea.toFixed(2)}</td>
                  <td className="border border-black p-1">{r.wetPaddyAcres > 0 ? r.wetPaddyAcres.toFixed(2) : '-'}</td>
                  <td className="border border-black p-1 text-right">{r.wetPaddyAcres > 0 ? formatInr(r.wetPaddyAcres * ratePerAcre) : '-'}</td>
                  <td className="border border-black p-1">{r.dryPaddyAcres > 0 ? r.dryPaddyAcres.toFixed(2) : '-'}</td>
                  <td className="border border-black p-1 text-right">{r.dryPaddyAcres > 0 ? formatInr(r.dryPaddyAcres * ratePerAcre) : '-'}</td>
                  <td className="border border-black p-1 font-bold">{paddyTotalAcres > 0 ? paddyTotalAcres.toFixed(2) : '-'}</td>
                  <td className="border border-black p-1 text-right font-bold">{paddyTotalCash > 0 ? formatInr(paddyTotalCash) : '-'}</td>
                  <td className="border border-black p-1">{r.summerCropAcres > 0 ? r.summerCropAcres.toFixed(2) : '-'}</td>
                  <td className="border border-black p-1 text-right">{r.summerCropAcres > 0 ? formatInr(r.summerCropAcres * ratePerAcre) : '-'}</td>
                  <td className="border border-black p-1 font-bold">{totalDemandAcres.toFixed(2)}</td>
                  <td className="border border-black p-1 text-right font-bold">{formatInr(totalDemandCash)}</td>
                  <td className="border border-black p-1 font-bold">{totalDemandAcres.toFixed(2)}</td>
                  <td className="border border-black p-1 text-right font-bold">{formatInr(totalDemandCash)}</td>
                  <td className="border border-black p-1 font-bold">{totalDemandAcres.toFixed(2)}</td>
                  <td className="border border-black p-1 text-right font-bold">{formatInr(totalDemandCash)}</td>
                </tr>
              );
            })}

            {/* Grand Total Row */}
            {sortedNclRecords.length > 0 && (
              <tr className="bg-slate-100 font-bold border-t border-black text-center font-mono">
                <td colSpan={3} className="border border-black p-1 font-sans">एकूण</td>
                <td className="border border-black p-1 text-right">
                  ₹{formatInr(sortedNclRecords.reduce((sum, r) => sum + (members.find(mem => mem.id === r.memberId)?.shareBalance || 0), 0))}
                </td>
                <td colSpan={2} className="border border-black p-1"></td>
                <td className="border border-black p-1">
                  {sortedNclRecords.reduce((sum, r) => sum + r.landArea, 0).toFixed(2)}
                </td>
                <td className="border border-black p-1">
                  {sortedNclRecords.reduce((sum, r) => sum + r.wetPaddyAcres, 0).toFixed(2)}
                </td>
                <td className="border border-black p-1 text-right">
                  {formatInr(sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres * ratePerAcre), 0))}
                </td>
                <td className="border border-black p-1">
                  {sortedNclRecords.reduce((sum, r) => sum + r.dryPaddyAcres, 0).toFixed(2)}
                </td>
                <td className="border border-black p-1 text-right">
                  {formatInr(sortedNclRecords.reduce((sum, r) => sum + (r.dryPaddyAcres * ratePerAcre), 0))}
                </td>
                <td className="border border-black p-1">
                  {sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres + r.dryPaddyAcres), 0).toFixed(2)}
                </td>
                <td className="border border-black p-1 text-right">
                  {formatInr(sortedNclRecords.reduce((sum, r) => sum + ((r.wetPaddyAcres + r.dryPaddyAcres) * ratePerAcre), 0))}
                </td>
                <td className="border border-black p-1">
                  {sortedNclRecords.reduce((sum, r) => sum + r.summerCropAcres, 0).toFixed(2)}
                </td>
                <td className="border border-black p-1 text-right">
                  {formatInr(sortedNclRecords.reduce((sum, r) => sum + (r.summerCropAcres * ratePerAcre), 0))}
                </td>
                <td className="border border-black p-1">
                  {sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres), 0).toFixed(2)}
                </td>
                <td className="border border-black p-1 text-right">
                  {formatInr(sortedNclRecords.reduce((sum, r) => sum + ((r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres) * ratePerAcre), 0))}
                </td>
                <td className="border border-black p-1">
                  {sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres), 0).toFixed(2)}
                </td>
                <td className="border border-black p-1 text-right">
                  {formatInr(sortedNclRecords.reduce((sum, r) => sum + ((r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres) * ratePerAcre), 0))}
                </td>
                <td className="border border-black p-1">
                  {sortedNclRecords.reduce((sum, r) => sum + (r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres), 0).toFixed(2)}
                </td>
                <td className="border border-black p-1 text-right">
                  {formatInr(sortedNclRecords.reduce((sum, r) => sum + ((r.wetPaddyAcres + r.dryPaddyAcres + r.summerCropAcres) * ratePerAcre), 0))}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
