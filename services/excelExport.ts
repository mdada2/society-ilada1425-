import * as XLSX from 'xlsx';
import XLSXStyle from 'xlsx-js-style';
import { Member, Transaction, PaddyDO, DispatchRecord } from '../types';
import { format } from 'date-fns';
import { compareLedgerPageAsc } from '../utils/reportExcelBuilders';

// ============================================================================
// EXCEL EXPORT SERVICE
// ============================================================================

// --- 1. Export Members to Excel (Import-compatible + styled + village summary) ---
export const exportMembersToExcel = (members: Member[], returnBlob: boolean = false): void | { blob: Blob, fileName: string } => {
    const sortedMembers = [...members].sort((a, b) => compareLedgerPageAsc(a.ledgerPageNo, b.ledgerPageNo, a.name, b.name));

    const headers = [
        'MemberNo',
        'Name',
        'NameEn',
        'Designation',
        'Gender',
        'Village',
        'MembershipDate',
        'Mobile',
        'Category',
        'DOB',
        'Aadhar',
        'FarmerId',
        'PaddyFarmerId',
        'FarmerType',
        'OriginalLoanPrincipal',
        'OriginalLoanDate',
        'LastLoanPrincipal',
        'LastPaymentDate',
        'LoanInterestDue',
        'TotalLoanDue',
        'LoanAccountNo',
        'LoanType',
        'BankAccountNo',
        'IFSCCode',
        'LandArea',
        'SavingsBalance',
        'ShareBalance',
        'FDBalance',
        'खाते पान क्र.'
    ];

    const TEXT_COLS = new Set([0, 7, 10, 11, 12, 20, 22, 23, 28]);
    const MONEY_COLS = new Set([14, 16, 18, 19, 25, 26, 27]);
    const LAND_COL = 24;

    const THIN_BORDER = {
        top: { style: 'thin', color: { rgb: 'CBD5E1' } },
        bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
        left: { style: 'thin', color: { rgb: 'CBD5E1' } },
        right: { style: 'thin', color: { rgb: 'CBD5E1' } }
    };

    const HEADER_STYLE = {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
        fill: { fgColor: { rgb: '1E293B' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: THIN_BORDER
    };

    const TOTAL_STYLE_BASE = {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F172A' } },
        fill: { fgColor: { rgb: 'FEF3C7' } },
        border: THIN_BORDER
    };

    const TITLE_STYLE = {
        font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: 'FFFFFF' } },
        fill: { fgColor: { rgb: '065F46' } },
        alignment: { horizontal: 'center', vertical: 'center' }
    };

    const aoa: (string | number)[][] = [headers];
    const villageMap = new Map<string, {
        village: string;
        count: number;
        land: number;
        principal: number;
        interest: number;
        savings: number;
        shares: number;
        fd: number;
    }>();

    sortedMembers.forEach(m => {
        const principal = Number(m.loanPrincipal) || 0;
        const interest = Number(m.loanInterestDue) || 0;
        const totalDue = Number((principal + interest).toFixed(2));
        const savings = Number(m.savingsBalance) || 0;
        const shares = Number(m.shareBalance) || 0;
        const fd = Number(m.fdBalance) || 0;
        const landNum = parseFloat(String(m.landArea || '0')) || 0;
        const farmerTypeLabel = m.farmerType === 'Large Farmer'
            ? 'मोठे कृषक'
            : m.farmerType === 'Small Farmer'
                ? 'लहान कृषक'
                : '';

        aoa.push([
            String(m.memberNo || ''),
            m.name || '',
            m.nameEn || '',
            m.designation || 'शेतकरी',
            m.gender || '',
            m.village || '',
            m.membershipDate || '',
            String(m.mobile || ''),
            m.category || '',
            m.dob || '',
            String(m.aadhar || ''),
            String(m.farmerId || ''),
            String(m.paddyFarmerId || ''),
            farmerTypeLabel,
            principal,
            m.originalLoanDate || '',
            principal,
            m.lastLoanCalculationDate || '',
            interest,
            totalDue,
            String(m.loanAccountNo || ''),
            m.loanType || '',
            String(m.bankAccountNo || ''),
            String(m.ifscCode || ''),
            landNum > 0 ? Number(landNum.toFixed(2)) : 0,
            savings,
            shares,
            fd,
            String(m.ledgerPageNo || '')
        ]);

        const vName = String(m.village || 'इतर').trim() || 'इतर';
        const vKey = vName.toLowerCase();
        const prev = villageMap.get(vKey) || {
            village: vName,
            count: 0,
            land: 0,
            principal: 0,
            interest: 0,
            savings: 0,
            shares: 0,
            fd: 0
        };
        prev.count += 1;
        prev.land += landNum;
        prev.principal += principal;
        prev.interest += interest;
        prev.savings += savings;
        prev.shares += shares;
        prev.fd += fd;
        villageMap.set(vKey, prev);
    });

    const wb = XLSXStyle.utils.book_new();
    const ws = XLSXStyle.utils.aoa_to_sheet(aoa);

    // Style header row
    for (let c = 0; c < headers.length; c += 1) {
        const hAddr = XLSXStyle.utils.encode_cell({ r: 0, c });
        if (ws[hAddr]) ws[hAddr].s = HEADER_STYLE;
    }

    // Style data rows + enforce Text (@) format on ID/Aadhar/Bank/Mobile columns
    for (let r = 1; r <= sortedMembers.length; r += 1) {
        const zebra = r % 2 === 0 ? 'F8FAFC' : undefined;
        for (let c = 0; c < headers.length; c += 1) {
            const addr = XLSXStyle.utils.encode_cell({ r, c });
            const cell = ws[addr];
            if (!cell) continue;
            if (TEXT_COLS.has(c)) {
                cell.t = 's';
                cell.v = String(cell.v ?? '');
                cell.z = '@';
                cell.s = {
                    font: { name: 'Calibri', sz: 10, color: { rgb: '0F172A' } },
                    alignment: { horizontal: 'center', vertical: 'center' },
                    border: THIN_BORDER,
                    numFmt: '@',
                    ...(zebra ? { fill: { fgColor: { rgb: zebra } } } : {})
                };
            } else if (MONEY_COLS.has(c)) {
                cell.s = {
                    font: { name: 'Calibri', sz: 10, bold: c === 19, color: { rgb: '0F172A' } },
                    alignment: { horizontal: 'right', vertical: 'center' },
                    border: THIN_BORDER,
                    numFmt: '#,##0.00',
                    ...(zebra ? { fill: { fgColor: { rgb: zebra } } } : {})
                };
            } else if (c === LAND_COL) {
                cell.s = {
                    font: { name: 'Calibri', sz: 10, color: { rgb: '0F172A' } },
                    alignment: { horizontal: 'right', vertical: 'center' },
                    border: THIN_BORDER,
                    numFmt: '0.00',
                    ...(zebra ? { fill: { fgColor: { rgb: zebra } } } : {})
                };
            } else {
                const isLeft = c === 1 || c === 2 || c === 5;
                cell.s = {
                    font: { name: 'Calibri', sz: 10, bold: c === 1, color: { rgb: '0F172A' } },
                    alignment: { horizontal: isLeft ? 'left' : 'center', vertical: 'center', wrapText: isLeft },
                    border: THIN_BORDER,
                    ...(zebra ? { fill: { fgColor: { rgb: zebra } } } : {})
                };
            }
        }
    }

    // Total row (leave MemberNo blank so Excel Import safely ignores this row if re-imported)
    const totalRowIdx = sortedMembers.length + 1;
    const hasRows = sortedMembers.length > 0;
    const lastDataRow = sortedMembers.length + 1; // 1-indexed Excel row
    for (let c = 0; c < headers.length; c += 1) {
        const colLetter = XLSXStyle.utils.encode_col(c);
        let cell: XLSXStyle.CellObject = { t: 's', v: '' };
        let align: 'left' | 'center' | 'right' = 'center';
        let numFmt: string | undefined;

        if (c === 1) {
            cell = { t: 's', v: `एकूण (${sortedMembers.length} सभासद)` };
            align = 'left';
        } else if (hasRows && (MONEY_COLS.has(c) || c === LAND_COL)) {
            cell = { t: 'n', f: `SUM(${colLetter}2:${colLetter}${lastDataRow})` };
            align = 'right';
            numFmt = c === LAND_COL ? '0.00' : '#,##0.00';
        } else if (MONEY_COLS.has(c) || c === LAND_COL) {
            cell = { t: 'n', v: 0 };
            align = 'right';
            numFmt = c === LAND_COL ? '0.00' : '#,##0.00';
        }

        ws[XLSXStyle.utils.encode_cell({ r: totalRowIdx, c })] = {
            ...cell,
            s: {
                ...TOTAL_STYLE_BASE,
                alignment: { horizontal: align, vertical: 'center' },
                ...(numFmt ? { numFmt } : {})
            }
        };
    }

    ws['!ref'] = XLSXStyle.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: totalRowIdx, c: headers.length - 1 } });
    ws['!rows'] = [{ hpt: 28 }];
    ws['!autofilter'] = { ref: `A1:${XLSXStyle.utils.encode_col(headers.length - 1)}${Math.max(1, totalRowIdx)}` };
    ws['!cols'] = [
        { wch: 11 }, // MemberNo
        { wch: 26 }, // Name
        { wch: 24 }, // NameEn
        { wch: 14 }, // Designation
        { wch: 9 },  // Gender
        { wch: 18 }, // Village
        { wch: 14 }, // MembershipDate
        { wch: 13 }, // Mobile
        { wch: 10 }, // Category
        { wch: 13 }, // DOB
        { wch: 15 }, // Aadhar
        { wch: 17 }, // FarmerId
        { wch: 19 }, // PaddyFarmerId
        { wch: 13 }, // FarmerType
        { wch: 18 }, // OriginalLoanPrincipal
        { wch: 15 }, // OriginalLoanDate
        { wch: 17 }, // LastLoanPrincipal
        { wch: 14 }, // LastPaymentDate
        { wch: 15 }, // LoanInterestDue
        { wch: 15 }, // TotalLoanDue
        { wch: 16 }, // LoanAccountNo
        { wch: 13 }, // LoanType
        { wch: 18 }, // BankAccountNo
        { wch: 13 }, // IFSCCode
        { wch: 11 }, // LandArea
        { wch: 14 }, // SavingsBalance
        { wch: 13 }, // ShareBalance
        { wch: 13 }, // FDBalance
        { wch: 13 }  // खाते पान क्र.
    ];

    XLSXStyle.utils.book_append_sheet(wb, ws, 'Members');

    // --- Sheet 2: गावनिहाय गोषवारा ---
    const villageRows = Array.from(villageMap.values()).sort((a, b) => a.village.localeCompare(b.village, 'mr'));
    const s2Headers = [
        'अ.क्र.',
        'गाव',
        'सभासद संख्या',
        'एकूण जमीन (एकर)',
        'कर्ज मुद्दल (₹)',
        'कर्ज व्याज (₹)',
        'एकूण कर्ज बाकी (₹)',
        'बचत (₹)',
        'हिस्से (₹)',
        'FD (₹)'
    ];
    const s2Title = `गावनिहाय सभासद व कर्ज-ठेव गोषवारा (${format(new Date(), 'dd-MM-yyyy')})`;
    const s2Aoa: (string | number)[][] = [[s2Title], [], s2Headers];
    villageRows.forEach((v, idx) => {
        s2Aoa.push([
            idx + 1,
            v.village,
            v.count,
            Number(v.land.toFixed(2)),
            Number(v.principal.toFixed(2)),
            Number(v.interest.toFixed(2)),
            Number((v.principal + v.interest).toFixed(2)),
            Number(v.savings.toFixed(2)),
            Number(v.shares.toFixed(2)),
            Number(v.fd.toFixed(2))
        ]);
    });

    const ws2 = XLSXStyle.utils.aoa_to_sheet(s2Aoa);
    ws2['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: s2Headers.length - 1 } }];
    for (let c = 0; c < s2Headers.length; c += 1) {
        ws2[XLSXStyle.utils.encode_cell({ r: 0, c })] = { t: 's', v: c === 0 ? s2Title : '', s: TITLE_STYLE };
        const hAddr = XLSXStyle.utils.encode_cell({ r: 2, c });
        if (ws2[hAddr]) ws2[hAddr].s = HEADER_STYLE;
    }

    for (let i = 0; i < villageRows.length; i += 1) {
        const rIdx = 3 + i;
        const zebra = i % 2 === 1 ? 'F8FAFC' : undefined;
        for (let c = 0; c < s2Headers.length; c += 1) {
            const addr = XLSXStyle.utils.encode_cell({ r: rIdx, c });
            if (!ws2[addr]) continue;
            ws2[addr].s = {
                font: { name: 'Calibri', sz: 10, bold: c === 1 || c === 6, color: { rgb: '0F172A' } },
                alignment: { horizontal: c === 0 ? 'center' : c === 1 ? 'left' : 'right', vertical: 'center' },
                border: THIN_BORDER,
                ...(c === 2 ? { numFmt: '#,##0' } : c === 3 ? { numFmt: '0.00' } : c >= 4 ? { numFmt: '#,##0.00' } : {}),
                ...(zebra ? { fill: { fgColor: { rgb: zebra } } } : {})
            };
        }
    }

    const s2TotalIdx = 3 + villageRows.length;
    const s2Has = villageRows.length > 0;
    const s2Last = 3 + villageRows.length; // 1-indexed Excel row
    for (let c = 0; c < s2Headers.length; c += 1) {
        const colLetter = XLSXStyle.utils.encode_col(c);
        let cell: XLSXStyle.CellObject = { t: 's', v: '' };
        let align: 'left' | 'center' | 'right' = 'right';
        let numFmt: string | undefined;
        if (c === 0) {
            align = 'center';
        } else if (c === 1) {
            cell = { t: 's', v: `एकूण (${villageRows.length} गावे)` };
            align = 'left';
        } else {
            cell = s2Has ? { t: 'n', f: `SUM(${colLetter}4:${colLetter}${s2Last})` } : { t: 'n', v: 0 };
            numFmt = c === 2 ? '#,##0' : c === 3 ? '0.00' : '#,##0.00';
        }
        ws2[XLSXStyle.utils.encode_cell({ r: s2TotalIdx, c })] = {
            ...cell,
            s: {
                ...TOTAL_STYLE_BASE,
                alignment: { horizontal: align, vertical: 'center' },
                ...(numFmt ? { numFmt } : {})
            }
        };
    }

    ws2['!ref'] = XLSXStyle.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: s2TotalIdx, c: s2Headers.length - 1 } });
    ws2['!rows'] = [{ hpt: 26 }, { hpt: 8 }, { hpt: 26 }];
    ws2['!autofilter'] = { ref: `A3:J${Math.max(3, s2TotalIdx)}` };
    ws2['!cols'] = [
        { wch: 7 },  // अ.क्र.
        { wch: 22 }, // गाव
        { wch: 14 }, // सभासद संख्या
        { wch: 15 }, // एकूण जमीन
        { wch: 16 }, // कर्ज मुद्दल
        { wch: 15 }, // कर्ज व्याज
        { wch: 18 }, // एकूण कर्ज बाकी
        { wch: 14 }, // बचत
        { wch: 14 }, // हिस्से
        { wch: 14 }  // FD
    ];

    XLSXStyle.utils.book_append_sheet(wb, ws2, 'गावनिहाय गोषवारा');

    const fileName = `Members_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx`;

    if (returnBlob) {
        const wbout = XLSXStyle.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        return { blob, fileName };
    }

    XLSXStyle.writeFile(wb, fileName);
};

