import React, { useState, useRef } from 'react';
import { Download, Share2, Calendar, ChevronDown, ChevronUp, Trash2, ArrowUp, User } from 'lucide-react';
import SearchInput from './SearchInput';
import { format } from 'date-fns';
import { downloadBlob } from '../utils/downloadUtils';
import { resolveColumnLabel } from '../utils/columnLabels';
import * as XLSX from 'xlsx';
import { useApp } from '../context/AppContext';

export interface Column<T> {
    header: string;
    accessorKey: keyof T | string;
    render?: (item: T) => React.ReactNode;
    width?: string;
    className?: string; // Standard HTML class attribute
}

interface ReportTableProps<T> {
    title: string;
    columns: Column<T>[];
    data: T[];
    onRowClick?: (item: T) => void;
    enableDateFilter?: boolean;
    onDateRangeChange?: (start: string, end: string) => void;
    onDelete?: (item: T) => void;
    enableSearch?: boolean;
    enableExport?: boolean;
    enableShare?: boolean;
}

function ReportTable<T extends { id?: string | number }>({
    title,
    columns,
    data,
    onRowClick,
    enableDateFilter = true,
    onDateRangeChange,
    onDelete,
    enableSearch = true,
    enableExport = true,
    enableShare = true,
}: ReportTableProps<T>) {
    const [searchTerm, setSearchTerm] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
    const [showScroll, setShowScroll] = useState(false);
    const tableContainerRef = useRef<HTMLDivElement>(null);

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        setShowScroll(e.currentTarget.scrollTop > 200);
    };

    const scrollToTop = () => {
        tableContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const { members, settings } = useApp();

    const { memberById, memberByNo } = React.useMemo(() => {
        const byId = new Map<string, typeof members[number]>();
        const byNo = new Map<string, typeof members[number]>();
        members.forEach((m) => {
            if (m.id !== undefined && m.id !== null) byId.set(String(m.id), m);
            if (m.memberNo !== undefined && m.memberNo !== null && String(m.memberNo).trim() !== '') {
                byNo.set(String(m.memberNo).trim(), m);
            }
        });
        return { memberById: byId, memberByNo: byNo };
    }, [members]);

    const isTotalOrSummaryRow = (item: any) =>
        item?.id === 0 ||
        String(item?.name || '').includes('एकूण') ||
        String(item?.memberDisplayName || '').includes('एकूण') ||
        String(item?.limit || '').includes('एकूण') ||
        String(item?.category || '').includes('एकूण');

    const resolveMemberForRow = React.useCallback((item: any) => {
        if (!item || isTotalOrSummaryRow(item)) return null;
        const candidateIds = [item.memberId, item.realId, item.id];
        for (const cid of candidateIds) {
            if (cid !== undefined && cid !== null && String(cid).trim() !== '') {
                const match = memberById.get(String(cid));
                if (match) return match;
            }
        }
        const candidateNo = item.memberNo;
        if (candidateNo !== undefined && candidateNo !== null && String(candidateNo).trim() !== '') {
            return memberByNo.get(String(candidateNo).trim()) || null;
        }
        return null;
    }, [memberById, memberByNo]);

    const nameCol = React.useMemo(
        () => columns.find((c) => c.accessorKey === 'name' || c.accessorKey === 'memberDisplayName'),
        [columns]
    );
    const hasMemberNoCol = React.useMemo(
        () => columns.some((c) => c.accessorKey === 'memberNo'),
        [columns]
    );
    const hasVillageCol = React.useMemo(
        () => columns.some((c) => {
            const k = String(c.accessorKey || '').toLowerCase();
            return k === 'village' || k === 'gaon';
        }),
        [columns]
    );
    const hasLinkedMemberRows = React.useMemo(() => {
        if (!nameCol) return false;
        return data.some((item) => Boolean(resolveMemberForRow(item)));
    }, [data, nameCol, resolveMemberForRow]);

    // Visually hide the separate memberNo and village columns when merged beneath the member name;
    // Excel/CSV export still uses the original `columns` array.
    const hideMemberNoCol = Boolean(nameCol && hasMemberNoCol && hasLinkedMemberRows);
    const hideVillageCol = Boolean(nameCol && hasVillageCol && hasLinkedMemberRows);
    const displayColumns = React.useMemo(
        () =>
            columns.filter((c) => {
                const k = String(c.accessorKey || '').toLowerCase();
                if (hideMemberNoCol && c.accessorKey === 'memberNo') return false;
                if (hideVillageCol && (k === 'village' || k === 'gaon')) return false;
                return true;
            }),
        [columns, hideMemberNoCol, hideVillageCol]
    );

    // Filter Data
    const filteredData = data.filter((item) => {
        // Local Date Range Filter
        if (enableDateFilter && (startDate || endDate)) {
            const itemDate = (item as any).date;
            if (itemDate && typeof itemDate === 'string') {
                if (startDate && itemDate < startDate) return false;
                if (endDate && itemDate > endDate) return false;
            }
        }

        // Basic search implementation - checks all string values
        if (enableSearch && searchTerm) {
            const searchStr = searchTerm.toLowerCase();
            const matches = Object.values(item as any).some((val) =>
                String(val).toLowerCase().includes(searchStr)
            );
            if (!matches) {
                const member = resolveMemberForRow(item);
                if (member) {
                    const nameEnMatch = member.nameEn && member.nameEn.toLowerCase().includes(searchStr);
                    const villageEnMatch = member.villageEn && member.villageEn.toLowerCase().includes(searchStr);
                    if (!nameEnMatch && !villageEnMatch) return false;
                } else {
                    return false;
                }
            }
        }
        return true;
    });

    // Sort Data
    const sortedData = React.useMemo(() => {
        if (!sortConfig) return filteredData;
        return [...filteredData].sort((a: any, b: any) => {
            const aValue = a[sortConfig.key];
            const bValue = b[sortConfig.key];

            if (typeof aValue === 'number' && typeof bValue === 'number') {
                return sortConfig.direction === 'asc' ? aValue - bValue : bValue - aValue;
            }
            return sortConfig.direction === 'asc'
                ? String(aValue).localeCompare(String(bValue))
                : String(bValue).localeCompare(String(aValue));
        });
    }, [filteredData, sortConfig]);

    const hasTotalsRow = sortedData.some(item => 
        (item as any).id === 0 || 
        String((item as any).name || '').includes('एकूण') || 
        String((item as any).limit || '').includes('एकूण') || 
        String((item as any).category || '').includes('एकूण')
    );

    const getColumnTotal = (colKey: string) => {
        const sumKeys = [
            'principal', 'recoveredAmount', 'remainingBalance', 'repaymentAmount', 
            'interest', 'totalDue', 'balance', 'loanAmount', 'interest3', 'interest2_5',
            'disbAmount', 'total', 'subsidy', 'disbursement', 'repayment', 'product',
            'stTotal', 'mtTotal', 'st1', 'mt1', 'st2', 'mt2', 'st3', 'mt3', 'st4', 'mt4',
            'st5', 'mt5', 'stAbove5', 'mtAbove5', 'stOverdueAmt', 'mtOverdueAmt', 'stOverdueInt', 'mtOverdueInt',
            'memberCount', 'waiver', 'stOverduePrin', 'stCurrentPrin', 'stOverdueInt', 'mtOverduePrin', 'mtCurrentPrin', 'mtOverdueInt', 'totalDemand'
        ];
        
        if (!sumKeys.some(k => k.toLowerCase() === colKey.toLowerCase())) {
            return null;
        }

        let total = 0;
        let hasValues = false;
        sortedData.forEach(item => {
            if ((item as any).id === 0) return;
            const val = (item as any)[colKey];
            if (val !== undefined && val !== null && val !== '') {
                const num = Number(val);
                if (!isNaN(num)) {
                    total += num;
                    hasValues = true;
                }
            }
        });

        return hasValues ? total : null;
    };

    const handleSort = (key: string) => {
        setSortConfig((current) => {
            if (current?.key === key && current.direction === 'asc') {
                return { key, direction: 'desc' };
            }
            return { key, direction: 'asc' };
        });
    };

    const handleExportCSV = () => {
        if (data.length === 0) return;

        // Excel साठी render value extract करणे:
        // col.render असल्यास वापरा - जर plain string/number असेल तर Excel मध्ये टाका
        // React element असल्यास raw value वापरा
        const getExcelValue = (item: T, col: Column<T>): string | number => {
            let val: any = '';
            if (col.render) {
                const rendered = col.render(item);
                if (typeof rendered === 'string' || typeof rendered === 'number') {
                    val = rendered;
                } else {
                    val = (item as any)[col.accessorKey] ?? '';
                }
            } else {
                val = (item as any)[col.accessorKey] ?? '';
            }

            if (typeof val === 'string') {
                // ISO date → DD-MM-YYYY
                if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                    return `${val.slice(8, 10)}-${val.slice(5, 7)}-${val.slice(0, 4)}`;
                }
                if (val.trim() === '-' || val.trim() === 'N/A') {
                    return '';
                }
                // Convert formatted strings like "30,000" or "₹ 30,000" to actual numbers for Excel formulas
                const cleanStr = val.replace(/[₹\s,R]/g, '').trim();
                if (cleanStr !== '' && !isNaN(Number(cleanStr))) {
                    return Number(cleanStr);
                }
            }
            return val;
        };

        const headers = columns.map(c => resolveColumnLabel(c.header, settings.columnLabelOverrides));
        const rows = data.map(item => columns.map(col => getExcelValue(item, col)));

        // Add total row if table has totals enabled (i.e. tfoot would render)
        if (!hasTotalsRow && data.length > 0) {
            const totalRow = columns.map((col, idx) => {
                const totalVal = getColumnTotal(col.accessorKey as string);
                if (idx === 0 || col.accessorKey === 'memberNo' || col.accessorKey === 'id' || col.header.toLowerCase() === 'no.') {
                    return data.length;
                } else if (col.accessorKey === 'name' || col.accessorKey === 'monthName' || idx === 1) {
                    return 'एकूण (Total)';
                } else if (col.accessorKey === 'recoveryPercentage') {
                    const totalDisb = getColumnTotal('disbAmount');
                    const totalRepay = getColumnTotal('repayment');
                    const totalWaiver = getColumnTotal('waiver');
                    if (totalDisb && totalDisb > 0) {
                        const totalRepayVal = totalRepay || 0;
                        const totalWaiverVal = totalWaiver || 0;
                        return `${(((totalRepayVal + totalWaiverVal) / totalDisb) * 100).toFixed(2)}%`;
                    }
                    return '0.00%';
                } else if (totalVal !== null) {
                    return totalVal;
                }
                return '';
            });
            rows.push(totalRow);
        }

        const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Report");
        const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

        const fileName = `${title.replace(/\s+/g, '_')}_${format(new Date(), 'dd-MM-yyyy')}.xlsx`;
        downloadBlob(blob, fileName);
    };

    const handleShare = async () => {
        try {
            // Import Capacitor Share dynamically
            const { Share } = await import('@capacitor/share');
            const { Capacitor } = await import('@capacitor/core');

            const shareUrl = 'https://society-ilada1425.vercel.app' + window.location.hash;

            if (Capacitor.isNativePlatform()) {
                // Android/iOS: Use Capacitor Share
                await Share.share({
                    title: `Society Ilada - ${title}`,
                    text: `Check out the ${title} report.`,
                    url: shareUrl,
                    dialogTitle: 'Share Report'
                });
            } else {
                // Web: Use Web Share API if available
                if (navigator.share) {
                    await navigator.share({
                        title: `Society Ilada - ${title}`,
                        text: `Check out the ${title} report.`,
                        url: shareUrl,
                    });
                } else {
                    alert('Sharing is not supported on this device/browser.');
                }
            }
        } catch (error) {
            console.log('Error sharing:', error);
        }
    };

    return (
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 flex flex-col relative">
            {/* Header Controls */}
            <div className="p-3 border-b dark:border-slate-700 flex flex-col gap-2">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2">
                    <h2 className="text-base md:text-xl font-bold text-slate-800 dark:text-white shrink-0">{title}</h2>
                    
                    <div className="hidden md:flex gap-2 shrink-0">
                        {enableShare && (
                            <button onClick={handleShare} className="flex items-center gap-2 px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-lg hover:bg-indigo-100 transition text-sm font-medium">
                                <Share2 size={16} /> Share
                            </button>
                        )}
                        {enableExport && (
                            <button onClick={handleExportCSV} className="flex items-center gap-2 px-3 py-1.5 bg-green-50 dark:bg-green-900/40 text-green-600 dark:text-green-400 rounded-lg hover:bg-green-100 transition text-sm font-medium">
                                <Download size={16} /> CSV
                            </button>
                        )}
                    </div>
                </div>

                {enableDateFilter && (
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 bg-slate-50 dark:bg-slate-900 p-1.5 rounded-lg border dark:border-slate-700 w-full md:w-auto self-start">
                        <div className="relative flex items-center flex-1 sm:flex-initial min-w-[132px]">
                            <input
                                type="date"
                                value={startDate}
                                onChange={(e) => {
                                    setStartDate(e.target.value);
                                    if (onDateRangeChange) onDateRangeChange(e.target.value, endDate);
                                }}
                                aria-label="सुरुवातीची तारीख (From Date)"
                                className="date-input-with-custom-icon bg-transparent text-xs outline-none text-slate-700 dark:text-slate-200 w-full md:w-[140px] pr-7 pl-1.5 py-1 [color-scheme:light] dark:[color-scheme:dark]"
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
                                className="absolute right-0.5 p-1 rounded bg-blue-50 hover:bg-blue-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-blue-700 dark:text-blue-200 transition"
                                title="सुरुवातीची तारीख निवडा"
                                aria-label="सुरुवातीची तारीख कॅलेंडर उघडा"
                            >
                                <Calendar size={13} />
                            </button>
                        </div>
                        <span className="text-slate-400 text-xs font-bold">-</span>
                        <div className="relative flex items-center flex-1 sm:flex-initial min-w-[132px]">
                            <input
                                type="date"
                                value={endDate}
                                onChange={(e) => {
                                    setEndDate(e.target.value);
                                    if (onDateRangeChange) onDateRangeChange(startDate, e.target.value);
                                }}
                                aria-label="शेवटची तारीख (To Date)"
                                className="date-input-with-custom-icon bg-transparent text-xs outline-none text-slate-700 dark:text-slate-200 w-full md:w-[140px] pr-7 pl-1.5 py-1 [color-scheme:light] dark:[color-scheme:dark]"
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
                                className="absolute right-0.5 p-1 rounded bg-blue-50 hover:bg-blue-100 dark:bg-slate-700 dark:hover:bg-slate-600 text-blue-700 dark:text-blue-200 transition"
                                title="शेवटची तारीख निवडा"
                                aria-label="शेवटची तारीख कॅलेंडर उघडा"
                            >
                                <Calendar size={13} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Search Bar & Buttons Row - Unified single row on mobile! */}
                <div className="flex items-center gap-2 w-full">
                    {enableSearch && (
                        <SearchInput
                            placeholder="Search records..."
                            value={searchTerm}
                            onChangeValue={setSearchTerm}
                            containerClassName="flex-1"
                            inputClassName="w-full pl-8 pr-8 py-1.5 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 outline-none dark:text-white"
                            leftIconSize={14}
                            leftIconClassName="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                    )}

                    <div className="flex md:hidden gap-1.5 shrink-0">
                        {enableShare && (
                            <button
                                onClick={handleShare}
                                className="flex items-center gap-1.5 px-2 py-1.5 md:px-3 md:py-2 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-lg hover:bg-indigo-100 transition text-xs font-medium"
                                title="Share Report"
                            >
                                <Share2 size={14} />
                                <span className="hidden md:inline">Share</span>
                            </button>
                        )}
                        {enableExport && (
                            <button
                                onClick={handleExportCSV}
                                className="flex items-center gap-1.5 px-2 py-1.5 md:px-3 md:py-2 bg-green-50 dark:bg-green-900/40 text-green-600 dark:text-green-400 rounded-lg hover:bg-green-100 transition text-xs font-medium"
                                title="Export CSV"
                            >
                                <Download size={14} />
                                <span className="hidden md:inline">CSV</span>
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Table Content */}
            <div 
                ref={tableContainerRef}
                onScroll={handleScroll}
                className="flex-1 min-h-[340px] md:min-h-[420px] max-h-[72vh] overflow-auto custom-scrollbar relative"
            >
                <table className="w-full min-w-max text-left border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 z-10">
                        <tr>
                            {displayColumns.map((col, idx) => (
                                <th
                                    key={idx}
                                    onClick={() => handleSort(col.accessorKey as string)}
                                    className={`px-3 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap cursor-pointer select-none hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ${col.className || ''}`}
                                    style={{ width: col.width }}
                                >
                                    <div className="flex items-center gap-1">
                                        {resolveColumnLabel(col.header, settings.columnLabelOverrides)}
                                        {sortConfig?.key === col.accessorKey && (
                                            sortConfig.direction === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />
                                        )}
                                    </div>
                                </th>
                            ))}
                            {onDelete && <th className="px-3 py-2.5 w-16 sticky right-0 bg-slate-50 dark:bg-slate-900 shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.1)] dark:shadow-none"></th>}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {sortedData.length > 0 ? (
                            sortedData.map((item, rowIdx) => {
                                const linkedMember = hasLinkedMemberRows ? resolveMemberForRow(item) : null;
                                return (
                                    <tr
                                        key={rowIdx}
                                        onClick={() => onRowClick && onRowClick(item)}
                                        className={`
                    group hover:bg-blue-50/50 dark:hover:bg-blue-900/10 transition-colors
                    ${onRowClick ? 'cursor-pointer' : ''}
                  `}
                                    >
                                        {displayColumns.map((col, colIdx) => {
                                            const isNameCol = col.accessorKey === 'name' || col.accessorKey === 'memberDisplayName';
                                            const rawContent = col.render ? col.render(item) : (item as any)[col.accessorKey];

                                            if (isNameCol && linkedMember) {
                                                const rawNameStr = String((item as any)[col.accessorKey] ?? linkedMember.name ?? '').trim();
                                                const initial = rawNameStr.charAt(0);
                                                const subMemberNo = (item as any).memberNo ?? linkedMember.memberNo;
                                                const subVillage = (item as any).village || linkedMember.village || '';
                                                const colClass = col.className || '';
                                                const hasTextColor = /\btext-/.test(colClass);
                                                const needsDarkBlue = /\btext-blue-600\b/.test(colClass) && !/\bdark:text-/.test(colClass);

                                                return (
                                                    <td
                                                        key={colIdx}
                                                        className="px-3 py-2.5 text-sm whitespace-normal min-w-[175px] sm:min-w-[205px]"
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <div className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-sm sm:text-xs text-slate-600 dark:text-slate-200 shrink-0 overflow-hidden group-hover:bg-blue-600 group-hover:text-white transition-colors">
                                                                {linkedMember.photoUrl ? (
                                                                    <img src={linkedMember.photoUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                                                                ) : initial ? (
                                                                    <span>{initial}</span>
                                                                ) : (
                                                                    <User size={15} />
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className={`text-[15px] leading-snug ${hasTextColor ? '' : 'text-slate-800 dark:text-slate-100'} ${colClass} ${needsDarkBlue ? 'dark:text-blue-400' : ''}`}>
                                                                    {rawContent}
                                                                </div>
                                                                {(subMemberNo || subVillage) && (
                                                                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight mt-0.5 truncate">
                                                                        {subMemberNo && <span className="font-mono">#{subMemberNo}</span>}
                                                                        {subVillage && <span>{subMemberNo ? ' | ' : ''}{subVillage}</span>}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                );
                                            }

                                            return (
                                                <td
                                                    key={colIdx}
                                                    className={`px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300 ${isNameCol ? 'whitespace-normal min-w-[120px]' : 'whitespace-nowrap'} ${col.className || ''}`}
                                                >
                                                    {rawContent}
                                                </td>
                                            );
                                        })}

                                        {onDelete && (
                                            <td className="px-3 py-2.5 w-16 sticky right-0 bg-white dark:bg-slate-800 group-hover:bg-blue-50/50 dark:group-hover:bg-slate-800/50 shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.05)] dark:shadow-none transition-colors text-center">
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onDelete(item);
                                                    }}
                                                    className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition"
                                                    title="Delete Record"
                                                >
                                                    <Trash2 size={18} />
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                );
                            })
                        ) : (
                            <tr>
                                <td colSpan={displayColumns.length + (onDelete ? 1 : 0)} className="text-center p-8 text-slate-400">
                                    No records found matching your criteria.
                                </td>
                            </tr>
                        )}
                    </tbody>
                    {!hasTotalsRow && sortedData.length > 0 && (
                        <tfoot className="bg-slate-50 dark:bg-slate-900 border-t-2 border-slate-200 dark:border-slate-700 sticky bottom-0 z-10 font-bold text-slate-800 dark:text-white">
                            <tr>
                                {displayColumns.map((col, idx) => {
                                    const totalVal = getColumnTotal(col.accessorKey as string);
                                    let content: React.ReactNode = '';

                                    if (hideMemberNoCol && idx === 0 && (col.accessorKey === 'name' || col.accessorKey === 'memberDisplayName')) {
                                        content = `एकूण (${sortedData.length})`;
                                    } else if (idx === 0 || col.accessorKey === 'memberNo' || col.accessorKey === 'id' || col.header.toLowerCase() === 'no.') {
                                        content = `${sortedData.length}`;
                                    } else if (col.accessorKey === 'name' || col.accessorKey === 'memberDisplayName' || col.accessorKey === 'monthName' || (!hideMemberNoCol && !hideVillageCol && idx === 1)) {
                                        content = 'एकूण (Total)';
                                    } else if (col.accessorKey === 'recoveryPercentage') {
                                        const totalDisb = getColumnTotal('disbAmount');
                                        const totalRepay = getColumnTotal('repayment');
                                        const totalWaiver = getColumnTotal('waiver');
                                        if (totalDisb && totalDisb > 0) {
                                            const totalRepayVal = totalRepay || 0;
                                            const totalWaiverVal = totalWaiver || 0;
                                            content = `${(((totalRepayVal + totalWaiverVal) / totalDisb) * 100).toFixed(2)}%`;
                                        } else {
                                            content = '0.00%';
                                        }
                                    } else if (totalVal !== null) {
                                        content = totalVal.toLocaleString();
                                    }

                                    return (
                                        <td
                                            key={idx}
                                            className={`px-3 py-2.5 text-sm font-bold whitespace-nowrap ${col.className || ''}`}
                                        >
                                            {content}
                                        </td>
                                    );
                                })}
                                {onDelete && <td className="px-3 py-2.5 w-16 sticky right-0 bg-slate-50 dark:bg-slate-900 shadow-[-10px_0_15px_-3px_rgba(0,0,0,0.1)] dark:shadow-none"></td>}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>

            {/* Footer / Pagination */}
            <div className="px-3.5 py-2.5 border-t dark:border-slate-700 bg-slate-50 dark:bg-slate-900 rounded-b-xl text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                <span>Showing {sortedData.length} entries</span>
                <div className="flex items-center gap-3">
                    {showScroll && (
                        <button
                            type="button"
                            onClick={scrollToTop}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 font-bold transition print:hidden"
                            title="टेबलच्या वर जा (Scroll Table Top)"
                        >
                            <ArrowUp size={12} /> वर जा
                        </button>
                    )}
                    <span>{title} System Report</span>
                </div>
            </div>
        </div>
    );
}

export default ReportTable;
