
import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { format } from 'date-fns';
import { Receipt, Plus, PieChart as PieIcon, Trash2, X, TrendingDown, Eye, AlertCircle, Sparkles, CheckCircle, Users, Calendar, CreditCard, FileText, Download, Share2, Printer, Settings2, FileSpreadsheet, Edit, CheckSquare, Square, Save } from 'lucide-react';
import { TransactionType, StaffSalary, StaffMemberProfile, SalaryStatementSettings } from '../types';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import {
    SalaryStatementFormat,
    SalaryNumeralStyle,
    SalaryPeriodScope,
    SALARY_DESIGNATION_PRESETS,
    DEFAULT_SALARY_STATEMENT_SETTINGS,
    toMarathiDigits,
    normalizeSalaryDigits,
    formatSalaryTextByNumeralStyle,
    formatSalaryAmount,
    formatSalaryMonthLabel,
    formatAccountNumberForDisplay,
    cleanDesignationLabel,
    getDesignationSortRank,
    compareSalariesByDesignation,
    computeSalaryStatementTotals,
    buildSalaryStatementPeriodText,
    doesSalaryMatchYearFilter,
    buildAvailableYearFilterOptions,
    exportSalaryStatementExcel,
    buildDraftSalaryFromProfile
} from '../utils/salaryStatementUtils';

const SALARY_UI_FONT = "'Nirmala UI', 'Segoe UI', Roboto, 'Noto Sans Devanagari', Arial, sans-serif";

const EXPENSE_CATEGORIES = [
    'Office Expenses (कार्यालयीन खर्च)',
    'Salary (पगार)',
    'Tea/Refreshment (चहा-पाणी)',
    'Stationery (स्टेशनरी)',
    'Travel (प्रवास खर्च)',
    'Maintenance (देखभाल)',
    'Electricity (वीज बिल)',
    'Audit Fees (ऑडिट फी)',
    'Other (इतर)'
];

const COLORS = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#a855f7'];