// --- 2. Export Transactions to Excel ---
export const exportTransactionsToExcel = (
    transactions: Transaction[],
    members: Member[]
): void => {
    // Prepare data for Excel
    const data = transactions.map(t => {
        const member = members.find(m => m.id === t.memberId);
        return {
            'Date': format(new Date(t.date), 'dd-MM-yyyy'),
            'Transaction ID': t.id,
            'Member ID': t.memberId,
            'Member Name': member?.name || 'Unknown',
            'Type': t.type,
            'Account Type': t.accountType,
            'Amount': t.amount,
            'Details': t.details,
            'Payment Method': (t as any).paymentMethod || 'Cash'
        };
    });

    // Create workbook and worksheet
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);

    // Set column widths
    ws['!cols'] = [
        { wch: 12 }, // Date
        { wch: 15 }, // Transaction ID
        { wch: 12 }, // Member ID
        { wch: 25 }, // Member Name
        { wch: 10 }, // Type
        { wch: 15 }, // Account Type
        { wch: 12 }, // Amount
        { wch: 40 }, // Details
        { wch: 15 }  // Payment Method
    ];

    // Add worksheet to workbook
    XLSX.utils.book_append_sheet(wb, ws, 'Transactions');

    // Generate filename with timestamp
    const filename = `Transactions_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx`;

    // Write file
    XLSX.writeFile(wb, filename);
};

