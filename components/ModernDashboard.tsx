import React from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Users,
  Wallet,
  Landmark,
  AlertTriangle,
  TrendingUp,
  ShoppingBag,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  IndianRupee,
  UserCheck,
  Receipt,
  FileText,
  Truck,
  Settings,
  BarChart3,
  PieChart as PieChartIcon,
  ShieldAlert,
  Bell,
  Clock,
  SlidersHorizontal,
  HardDrive
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  Legend,
  CartesianGrid
} from 'recharts';
import StickyPageHeader from './StickyPageHeader';
import type { PaddySeason, SocietyBank, Transaction } from '../types';
import type { DailyCashTrendPoint, DashboardAlertsSummary } from '../utils/dashboardUtils';
import { getCapacityStatus } from '../utils/paddyStockShiftUtils';

export interface SharedDashboardViewProps {
  societyName: string;
  fyLabel: string;
  showFYWarning: boolean;
  fyRangeText: string;
  stats: {
    totalMembers: number;
    activeMembers: number;
    outstandingLoans: number;
    loansGiven: number;
    deposits: number;
    shareCapital: number;
    todayCollection: number;
    todayExpense: number;
    cashInHand: number;
    totalBankBalance: number;
  };
  paddySeasonFilter: string;
  setPaddySeasonFilter: (val: string) => void;
  activeSeasonCode: string;
  paddySeasons: PaddySeason[];
  paddyStats: {
    weight: number;
    bags: number;
    dispatchWeight: number;
    dispatchBags: number;
    stockBags: number;
    stockWeight: number;
    godownBags: number;
    shedBags: number;
    openBags: number;
  };
  godownCapacity: number;
  shedCapacity: number;
  societyBanks: SocietyBank[];
  chartData: Array<{ name: string; value: number; color: string }>;
  trend7Days: DailyCashTrendPoint[];
  alerts: DashboardAlertsSummary;
  recentTransactions: Transaction[];
  backupStatus: { daysAgo: number | null; isOverdue: boolean };
}