const Expenses = () => {
    const {
        transactions,
        addTransaction,
        deleteTransaction,
        societyBanks,
        staffSalaries,
        addStaffSalary,
        updateStaffSalary,
        deleteStaffSalary,
        settings,
        updateSettings
    } = useApp();
    const { showConfirm, showToast } = useDialog();

    // Tab State
    const [activeTab, setActiveTab] = useState<'expenses' | 'salary'>('expenses');

    // Expense Modal State
    const [showExpenseModal, setShowExpenseModal] = useState(false);
    const [viewReceipt, setViewReceipt] = useState<string | null>(null);
    const [filterMonth, setFilterMonth] = useState(format(new Date(), 'yyyy-MM'));
    const [monthlyBudget, setMonthlyBudget] = useState<number>(20000);
    const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
    const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
    const [amount, setAmount] = useState<number>(0);
    const [details, setDetails] = useState('');
    const [bankId, setBankId] = useState<string>('Cash');
    const [receiptBase64, setReceiptBase64] = useState<string>('');

    // Salary Settings & Profiles from AppSettings
    const staffProfiles = useMemo<StaffMemberProfile[]>(
        () => settings.staffProfiles || [],
        [settings.staffProfiles]
    );
    const salaryStatementSettings = useMemo<Required<SalaryStatementSettings>>(
        () => ({
            societyTitle: settings.salarySettings?.societyTitle || DEFAULT_SALARY_STATEMENT_SETTINGS.societyTitle,
            bankBranch: settings.salarySettings?.bankBranch || DEFAULT_SALARY_STATEMENT_SETTINGS.bankBranch,
            defaultChequeNo: settings.salarySettings?.defaultChequeNo || '',
            pfAccountNo: settings.salarySettings?.pfAccountNo ?? DEFAULT_SALARY_STATEMENT_SETTINGS.pfAccountNo,
            defaultNumeralStyle: settings.salarySettings?.defaultNumeralStyle || DEFAULT_SALARY_STATEMENT_SETTINGS.defaultNumeralStyle
        }),
        [settings.salarySettings]
    );

    // Salary Statement Controls
    const [statementFormat, setStatementFormat] = useState<SalaryStatementFormat>('regular');
    const [numeralStyle, setNumeralStyle] = useState<SalaryNumeralStyle>(
        settings.salarySettings?.defaultNumeralStyle || 'mr'
    );
    const [periodScope, setPeriodScope] = useState<SalaryPeriodScope>('single_month');
    const [showStatementHeaderConfig, setShowStatementHeaderConfig] = useState(false);
    const [statementChequeOverride, setStatementChequeOverride] = useState(
        settings.salarySettings?.defaultChequeNo || ''
    );
    const [isExportingSalaryExcel, setIsExportingSalaryExcel] = useState(false);

    // Salary Modal State
    const [showSalaryModal, setShowSalaryModal] = useState(false);
    const [editingSalary, setEditingSalary] = useState<StaffSalary | null>(null);
    const [saveToStaffMaster, setSaveToStaffMaster] = useState(true);
    const [salaryForm, setSalaryForm] = useState({
        employeeName: '',
        designation: SALARY_DESIGNATION_PRESETS[0],
        employeeType: 'Permanent' as 'Permanent' | 'Daily Wage' | 'Contract',
        month: format(new Date(), 'yyyy-MM'),
        presentDays: 0,
        dailyRate: 0,
        baseGrossSalary: 0,
        baseDays: 0,
        grossSalary: 0,
        deductions: 0,
        accountNumber: '',
        chequeNo: '',
        bankBranch: DEFAULT_SALARY_STATEMENT_SETTINGS.bankBranch,
        paymentDate: format(new Date(), 'yyyy-MM-dd'),
        paymentStatus: 'Paid' as 'Paid' | 'Pending' | 'Partial',
        paymentMode: 'Bank Transfer' as 'Cash' | 'Bank Transfer' | 'Cheque',
        remarks: ''
    });

    // Staff Master Modal State
    const [showStaffMasterModal, setShowStaffMasterModal] = useState(false);
    const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
    const [profileForm, setProfileForm] = useState({
        employeeName: '',
        designation: SALARY_DESIGNATION_PRESETS[0],
        employeeType: 'Permanent' as 'Permanent' | 'Daily Wage' | 'Contract',
        defaultGrossSalary: 0,
        defaultDeductions: 0,
        dailyRate: 0,
        accountNumber: '',
        isActive: true
    });

    // Batch Monthly Generation Modal State
    const [showBatchMonthModal, setShowBatchMonthModal] = useState(false);
    const [batchTargetMonth, setBatchTargetMonth] = useState(format(new Date(), 'yyyy-MM'));
    const [saveBatchRatesToMaster, setSaveBatchRatesToMaster] = useState(true);
    const [batchRows, setBatchRows] = useState<
        Array<{
            profileId: string;
            selected: boolean;
            employeeName: string;
            designation: string;
            employeeType: 'Permanent' | 'Daily Wage' | 'Contract';
            presentDays: number;
            dailyRate: number;
            baseGrossSalary: number;
            baseDays: number;
            grossSalary: number;
            deductions: number;
            accountNumber: string;
            paymentStatus: 'Paid' | 'Pending' | 'Partial';
        }>
    >([]);

    // Salary Filters
    const [salaryFilterMonth, setSalaryFilterMonth] = useState(format(new Date(), 'yyyy-MM'));
    const [salaryFilterYear, setSalaryFilterYear] = useState<string>(() => String(new Date().getFullYear()));
    const [salaryFilterStatus, setSalaryFilterStatus] = useState<'All' | 'Paid' | 'Pending' | 'Partial'>('All');
    const [salaryFilterEmployee, setSalaryFilterEmployee] = useState<string>('All');
    const [salaryFilterType, setSalaryFilterType] = useState<'All' | 'Permanent' | 'Daily Wage' | 'Contract'>('All');

    // Filter expenses
    const expenses = useMemo(() => {
        return transactions.filter(t =>
            t.type === TransactionType.DEBIT &&
            (t.accountType === 'Expense' || (t.accountType === 'BankTransfer' && t.details.includes("Expense"))) &&
            t.date.startsWith(filterMonth)
        ).sort((a, b) => b.timestamp - a.timestamp);
    }, [transactions, filterMonth]);

    const totalExpense = useMemo(() => expenses.reduce((sum, t) => sum + t.amount, 0), [expenses]);
    const budgetProgress = Math.min(100, (totalExpense / monthlyBudget) * 100);

    const chartData = useMemo(() => {
        const grouped: Record<string, number> = {};
        expenses.forEach(t => {
            const cat = t.expenseCategory || 'Other';
            const shortCat = cat.split('(')[0].trim();
            grouped[shortCat] = (grouped[shortCat] || 0) + t.amount;
        });
        return Object.entries(grouped).map(([name, value]) => ({ name, value }));
    }, [expenses]);

    const availableSalaryYears = useMemo(
        () => buildAvailableYearFilterOptions(staffSalaries, numeralStyle),
        [staffSalaries, numeralStyle]
    );

    // Filter salaries (supports Single Month, Yearly/FY, or All Months unified view)
    const filteredSalaries = useMemo(() => {
        const list = staffSalaries.filter(s => {
            const matchesMonth =
                periodScope === 'all_months'
                    ? true
                    : periodScope === 'yearly'
                    ? doesSalaryMatchYearFilter(s.month, salaryFilterYear)
                    : s.month === salaryFilterMonth;
            const matchesStatus = salaryFilterStatus === 'All' || s.paymentStatus === salaryFilterStatus;
            const matchesEmployee =
                salaryFilterEmployee === 'All' || s.employeeName.trim() === salaryFilterEmployee;
            const matchesType = salaryFilterType === 'All' || s.employeeType === salaryFilterType;
            return matchesMonth && matchesStatus && matchesEmployee && matchesType;
        });

        if (salaryFilterEmployee === 'All') {
            return [...list].sort((a, b) =>
                compareSalariesByDesignation(a, b, periodScope === 'all_months' ? 'desc' : 'asc')
            );
        }
        return [...list].sort((a, b) => a.month.localeCompare(b.month) || a.timestamp - b.timestamp);
    }, [
        staffSalaries,
        periodScope,
        salaryFilterMonth,
        salaryFilterYear,
        salaryFilterStatus,
        salaryFilterEmployee,
        salaryFilterType
    ]);

    // Merge Staff Master + historical StaffSalary names for dropdowns & quick-pick
    const knownEmployeesForQuickPick = useMemo(() => {
        const map = new Map<string, StaffMemberProfile>();
        staffProfiles.forEach(p => {
            map.set(p.employeeName.trim().toLowerCase(), p);
        });
        staffSalaries.forEach(s => {
            const key = s.employeeName.trim().toLowerCase();
            if (key && !map.has(key)) {
                map.set(key, {
                    id: `hist_${s.id}`,
                    employeeName: s.employeeName.trim(),
                    designation: cleanDesignationLabel(s.designation),
                    employeeType: s.employeeType,
                    defaultGrossSalary: s.grossSalary,
                    defaultDeductions: s.deductions,
                    dailyRate: s.dailyRate,
                    accountNumber: s.accountNumber || '',
                    isActive: true
                });
            }
        });
        return Array.from(map.values()).sort(
            (a, b) =>
                getDesignationSortRank(a.designation) - getDesignationSortRank(b.designation) ||
                a.employeeName.localeCompare(b.employeeName, ['mr', 'en'])
        );
    }, [staffProfiles, staffSalaries]);

    // Derive Employee filter options strictly from actual StaffSalary records in hierarchy order
    const uniqueSalaryEmployees = useMemo(() => {
        const infoMap = new Map<string, { count: number; designation: string }>();
        staffSalaries.forEach(s => {
            const cleanName = s.employeeName.trim();
            if (!cleanName) return;
            const prev = infoMap.get(cleanName);
            infoMap.set(cleanName, {
                count: (prev?.count || 0) + 1,
                designation: s.designation || prev?.designation || ''
            });
        });
        return Array.from(infoMap.entries())
            .map(([name, info]) => ({ name, count: info.count, designation: info.designation }))
            .sort(
                (a, b) =>
                    getDesignationSortRank(a.designation) - getDesignationSortRank(b.designation) ||
                    a.name.localeCompare(b.name, ['mr', 'en'])
            );
    }, [staffSalaries]);

    const salaryStats = useMemo(() => {
        const totals = computeSalaryStatementTotals(filteredSalaries);
        const paidCount = filteredSalaries.filter(s => s.paymentStatus === 'Paid').length;
        const pendingAmount = filteredSalaries
            .filter(s => s.paymentStatus === 'Pending')
            .reduce((sum, s) => sum + s.netPayable, 0);
        return {
            totalSalary: totals.totalNetPayable,
            totalGross: totals.totalGross,
            totalDeductions: totals.totalDeductions,
            totalPresentDays: totals.totalPresentDays,
            paidCount,
            pendingAmount,
            totalCount: filteredSalaries.length
        };
    }, [filteredSalaries]);

    const updateSalaryHeaderSetting = (patch: Partial<SalaryStatementSettings>) => {
        const next: SalaryStatementSettings = {
            ...salaryStatementSettings,
            ...patch
        };
        if (patch.defaultNumeralStyle) {
            setNumeralStyle(patch.defaultNumeralStyle);
        }
        if (patch.defaultChequeNo !== undefined) {
            setStatementChequeOverride(patch.defaultChequeNo);
        }
        updateSettings({ salarySettings: next });
    };

    const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => setReceiptBase64(reader.result as string);
            reader.readAsDataURL(file);
        }
    };

    const handleExpenseSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const transaction: any = {
            id: Date.now().toString(),
            date,
            type: TransactionType.DEBIT,
            accountType: bankId === 'Cash' ? 'Expense' : 'BankTransfer',
            bankId: bankId === 'Cash' ? undefined : bankId,
            amount,
            details: `${details}${bankId !== 'Cash' ? ' (Paid via Bank)' : ''}`,
            expenseCategory: category,
            memberId: null,
            timestamp: Date.now(),
            receiptUrl: receiptBase64
        };
        addTransaction(transaction);
        setShowExpenseModal(false);
        setAmount(0);
        setDetails('');
        setReceiptBase64('');
        setBankId('Cash');
    };

    const upsertStaffMasterProfile = (profile: StaffMemberProfile) => {
        const existingIdx = staffProfiles.findIndex(
            p =>
                p.id === profile.id ||
                p.employeeName.trim().toLowerCase() === profile.employeeName.trim().toLowerCase()
        );
        const nextProfiles =
            existingIdx >= 0
                ? staffProfiles.map((p, idx) => (idx === existingIdx ? { ...profile, id: p.id } : p))
                : [...staffProfiles, profile];
        updateSettings({ staffProfiles: nextProfiles });
    };

    const handleSalarySubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const netPayable = Math.max(0, salaryForm.grossSalary - salaryForm.deductions);

        const salary: StaffSalary = {
            id: editingSalary?.id || `sal_${Date.now()}`,
            employeeName: salaryForm.employeeName.trim(),
            designation: salaryForm.designation.trim() || 'कर्मचारी',
            employeeType: salaryForm.employeeType,
            month: salaryForm.month,
            ...(salaryForm.presentDays > 0 ? { presentDays: salaryForm.presentDays } : {}),
            ...(salaryForm.dailyRate > 0 ? { dailyRate: salaryForm.dailyRate } : {}),
            grossSalary: Number(salaryForm.grossSalary) || 0,
            deductions: Number(salaryForm.deductions) || 0,
            netPayable,
            accountNumber: normalizeSalaryDigits(salaryForm.accountNumber).trim(),
            ...(salaryForm.chequeNo.trim() ? { chequeNo: salaryForm.chequeNo.trim() } : {}),
            ...(salaryForm.bankBranch.trim() ? { bankBranch: salaryForm.bankBranch.trim() } : {}),
            paymentDate: salaryForm.paymentDate,
            paymentStatus: salaryForm.paymentStatus,
            paymentMode: salaryForm.paymentMode,
            remarks: salaryForm.remarks,
            timestamp: editingSalary?.timestamp || Date.now()
        };

        if (editingSalary) {
            updateStaffSalary(salary);
            showToast('पगार नोंद अपडेट केली!', 'success');
        } else {
            addStaffSalary(salary);
            showToast('नवीन पगार नोंद जतन झाली!', 'success');
        }

        if (saveToStaffMaster && salary.employeeName) {
            upsertStaffMasterProfile({
                id: `stf_${Date.now()}`,
                employeeName: salary.employeeName,
                designation: salary.designation,
                employeeType: salary.employeeType,
                defaultGrossSalary: salary.grossSalary,
                defaultDeductions: salary.deductions,
                ...(salaryForm.dailyRate > 0 ? { dailyRate: salaryForm.dailyRate } : {}),
                accountNumber: salary.accountNumber,
                isActive: true
            });
        }

        setShowSalaryModal(false);
        setEditingSalary(null);
        resetSalaryForm();
    };

    const resetSalaryForm = () => {
        setSalaryForm({
            employeeName: '',
            designation: SALARY_DESIGNATION_PRESETS[0],
            employeeType: 'Permanent',
            month: salaryFilterMonth || format(new Date(), 'yyyy-MM'),
            presentDays: 0,
            dailyRate: 0,
            baseGrossSalary: 0,
            baseDays: 0,
            grossSalary: 0,
            deductions: 0,
            accountNumber: '',
            chequeNo: statementChequeOverride || '',
            bankBranch: salaryStatementSettings.bankBranch,
            paymentDate: format(new Date(), 'yyyy-MM-dd'),
            paymentStatus: 'Paid',
            paymentMode: 'Bank Transfer',
            remarks: ''
        });
        setSaveToStaffMaster(true);
    };

    const handleEditSalary = (salary: StaffSalary) => {
        setEditingSalary(salary);
        setSalaryForm({
            employeeName: salary.employeeName,
            designation: cleanDesignationLabel(salary.designation),
            employeeType: salary.employeeType,
            month: salary.month,
            presentDays: salary.presentDays || 0,
            dailyRate: salary.dailyRate || 0,
            baseGrossSalary: salary.grossSalary,
            baseDays: salary.presentDays || 0,
            grossSalary: salary.grossSalary,
            deductions: salary.deductions,
            accountNumber: salary.accountNumber || '',
            chequeNo: salary.chequeNo || '',
            bankBranch: salary.bankBranch || salaryStatementSettings.bankBranch,
            paymentDate: salary.paymentDate,
            paymentStatus: salary.paymentStatus,
            paymentMode: salary.paymentMode || 'Bank Transfer',
            remarks: salary.remarks || ''
        });
        setSaveToStaffMaster(false);
        setShowSalaryModal(true);
    };

    const handleDeleteSalary = async (id: string) => {
        const confirmed = await showConfirm({
            title: 'Delete Salary Record',
            titleMr: 'पगार नोंद काढून टाकायची का?',
            message: 'This salary entry will be permanently deleted.',
            messageMr: 'ही पगार नोंद कायमची काढून टाकली जाईल.',
            icon: '🗑️',
            confirmText: 'Delete',
            confirmTextMr: 'होय, काढा',
            cancelText: 'Cancel',
            cancelTextMr: 'रद्द करा',
            confirmColor: 'red',
            requirePin: settings.securityPin || '1234',
            pinLabelMr: 'पगार नोंद काढण्यासाठी Security PIN टाका'
        });
        if (confirmed) {
            deleteStaffSalary(id);
            showToast('पगार नोंद काढून टाकली.', 'info');
        }
    };

    const handleExportSalaryExcelOfficial = async () => {
        if (filteredSalaries.length === 0) {
            showToast('डाउनलोड करण्यासाठी किमान एक पगार नोंद आवश्यक आहे.', 'warning');
            return;
        }
        setIsExportingSalaryExcel(true);
        try {
            const filename = await exportSalaryStatementExcel({
                records: filteredSalaries,
                statementFormat,
                numeralStyle,
                periodScope,
                filterMonth: salaryFilterMonth,
                filterYear: salaryFilterYear,
                employeeFilter: salaryFilterEmployee,
                statementSettings: salaryStatementSettings,
                chequeNoOverride: statementChequeOverride
            });
            showToast(`अधिकृत Excel तयार झाले: ${filename}`, 'success', 'Excel डाउनलोड');
        } catch (err) {
            console.error('Salary Excel export error:', err);
            showToast('Excel तयार करताना अडचण आली.', 'error');
        } finally {
            setIsExportingSalaryExcel(false);
        }
    };

    const handleOpenBatchGenerateModal = () => {
        if (staffProfiles.length === 0 && knownEmployeesForQuickPick.length === 0) {
            showToast('आधी कर्मचारी मास्टरमध्ये किमान एक कर्मचारी जोडा.', 'warning');
            setShowStaffMasterModal(true);
            return;
        }
        const targetMonth = salaryFilterMonth || format(new Date(), 'yyyy-MM');
        setBatchTargetMonth(targetMonth);
        const existingInMonth = new Set(
            staffSalaries
                .filter(s => s.month === targetMonth)
                .map(s => s.employeeName.trim().toLowerCase())
        );
        const sourceList = staffProfiles.filter(p => p.isActive !== false);
        const listToUse = [...(sourceList.length > 0 ? sourceList : knownEmployeesForQuickPick)].sort(
            (a, b) =>
                getDesignationSortRank(a.designation) - getDesignationSortRank(b.designation) ||
                a.employeeName.localeCompare(b.employeeName, ['mr', 'en'])
        );

        setBatchRows(
            listToUse.map(p => {
                const draft = buildDraftSalaryFromProfile(p, targetMonth, salaryStatementSettings);
                const initDays = draft.presentDays || 0;
                return {
                    profileId: p.id,
                    selected: !existingInMonth.has(p.employeeName.trim().toLowerCase()),
                    employeeName: p.employeeName,
                    designation: cleanDesignationLabel(p.designation),
                    employeeType: p.employeeType,
                    presentDays: initDays,
                    dailyRate: draft.dailyRate || 0,
                    baseGrossSalary: draft.grossSalary,
                    baseDays: initDays,
                    grossSalary: draft.grossSalary,
                    deductions: draft.deductions,
                    accountNumber: draft.accountNumber,
                    paymentStatus: 'Paid'
                };
            })
        );
        setShowBatchMonthModal(true);
    };

    const getDaysInMonthCount = (monthStr: string) => {
        const parts = (monthStr || '').split('-');
        const y = Number(parts[0]);
        const m = Number(parts[1]);
        if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
            return new Date(y, m, 0).getDate();
        }
        return 30;
    };

    const computeAdjustedGrossFromDays = (
        days: number,
        dailyRate: number,
        baseGrossSalary: number,
        baseDays: number,
        monthStr: string
    ) => {
        if (days <= 0) {
            return dailyRate > 0 ? 0 : baseGrossSalary;
        }
        if (dailyRate > 0) {
            return Math.round(days * dailyRate);
        }
        if (baseGrossSalary > 0) {
            const divisor = baseDays > 0 ? baseDays : getDaysInMonthCount(monthStr);
            return Math.round((baseGrossSalary / divisor) * days);
        }
        return baseGrossSalary;
    };

    const handleSaveBatchMonthSalaries = () => {
        const picked = batchRows.filter(r => r.selected);
        if (picked.length === 0) {
            showToast('कृपया किमान एक कर्मचारी निवडा.', 'warning');
            return;
        }
        const baseTs = Date.now();
        picked.forEach((row, idx) => {
            const gross = Number(row.grossSalary) || 0;
            const ded = Number(row.deductions) || 0;
            const record: StaffSalary = {
                id: `sal_${baseTs}_${idx}`,
                employeeName: row.employeeName.trim(),
                designation: row.designation.trim(),
                employeeType: row.employeeType,
                month: batchTargetMonth,
                ...(row.presentDays > 0 ? { presentDays: row.presentDays } : {}),
                ...(row.dailyRate > 0 ? { dailyRate: row.dailyRate } : {}),
                grossSalary: gross,
                deductions: ded,
                netPayable: Math.max(0, gross - ded),
                accountNumber: normalizeSalaryDigits(row.accountNumber).trim(),
                ...(statementChequeOverride.trim() ? { chequeNo: statementChequeOverride.trim() } : {}),
                bankBranch: salaryStatementSettings.bankBranch,
                paymentDate: `${batchTargetMonth}-01`,
                paymentStatus: row.paymentStatus,
                paymentMode: 'Bank Transfer',
                remarks: '',
                timestamp: baseTs + idx
            };
            addStaffSalary(record);
        });

        if (saveBatchRatesToMaster && staffProfiles.length > 0) {
            const pickedMap = new Map<string, (typeof batchRows)[number]>(
                picked.map(r => [r.employeeName.trim().toLowerCase(), r])
            );
            const nextProfiles = staffProfiles.map(p => {
                const match = pickedMap.get(p.employeeName.trim().toLowerCase());
                if (!match) return p;
                return {
                    ...p,
                    defaultGrossSalary: Number(match.grossSalary) || p.defaultGrossSalary,
                    defaultDeductions: Number(match.deductions) || 0,
                    ...(match.dailyRate > 0 ? { dailyRate: match.dailyRate } : {})
                };
            });
            updateSettings({ staffProfiles: nextProfiles });
        }

        setSalaryFilterMonth(batchTargetMonth);
        setPeriodScope('single_month');
        setShowBatchMonthModal(false);
        showToast(`${picked.length} कर्मचाऱ्यांचे पगार पत्रक जतन केले!`, 'success', 'महिना पत्रक तयार');
    };

    const handleImportProfilesFromHistory = () => {
        const map = new Map<string, StaffMemberProfile>();
        staffProfiles.forEach(p => map.set(p.employeeName.trim().toLowerCase(), p));
        let added = 0;
        [...staffSalaries]
            .sort((a, b) => a.timestamp - b.timestamp)
            .forEach(s => {
                const key = s.employeeName.trim().toLowerCase();
                if (!key || map.has(key)) return;
                added++;
                map.set(key, {
                    id: `stf_${Date.now()}_${added}`,
                    employeeName: s.employeeName.trim(),
                    designation: cleanDesignationLabel(s.designation),
                    employeeType: s.employeeType,
                    defaultGrossSalary: s.grossSalary,
                    defaultDeductions: s.deductions,
                    ...(s.dailyRate ? { dailyRate: s.dailyRate } : {}),
                    accountNumber: normalizeSalaryDigits(s.accountNumber || '').trim(),
                    isActive: true
                });
            });
        if (added === 0) {
            showToast('सर्व विद्यमान कर्मचारी आधीच मास्टर यादीत आहेत.', 'info');
            return;
        }
        updateSettings({ staffProfiles: Array.from(map.values()) });
        showToast(`${added} कर्मचारी मास्टर यादीत आयात केले!`, 'success');
    };

    const handleShareSalary = async () => {
        const periodTitle = buildSalaryStatementPeriodText(
            periodScope,
            salaryFilterMonth,
            salaryFilterEmployee,
            numeralStyle,
            salaryFilterYear
        );

        let text = `📊 *${salaryStatementSettings.societyTitle}*\n`;
        text += `🏦 *बँक शाखा:* ${salaryStatementSettings.bankBranch} | 📅 *${periodTitle}*\n`;
        if (statementChequeOverride.trim()) text += `🧾 *चेक क्र.:* ${statementChequeOverride.trim()}\n`;
        text += `\nएकूण पगार: ₹${formatSalaryAmount(salaryStats.totalGross, numeralStyle)}`;
        if (statementFormat === 'regular') {
            text += ` | कपात (PF): ₹${formatSalaryAmount(salaryStats.totalDeductions, numeralStyle)}`;
        }
        text += `\nनिव्वळ देय: ₹${formatSalaryAmount(salaryStats.totalSalary, numeralStyle)} (${salaryStats.totalCount} नोंदी)\n\n`;

        filteredSalaries.forEach((s, i) => {
            const serial = numeralStyle === 'mr' ? toMarathiDigits(i + 1) : String(i + 1);
            text += `${serial}. *${s.employeeName}* (${cleanDesignationLabel(s.designation)})\n`;
            text += `   निव्वळ देय: ₹${formatSalaryAmount(s.netPayable, numeralStyle)} | खाते: ${formatAccountNumberForDisplay(s.accountNumber, numeralStyle)}\n`;
        });

        try {
            const shareUrl = 'https://society-ilada1425.vercel.app' + window.location.hash;
            if (Capacitor.isNativePlatform()) {
                await Share.share({
                    title: `Salary Statement - ${periodTitle}`,
                    text,
                    url: shareUrl,
                    dialogTitle: 'Share Salary Statement'
                });
            } else if (navigator.share) {
                await navigator.share({
                    title: `Salary Statement - ${periodTitle}`,
                    text,
                    url: shareUrl
                });
            } else {
                await navigator.clipboard?.writeText(text);
                showToast('स्टेटमेंट माहिती क्लिपबोर्डवर कॉपी केली!', 'info');
            }
        } catch (error) {
            console.log('Error sharing:', error);
        }
    };

    const statementPeriodText = useMemo(
        () =>
            buildSalaryStatementPeriodText(
                periodScope,
                salaryFilterMonth,
                salaryFilterEmployee,
                numeralStyle,
                salaryFilterYear
            ),
        [periodScope, salaryFilterMonth, salaryFilterYear, salaryFilterEmployee, numeralStyle]
    );

    const activeStatementTitle = useMemo(() => {
        const raw = salaryStatementSettings.societyTitle.trim();
        return raw.startsWith('संस्थेचे नाव')
            ? formatSalaryTextByNumeralStyle(raw, numeralStyle)
            : `संस्थेचे नाव :- ${formatSalaryTextByNumeralStyle(raw, numeralStyle)}`;
    }, [salaryStatementSettings.societyTitle, numeralStyle]);

    const handleResetProfileForm = () => {
        setEditingProfileId(null);
        setProfileForm({
            employeeName: '',
            designation: SALARY_DESIGNATION_PRESETS[0],
            employeeType: 'Permanent',
            defaultGrossSalary: 0,
            defaultDeductions: 0,
            dailyRate: 0,
            accountNumber: '',
            isActive: true
        });
    };

    const handleSaveStaffProfile = (e: React.FormEvent) => {
        e.preventDefault();
        if (!profileForm.employeeName.trim()) {
            showToast('कृपया कर्मचाऱ्याचे नाव टाका.', 'warning');
            return;
        }
        const nextProfile: StaffMemberProfile = {
            id: editingProfileId || `stf_${Date.now()}`,
            employeeName: profileForm.employeeName.trim(),
            designation: profileForm.designation.trim() || 'कर्मचारी',
            employeeType: profileForm.employeeType,
            defaultGrossSalary: Number(profileForm.defaultGrossSalary) || 0,
            defaultDeductions: Number(profileForm.defaultDeductions) || 0,
            ...(Number(profileForm.dailyRate) > 0 ? { dailyRate: Number(profileForm.dailyRate) } : {}),
            accountNumber: normalizeSalaryDigits(profileForm.accountNumber).trim(),
            isActive: profileForm.isActive
        };
        if (editingProfileId) {
            updateSettings({
                staffProfiles: staffProfiles.map(p => (p.id === editingProfileId ? nextProfile : p))
            });
            showToast('कर्मचारी मास्टर अपडेट केला!', 'success');
        } else {
            upsertStaffMasterProfile(nextProfile);
            showToast('नवीन कर्मचारी मास्टरमध्ये जोडला!', 'success');
        }
        handleResetProfileForm();
    };

    const handleDeleteStaffProfile = (profileId: string) => {
        updateSettings({
            staffProfiles: staffProfiles.filter(p => p.id !== profileId)
        });
        if (editingProfileId === profileId) handleResetProfileForm();
        showToast('कर्मचारी मास्टरमधून काढला.', 'info');
    };

    return (
        <>
        <div className={activeTab === 'salary' ? 'p-4 md:p-6 pb-24 max-w-6xl mx-auto print:hidden' : 'p-4 md:p-6 pb-24 max-w-6xl mx-auto'}>
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-3 gap-3">
                <div>
                    <h2 className="text-xl md:text-2xl font-black text-slate-800 dark:text-white flex items-center gap-2">
                        <Receipt className="text-red-600" /> Expense Manager
                    </h2>
                    <p className="text-xs text-slate-500 font-bold uppercase tracking-widest">खर्च व्यवस्थापन व कर्मचारी पगार पत्रक</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {activeTab === 'salary' && (
                        <>
                            <button
                                type="button"
                                onClick={() => setShowStaffMasterModal(true)}
                                className="bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition shadow font-bold text-xs active:scale-95"
                            >
                                <Users size={16} /> कर्मचारी मास्टर ({staffProfiles.length})
                            </button>
                            <button
                                type="button"
                                onClick={handleOpenBatchGenerateModal}
                                className="bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition shadow font-bold text-xs active:scale-95"
                            >
                                <Calendar size={16} /> महिना पत्रक भरा
                            </button>
                        </>
                    )}
                    <button
                        type="button"
                        onClick={() => {
                            if (activeTab === 'expenses') {
                                setShowExpenseModal(true);
                            } else {
                                setEditingSalary(null);
                                resetSalaryForm();
                                setShowSalaryModal(true);
                            }
                        }}
                        className="bg-red-600 text-white px-4 py-2.5 rounded-xl flex items-center gap-1.5 hover:bg-red-700 transition shadow-lg font-black text-xs sm:text-sm active:scale-95"
                    >
                        <Plus size={18} /> {activeTab === 'salary' ? 'पगार जोडा (ADD)' : 'ADD EXPENSE'}
                    </button>
                </div>
            </div>

            {/* Tab Navigation */}
            <div className="flex gap-2 mb-2 overflow-x-auto">
                <button
                    onClick={() => setActiveTab('expenses')}
                    className={`px-6 py-3 rounded-xl font-black text-sm transition-all whitespace-nowrap ${activeTab === 'expenses'
                        ? 'bg-red-600 text-white shadow-lg'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                >
                    खर्च (Expenses)
                </button>
                <button
                    onClick={() => setActiveTab('salary')}
                    className={`px-6 py-3 rounded-xl font-black text-sm transition-all whitespace-nowrap ${activeTab === 'salary'
                        ? 'bg-red-600 text-white shadow-lg'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                >
                    कर्मचारी पगार (Staff Salary)
                </button>
            </div>

            {/* Expenses Tab Content */}
            {activeTab === 'expenses' && (
                <>
                    {/* Budget Tracker & Summary */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
                        <div className="md:col-span-2 bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border dark:border-slate-700">
                            <div className="flex justify-between items-end mb-2">
                                <div>
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">Monthly Budget Status</span>
                                    <h4 className="text-lg font-black text-slate-800 dark:text-white">₹{totalExpense.toLocaleString()} / ₹{monthlyBudget.toLocaleString()}</h4>
                                </div>
                                <span className={`text-xs font-black ${budgetProgress > 90 ? 'text-red-600' : 'text-green-600'}`}>{budgetProgress.toFixed(0)}% Used</span>
                            </div>
                            <div className="w-full bg-slate-100 dark:bg-slate-900 h-3 rounded-full overflow-hidden border dark:border-slate-700">
                                <div
                                    className={`h-full transition-all duration-500 ${budgetProgress > 90 ? 'bg-red-500' : budgetProgress > 70 ? 'bg-amber-500' : 'bg-green-500'}`}
                                    style={{ width: `${budgetProgress}%` }}
                                />
                            </div>
                            {budgetProgress > 90 && (
                                <p className="text-[10px] text-red-500 mt-2 font-bold flex items-center gap-1"><AlertCircle size={12} /> Warning: Monthly budget almost exhausted!</p>
                            )}
                        </div>

                        <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-xl flex flex-col justify-center border-b-4 border-red-500">
                            <label className="text-[10px] font-black text-slate-500 uppercase">Total Spent this Month</label>
                            <div className="flex items-center justify-between">
                                <span className="text-2xl font-black text-red-400">₹{totalExpense.toLocaleString()}</span>
                                <div className="p-2 bg-red-900/30 rounded-lg text-red-400"><TrendingDown size={24} /></div>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                        {/* List Section */}
                        <div className="lg:col-span-2 space-y-4">
                            <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border dark:border-slate-700 overflow-hidden">
                                <div className="p-4 bg-slate-50 dark:bg-slate-900 border-b dark:border-slate-700 flex justify-between items-center">
                                    <h3 className="text-sm font-black uppercase text-slate-500">Recent Transactions</h3>
                                    <input type="month" value={filterMonth} onChange={e => setFilterMonth(e.target.value)} className="text-xs p-1.5 border rounded bg-white dark:bg-slate-800 dark:border-slate-600 font-bold" />
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-sm">
                                        <tbody className="divide-y dark:divide-slate-700">
                                            {expenses.length === 0 ? (
                                                <tr><td className="p-10 text-center text-slate-400 italic">No records for this month.</td></tr>
                                            ) : expenses.map(t => (
                                                <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors group">
                                                    <td className="p-4">
                                                        <div className="font-black text-slate-800 dark:text-white">{t.expenseCategory?.split('(')[0]}</div>
                                                        <div className="text-[10px] text-slate-500 font-bold">{format(new Date(t.date), 'dd MMM yyyy')} • {t.details}</div>
                                                    </td>
                                                    <td className="p-4 text-center">
                                                        {t.receiptUrl && (
                                                            <button onClick={() => setViewReceipt(t.receiptUrl!)} className="p-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg hover:scale-110 transition"><Eye size={16} /></button>
                                                        )}
                                                    </td>
                                                    <td className="p-4 text-right">
                                                        <div className="font-black text-red-600 dark:text-red-400 text-base">₹{t.amount.toLocaleString()}</div>
                                                        <div className="text-[9px] text-slate-400 uppercase font-black">{t.bankId ? 'Bank' : 'Cash'}</div>
                                                    </td>
                                                    <td className="p-4 text-right opacity-0 group-hover:opacity-100 transition-opacity">
                                                        <button onClick={async () => {
                                                            const confirmed = await showConfirm({
                                                                title: 'Delete Expense?',
                                                                titleMr: 'खर्च हटवायचा?',
                                                                message: 'This expense record will be permanently deleted.',
                                                                messageMr: 'हा खर्च रेकॉर्ड कायमचा हटवला जाईल.',
                                                                icon: '🗑️',
                                                                confirmText: 'Delete',
                                                                confirmTextMr: 'हटवा',
                                                                confirmColor: 'red'
                                                            });
                                                            if (confirmed) deleteTransaction(t.id);
                                                        }} className="text-slate-300 hover:text-red-500"><Trash2 size={16} /></button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>

                        {/* Analysis Section */}
                        <div className="space-y-4">
                            <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border dark:border-slate-700">
                                <h3 className="text-sm font-black uppercase text-slate-500 mb-2 flex items-center gap-2"><PieIcon size={16} /> Spending Split</h3>
                                <div className="h-64 w-full" style={{ minWidth: 0, minHeight: 256 }}>
                                    {chartData.length > 0 && (
                                        <ResponsiveContainer width="100%" height={256} minWidth={0} initialDimension={{ width: 320, height: 256 }}>
                                            <PieChart>
                                                <Pie data={chartData} cx="50%" cy="50%" innerRadius={45} outerRadius={65} paddingAngle={5} dataKey="value">
                                                    {chartData.map((entry, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                                                </Pie>
                                                <Tooltip contentStyle={{ borderRadius: '12px', fontWeight: 'bold' }} formatter={(val: any) => `₹${val}`} />
                                                <Legend iconType="circle" wrapperStyle={{ fontSize: '10px', fontWeight: 'bold' }} />
                                            </PieChart>
                                        </ResponsiveContainer>
                                    )}
                                </div>
                            </div>

                            <div className="bg-gradient-to-br from-indigo-600 to-purple-700 p-5 rounded-2xl shadow-xl text-white relative overflow-hidden">
                                <Sparkles className="absolute -right-2 -top-2 opacity-20" size={80} />
                                <h4 className="text-sm font-black uppercase tracking-widest mb-3 flex items-center gap-2"><Sparkles size={16} /> AI Insight</h4>
                                <p className="text-xs font-medium leading-relaxed opacity-90">
                                    या महिन्यात 'चहा-पाणी' खर्च मागील महिन्यापेक्षा १२% ने कमी झाला आहे. 'स्टेशनरी' खर्च सर्वात जास्त आहे, शक्य असल्यास ठोक खरेदीचा विचार करा.
                                </p>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* Staff Salary Tab Content */}
            {activeTab === 'salary' && (
                <div className="space-y-4" style={{ fontFamily: SALARY_UI_FONT }}>
                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border dark:border-slate-700">
                            <div className="flex items-center justify-between">
                                <div>
                                    <span className="text-[10px] font-black text-slate-400 uppercase">एकूण पगार (Gross)</span>
                                    <h4 className="text-xl font-black text-slate-800 dark:text-white">
                                        ₹{formatSalaryAmount(salaryStats.totalGross, numeralStyle)}
                                    </h4>
                                </div>
                                <div className="p-2.5 bg-slate-100 dark:bg-slate-700 rounded-xl text-slate-600 dark:text-slate-300 font-black text-lg">
                                    ₹
                                </div>
                            </div>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border dark:border-slate-700">
                            <div className="flex items-center justify-between">
                                <div>
                                    <span className="text-[10px] font-black text-slate-400 uppercase">भविष्य निधी / कपात</span>
                                    <h4 className="text-xl font-black text-amber-600 dark:text-amber-400">
                                        ₹{formatSalaryAmount(salaryStats.totalDeductions, numeralStyle)}
                                    </h4>
                                </div>
                                <div className="p-2.5 bg-amber-100 dark:bg-amber-900/30 rounded-xl text-amber-600 dark:text-amber-400">
                                    <CreditCard size={20} />
                                </div>
                            </div>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border dark:border-slate-700">
                            <div className="flex items-center justify-between">
                                <div>
                                    <span className="text-[10px] font-black text-slate-400 uppercase">निव्वळ देय पगार (Net)</span>
                                    <h4 className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                                        ₹{formatSalaryAmount(salaryStats.totalSalary, numeralStyle)}
                                    </h4>
                                </div>
                                <div className="p-2.5 bg-emerald-100 dark:bg-emerald-900/30 rounded-xl text-emerald-600 dark:text-emerald-400">
                                    <CheckCircle size={20} />
                                </div>
                            </div>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border dark:border-slate-700">
                            <div className="flex items-center justify-between">
                                <div>
                                    <span className="text-[10px] font-black text-slate-400 uppercase">नोंदी / Paid</span>
                                    <h4 className="text-xl font-black text-blue-600 dark:text-blue-400">
                                        {numeralStyle === 'mr'
                                            ? `${toMarathiDigits(salaryStats.paidCount)} / ${toMarathiDigits(salaryStats.totalCount)}`
                                            : `${salaryStats.paidCount} / ${salaryStats.totalCount}`}
                                    </h4>
                                    {salaryStats.pendingAmount > 0 && (
                                        <p className="text-[10px] font-bold text-orange-600 dark:text-orange-400">
                                            बाकी: ₹{formatSalaryAmount(salaryStats.pendingAmount, numeralStyle)}
                                        </p>
                                    )}
                                </div>
                                <div className="p-2.5 bg-blue-100 dark:bg-blue-900/30 rounded-xl text-blue-600 dark:text-blue-400">
                                    <Users size={20} />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Unified Filters & Official Statement Format Controls */}
                    <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border dark:border-slate-700 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            <div>
                                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                                    कालावधी (महिना / वर्ष / सर्व)
                                </label>
                                <div className="grid grid-cols-3 gap-1 mb-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setPeriodScope('single_month')}
                                        className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border transition ${
                                            periodScope === 'single_month'
                                                ? 'bg-indigo-600 text-white border-indigo-600'
                                                : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                        }`}
                                    >
                                        विशिष्ट महिना
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPeriodScope('yearly')}
                                        className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border transition ${
                                            periodScope === 'yearly'
                                                ? 'bg-indigo-600 text-white border-indigo-600'
                                                : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                        }`}
                                    >
                                        वर्ष निहाय
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPeriodScope('all_months')}
                                        className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border transition ${
                                            periodScope === 'all_months'
                                                ? 'bg-indigo-600 text-white border-indigo-600'
                                                : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                        }`}
                                    >
                                        सर्व महिने
                                    </button>
                                </div>
                                {periodScope === 'single_month' && (
                                    <input
                                        type="month"
                                        value={salaryFilterMonth}
                                        onChange={e => setSalaryFilterMonth(e.target.value)}
                                        className="w-full p-2 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                    />
                                )}
                                {periodScope === 'yearly' && (
                                    <select
                                        value={salaryFilterYear}
                                        onChange={e => setSalaryFilterYear(e.target.value)}
                                        className="w-full p-2 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                    >
                                        {availableSalaryYears.map(opt => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                                    कर्मचारी निवडा (Employee)
                                </label>
                                <select
                                    value={salaryFilterEmployee}
                                    onChange={e => setSalaryFilterEmployee(e.target.value)}
                                    className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                >
                                    <option value="All">
                                        सर्व कर्मचारी ({formatSalaryTextByNumeralStyle(uniqueSalaryEmployees.length, numeralStyle)})
                                    </option>
                                    {uniqueSalaryEmployees.map(emp => (
                                        <option key={emp.name} value={emp.name}>
                                            {emp.name} ({formatSalaryTextByNumeralStyle(emp.count, numeralStyle)} नोंदी)
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                                    कर्मचारी प्रकार (Type)
                                </label>
                                <select
                                    value={salaryFilterType}
                                    onChange={e => setSalaryFilterType(e.target.value as any)}
                                    className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                >
                                    <option value="All">सर्व प्रकार (All)</option>
                                    <option value="Permanent">कायमस्वरूपी (Permanent)</option>
                                    <option value="Daily Wage">रोजनदार (Daily Wage)</option>
                                    <option value="Contract">करारबद्ध (Contract)</option>
                                </select>
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">
                                    पेमेंट स्थिती (Status)
                                </label>
                                <select
                                    value={salaryFilterStatus}
                                    onChange={e => setSalaryFilterStatus(e.target.value as any)}
                                    className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                >
                                    <option value="All">सर्व (All)</option>
                                    <option value="Paid">Paid (दिलेले)</option>
                                    <option value="Pending">Pending (प्रलंबित)</option>
                                    <option value="Partial">Partial (अंशतः)</option>
                                </select>
                            </div>
                        </div>

                        {/* Statement Format + Numerals + Header Config Strip */}
                        <div className="pt-3 border-t dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] font-bold text-slate-500">पत्रक नमुना:</span>
                                <button
                                    type="button"
                                    onClick={() => setStatementFormat('regular')}
                                    className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                                        statementFormat === 'regular'
                                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                            : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                >
                                    पगार व PF पत्रक
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setStatementFormat('daily_wage')}
                                    className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                                        statementFormat === 'daily_wage'
                                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                            : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                >
                                    रोजनदार (हजर दिवस) पत्रक
                                </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] font-bold text-slate-500">अंक:</span>
                                <div className="flex rounded-lg overflow-hidden border dark:border-slate-700">
                                    <button
                                        type="button"
                                        onClick={() => updateSalaryHeaderSetting({ defaultNumeralStyle: 'mr' })}
                                        className={`px-2.5 py-1 text-[11px] font-bold transition ${
                                            numeralStyle === 'mr'
                                                ? 'bg-slate-900 text-white dark:bg-blue-600'
                                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                        }`}
                                    >
                                        मराठी (१६,२३७)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => updateSalaryHeaderSetting({ defaultNumeralStyle: 'en' })}
                                        className={`px-2.5 py-1 text-[11px] font-bold transition ${
                                            numeralStyle === 'en'
                                                ? 'bg-slate-900 text-white dark:bg-blue-600'
                                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                        }`}
                                    >
                                        इंग्रजी (16,237)
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setShowStatementHeaderConfig(prev => !prev)}
                                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1"
                                >
                                    <Settings2 size={13} /> {showStatementHeaderConfig ? 'हेडर बंद' : 'हेडर / चेक क्र. बदला'}
                                </button>
                            </div>
                        </div>

                        {showStatementHeaderConfig && (
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                                <div className="sm:col-span-2">
                                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">संस्थेचे नाव (Excel व Print शीर्षक)</label>
                                    <input
                                        type="text"
                                        value={salaryStatementSettings.societyTitle}
                                        onChange={e => updateSalaryHeaderSetting({ societyTitle: e.target.value })}
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">बँक शाखा</label>
                                    <input
                                        type="text"
                                        value={salaryStatementSettings.bankBranch}
                                        onChange={e => updateSalaryHeaderSetting({ bankBranch: e.target.value })}
                                        placeholder="उदा. केशोरी"
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">चेक क्र. (ऐच्छिक)</label>
                                    <input
                                        type="text"
                                        value={statementChequeOverride}
                                        onChange={e => {
                                            setStatementChequeOverride(e.target.value);
                                            updateSalaryHeaderSetting({ defaultChequeNo: e.target.value });
                                        }}
                                        placeholder="मोकळे ठेवल्यास प्रिंटवर भरता येईल"
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 font-bold"
                                    />
                                </div>
                                <div className="sm:col-span-2">
                                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">भविष्य निधी खाते क्र. (तळाशी दाखवण्यासाठी)</label>
                                    <input
                                        type="text"
                                        value={salaryStatementSettings.pfAccountNo}
                                        onChange={e => updateSalaryHeaderSetting({ pfAccountNo: e.target.value })}
                                        placeholder="उदा. भविष्य निधी खाते क्र. 18"
                                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 font-bold"
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Official Unified Statement Card */}
                    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border dark:border-slate-700 overflow-hidden">
                        <div className="p-4 bg-slate-50 dark:bg-slate-900 border-b dark:border-slate-700 flex flex-wrap justify-between items-center gap-2">
                            <div>
                                <h3 className="text-sm font-black uppercase text-slate-700 dark:text-slate-200 flex items-center gap-2">
                                    <FileSpreadsheet size={16} className="text-emerald-600" /> Salary Records & Official Statement
                                </h3>
                                <p className="text-[11px] text-slate-500 font-bold">
                                    {statementPeriodText} • {filteredSalaries.length} कर्मचारी नोंदी
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={handleExportSalaryExcelOfficial}
                                    disabled={isExportingSalaryExcel || filteredSalaries.length === 0}
                                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5 transition font-bold text-xs shadow-sm active:scale-95"
                                    title="अधिकृत स्वरूपात Excel डाउनलोड करा"
                                >
                                    <Download size={15} /> {isExportingSalaryExcel ? 'Exporting...' : 'Official Excel'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => window.print()}
                                    disabled={filteredSalaries.length === 0}
                                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5 transition font-bold text-xs shadow-sm active:scale-95"
                                    title="A4 प्रिंट / PDF काढा"
                                >
                                    <Printer size={15} /> प्रिंट / PDF
                                </button>
                                <button
                                    type="button"
                                    onClick={handleShareSalary}
                                    disabled={filteredSalaries.length === 0}
                                    className="px-3.5 py-2 bg-slate-700 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5 transition font-bold text-xs shadow-sm active:scale-95"
                                    title="Share Report"
                                >
                                    <Share2 size={15} /> Share
                                </button>
                            </div>
                        </div>

                        {/* Live Official Statement Preview Header + Desktop Table */}
                        <div className="hidden md:block p-4 overflow-x-auto">
                            <div className="min-w-[820px]">
                                <div className="text-center font-black text-base text-slate-900 dark:text-white pb-2 border-b dark:border-slate-700">
                                    {activeStatementTitle}
                                </div>
                                <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 py-2 px-2 bg-slate-50/70 dark:bg-slate-900/50">
                                    <span>बँक शाखा :- {salaryStatementSettings.bankBranch || '-'}</span>
                                    <span>{statementPeriodText}</span>
                                    <span>
                                        {statementChequeOverride.trim()
                                            ? `चेक क्र. ${formatSalaryTextByNumeralStyle(statementChequeOverride.trim(), numeralStyle)}`
                                            : 'चेक क्र. ________'}
                                    </span>
                                </div>

                                <table className="w-full border-collapse text-xs mt-1">
                                    <thead>
                                        <tr className="bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                                            <th className="border dark:border-slate-600 p-2 text-center font-bold">अ. क्र.</th>
                                            <th className="border dark:border-slate-600 p-2 text-center font-bold">कर्मचाऱ्याचे नाव</th>
                                            <th className="border dark:border-slate-600 p-2 text-center font-bold">पद</th>
                                            <th className="border dark:border-slate-600 p-2 text-center font-bold">माहे</th>
                                            {statementFormat === 'daily_wage' ? (
                                                <>
                                                    <th className="border dark:border-slate-600 p-2 text-center font-bold">हजर दिवस</th>
                                                    <th className="border dark:border-slate-600 p-2 text-center font-bold">एकूण रोजनदारी</th>
                                                    <th className="border dark:border-slate-600 p-2 text-center font-bold">निव्वळ देय रोजनदारी</th>
                                                </>
                                            ) : (
                                                <>
                                                    <th className="border dark:border-slate-600 p-2 text-center font-bold">एकूण पगार</th>
                                                    <th className="border dark:border-slate-600 p-2 text-center font-bold">भविष्य निधी सेक्युरिटी</th>
                                                    <th className="border dark:border-slate-600 p-2 text-center font-bold">निव्वळ देय पगार</th>
                                                </>
                                            )}
                                            <th className="border dark:border-slate-600 p-2 text-center font-bold">बचत खाते क्रमांक</th>
                                            <th className="border dark:border-slate-600 p-2 text-center font-bold">स्थिती / कृती</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredSalaries.length === 0 ? (
                                            <tr>
                                                <td colSpan={9} className="border dark:border-slate-700 p-10 text-center text-slate-400 italic">
                                                    या फिल्टरसाठी पगार नोंदी आढळल्या नाहीत. वरून &quot;महिना पत्रक भरा&quot; किंवा &quot;पगार जोडा&quot; वापरा.
                                                </td>
                                            </tr>
                                        ) : (
                                            <>
                                                {filteredSalaries.map((salary, idx) => {
                                                    const serialDisp = numeralStyle === 'mr' ? toMarathiDigits(idx + 1) : String(idx + 1);
                                                    const monthDisp = formatSalaryMonthLabel(
                                                        salary.month,
                                                        numeralStyle,
                                                        periodScope !== 'single_month'
                                                    );
                                                    const daysDisp =
                                                        salary.presentDays && salary.presentDays > 0
                                                            ? formatSalaryTextByNumeralStyle(salary.presentDays, numeralStyle)
                                                            : '-';
                                                    return (
                                                        <tr key={salary.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors">
                                                            <td className="border dark:border-slate-700 p-2 text-center font-bold">{serialDisp}</td>
                                                            <td className="border dark:border-slate-700 p-2 font-bold text-slate-800 dark:text-white">{salary.employeeName}</td>
                                                            <td className="border dark:border-slate-700 p-2 text-center">{cleanDesignationLabel(salary.designation)}</td>
                                                            <td className="border dark:border-slate-700 p-2 text-center">{monthDisp}</td>
                                                            {statementFormat === 'daily_wage' ? (
                                                                <>
                                                                    <td className="border dark:border-slate-700 p-2 text-center font-bold">{daysDisp}</td>
                                                                    <td className="border dark:border-slate-700 p-2 text-right font-bold">
                                                                        {formatSalaryAmount(salary.grossSalary, numeralStyle)}
                                                                    </td>
                                                                    <td className="border dark:border-slate-700 p-2 text-right font-black text-emerald-700 dark:text-emerald-400">
                                                                        {formatSalaryAmount(salary.netPayable, numeralStyle)}
                                                                    </td>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <td className="border dark:border-slate-700 p-2 text-right font-bold">
                                                                        {formatSalaryAmount(salary.grossSalary, numeralStyle)}
                                                                    </td>
                                                                    <td className="border dark:border-slate-700 p-2 text-right font-bold text-amber-700 dark:text-amber-300">
                                                                        {formatSalaryAmount(salary.deductions, numeralStyle, { zeroAsPlainZero: true })}
                                                                    </td>
                                                                    <td className="border dark:border-slate-700 p-2 text-right font-black text-emerald-700 dark:text-emerald-400">
                                                                        {formatSalaryAmount(salary.netPayable, numeralStyle)}
                                                                    </td>
                                                                </>
                                                            )}
                                                            <td className="border dark:border-slate-700 p-2 text-center font-mono">
                                                                {formatAccountNumberForDisplay(salary.accountNumber, numeralStyle)}
                                                            </td>
                                                            <td className="border dark:border-slate-700 p-2">
                                                                <div className="flex items-center justify-center gap-1.5">
                                                                    <span
                                                                        className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                                                            salary.paymentStatus === 'Paid'
                                                                                ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                                                                                : salary.paymentStatus === 'Pending'
                                                                                ? 'bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400'
                                                                                : 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400'
                                                                        }`}
                                                                    >
                                                                        {salary.paymentStatus}
                                                                    </span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleEditSalary(salary)}
                                                                        className="p-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded"
                                                                        title="सुधारणा करा"
                                                                    >
                                                                        <Edit size={13} />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleDeleteSalary(salary.id)}
                                                                        className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded"
                                                                        title="काढा"
                                                                    >
                                                                        <Trash2 size={13} />
                                                                    </button>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                                <tr className="bg-slate-100 dark:bg-slate-900 font-black text-slate-900 dark:text-white">
                                                    <td className="border dark:border-slate-600 p-2"></td>
                                                    <td className="border dark:border-slate-600 p-2 text-center">एकूण:-</td>
                                                    <td className="border dark:border-slate-600 p-2"></td>
                                                    <td className="border dark:border-slate-600 p-2"></td>
                                                    {statementFormat === 'daily_wage' ? (
                                                        <>
                                                            <td className="border dark:border-slate-600 p-2 text-center">
                                                                {salaryStats.totalPresentDays > 0
                                                                    ? formatSalaryTextByNumeralStyle(salaryStats.totalPresentDays, numeralStyle)
                                                                    : ''}
                                                            </td>
                                                            <td className="border dark:border-slate-600 p-2 text-right">
                                                                {formatSalaryAmount(salaryStats.totalGross, numeralStyle)}
                                                            </td>
                                                            <td className="border dark:border-slate-600 p-2 text-right text-emerald-700 dark:text-emerald-400">
                                                                {formatSalaryAmount(salaryStats.totalSalary, numeralStyle)}
                                                            </td>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <td className="border dark:border-slate-600 p-2 text-right">
                                                                {formatSalaryAmount(salaryStats.totalGross, numeralStyle)}
                                                            </td>
                                                            <td className="border dark:border-slate-600 p-2 text-right text-amber-700 dark:text-amber-300">
                                                                {formatSalaryAmount(salaryStats.totalDeductions, numeralStyle)}
                                                            </td>
                                                            <td className="border dark:border-slate-600 p-2 text-right text-emerald-700 dark:text-emerald-400">
                                                                {formatSalaryAmount(salaryStats.totalSalary, numeralStyle)}
                                                            </td>
                                                        </>
                                                    )}
                                                    <td className="border dark:border-slate-600 p-2"></td>
                                                    <td className="border dark:border-slate-600 p-2"></td>
                                                </tr>
                                            </>
                                        )}
                                    </tbody>
                                </table>

                                {statementFormat === 'regular' && filteredSalaries.length > 0 && (salaryStats.totalDeductions > 0 || salaryStatementSettings.pfAccountNo) && (
                                    <div className="mt-3 flex flex-wrap items-center gap-6 px-2 text-xs font-black text-slate-800 dark:text-slate-200">
                                        <span className="underline">
                                            {formatSalaryTextByNumeralStyle(
                                                salaryStatementSettings.pfAccountNo || 'भविष्य निधी खाते क्र. 18',
                                                numeralStyle
                                            )}
                                        </span>
                                        <span>
                                            रक्कम- {formatSalaryAmount(salaryStats.totalDeductions, numeralStyle)}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Mobile Card View */}
                        <div className="md:hidden space-y-3 p-4">
                            {filteredSalaries.length === 0 ? (
                                <div className="p-8 text-center text-slate-400 italic text-xs">
                                    या फिल्टरसाठी पगार नोंदी नाहीत. वरून &quot;महिना पत्रक भरा&quot; किंवा &quot;पगार जोडा&quot; वापरा.
                                </div>
                            ) : (
                                <>
                                    {filteredSalaries.map((salary, idx) => (
                                        <div key={salary.id} className="bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border dark:border-slate-700 space-y-2.5">
                                            <div className="flex justify-between items-start">
                                                <div>
                                                    <div className="font-black text-slate-800 dark:text-white text-sm">
                                                        {numeralStyle === 'mr' ? toMarathiDigits(idx + 1) : idx + 1}. {salary.employeeName}
                                                    </div>
                                                    <div className="text-xs text-slate-500 font-bold">
                                                        {cleanDesignationLabel(salary.designation)} • {formatSalaryMonthLabel(salary.month, numeralStyle, true)}
                                                    </div>
                                                    {salary.accountNumber && (
                                                        <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 mt-0.5">
                                                            खाते: {formatAccountNumberForDisplay(salary.accountNumber, numeralStyle)}
                                                        </div>
                                                    )}
                                                </div>
                                                <span
                                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                                                        salary.paymentStatus === 'Paid'
                                                            ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                                                            : salary.paymentStatus === 'Pending'
                                                            ? 'bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400'
                                                            : 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400'
                                                    }`}
                                                >
                                                    {salary.paymentStatus}
                                                </span>
                                            </div>
                                            <div className="grid grid-cols-3 gap-2 text-xs">
                                                <div>
                                                    <div className="text-[10px] text-slate-400 font-bold">एकूण</div>
                                                    <div className="font-bold">₹{formatSalaryAmount(salary.grossSalary, numeralStyle)}</div>
                                                </div>
                                                <div>
                                                    <div className="text-[10px] text-slate-400 font-bold">
                                                        {salary.presentDays ? 'हजर दिवस' : 'कपात / PF'}
                                                    </div>
                                                    <div className="font-bold text-amber-700 dark:text-amber-400">
                                                        {salary.presentDays
                                                            ? `${formatSalaryTextByNumeralStyle(salary.presentDays, numeralStyle)} दिवस`
                                                            : `₹${formatSalaryAmount(salary.deductions, numeralStyle, { zeroAsPlainZero: true })}`}
                                                    </div>
                                                </div>
                                                <div>
                                                    <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold">निव्वळ देय</div>
                                                    <div className="font-black text-emerald-700 dark:text-emerald-400">
                                                        ₹{formatSalaryAmount(salary.netPayable, numeralStyle)}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => handleEditSalary(salary)}
                                                    className="flex-1 bg-blue-600 text-white py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-blue-700 transition font-bold text-xs"
                                                >
                                                    <Edit size={13} /> सुधारा
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteSalary(salary.id)}
                                                    className="flex-1 bg-red-600 text-white py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-red-700 transition font-bold text-xs"
                                                >
                                                    <Trash2 size={13} /> काढा
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                    <div className="bg-emerald-50 dark:bg-emerald-900/20 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs font-black flex flex-wrap justify-between gap-2">
                                        <span>एकूण निव्वळ देय: ₹{formatSalaryAmount(salaryStats.totalSalary, numeralStyle)}</span>
                                        {statementFormat === 'regular' && (
                                            <span className="text-amber-700 dark:text-amber-300">
                                                PF रक्कम: ₹{formatSalaryAmount(salaryStats.totalDeductions, numeralStyle)}
                                            </span>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Add Expense Modal */}
            {showExpenseModal && (
                <div className="fixed inset-0 bg-black/70 z-[80] flex items-center justify-center p-4 backdrop-blur-sm">
                    <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-md border dark:border-slate-700 overflow-hidden animate-fade-in-up">
                        <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
                            <h3 className="font-black text-lg">NEW EXPENSE</h3>
                            <button onClick={() => setShowExpenseModal(false)} className="bg-slate-800 p-1.5 rounded-full"><X size={20} /></button>
                        </div>

                        <form onSubmit={handleExpenseSubmit} className="p-6 space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">Date</label>
                                    <input type="date" required value={date} onChange={e => setDate(e.target.value)} className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold" />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">Paid Via</label>
                                    <select value={bankId} onChange={e => setBankId(e.target.value)} className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold">
                                        <option value="Cash">Cash (रोख)</option>
                                        {societyBanks.map(b => <option key={b.id} value={b.id}>{b.bankName} ({b.accountNo})</option>)}
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">Category</label>
                                <select value={category} onChange={e => setCategory(e.target.value)} className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold">
                                    {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">Amount (₹)</label>
                                <input type="number" required min="1" value={amount || ''} onChange={e => setAmount(Number(e.target.value))} className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-2xl font-black text-red-600" placeholder="0.00" />
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">Details</label>
                                <input type="text" required value={details} onChange={e => setDetails(e.target.value)} className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold" placeholder="तपशील..." />
                            </div>

                            <button type="submit" className="w-full bg-slate-900 text-white py-4 rounded-2xl font-black uppercase tracking-widest hover:bg-black transition shadow-xl active:scale-95">SAVE EXPENSE</button>
                        </form>
                    </div>
                </div>
            )}

            {/* Add/Edit Salary Modal */}
            {showSalaryModal && (
                <div className="fixed inset-0 bg-black/70 z-[80] flex items-center justify-center p-4 backdrop-blur-sm overflow-y-auto" style={{ fontFamily: SALARY_UI_FONT }}>
                    <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-2xl border dark:border-slate-700 overflow-hidden animate-fade-in-up my-8">
                        <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
                            <h3 className="font-black text-lg">{editingSalary ? 'पगार नोंद सुधारा (EDIT)' : 'नवीन पगार नोंद (NEW SALARY)'}</h3>
                            <button type="button" onClick={() => { setShowSalaryModal(false); setEditingSalary(null); resetSalaryForm(); }} className="bg-slate-800 p-1.5 rounded-full"><X size={20} /></button>
                        </div>

                        <form onSubmit={handleSalarySubmit} className="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
                            {!editingSalary && knownEmployeesForQuickPick.length > 0 && (
                                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-700">
                                    <label className="text-[10px] font-black text-indigo-700 dark:text-indigo-300 uppercase block mb-1">
                                        ⚡ सेव्ह केलेल्या कर्मचारी यादीतून त्वरित भरा:
                                    </label>
                                    <select
                                        value=""
                                        onChange={e => {
                                            const picked = knownEmployeesForQuickPick.find(p => p.id === e.target.value);
                                            if (!picked) return;
                                            setSalaryForm(prev => ({
                                                ...prev,
                                                employeeName: picked.employeeName,
                                                designation: picked.designation,
                                                employeeType: picked.employeeType,
                                                presentDays: picked.employeeType === 'Daily Wage' ? 26 : 0,
                                                dailyRate: picked.dailyRate || 0,
                                                baseGrossSalary: picked.defaultGrossSalary,
                                                baseDays: picked.employeeType === 'Daily Wage' ? 26 : 0,
                                                grossSalary: picked.dailyRate && picked.dailyRate > 0 && picked.employeeType === 'Daily Wage'
                                                    ? picked.dailyRate * 26
                                                    : picked.defaultGrossSalary,
                                                deductions: picked.defaultDeductions,
                                                accountNumber: picked.accountNumber || ''
                                            }));
                                        }}
                                        className="w-full p-2 border border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-slate-900 text-xs font-bold"
                                    >
                                        <option value="">-- कर्मचारी निवडा (नाव, पद व खाते क्र. आपोआप भरेल) --</option>
                                        {knownEmployeesForQuickPick.map(p => (
                                            <option key={p.id} value={p.id}>
                                                {p.employeeName} ({p.designation}) — ₹{p.defaultGrossSalary}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">कर्मचारी नाव *</label>
                                    <input
                                        type="text"
                                        required
                                        value={salaryForm.employeeName}
                                        onChange={e => setSalaryForm({ ...salaryForm, employeeName: e.target.value })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold"
                                        placeholder="उदा. श्री. सी. बी. बागडेरिया"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">पद *</label>
                                    <input
                                        type="text"
                                        required
                                        value={salaryForm.designation}
                                        onChange={e => setSalaryForm({ ...salaryForm, designation: e.target.value })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold"
                                        placeholder="उदा. प्रभारी सचिव"
                                    />
                                    <div className="flex flex-wrap gap-1 mt-1">
                                        {SALARY_DESIGNATION_PRESETS.slice(0, 5).map(d => (
                                            <button
                                                key={d}
                                                type="button"
                                                onClick={() => setSalaryForm(prev => ({
                                                    ...prev,
                                                    designation: d,
                                                    employeeType: d === 'रोजनदार' ? 'Daily Wage' : prev.employeeType
                                                }))}
                                                className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 hover:bg-indigo-100 dark:bg-slate-700 dark:hover:bg-indigo-900/40 text-slate-700 dark:text-slate-200 border dark:border-slate-600"
                                            >
                                                {d}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div className="col-span-2 sm:col-span-1">
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">कर्मचारी प्रकार *</label>
                                    <select
                                        value={salaryForm.employeeType}
                                        onChange={e => setSalaryForm({ ...salaryForm, employeeType: e.target.value as any })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                    >
                                        <option value="Permanent">कायमस्वरूपी (Permanent)</option>
                                        <option value="Daily Wage">रोजनदार (Daily Wage)</option>
                                        <option value="Contract">करारबद्ध (Contract)</option>
                                    </select>
                                </div>
                                <div className="col-span-2 sm:col-span-1">
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">महिना *</label>
                                    <input
                                        type="month"
                                        required
                                        value={salaryForm.month}
                                        onChange={e => setSalaryForm({ ...salaryForm, month: e.target.value })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">हजर दिवस</label>
                                    <input
                                        type="number"
                                        min="0"
                                        max="31"
                                        value={salaryForm.presentDays || ''}
                                        onChange={e => {
                                            const days = Number(e.target.value) || 0;
                                            setSalaryForm(prev => ({
                                                ...prev,
                                                presentDays: days,
                                                grossSalary: computeAdjustedGrossFromDays(
                                                    days,
                                                    prev.dailyRate,
                                                    prev.baseGrossSalary,
                                                    prev.baseDays,
                                                    prev.month
                                                )
                                            }));
                                        }}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                        placeholder="उदा. 26"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">प्रतिदिन दर (₹)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={salaryForm.dailyRate || ''}
                                        onChange={e => {
                                            const rate = Number(e.target.value) || 0;
                                            setSalaryForm(prev => ({
                                                ...prev,
                                                dailyRate: rate,
                                                grossSalary:
                                                    rate > 0 && prev.presentDays > 0
                                                        ? Math.round(prev.presentDays * rate)
                                                        : prev.grossSalary
                                            }));
                                        }}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                        placeholder="उदा. 250"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">एकूण पगार / रोजनदारी (₹) *</label>
                                    <input
                                        type="number"
                                        required
                                        min="0"
                                        step="0.01"
                                        value={salaryForm.grossSalary || ''}
                                        onChange={e => {
                                            const val = Number(e.target.value) || 0;
                                            setSalaryForm(prev => ({
                                                ...prev,
                                                grossSalary: val,
                                                baseGrossSalary: val,
                                                baseDays: prev.presentDays
                                            }));
                                        }}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold"
                                        placeholder="0"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">भविष्य निधी सेक्युरिटी / कपात (₹)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={salaryForm.deductions || ''}
                                        onChange={e => setSalaryForm({ ...salaryForm, deductions: Number(e.target.value) })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold"
                                        placeholder="0"
                                    />
                                </div>
                            </div>

                            <div className="bg-green-50 dark:bg-green-900/20 p-3 rounded-xl border-2 border-green-200 dark:border-green-800 flex items-center justify-between">
                                <span className="text-xs font-black text-green-700 dark:text-green-400 uppercase">निव्वळ देय पगार (Net Payable)</span>
                                <span className="text-2xl font-black text-green-700 dark:text-green-400">
                                    ₹{Math.max(0, salaryForm.grossSalary - salaryForm.deductions).toLocaleString('en-IN')}
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">बचत खाते क्रमांक</label>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={salaryForm.accountNumber}
                                        onChange={e => setSalaryForm({ ...salaryForm, accountNumber: e.target.value })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-mono font-bold"
                                        placeholder="उदा. 020030200009875"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">पेमेंट तारीख *</label>
                                    <input
                                        type="date"
                                        required
                                        value={salaryForm.paymentDate}
                                        onChange={e => setSalaryForm({ ...salaryForm, paymentDate: e.target.value })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">चेक क्र. (ऐच्छिक)</label>
                                    <input
                                        type="text"
                                        value={salaryForm.chequeNo}
                                        onChange={e => setSalaryForm({ ...salaryForm, chequeNo: e.target.value })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                        placeholder="चेक क्रमांक"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">पेमेंट स्थिती *</label>
                                    <select
                                        value={salaryForm.paymentStatus}
                                        onChange={e => setSalaryForm({ ...salaryForm, paymentStatus: e.target.value as any })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold"
                                    >
                                        <option value="Paid">Paid (दिलेले)</option>
                                        <option value="Pending">Pending (प्रलंबित)</option>
                                        <option value="Partial">Partial (अंशतः)</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">पेमेंट पद्धत</label>
                                    <select
                                        value={salaryForm.paymentMode}
                                        onChange={e => setSalaryForm({ ...salaryForm, paymentMode: e.target.value as any })}
                                        className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm font-bold"
                                    >
                                        <option value="Bank Transfer">Bank Transfer (बँक हस्तांतरण)</option>
                                        <option value="Cheque">Cheque (धनादेश)</option>
                                        <option value="Cash">Cash (रोख)</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">टिप्पणी</label>
                                <input
                                    type="text"
                                    value={salaryForm.remarks}
                                    onChange={e => setSalaryForm({ ...salaryForm, remarks: e.target.value })}
                                    className="w-full p-2.5 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                                    placeholder="टिप्पणी (optional)"
                                />
                            </div>

                            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                                <input
                                    type="checkbox"
                                    checked={saveToStaffMaster}
                                    onChange={e => setSaveToStaffMaster(e.target.checked)}
                                    className="accent-indigo-600 rounded"
                                />
                                ही माहिती कर्मचारी मास्टर यादीतही सेव्ह/अपडेट करा (पुढील महिन्यासाठी)
                            </label>

                            <button type="submit" className="w-full bg-slate-900 text-white py-3.5 rounded-2xl font-black uppercase tracking-widest hover:bg-black transition shadow-xl active:scale-95">
                                {editingSalary ? 'UPDATE SALARY' : 'SAVE SALARY'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Staff Master Directory Modal */}
            {showStaffMasterModal && (
                <div className="fixed inset-0 bg-black/70 z-[80] flex items-center justify-center p-4 backdrop-blur-sm overflow-y-auto" style={{ fontFamily: SALARY_UI_FONT }}>
                    <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-3xl border dark:border-slate-700 overflow-hidden animate-fade-in-up my-6">
                        <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
                            <div>
                                <h3 className="font-black text-base flex items-center gap-2">
                                    <Users size={18} /> कर्मचारी मास्टर यादी (Staff Directory)
                                </h3>
                                <p className="text-[11px] text-slate-300">एकदा सेव्ह केलेली नावे व बचत खाते क्रमांक दर महिन्याला आपोआप भरता येतात</p>
                            </div>
                            <button type="button" onClick={() => { setShowStaffMasterModal(false); handleResetProfileForm(); }} className="bg-slate-800 p-1.5 rounded-full"><X size={18} /></button>
                        </div>

                        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
                            {staffSalaries.length > 0 && (
                                <div className="flex justify-end">
                                    <button
                                        type="button"
                                        onClick={handleImportProfilesFromHistory}
                                        className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700 text-xs font-bold"
                                    >
                                        ⚡ जुन्या पगार नोंदींतून कर्मचारी आयात करा
                                    </button>
                                </div>
                            )}

                            <form onSubmit={handleSaveStaffProfile} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 space-y-3">
                                <div className="text-xs font-black text-slate-700 dark:text-slate-200">
                                    {editingProfileId ? 'कर्मचारी माहिती सुधारा' : '+ नवीन कर्मचारी जोडा'}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <div>
                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">कर्मचारी नाव *</label>
                                        <input
                                            type="text"
                                            required
                                            value={profileForm.employeeName}
                                            onChange={e => setProfileForm({ ...profileForm, employeeName: e.target.value })}
                                            placeholder="श्री. ..."
                                            className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">पद *</label>
                                        <input
                                            type="text"
                                            required
                                            value={profileForm.designation}
                                            onChange={e => setProfileForm({ ...profileForm, designation: e.target.value })}
                                            placeholder="प्रभारी सचिव / ऑपरेटर"
                                            className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">प्रकार</label>
                                        <select
                                            value={profileForm.employeeType}
                                            onChange={e => setProfileForm({ ...profileForm, employeeType: e.target.value as any })}
                                            className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold"
                                        >
                                            <option value="Permanent">कायमस्वरूपी (Permanent)</option>
                                            <option value="Daily Wage">रोजनदार (Daily Wage)</option>
                                            <option value="Contract">करारबद्ध (Contract)</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                    <div>
                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">नेहमीचा पगार (₹)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={profileForm.defaultGrossSalary || ''}
                                            onChange={e => setProfileForm({ ...profileForm, defaultGrossSalary: Number(e.target.value) })}
                                            className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">PF सेक्युरिटी कपात (₹)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={profileForm.defaultDeductions || ''}
                                            onChange={e => setProfileForm({ ...profileForm, defaultDeductions: Number(e.target.value) })}
                                            className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">रोजंदारी दर (₹/दिवस)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={profileForm.dailyRate || ''}
                                            onChange={e => setProfileForm({ ...profileForm, dailyRate: Number(e.target.value) })}
                                            placeholder="उदा. 250"
                                            className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">बचत खाते क्रमांक</label>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            value={profileForm.accountNumber}
                                            onChange={e => setProfileForm({ ...profileForm, accountNumber: e.target.value })}
                                            placeholder="020030200009875"
                                            className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-xs font-mono font-bold"
                                        />
                                    </div>
                                </div>

                                <div className="flex items-center justify-end gap-2">
                                    {editingProfileId && (
                                        <button type="button" onClick={handleResetProfileForm} className="px-3 py-1.5 rounded-lg border dark:border-slate-600 text-xs font-bold">
                                            रद्द
                                        </button>
                                    )}
                                    <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1">
                                        <Save size={14} /> {editingProfileId ? 'अपडेट करा' : 'मास्टरमध्ये जोडा'}
                                    </button>
                                </div>
                            </form>

                            <div className="divide-y dark:divide-slate-700 border dark:border-slate-700 rounded-xl overflow-hidden">
                                {staffProfiles.length === 0 ? (
                                    <div className="p-6 text-center text-xs text-slate-400">
                                        अद्याप कर्मचारी मास्टर यादी रिकामी आहे. वरून कर्मचारी जोडा.
                                    </div>
                                ) : [...staffProfiles]
                                    .sort(
                                        (a, b) =>
                                            getDesignationSortRank(a.designation) - getDesignationSortRank(b.designation) ||
                                            a.employeeName.localeCompare(b.employeeName, ['mr', 'en'])
                                    )
                                    .map((p, idx) => (
                                    <div key={p.id} className="p-3 bg-white dark:bg-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <div>
                                            <div className="font-black text-slate-800 dark:text-white">
                                                {idx + 1}. {p.employeeName} <span className="text-indigo-600 dark:text-indigo-400">({p.designation})</span>
                                            </div>
                                            <div className="text-[11px] text-slate-500">
                                                पगार: ₹{p.defaultGrossSalary} | PF: ₹{p.defaultDeductions}{p.dailyRate ? ` | दर: ₹${p.dailyRate}/दिन` : ''} | खाते: <span className="font-mono">{p.accountNumber || '-'}</span>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setEditingProfileId(p.id);
                                                    setProfileForm({
                                                        employeeName: p.employeeName,
                                                        designation: p.designation,
                                                        employeeType: p.employeeType,
                                                        defaultGrossSalary: p.defaultGrossSalary,
                                                        defaultDeductions: p.defaultDeductions,
                                                        dailyRate: p.dailyRate || 0,
                                                        accountNumber: p.accountNumber,
                                                        isActive: p.isActive
                                                    });
                                                }}
                                                className="p-1.5 rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                                            >
                                                <Edit size={13} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteStaffProfile(p.id)}
                                                className="p-1.5 rounded-lg bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Quick Batch Monthly Salary Sheet Generator Modal */}
            {showBatchMonthModal && (
                <div className="fixed inset-0 bg-black/70 z-[80] flex items-center justify-center p-3 sm:p-6 backdrop-blur-sm overflow-y-auto" style={{ fontFamily: SALARY_UI_FONT }}>
                    <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-5xl border dark:border-slate-700 overflow-hidden animate-fade-in-up my-4">
                        <div className="p-4 bg-indigo-900 text-white flex justify-between items-center gap-3">
                            <div>
                                <h3 className="font-black text-base flex items-center gap-2">
                                    <Calendar size={18} /> एका क्लिकवर संपूर्ण महिन्याचे पगार पत्रक भरा
                                </h3>
                                <p className="text-[11px] text-indigo-200">कर्मचारी निवडा, हजर दिवस / दर / रक्कम तपासा आणि सर्व नोंदी एकत्र जतन करा</p>
                            </div>
                            <button type="button" onClick={() => setShowBatchMonthModal(false)} className="bg-indigo-800 hover:bg-indigo-700 p-1.5 rounded-full shrink-0"><X size={18} /></button>
                        </div>

                        <div className="p-4 sm:p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
                            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700">
                                <div className="flex items-center gap-2">
                                    <label className="text-xs font-black text-slate-600 dark:text-slate-300">महिना निवडा:</label>
                                    <input
                                        type="month"
                                        value={batchTargetMonth}
                                        onChange={e => {
                                            const m = e.target.value;
                                            setBatchTargetMonth(m);
                                            const existingSet = new Set(
                                                staffSalaries
                                                    .filter(s => s.month === m)
                                                    .map(s => s.employeeName.trim().toLowerCase())
                                            );
                                            setBatchRows(prev =>
                                                prev.map(r => ({
                                                    ...r,
                                                    selected: !existingSet.has(r.employeeName.trim().toLowerCase())
                                                }))
                                            );
                                        }}
                                        className="p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold"
                                    />
                                </div>
                                <div className="text-xs font-bold text-slate-500">
                                    निवडलेले: {batchRows.filter(r => r.selected).length} / {batchRows.length} कर्मचारी
                                </div>
                            </div>

                            <div className="overflow-x-auto border dark:border-slate-700 rounded-xl">
                                <table className="w-full border-collapse text-xs">
                                    <thead className="bg-slate-100 dark:bg-slate-900">
                                        <tr>
                                            <th className="p-2 border-b dark:border-slate-700 text-center">निवडा</th>
                                            <th className="p-2 border-b dark:border-slate-700 text-left">कर्मचारी व पद</th>
                                            <th className="p-2 border-b dark:border-slate-700 text-center">हजर दिवस</th>
                                            <th className="p-2 border-b dark:border-slate-700 text-center">दर/दिन (₹)</th>
                                            <th className="p-2 border-b dark:border-slate-700 text-center">एकूण पगार</th>
                                            <th className="p-2 border-b dark:border-slate-700 text-center">PF / कपात</th>
                                            <th className="p-2 border-b dark:border-slate-700 text-right">निव्वळ देय</th>
                                            <th className="p-2 border-b dark:border-slate-700 text-center">स्थिती</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y dark:divide-slate-700">
                                        {batchRows.map((row, rIdx) => {
                                            const net = Math.max(0, row.grossSalary - row.deductions);
                                            return (
                                                <tr key={row.profileId} className={row.selected ? '' : 'opacity-45'}>
                                                    <td className="p-2 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setBatchRows(prev =>
                                                                    prev.map((x, i) => (i === rIdx ? { ...x, selected: !x.selected } : x))
                                                                )
                                                            }
                                                            className="text-indigo-600"
                                                        >
                                                            {row.selected ? <CheckSquare size={16} /> : <Square size={16} />}
                                                        </button>
                                                    </td>
                                                    <td className="p-2">
                                                        <div className="font-bold text-slate-800 dark:text-white">{row.employeeName}</div>
                                                        <div className="text-[10px] text-slate-500">{row.designation} • {row.accountNumber || '-'}</div>
                                                    </td>
                                                    <td className="p-2 text-center">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            max="31"
                                                            value={row.presentDays || ''}
                                                            onChange={e => {
                                                                const days = Number(e.target.value) || 0;
                                                                setBatchRows(prev =>
                                                                    prev.map((x, i) =>
                                                                        i === rIdx
                                                                            ? {
                                                                                  ...x,
                                                                                  presentDays: days,
                                                                                  grossSalary: computeAdjustedGrossFromDays(
                                                                                      days,
                                                                                      x.dailyRate,
                                                                                      x.baseGrossSalary,
                                                                                      x.baseDays,
                                                                                      batchTargetMonth
                                                                                  )
                                                                              }
                                                                            : x
                                                                    )
                                                                );
                                                            }}
                                                            placeholder="-"
                                                            className="w-16 p-1 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-center font-bold"
                                                        />
                                                    </td>
                                                    <td className="p-2 text-center">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            value={row.dailyRate || ''}
                                                            onChange={e => {
                                                                const rate = Number(e.target.value) || 0;
                                                                setBatchRows(prev =>
                                                                    prev.map((x, i) =>
                                                                        i === rIdx
                                                                            ? {
                                                                                  ...x,
                                                                                  dailyRate: rate,
                                                                                  grossSalary:
                                                                                      rate > 0 && x.presentDays > 0
                                                                                          ? Math.round(x.presentDays * rate)
                                                                                          : x.baseGrossSalary
                                                                              }
                                                                            : x
                                                                    )
                                                                );
                                                            }}
                                                            placeholder="-"
                                                            className="w-16 p-1 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-center font-bold"
                                                            title="रोजंदारी प्रतिदिन दर (₹)"
                                                        />
                                                    </td>
                                                    <td className="p-2 text-center">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            value={row.grossSalary || ''}
                                                            onChange={e => {
                                                                const val = Number(e.target.value) || 0;
                                                                setBatchRows(prev =>
                                                                    prev.map((x, i) =>
                                                                        i === rIdx
                                                                            ? {
                                                                                  ...x,
                                                                                  grossSalary: val,
                                                                                  baseGrossSalary: val,
                                                                                  baseDays: x.presentDays
                                                                              }
                                                                            : x
                                                                    )
                                                                );
                                                            }}
                                                            className="w-24 p-1 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-right font-bold"
                                                        />
                                                    </td>
                                                    <td className="p-2 text-center">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            value={row.deductions || ''}
                                                            onChange={e => {
                                                                const val = Number(e.target.value) || 0;
                                                                setBatchRows(prev =>
                                                                    prev.map((x, i) => (i === rIdx ? { ...x, deductions: val } : x))
                                                                );
                                                            }}
                                                            className="w-20 p-1 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-right font-bold"
                                                        />
                                                    </td>
                                                    <td className="p-2 text-right font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                                        ₹{net.toLocaleString('en-IN')}
                                                    </td>
                                                    <td className="p-2 text-center">
                                                        <select
                                                            value={row.paymentStatus}
                                                            onChange={e => {
                                                                const st = e.target.value as 'Paid' | 'Pending' | 'Partial';
                                                                setBatchRows(prev =>
                                                                    prev.map((x, i) => (i === rIdx ? { ...x, paymentStatus: st } : x))
                                                                );
                                                            }}
                                                            className="p-1 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-[11px] font-bold"
                                                        >
                                                            <option value="Paid">Paid</option>
                                                            <option value="Pending">Pending</option>
                                                            <option value="Partial">Partial</option>
                                                        </select>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Live Selected Total Bar & Save Master Option */}
                            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                                <div className="flex flex-wrap items-center gap-4 font-black">
                                    <span className="text-slate-700 dark:text-slate-200">
                                        एकूण पगार: ₹{batchRows.filter(r => r.selected).reduce((s, r) => s + (Number(r.grossSalary) || 0), 0).toLocaleString('en-IN')}
                                    </span>
                                    <span className="text-amber-700 dark:text-amber-300">
                                        एकूण PF: ₹{batchRows.filter(r => r.selected).reduce((s, r) => s + (Number(r.deductions) || 0), 0).toLocaleString('en-IN')}
                                    </span>
                                    <span className="text-emerald-700 dark:text-emerald-400">
                                        निव्वळ देय: ₹{batchRows.filter(r => r.selected).reduce((s, r) => s + Math.max(0, (Number(r.grossSalary) || 0) - (Number(r.deductions) || 0)), 0).toLocaleString('en-IN')}
                                    </span>
                                </div>
                                <label className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={saveBatchRatesToMaster}
                                        onChange={e => setSaveBatchRatesToMaster(e.target.checked)}
                                        className="accent-emerald-600 rounded"
                                    />
                                    दर / रक्कम बदल मास्टरमध्ये सेव्ह करा
                                </label>
                            </div>

                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowBatchMonthModal(false)}
                                    className="px-4 py-2 rounded-xl border dark:border-slate-600 text-xs font-bold"
                                >
                                    रद्द करा
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSaveBatchMonthSalaries}
                                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow"
                                >
                                    ✓ निवडलेले सर्व जतन करा
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* View Receipt Modal */}
            {viewReceipt && (
                <div className="fixed inset-0 bg-black/90 z-[80] flex items-center justify-center p-4 backdrop-blur-xl" onClick={() => setViewReceipt(null)}>
                    <div className="max-w-full max-h-full relative">
                        <button className="absolute -top-12 right-0 text-white flex items-center gap-2 font-black uppercase tracking-widest"><X /> Close</button>
                        <img src={viewReceipt} alt="Receipt" className="max-w-full max-h-[80vh] rounded-2xl shadow-2xl border-4 border-white/10 object-contain" />
                    </div>
                </div>
            )}
        </div>

        {/* Dedicated Official A4 Print View for Staff Salary Statement */}
        {activeTab === 'salary' && (
            <div className="hidden print:block bg-white text-black p-6" style={{ fontFamily: SALARY_UI_FONT }}>
                <div className="text-center font-bold text-lg pb-2">
                    {activeStatementTitle}
                </div>
                <div className="flex justify-between items-center text-xs font-semibold pb-2 px-1">
                    <span>बँक शाखा :- {salaryStatementSettings.bankBranch || '-'}</span>
                    <span>{statementPeriodText}</span>
                    <span>
                        {statementChequeOverride.trim()
                            ? `चेक क्र. ${formatSalaryTextByNumeralStyle(statementChequeOverride.trim(), numeralStyle)}`
                            : 'चेक क्र.'}
                    </span>
                </div>

                <table className="w-full border-collapse text-xs">
                    <thead>
                        <tr>
                            <th className="border border-black p-1.5 text-center font-bold">अ. क्र.</th>
                            <th className="border border-black p-1.5 text-center font-bold">कर्मचाऱ्याचे नाव</th>
                            <th className="border border-black p-1.5 text-center font-bold">पद</th>
                            <th className="border border-black p-1.5 text-center font-bold">माहे</th>
                            {statementFormat === 'daily_wage' ? (
                                <>
                                    <th className="border border-black p-1.5 text-center font-bold">हजर<br />दिवस</th>
                                    <th className="border border-black p-1.5 text-center font-bold">एकूण<br />रोजनदारी</th>
                                    <th className="border border-black p-1.5 text-center font-bold">निव्वळ देय<br />रोजनदारी</th>
                                </>
                            ) : (
                                <>
                                    <th className="border border-black p-1.5 text-center font-bold">एकूण पगार</th>
                                    <th className="border border-black p-1.5 text-center font-bold">भविष्य निधी<br />सेक्युरिटी</th>
                                    <th className="border border-black p-1.5 text-center font-bold">निव्वळ देय पगार</th>
                                </>
                            )}
                            <th className="border border-black p-1.5 text-center font-bold">बचत खाते क्रमांक</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredSalaries.map((salary, idx) => (
                            <tr key={salary.id}>
                                <td className="border border-black p-1.5 text-center">
                                    {numeralStyle === 'mr' ? toMarathiDigits(idx + 1) : idx + 1}
                                </td>
                                <td className="border border-black p-1.5 text-left font-medium">{salary.employeeName}</td>
                                <td className="border border-black p-1.5 text-center">{cleanDesignationLabel(salary.designation)}</td>
                                <td className="border border-black p-1.5 text-center">
                                    {formatSalaryMonthLabel(salary.month, numeralStyle, periodScope !== 'single_month')}
                                </td>
                                {statementFormat === 'daily_wage' ? (
                                    <>
                                        <td className="border border-black p-1.5 text-center">
                                            {salary.presentDays ? formatSalaryTextByNumeralStyle(salary.presentDays, numeralStyle) : '-'}
                                        </td>
                                        <td className="border border-black p-1.5 text-right">{formatSalaryAmount(salary.grossSalary, numeralStyle)}</td>
                                        <td className="border border-black p-1.5 text-right">{formatSalaryAmount(salary.netPayable, numeralStyle)}</td>
                                    </>
                                ) : (
                                    <>
                                        <td className="border border-black p-1.5 text-right">{formatSalaryAmount(salary.grossSalary, numeralStyle)}</td>
                                        <td className="border border-black p-1.5 text-right">
                                            {formatSalaryAmount(salary.deductions, numeralStyle, { zeroAsPlainZero: true })}
                                        </td>
                                        <td className="border border-black p-1.5 text-right">{formatSalaryAmount(salary.netPayable, numeralStyle)}</td>
                                    </>
                                )}
                                <td className="border border-black p-1.5 text-center">
                                    {formatAccountNumberForDisplay(salary.accountNumber, numeralStyle)}
                                </td>
                            </tr>
                        ))}
                        <tr className="font-bold">
                            <td className="border border-black p-1.5"></td>
                            <td className="border border-black p-1.5 text-center">एकूण:-</td>
                            <td className="border border-black p-1.5"></td>
                            <td className="border border-black p-1.5"></td>
                            {statementFormat === 'daily_wage' ? (
                                <>
                                    <td className="border border-black p-1.5 text-center">
                                        {salaryStats.totalPresentDays > 0
                                            ? formatSalaryTextByNumeralStyle(salaryStats.totalPresentDays, numeralStyle)
                                            : ''}
                                    </td>
                                    <td className="border border-black p-1.5 text-right">{formatSalaryAmount(salaryStats.totalGross, numeralStyle)}</td>
                                    <td className="border border-black p-1.5 text-right">{formatSalaryAmount(salaryStats.totalSalary, numeralStyle)}</td>
                                </>
                            ) : (
                                <>
                                    <td className="border border-black p-1.5 text-right">{formatSalaryAmount(salaryStats.totalGross, numeralStyle)}</td>
                                    <td className="border border-black p-1.5 text-right">{formatSalaryAmount(salaryStats.totalDeductions, numeralStyle)}</td>
                                    <td className="border border-black p-1.5 text-right">{formatSalaryAmount(salaryStats.totalSalary, numeralStyle)}</td>
                                </>
                            )}
                            <td className="border border-black p-1.5"></td>
                        </tr>
                    </tbody>
                </table>

                {statementFormat === 'regular' && (salaryStats.totalDeductions > 0 || salaryStatementSettings.pfAccountNo) && (
                    <div className="mt-4 flex items-center gap-10 text-xs font-bold">
                        <span className="underline">
                            {formatSalaryTextByNumeralStyle(
                                salaryStatementSettings.pfAccountNo || 'भविष्य निधी खाते क्र. 18',
                                numeralStyle
                            )}
                        </span>
                        <span>रक्कम- {formatSalaryAmount(salaryStats.totalDeductions, numeralStyle)}</span>
                    </div>
                )}

                <div className="mt-14 flex justify-between px-8 text-xs font-bold">
                    <span>सचिव</span>
                    <span>अध्यक्ष</span>
                </div>
            </div>
        )}
        </>
    );
};

export default Expenses;

