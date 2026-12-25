
import React, { useMemo, useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Users, UserCheck, AlertTriangle, TrendingUp, Wallet, BarChart3, PieChart as PieChartIcon, Activity, Landmark, ShoppingBag, ArrowUpRight, ArrowDownRight, IndianRupee, ChevronRight, ArrowLeft, Receipt } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
    BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
    PieChart, Pie, Legend, AreaChart, Area, CartesianGrid
} from 'recharts';
import { format } from 'date-fns';
import { TransactionType } from '../types';
import { computePaddyStockSummary } from '../utils/paddyStockUtils';
import { applyPaddyStockShifts } from '../utils/paddyStockShiftUtils';
import { computeCashInHand } from '../utils/bankAuditUtils';
import { isExpenseTransaction } from '../utils/expenseStatementUtils';
import {
    computeDashboardAlerts,
    computeLast7DaysTrend,
    getBackupReminderStatus,
    getRecentTransactions,
    normalizeDashboardStyle
} from '../utils/dashboardUtils';
import ModernDashboard from '../components/ModernDashboard';
import CompactDashboard from '../components/CompactDashboard';

const Dashboard = () => {
    const {
        members,
        transactions,
        societyBanks,
        paddyPurchases,
        paddySeasons,
        getActiveSeason,
        dispatches,
        inventoryAdjustments,
        auditNotes,
        paddyNotices,
        paddyTokens,
        settings
    } = useApp();
    const navigate = useNavigate();
    const [paddySeasonFilter, setPaddySeasonFilter] = useState<string>('active');

    // Warning logic if current date exceeds settings financialYearEnd
    const showFYWarning = useMemo(() => {
        if (!settings?.financialYearEnd) return false;
        const todayStr = format(new Date(), 'yyyy-MM-dd');
        return todayStr > settings.financialYearEnd;
    }, [settings?.financialYearEnd]);

    // Persist chart selection
    const [chartType, setChartType] = useState<string>(() => {
        return localStorage.getItem('dashboard_chart_type') || 'bar';
    });

    useEffect(() => {
        localStorage.setItem('dashboard_chart_type', chartType);
    }, [chartType]);

    const stats = useMemo(() => {
        const totalMembers = members.length;
        const activeMembers = members.filter(m => m.isActive).length;
        const outstandingLoans = members.filter(m => m.loanPrincipal > 0).length;
        const loansGiven = members.reduce((sum, m) => sum + m.loanPrincipal, 0);
        // Deposits include Savings and FDs
        const deposits = members.reduce((sum, m) => sum + m.savingsBalance + m.fdBalance, 0);
        const shareCapital = members.reduce((sum, m) => sum + m.shareBalance, 0);

        const today = format(new Date(), 'yyyy-MM-dd');
        const todaysTrans = transactions.filter(t => t.date === today);
        const todayCollection = todaysTrans
            .filter(t => {
                if (t.isGovtWaiver || t.isInternalBankTransfer) return false;
                if (t.accountType === 'BankTransfer' && !isExpenseTransaction(t)) {
                    return t.type === TransactionType.DEBIT; // Withdrawal increases cash
                }
                return t.type === TransactionType.CREDIT && !t.bankId;
            })
            .reduce((sum, t) => sum + t.amount, 0);
        const todayExpense = todaysTrans
            .filter(t => {
                if (t.isGovtWaiver || t.isInternalBankTransfer) return false;
                if (t.accountType === 'BankTransfer' && !isExpenseTransaction(t)) {
                    return t.type === TransactionType.CREDIT; // Deposit reduces cash
                }
                return t.type === TransactionType.DEBIT && !t.bankId;
            })
            .reduce((sum, t) => sum + t.amount, 0);

        const cashInHand = computeCashInHand(transactions);

        // Bank Stats
        const totalBankBalance = societyBanks.reduce((sum, b) => sum + b.balance, 0);

        return {
            totalMembers, activeMembers, outstandingLoans, loansGiven, deposits, shareCapital,
            todayCollection, todayExpense, cashInHand, totalBankBalance
        };
    }, [members, transactions, societyBanks]);

    const activeSeason = getActiveSeason();
    const activeSeasonCode = activeSeason?.code || '';

    // Dynamic Paddy Calculations for Selected Season
    const paddyStats = useMemo(() => {
        let targetSeasonCode = paddySeasonFilter;
        if (paddySeasonFilter === 'active') {
            targetSeasonCode = activeSeasonCode;
        }

        const filteredPurchases = targetSeasonCode === 'all'
            ? paddyPurchases
            : paddyPurchases.filter(p => p.season === targetSeasonCode);

        const filteredDispatches = targetSeasonCode === 'all'
            ? dispatches
            : dispatches.filter(d => d.season === targetSeasonCode);

        const weight = filteredPurchases.reduce((sum, p) => sum + (p.newWeight || 0) + (p.oldWeight || 0) + (p.usedOnceWeight || 0), 0);
        const bags = filteredPurchases.reduce((sum, p) => sum + (p.newBags || 0) + (p.oldBags || 0) + (p.usedOnceBags || 0), 0);

        const dispatchWeight = filteredDispatches.reduce((sum, d) => sum + (d.weight || 0), 0);
        const dispatchBags = filteredDispatches.reduce((sum, d) => sum + (d.bags || 0), 0);

        const stockSummary = computePaddyStockSummary({
            paddyPurchases,
            dispatches,
            inventoryAdjustments,
            paddySeasons,
            seasonCode: targetSeasonCode || 'all',
        });

        const shifted = applyPaddyStockShifts(
            {
                godown: Math.max(0, stockSummary.godown.bags),
                shed: Math.max(0, stockSummary.shed.bags),
                open: Math.max(0, stockSummary.open.bags)
            },
            settings?.paddySettings?.stockShifts,
            targetSeasonCode || 'all',
            settings?.paddySettings?.bagWeightQtl || 0.4
        );

        return {
            weight,
            bags,
            dispatchWeight,
            dispatchBags,
            stockBags: Math.max(0, bags + stockSummary.adjustmentTotal.bags - dispatchBags),
            stockWeight: Math.max(0, weight + stockSummary.adjustmentTotal.weight - dispatchWeight),
            godownBags: shifted.godown,
            shedBags: shifted.shed,
            openBags: shifted.open
        };
    }, [paddyPurchases, dispatches, inventoryAdjustments, paddySeasons, paddySeasonFilter, activeSeasonCode, settings?.paddySettings?.stockShifts, settings?.paddySettings?.bagWeightQtl]);

    const trend7Days = useMemo(
        () => computeLast7DaysTrend(transactions),
        [transactions]
    );

    const alerts = useMemo(
        () =>
            computeDashboardAlerts({
                members,
                auditNotes: auditNotes || [],
                paddyNotices: paddyNotices || [],
                paddyTokens: paddyTokens || [],
                seasonCode: activeSeasonCode || 'all'
            }),
        [members, auditNotes, paddyNotices, paddyTokens, activeSeasonCode]
    );

    const recentTransactions = useMemo(
        () => getRecentTransactions(transactions, 5),
        [transactions]
    );

    const backupStatus = useMemo(
        () => getBackupReminderStatus(settings?.lastBackupDate),
        [settings?.lastBackupDate]
    );

    const dashboardStyle = normalizeDashboardStyle(settings?.dashboardStyle);
    const fyStartYear = settings?.financialYearStart ? settings.financialYearStart.slice(0, 4) : '';
    const fyEndYear = settings?.financialYearEnd ? settings.financialYearEnd.slice(2, 4) : '';
    const fyLabel = fyStartYear && fyEndYear ? `FY ${fyStartYear}-${fyEndYear}` : 'FY';
    const fyRangeText = `${settings?.financialYearStart ? format(new Date(settings.financialYearStart), 'dd-MM-yyyy') : ''} ते ${settings?.financialYearEnd ? format(new Date(settings.financialYearEnd), 'dd-MM-yyyy') : ''}`;

    // Enhanced Chart Data
    const chartData = [
        { name: 'Loans Given', value: stats.loansGiven, color: '#ef4444' }, // Red
        { name: 'Deposits', value: stats.deposits, color: '#10b981' }, // Emerald
        { name: 'Shares', value: stats.shareCapital, color: '#3b82f6' }, // Blue
        { name: 'Cash', value: stats.cashInHand, color: '#f59e0b' }, // Amber
        { name: 'Bank Bal', value: stats.totalBankBalance, color: '#8b5cf6' }, // Violet
    ];

    const renderChart = () => {
        const renderActiveChart = () => {
            switch (chartType) {
                case 'pie':
                    return (
                        <PieChart>
                            <Pie
                                data={chartData}
                                cx="50%"
                                cy="50%"
                                innerRadius={60}
                                outerRadius={80}
                                paddingAngle={5}
                                dataKey="value"
                            >
                                {chartData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={entry.color} />
                                ))}
                            </Pie>
                            <Tooltip
                                contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '8px' }}
                                itemStyle={{ color: '#f8fafc' }}
                                formatter={(value: number) => `₹${value.toLocaleString()}`}
                            />
                            <Legend verticalAlign="bottom" height={36} iconType="circle" />
                        </PieChart>
                    );
                case 'area':
                    return (
                        <AreaChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                            <defs>
                                <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8} />
                                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 12 }} />
                            <YAxis stroke="#94a3b8" tick={{ fontSize: 12 }} tickFormatter={(val) => `₹${val / 1000}k`} />
                            <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
                            <Tooltip
                                contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '8px' }}
                                itemStyle={{ color: '#f8fafc' }}
                                formatter={(value: number) => `₹${value.toLocaleString()}`}
                            />
                            <Area type="monotone" dataKey="value" stroke="#3b82f6" fillOpacity={1} fill="url(#colorValue)" />
                        </AreaChart>
                    );
                default: // 'bar'
                    return (
                        <BarChart data={chartData} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                            <XAxis type="number" hide />
                            <YAxis dataKey="name" type="category" width={100} tick={{ fill: '#94a3b8', fontSize: 12 }} />
                            <Tooltip
                                cursor={{ fill: 'transparent' }}
                                contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '8px' }}
                                itemStyle={{ color: '#f8fafc' }}
                                formatter={(value: number) => `₹${value.toLocaleString()}`}
                            />
                            <Bar dataKey="value" barSize={30} radius={[0, 4, 4, 0]}>
                                {chartData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={entry.color} />
                                ))}
                            </Bar>
                        </BarChart>
                    );
            }
        };

        return (
            <div className="w-full h-full min-w-0">
                <ResponsiveContainer width="100%" height={288} minWidth={0} initialDimension={{ width: 400, height: 288 }}>
                    {renderActiveChart()}
                </ResponsiveContainer>
            </div>
        );
    };

    const sharedProps = {
        societyName: settings?.societyName || 'Society Ilada',
        fyLabel,
        showFYWarning,
        fyRangeText,
        stats,
        paddySeasonFilter,
        setPaddySeasonFilter,
        activeSeasonCode,
        paddySeasons,
        paddyStats,
        godownCapacity: settings?.paddySettings?.godownCapacity || 10000,
        shedCapacity: settings?.paddySettings?.shedCapacity || 5000,
        societyBanks,
        chartData,
        trend7Days,
        alerts,
        recentTransactions,
        backupStatus
    };

    if (dashboardStyle === 'modern') {
        return <ModernDashboard {...sharedProps} />;
    }

    if (dashboardStyle === 'compact') {
        return <CompactDashboard {...sharedProps} />;
    }

    return (
        <div className="p-4 pt-1 md:p-6 pb-28 bg-ios-gray-50 dark:bg-black min-h-screen">
            {/* Print Only Header */}
            <div className="hidden print:block text-center mb-2 border-b-2 border-black pb-4">
                <h1 className="text-3xl font-bold text-black">Society Ilada</h1>
                <p className="text-slate-600">Dashboard Status Report</p>
                <p className="text-sm mt-1">Date: {format(new Date(), 'dd-MM-yyyy')}</p>
            </div>

            <div className="flex justify-between items-center mb-2 print:hidden">
                <div className="flex items-center gap-3">
                    <h2 className="text-3xl font-bold text-ios-gray-900 dark:text-white">Dashboard</h2>
                </div>
                <span className="text-xs font-semibold text-ios-gray-500 bg-ios-gray-100 dark:bg-ios-gray-800 px-3 py-1.5 rounded-ios">{format(new Date(), 'dd MMM yyyy')}</span>
            </div>

            {/* Financial Year Update Warning Alert */}
            {showFYWarning && (
                <div className="mb-4 p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-2xl flex items-start gap-3 shadow-sm print:hidden">
                    <AlertTriangle className="text-amber-500 shrink-0 mt-0.5" size={20} />
                    <div className="flex-1">
                        <h4 className="text-sm font-bold text-amber-800 dark:text-amber-400">
                            कृपया लक्ष द्या: नवीन आर्थिक वर्ष (Financial Year) सुरू झाले आहे!
                        </h4>
                        <p className="text-xs text-amber-700 dark:text-amber-300/80 mt-1 leading-relaxed">
                            सध्याचे आर्थिक वर्ष <strong>{settings?.financialYearStart ? format(new Date(settings.financialYearStart), 'dd-MM-yyyy') : ''} ते {settings?.financialYearEnd ? format(new Date(settings.financialYearEnd), 'dd-MM-yyyy') : ''}</strong> असे सेट आहे. नवीन नोंदी व व्याज अचूक राहण्यासाठी कृपया Settings मध्ये जाऊन नवीन आर्थिक वर्ष बदल (Update) करा.
                        </p>
                        <div className="mt-3">
                            <Link to="/settings" className="inline-flex items-center gap-1 text-xs font-black text-amber-900 dark:text-amber-400 bg-amber-200/50 hover:bg-amber-200 dark:bg-amber-950/50 dark:hover:bg-amber-950 px-3 py-1.5 rounded-lg transition-colors">
                                Settings मध्ये जा <ChevronRight size={14} />
                            </Link>
                        </div>
                    </div>
                </div>
            )}

            {/* Main Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-2 print:grid-cols-2 print:gap-4">
                {/* Members */}
                <Link to="/members" className="ios-card p-5 rounded-ios-xl hover:shadow-ios-md transition-all duration-200 ios-touch group relative overflow-hidden">
                    <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity"><Users size={80} /></div>
                    <p className="text-xs font-semibold text-ios-gray-500 dark:text-ios-gray-400 mb-2">Total Members</p>
                    <div className="flex items-baseline gap-2">
                        <h3 className="text-3xl font-bold text-ios-gray-900 dark:text-white">{stats.totalMembers}</h3>
                        <span className="ios-badge text-ios-green bg-ios-green/10">{stats.activeMembers} Active</span>
                    </div>
                </Link>

                {/* Cash in Hand */}
                <div className="ios-card p-5 rounded-ios-xl hover:shadow-ios-md transition-all duration-200 group relative overflow-hidden">
                    <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity"><Wallet size={80} /></div>
                    <p className="text-xs font-semibold text-ios-gray-500 dark:text-ios-gray-400 mb-2">Cash In Hand</p>
                    <h3 className="text-3xl font-bold text-ios-orange">₹{stats.cashInHand.toLocaleString()}</h3>
                    <div className="flex gap-3 mt-2">
                        <div className="flex items-center gap-1 text-[10px] font-semibold text-ios-green"><ArrowUpRight size={12} /> ₹{stats.todayCollection.toLocaleString()}</div>
                        <div className="flex items-center gap-1 text-[10px] font-semibold text-ios-red"><ArrowDownRight size={12} /> ₹{stats.todayExpense.toLocaleString()}</div>
                    </div>
                </div>

                {/* Total Bank Balance (New) */}
                <Link to="/bank-audit" className="ios-card p-5 rounded-ios-xl hover:shadow-ios-md transition-all duration-200 ios-touch group relative overflow-hidden">
                    <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity"><Landmark size={80} /></div>
                    <p className="text-xs font-semibold text-ios-gray-500 dark:text-ios-gray-400 mb-2">Bank Balance</p>
                    <h3 className="text-3xl font-bold text-ios-indigo">₹{stats.totalBankBalance.toLocaleString()}</h3>
                    <p className="text-xs text-ios-gray-400 mt-1 font-medium">{societyBanks.length} Accounts</p>
                </Link>

                {/* Outstanding Loans */}
                <Link to="/reports" className="ios-card p-5 rounded-ios-xl hover:shadow-ios-md transition-all duration-200 ios-touch group relative overflow-hidden">
                    <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity"><AlertTriangle size={80} /></div>
                    <p className="text-xs font-semibold text-ios-gray-500 dark:text-ios-gray-400 mb-2">Active Loans</p>
                    <h3 className="text-3xl font-bold text-ios-red">{stats.outstandingLoans}</h3>
                    <p className="text-xs text-ios-gray-400 mt-1 font-medium">₹{(stats.loansGiven / 100000).toFixed(2)}L Disbursed</p>
                </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {/* Main Chart Section */}
                <div className="lg:col-span-2 ios-card p-6 rounded-ios-2xl min-w-0 print:border-black print:shadow-none">
                    <div className="flex justify-between items-center mb-2">
                        <h3 className="text-lg font-semibold text-ios-gray-900 dark:text-white flex items-center gap-2">
                            {chartType === 'bar' && <BarChart3 size={20} className="text-ios-blue" />}
                            {chartType === 'pie' && <PieChartIcon size={20} className="text-ios-blue" />}
                            {chartType === 'area' && <Activity size={20} className="text-ios-blue" />}
                            Financial Overview
                        </h3>
                        <div className="ios-segmented print:hidden">
                            <button
                                onClick={() => setChartType('bar')}
                                className={`px-3 py-1.5 text-xs font-semibold rounded-ios transition-all ${chartType === 'bar' ? 'bg-white dark:bg-ios-gray-900 text-ios-blue shadow-ios' : 'text-ios-gray-600 dark:text-ios-gray-400'}`}
                            >
                                Bar
                            </button>
                            <button
                                onClick={() => setChartType('pie')}
                                className={`px-3 py-1.5 text-xs font-semibold rounded-ios transition-all ${chartType === 'pie' ? 'bg-white dark:bg-ios-gray-900 text-ios-blue shadow-ios' : 'text-ios-gray-600 dark:text-ios-gray-400'}`}
                            >
                                Pie
                            </button>
                            <button
                                onClick={() => setChartType('area')}
                                className={`px-3 py-1.5 text-xs font-semibold rounded-ios transition-all ${chartType === 'area' ? 'bg-white dark:bg-ios-gray-900 text-ios-blue shadow-ios' : 'text-ios-gray-600 dark:text-ios-gray-400'}`}
                            >
                                Area
                            </button>
                        </div>
                    </div>

                    <div className="h-72 w-full" style={{ minWidth: 0 }}>
                        {renderChart()}
                    </div>
                </div>

                {/* Side Widgets Column */}
                <div className="space-y-6">

                    {/* Paddy Stats Widget */}
                    <div className="block bg-gradient-to-br from-green-50 to-emerald-100 dark:from-slate-800 dark:to-emerald-900/20 p-5 rounded-2xl border border-green-200 dark:border-emerald-800 relative overflow-hidden group shadow-sm">
                        <div className="absolute right-0 bottom-0 p-2 opacity-5 pointer-events-none"><ShoppingBag size={100} /></div>
                        
                        <div className="flex justify-between items-center mb-3">
                            <h4 className="text-xs font-black text-green-800 dark:text-green-400 uppercase tracking-wider flex items-center gap-1">
                                <ShoppingBag size={14} /> Paddy Procurement
                            </h4>
                            <select
                                value={paddySeasonFilter}
                                onChange={(e) => setPaddySeasonFilter(e.target.value)}
                                className="px-2 py-0.5 border border-green-300 dark:border-emerald-800 rounded bg-white dark:bg-slate-800 text-slate-800 dark:text-white text-[10px] font-extrabold outline-none focus:ring-1 focus:ring-green-500 relative z-10"
                            >
                                <option value="active">सध्याचा हंगाम ({activeSeasonCode || 'Active'})</option>
                                <option value="all">सर्व हंगाम (All)</option>
                                {paddySeasons.map(s => (
                                    <option key={s.id} value={s.code}>{s.code} - {s.name}</option>
                                ))}
                            </select>
                        </div>
                        
                        {/* Bags Breakdown Grid */}
                        <div className="grid grid-cols-5 gap-1 mb-4 text-center border-b border-green-200 dark:border-emerald-800/50 pb-3">
                            <div className="col-span-2">
                                <p className="text-xl font-black text-slate-800 dark:text-white">{paddyStats.bags}</p>
                                <p className="text-[9px] font-bold text-slate-500 uppercase tracking-tight">खरेदी (Bags)</p>
                            </div>
                            <div className="w-px bg-green-200 dark:bg-emerald-800 h-8 self-center mx-auto"></div>
                            <div className="col-span-2">
                                <p className="text-xl font-black text-blue-600 dark:text-blue-400">{paddyStats.dispatchBags}</p>
                                <p className="text-[9px] font-bold text-slate-500 uppercase tracking-tight">जावक (Dispatched)</p>
                            </div>
                        </div>

                        {/* Weight & Stock Grid */}
                        <div className="flex items-center justify-between text-xs pt-1">
                            <div>
                                <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 block uppercase tracking-wider">एकूण खरेदी वजन:</span>
                                <span className="font-extrabold text-slate-800 dark:text-white">{paddyStats.weight.toFixed(2)} Qtl</span>
                            </div>
                            <div className="text-right">
                                <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 block uppercase tracking-wider">गोदामात शिल्लक साठा:</span>
                                <span className="font-black text-emerald-700 dark:text-emerald-400 text-sm">{paddyStats.stockBags} Bags</span>
                                <span className="text-[9px] text-slate-500 dark:text-slate-400 block">({paddyStats.stockWeight.toFixed(2)} Qtl शिल्लक)</span>
                            </div>
                        </div>
                        
                        <div className="mt-3 pt-2 border-t border-green-200/70 dark:border-emerald-800/40 flex items-center justify-between gap-2">
                            <Link to="/paddy-farmers" className="inline-flex items-center gap-1 text-[10px] font-extrabold text-amber-700 dark:text-amber-400 hover:underline">
                                <UserCheck size={12} /> धान शेतकरी गोषवारा <ChevronRight size={10} />
                            </Link>
                            <Link to="/paddy-purchase" className="inline-flex items-center gap-1 text-[10px] font-extrabold text-green-700 dark:text-emerald-400 hover:underline">
                                खरेदी नोंदी पहा <ChevronRight size={10} />
                            </Link>
                        </div>
                    </div>

                    {/* Bank Accounts List Widget */}
                    <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border dark:border-slate-700">
                        <div className="flex justify-between items-center mb-2">
                            <h4 className="text-sm font-black text-slate-600 dark:text-slate-300 uppercase tracking-wide flex items-center gap-2">
                                <Landmark size={16} /> Bank Accounts
                            </h4>
                            <Link to="/bank-audit" className="text-[10px] font-bold text-blue-600 hover:underline">View All</Link>
                        </div>
                        <div className="space-y-3">
                            {societyBanks.length === 0 ? (
                                <p className="text-xs text-slate-400 italic text-center py-2">No banks added.</p>
                            ) : (
                                societyBanks.slice(0, 3).map(bank => (
                                    <div key={bank.id} className="flex justify-between items-center p-2 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
                                        <div>
                                            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{bank.bankName}</p>
                                            <p className="text-[10px] text-slate-500 font-mono">...{bank.accountNo.slice(-4)}</p>
                                        </div>
                                        <p className="text-xs font-black text-indigo-600 dark:text-indigo-400">₹{bank.balance.toLocaleString()}</p>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border dark:border-slate-700">
                        <h4 className="text-sm font-black text-slate-600 dark:text-slate-300 uppercase tracking-wide mb-2">Quick Actions</h4>
                        <div className="grid grid-cols-2 gap-3">
                            <Link to="/transactions" className="p-3 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 rounded-xl text-center text-xs font-bold hover:bg-blue-100 transition flex flex-col items-center gap-1">
                                <IndianRupee size={18} /> New Entry
                            </Link>
                            <Link to="/members" className="p-3 bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300 rounded-xl text-center text-xs font-bold hover:bg-purple-100 transition flex flex-col items-center gap-1">
                                <Users size={18} /> Add Member
                            </Link>
                            <Link to="/paddy-farmers" className="p-3 bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 rounded-xl text-center text-xs font-bold hover:bg-amber-100 transition flex flex-col items-center gap-1 border border-amber-200/70 dark:border-amber-800/40">
                                <UserCheck size={18} /> धान शेतकरी व टोकन
                            </Link>
                            <Link to="/paddy-billing" className="p-3 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 rounded-xl text-center text-xs font-bold hover:bg-emerald-100 transition flex flex-col items-center gap-1 border border-emerald-200/70 dark:border-emerald-800/40">
                                <Receipt size={18} /> कमिशन व बिले
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Dashboard;