const formatInr = (val: number) => `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;

const ModernDashboard: React.FC<SharedDashboardViewProps> = ({
  societyName,
  fyLabel,
  showFYWarning,
  fyRangeText,
  stats,
  paddySeasonFilter,
  setPaddySeasonFilter,
  activeSeasonCode,
  paddySeasons,
  paddyStats,
  godownCapacity,
  shedCapacity,
  societyBanks,
  chartData,
  trend7Days,
  alerts,
  recentTransactions,
  backupStatus
}) => {
  const godownStatus = getCapacityStatus(paddyStats.godownBags, godownCapacity);
  const shedStatus = getCapacityStatus(paddyStats.shedBags, shedCapacity);
  const todayNet = stats.todayCollection - stats.todayExpense;

  const hasAlerts =
    showFYWarning || alerts.pendingAuditNotes > 0 || alerts.pendingNoticeFarmers > 0 || backupStatus.isOverdue;

  return (
    <div className="p-3.5 sm:p-4 md:p-6 pb-28 bg-slate-50 dark:bg-slate-950 min-h-screen space-y-4">
      {/* Sticky Modern Header */}
      <StickyPageHeader
        className="-mx-3.5 sm:-mx-4 md:-mx-6 px-3.5 sm:px-4 md:px-6 -mt-3.5 sm:-mt-4 md:-mt-6 pt-2.5 md:pt-4 pb-2 flex flex-wrap items-center justify-between gap-2"
        scrolledClassName="bg-slate-50/75 dark:bg-slate-950/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-800/80 shadow-md"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <h1 className="hidden md:block text-2xl font-black text-slate-900 dark:text-white tracking-tight truncate">
              {societyName || 'Society Ilada'}
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
              {fyLabel}
            </span>
            {activeSeasonCode && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                हंगाम {activeSeasonCode}
              </span>
            )}
          </div>
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
            आधुनिक डॅशबोर्ड • {format(new Date(), 'dd MMM yyyy')}
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 print:hidden">
          <Link
            to="/transactions"
            className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition"
          >
            <IndianRupee size={14} /> <span className="hidden sm:inline">नवीन व्यवहार</span>
          </Link>
          <Link
            to="/paddy-purchase"
            className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition"
          >
            <ShoppingBag size={14} /> <span className="hidden sm:inline">धान खरेदी</span>
          </Link>
          <Link
            to="/settings"
            className="p-1.5 sm:p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 transition"
            title="Dashboard स्टाइल बदला"
          >
            <SlidersHorizontal size={15} />
          </Link>
        </div>
      </StickyPageHeader>

      {/* Actionable Alerts Strip */}
      {hasAlerts && (
        <div className="flex flex-wrap gap-2 print:hidden">
          {showFYWarning && (
            <Link
              to="/settings"
              className="flex-1 min-w-[240px] p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 flex items-center justify-between gap-2 text-xs hover:bg-amber-100/70 transition"
            >
              <span className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle size={16} className="shrink-0" />
                नवीन आर्थिक वर्ष अपडेट करा ({fyRangeText})
              </span>
              <ChevronRight size={14} className="text-amber-600 shrink-0" />
            </Link>
          )}
          {alerts.pendingAuditNotes > 0 && (
            <Link
              to="/bank-audit"
              className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 transition"
            >
              <ShieldAlert size={15} />
              <span>प्रलंबित ऑडिट नोट्स: {alerts.pendingAuditNotes}</span>
              <ChevronRight size={13} />
            </Link>
          )}
          {alerts.pendingNoticeFarmers > 0 && (
            <Link
              to="/paddy-farmers?view=notices"
              className="px-3.5 py-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800 flex items-center gap-2 text-xs font-bold text-orange-700 dark:text-orange-300 hover:bg-orange-100/70 transition"
            >
              <Bell size={15} />
              <span>नोटीस टोकन बाकी: {alerts.pendingNoticeFarmers} शेतकरी</span>
              <ChevronRight size={13} />
            </Link>
          )}
          {backupStatus.isOverdue && (
            <Link
              to="/settings"
              className="px-3.5 py-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 flex items-center gap-2 text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100/70 transition"
            >
              <HardDrive size={15} />
              <span>
                {backupStatus.daysAgo === null
                  ? 'बॅकअप बाकी (अद्याप JSON बॅकअप घेतला नाही)'
                  : `बॅकअप रिमाइंडर: ${backupStatus.daysAgo} दिवसांपूर्वी घेतला`}
              </span>
              <ChevronRight size={13} />
            </Link>
          )}
        </div>
      )}

      {/* 4 Smart KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Link
          to="/members"
          className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 transition group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">एकूण सभासद</span>
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
              <Users size={16} />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white font-mono">
            {stats.totalMembers}
          </div>
          <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            {stats.activeMembers} सक्रिय सभासद
          </div>
        </Link>

        <Link
          to="/reports"
          className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-rose-300 dark:hover:border-rose-700 transition"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">कर्ज मुद्दल बाकी</span>
            <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400">
              <TrendingUp size={16} />
            </div>
          </div>
          <div className="text-[15px] sm:text-xl xl:text-2xl font-black text-rose-600 dark:text-rose-400 font-mono leading-tight">
            {formatInr(stats.loansGiven)}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1">
            {stats.outstandingLoans} कर्जदार • व्याज {formatInr(alerts.totalInterestDue)}
          </div>
        </Link>

        <Link
          to="/bank-audit"
          className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-indigo-300 dark:hover:border-indigo-700 transition"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">रोख + बँक शिल्लक</span>
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400">
              <Landmark size={16} />
            </div>
          </div>
          <div className="text-[15px] sm:text-xl xl:text-2xl font-black text-indigo-600 dark:text-indigo-400 font-mono leading-tight">
            {formatInr(stats.cashInHand + stats.totalBankBalance)}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 truncate">
            रोख {formatInr(stats.cashInHand)} • बँक ({societyBanks.length})
          </div>
        </Link>

        <Link
          to="/reports"
          className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-emerald-300 dark:hover:border-emerald-700 transition"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">ठेवी व भागभांडवल</span>
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400">
              <Wallet size={16} />
            </div>
          </div>
          <div className="text-[15px] sm:text-xl xl:text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono leading-tight">
            {formatInr(stats.deposits + stats.shareCapital)}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-snug">
            ठेवी {formatInr(stats.deposits)} • हिस्से {formatInr(stats.shareCapital)}
          </div>
        </Link>
      </div>

      {/* Today's Cash Flow Pulse */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 dark:from-slate-800 dark:to-slate-900 text-white rounded-2xl p-4 shadow-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">आजची जमा (रोख)</span>
            <span className="text-lg font-black text-emerald-400 font-mono inline-flex items-center gap-1">
              <ArrowUpRight size={16} /> {formatInr(stats.todayCollection)}
            </span>
          </div>
          <div className="h-8 w-px bg-slate-700 hidden sm:block" />
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">आजचा खर्च (रोख)</span>
            <span className="text-lg font-black text-rose-400 font-mono inline-flex items-center gap-1">
              <ArrowDownRight size={16} /> {formatInr(stats.todayExpense)}
            </span>
          </div>
          <div className="h-8 w-px bg-slate-700 hidden sm:block" />
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">आजचा निव्वळ प्रवाह</span>
            <span className={`text-lg font-black font-mono ${todayNet >= 0 ? 'text-sky-300' : 'text-amber-300'}`}>
              {todayNet >= 0 ? '+' : ''}{formatInr(todayNet)}
            </span>
          </div>
        </div>
        <div className="text-right">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">हातातील रोख (Cash in Hand)</span>
          <span className="text-xl font-black text-amber-300 font-mono">{formatInr(stats.cashInHand)}</span>
        </div>
      </div>

      {/* Paddy Storage & Capacity Progress Card */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/60 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-black text-slate-800 dark:text-white flex items-center gap-2">
              <ShoppingBag size={18} className="text-emerald-600" />
              धान खरेदी व साठवणूक स्थिती (Net Stock)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              एकूण खरेदी: <b>{paddyStats.bags.toLocaleString()} पोती</b> ({paddyStats.weight.toFixed(2)} Qtl) • जावक: <b>{paddyStats.dispatchBags.toLocaleString()} पोती</b> • निव्वळ शिल्लक: <b className="text-emerald-600">{paddyStats.stockBags.toLocaleString()} पोती</b>
            </p>
          </div>
          <select
            value={paddySeasonFilter}
            onChange={e => setPaddySeasonFilter(e.target.value)}
            className="px-2.5 py-1 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-slate-800 text-slate-800 dark:text-white text-xs font-bold outline-none"
          >
            <option value="active">सध्याचा हंगाम ({activeSeasonCode || 'Active'})</option>
            <option value="all">सर्व हंगाम (All)</option>
            {paddySeasons.map(s => (
              <option key={s.id} value={s.code}>
                {s.code} - {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Godown */}
          <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-900/50 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-blue-800 dark:text-blue-300">गोदाम (Godown)</span>
              {godownStatus.isOver ? (
                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 text-[10px]">
                  +{godownStatus.over} जास्त
                </span>
              ) : (
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400">Free: {godownStatus.free}</span>
              )}
            </div>
            <div className="flex items-baseline justify-between font-mono">
              <span className="text-lg font-black text-slate-900 dark:text-white">{paddyStats.godownBags.toLocaleString()}</span>
              <span className="text-[11px] text-slate-500">/ {godownCapacity.toLocaleString()} पोती</span>
            </div>
            <div className="w-full h-2 bg-blue-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${godownStatus.isOver ? 'bg-rose-500' : 'bg-blue-600'}`}
                style={{ width: `${Math.min(100, godownStatus.utilizationPct)}%` }}
              />
            </div>
          </div>

          {/* Shed */}
          <div className="p-3 rounded-xl bg-purple-50/70 dark:bg-purple-950/20 border border-purple-200/70 dark:border-purple-900/50 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-purple-800 dark:text-purple-300">शेड (Shed)</span>
              {shedStatus.isOver ? (
                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 text-[10px]">
                  +{shedStatus.over} जास्त
                </span>
              ) : (
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400">Free: {shedStatus.free}</span>
              )}
            </div>
            <div className="flex items-baseline justify-between font-mono">
              <span className="text-lg font-black text-slate-900 dark:text-white">{paddyStats.shedBags.toLocaleString()}</span>
              <span className="text-[11px] text-slate-500">/ {shedCapacity.toLocaleString()} पोती</span>
            </div>
            <div className="w-full h-2 bg-purple-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${shedStatus.isOver ? 'bg-rose-500' : 'bg-purple-600'}`}
                style={{ width: `${Math.min(100, shedStatus.utilizationPct)}%` }}
              />
            </div>
          </div>

          {/* Open */}
          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/50 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-amber-800 dark:text-amber-300">उघड्यावर (Open)</span>
              <Link to="/paddy-purchase" className="text-[10px] text-amber-700 dark:text-amber-400 hover:underline">
                स्थलांतर / खरेदी →
              </Link>
            </div>
            <div className="flex items-baseline justify-between font-mono mt-1">
              <span className="text-lg font-black text-slate-900 dark:text-white">{paddyStats.openBags.toLocaleString()}</span>
              <span className="text-[11px] text-slate-500">पोती शिल्लक</span>
            </div>
            <div className="flex gap-3 text-[10px] font-bold mt-2">
              <Link to="/paddy-farmers" className="text-amber-700 dark:text-amber-400 hover:underline">शेतकरी व टोकन</Link>
              <Link to="/dispatch" className="text-blue-600 dark:text-blue-400 hover:underline">डिस्पॅच</Link>
              <Link to="/paddy-billing" className="text-emerald-700 dark:text-emerald-400 hover:underline">कमिशन व बिले</Link>
            </div>
          </div>
        </div>
      </div>

      {/* Dual Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 7-day Trend Chart */}
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm min-w-0">
          <h3 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2 mb-3">
            <BarChart3 size={17} className="text-blue-600" />
            मागील ७ दिवसांचा जमा-खर्च ट्रेंड
          </h3>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height={256} minWidth={0}>
              <BarChart data={trend7Days} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={v => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '10px', color: '#f8fafc', fontSize: '12px', boxShadow: '0 8px 20px rgba(0,0,0,0.25)' }}
                  labelStyle={{ color: '#e2e8f0', fontWeight: 700, marginBottom: '2px' }}
                  itemStyle={{ color: '#f8fafc', fontWeight: 700 }}
                  formatter={(value: number, name: string) => [formatInr(value), name === 'jama' ? 'जमा' : 'खर्च']}
                />
                <Legend
                  formatter={v => (
                    <span className="text-slate-700 dark:text-slate-200 font-semibold">
                      {v === 'jama' ? 'जमा (Credit)' : 'खर्च (Debit)'}
                    </span>
                  )}
                  wrapperStyle={{ fontSize: '11px' }}
                />
                <Bar dataKey="jama" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="kharch" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Financial Mix Donut Chart */}
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm min-w-0">
          <h3 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2 mb-3">
            <PieChartIcon size={17} className="text-indigo-600" />
            वित्तीय संतुलन (Financial Overview)
          </h3>
          <div className="h-64 w-full min-w-0 [&_svg]:outline-none [&_*]:outline-none">
            <ResponsiveContainer width="100%" height={256} minWidth={0}>
              <PieChart style={{ outline: 'none' }}>
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={84}
                  paddingAngle={4}
                  dataKey="value"
                  style={{ outline: 'none' }}
                >
                  {chartData.map((entry, idx) => (
                    <Cell key={`cell-${idx}`} fill={entry.color} style={{ outline: 'none' }} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '10px', color: '#f8fafc', fontSize: '12px', boxShadow: '0 8px 20px rgba(0,0,0,0.25)' }}
                  labelStyle={{ color: '#e2e8f0', fontWeight: 700 }}
                  itemStyle={{ color: '#ffffff', fontWeight: 700 }}
                  formatter={(value: number) => formatInr(value)}
                />
                <Legend
                  verticalAlign="bottom"
                  height={40}
                  iconType="circle"
                  formatter={value => (
                    <span className="text-slate-700 dark:text-slate-200 font-semibold">{value}</span>
                  )}
                  wrapperStyle={{ fontSize: '11px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Activity + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent 5 Transactions */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2">
              <Clock size={16} className="text-slate-500" /> अलीकडील ५ व्यवहार (Recent Activity)
            </h3>
            <Link to="/transactions" className="text-[11px] font-bold text-blue-600 hover:underline">
              सर्व पहा →
            </Link>
          </div>
          {recentTransactions.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">अद्याप कोणतेही व्यवहार नोंदवलेले नाहीत.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentTransactions.map(t => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 dark:text-white truncate">
                      {t.memberName || t.details || t.accountType}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {t.date} • {t.accountType} {t.details ? `• ${t.details}` : ''}
                    </div>
                  </div>
                  <div
                    className={`font-mono font-black whitespace-nowrap ${
                      t.type === 'Credit' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {t.type === 'Credit' ? '+' : '-'}{formatInr(t.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm print:hidden">
          <h3 className="text-sm font-black text-slate-800 dark:text-white mb-3">झटपट शॉर्टकट (Quick Actions)</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { to: '/transactions', label: 'जमा / नावे', icon: <IndianRupee size={17} />, cls: 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300' },
              { to: '/members', label: 'सभासद', icon: <Users size={17} />, cls: 'bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300' },
              { to: '/paddy-purchase', label: 'धान खरेदी', icon: <ShoppingBag size={17} />, cls: 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300' },
              { to: '/paddy-farmers', label: 'शेतकरी व टोकन', icon: <UserCheck size={17} />, cls: 'bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300' },
              { to: '/paddy-billing', label: 'कमिशन व बिले', icon: <Receipt size={17} />, cls: 'bg-teal-50 dark:bg-teal-900/20 text-teal-700 dark:text-teal-300' },
              { to: '/ncl', label: 'NCL पत्रके', icon: <FileText size={17} />, cls: 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300' },
              { to: '/dispatch', label: 'डिस्पॅच', icon: <Truck size={17} />, cls: 'bg-sky-50 dark:bg-sky-900/20 text-sky-700 dark:text-sky-300' },
              { to: '/settings', label: 'सेटिंग्ज', icon: <Settings size={17} />, cls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300' }
            ].map(item => (
              <Link
                key={item.to}
                to={item.to}
                className={`p-3 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-1.5 hover:scale-[1.02] active:scale-95 transition ${item.cls}`}
              >
                {item.icon}
                <span className="text-center leading-tight">{item.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ModernDashboard;