// --- 3. Export Loans to Excel ---
export const exportLoansToExcel = (members: Member[]): void => {
    // Filter members with loans
    const membersWithLoans = members.filter(m => (m.loanPrincipal || 0) > 0);

    // Prepare data for Excel
    const data = membersWithLoans.map(m => ({
        'Member ID': m.id,
        'Name': m.name,
        'Mobile': m.mobile,
        'Village': m.village,
        'Loan Principal': m.loanPrincipal || 0,
        'Interest Due': m.loanInterestDue || 0,
        'Total Outstanding': (m.loanPrincipal || 0) + (m.loanInterestDue || 0),
        'Loan Date': (m as any).loanDate ? format(new Date((m as any).loanDate), 'dd-MM-yyyy') : '',
        'Interest Rate': (m as any).loanInterestRate ? `${(m as any).loanInterestRate}%` : '12%',
        'Status': (m as any).status || 'Active'
    }));

    // Create workbook and worksheet
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);

    // Set column widths
    ws['!cols'] = [
        { wch: 12 }, // Member ID
        { wch: 25 }, // Name
        { wch: 12 }, // Mobile
        { wch: 20 }, // Village
        { wch: 15 }, // Loan Principal
        { wch: 15 }, // Interest Due
        { wch: 18 }, // Total Outstanding
        { wch: 12 }, // Loan Date
        { wch: 15 }, // Interest Rate
        { wch: 10 }  // Status
    ];

    // Add worksheet to workbook
    XLSX.utils.book_append_sheet(wb, ws, 'Loans');

    // Generate filename with timestamp
    const filename = `Loans_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx`;

    // Write file
    XLSX.writeFile(wb, filename);
};

// --- 4. Export Financial Report to Excel ---
export const exportFinancialReportToExcel = (
    members: Member[],
    transactions: Transaction[]
): void => {
    const wb = XLSX.utils.book_new();

    // Summary Sheet
    const summaryData = [
        { 'Metric': 'Total Members', 'Value': members.length },
        { 'Metric': 'Active Members', 'Value': members.filter(m => (m as any).status === 'Active').length },
        { 'Metric': 'Total Savings', 'Value': members.reduce((sum, m) => sum + (m.savingsBalance || 0), 0) },
        { 'Metric': 'Total Shares', 'Value': members.reduce((sum, m) => sum + (m.shareBalance || 0), 0) },
        { 'Metric': 'Total Loan Principal', 'Value': members.reduce((sum, m) => sum + (m.loanPrincipal || 0), 0) },
        { 'Metric': 'Total Interest Due', 'Value': members.reduce((sum, m) => sum + (m.loanInterestDue || 0), 0) },
        { 'Metric': 'Total Transactions', 'Value': transactions.length },
        { 'Metric': 'Total Credits', 'Value': transactions.filter(t => t.type === 'Credit').reduce((sum, t) => sum + t.amount, 0) },
        { 'Metric': 'Total Debits', 'Value': transactions.filter(t => t.type === 'Debit').reduce((sum, t) => sum + t.amount, 0) }
    ];

    const summaryWs = XLSX.utils.json_to_sheet(summaryData);
    summaryWs['!cols'] = [{ wch: 25 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary');

    // Members by Village Sheet
    const villageStats: { [key: string]: number } = {};
    members.forEach(m => {
        villageStats[m.village] = (villageStats[m.village] || 0) + 1;
    });

    const villageData = Object.entries(villageStats).map(([village, count]) => ({
        'Village': village,
        'Members': count,
        'Percentage': ((count / members.length) * 100).toFixed(2) + '%'
    }));

    const villageWs = XLSX.utils.json_to_sheet(villageData);
    villageWs['!cols'] = [{ wch: 25 }, { wch: 12 }, { wch: 15 }];
    XLSX.utils.book_append_sheet(wb, villageWs, 'By Village');

    // Account Type Breakdown Sheet
    const accountBreakdown = [
        {
            'Account Type': 'Savings',
            'Total Transactions': transactions.filter(t => t.accountType === 'Savings').length,
            'Total Amount': transactions.filter(t => t.accountType === 'Savings').reduce((sum, t) => sum + t.amount, 0)
        },
        {
            'Account Type': 'Loan',
            'Total Transactions': transactions.filter(t => t.accountType === 'Loan').length,
            'Total Amount': transactions.filter(t => t.accountType === 'Loan').reduce((sum, t) => sum + t.amount, 0)
        },
        {
            'Account Type': 'Share',
            'Total Transactions': transactions.filter(t => (t.accountType as string) === 'Share').length,
            'Total Amount': transactions.filter(t => (t.accountType as string) === 'Share').reduce((sum, t) => sum + t.amount, 0)
        }
    ];

    const accountWs = XLSX.utils.json_to_sheet(accountBreakdown);
    accountWs['!cols'] = [{ wch: 20 }, { wch: 20 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, accountWs, 'Account Breakdown');

    // Generate filename with timestamp
    const filename = `Financial_Report_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx`;

    // Write file
    XLSX.writeFile(wb, filename);
};

// --- 5. Export Custom Data to Excel ---
export const exportCustomDataToExcel = (
    data: any[],
    sheetName: string,
    filename?: string
): void => {
    if (data.length === 0) {
        console.warn('No data to export');
        return;
    }

    // Create workbook and worksheet
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);

    // Auto-size columns based on content
    const colWidths = Object.keys(data[0]).map(key => ({
        wch: Math.max(key.length, 15)
    }));
    ws['!cols'] = colWidths;

    // Add worksheet to workbook
    XLSX.utils.book_append_sheet(wb, ws, sheetName);

    // Generate filename
    const finalFilename = filename || `Export_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx`;

    // Write file
    XLSX.writeFile(wb, finalFilename);
};

// --- 6. Export Dispatch Records to Excel ---
export const exportDispatchesToExcel = (dispatches: any[]): void => {
    if (dispatches.length === 0) return;

    const data = dispatches.map(d => ({
        'Date': d.date,
        'Season': d.season || '',
        'Mill Name': d.millName,
        'D.O. No': d.doNumber || '',
        'T.P. No': d.tpNumber || '',
        'Truck No': d.truckNumber,
        'Driver Name': d.driverName || '',
        'Storage': d.storageSource,
        'Bags': d.bags,
        'Weight': d.weight,
        'New Bags': d.newBagsUsed,
        'Old Bags': d.oldBagsUsed,
        'Used Once': d.usedOnceBagsUsed
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);

    ws['!cols'] = [
        { wch: 12 }, // Date
        { wch: 12 }, // Season
        { wch: 25 }, // Mill Name
        { wch: 15 }, // D.O. No
        { wch: 15 }, // T.P. No
        { wch: 15 }, // Truck No
        { wch: 18 }, // Driver Name
        { wch: 15 }, // Storage
        { wch: 10 }, // Bags
        { wch: 10 }, // Weight
        { wch: 10 }, // New Bags
        { wch: 10 }, // Old Bags
        { wch: 10 }  // Used Once
    ];

    XLSX.utils.book_append_sheet(wb, ws, 'Dispatches');
    const filename = `Dispatches_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx`;
    XLSX.writeFile(wb, filename);
};

// --- 7. Export D.O. Summary to Excel ---
export const exportPaddyDOsToExcel = (paddyDOs: PaddyDO[], dispatches: DispatchRecord[]): void => {
    if (paddyDOs.length === 0) return;

    const data = paddyDOs.map(d => {
        // Calculate dynamic stats
        const seasonDispatches = dispatches.filter(dispatch => 
            dispatch.season === d.season && 
            (dispatch.doNumber || '').toUpperCase().trim() === d.doNumber.toUpperCase().trim()
        );
        
        const dispatchedBags = seasonDispatches.reduce((sum, curr) => sum + (Number(curr.bags) || 0), 0);
        const dispatchedWeight = seasonDispatches.reduce((sum, curr) => sum + (Number(curr.weight) || 0), 0);
        
        // Sum up bag types used for this D.O.
        const newBagsUsed = seasonDispatches.reduce((sum, curr) => sum + (Number(curr.newBagsUsed) || 0), 0);
        const oldBagsUsed = seasonDispatches.reduce((sum, curr) => sum + (Number(curr.oldBagsUsed) || 0), 0);
        const usedOnceBagsUsed = seasonDispatches.reduce((sum, curr) => sum + (Number(curr.usedOnceBagsUsed) || 0), 0);

        const balanceBags = Math.max(0, d.approvedBags - dispatchedBags);
        const balanceWeight = Math.max(0, d.approvedWeight - dispatchedWeight);
        const completionPct = d.approvedBags > 0 ? `${Math.min(100, Math.round((dispatchedBags / d.approvedBags) * 100))}%` : '0%';

        return {
            'D.O. Date': d.date,
            'Season': d.season,
            'D.O. Number': d.doNumber,
            'Mill Name': d.millName,
            'Approved Bags': d.approvedBags,
            'Approved Weight (Qtl)': d.approvedWeight,
            'Dispatched Bags (Total)': dispatchedBags,
            'Dispatched Weight (Total Qtl)': dispatchedWeight,
            'New Bags (नवीन पोते)': newBagsUsed,
            'Old Bags (जुने पोते)': oldBagsUsed,
            'Used Once Bags (एकदा वापरलेले)': usedOnceBagsUsed,
            'Balance Bags': balanceBags,
            'Balance Weight (Qtl)': balanceWeight,
            'Completion Rate': completionPct
        };
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);

    ws['!cols'] = [
        { wch: 12 }, // D.O. Date
        { wch: 12 }, // Season
        { wch: 15 }, // D.O. Number
        { wch: 25 }, // Mill Name
        { wch: 15 }, // Approved Bags
        { wch: 20 }, // Approved Weight (Qtl)
        { wch: 20 }, // Dispatched Bags (Total)
        { wch: 25 }, // Dispatched Weight (Total Qtl)
        { wch: 20 }, // New Bags (नवीन पोते)
        { wch: 20 }, // Old Bags (जुने पोते)
        { wch: 25 }, // Used Once Bags (एकदा वापरलेले)
        { wch: 15 }, // Balance Bags
        { wch: 20 }, // Balance Weight (Qtl)
        { wch: 15 }  // Completion Rate
    ];

    XLSX.utils.book_append_sheet(wb, ws, 'DO_Summary');
    const filename = `DO_Summary_${format(new Date(), 'yyyy-MM-dd_HHmmss')}.xlsx`;
    XLSX.writeFile(wb, filename);
};

// --- 8. Get Export Summary ---
export const getExportSummary = (): string => {
    return `
📊 **Excel Export Available**

**Available Exports:**
• Members - Complete member list with balances
• Transactions - All transaction history
• Loans - Outstanding loan details
• Financial Report - Multi-sheet summary report

**Commands:**
• \`/export members\` - Export all members
• \`/export transactions\` - Export transactions
• \`/export loans\` - Export loan details
• \`/export report\` - Export financial report

**File Format:** .xlsx (Microsoft Excel)
**Location:** Downloads folder
**Includes:** Headers, formatting, auto-sized columns

💡 Files are timestamped for easy tracking.
  `.trim();
};
