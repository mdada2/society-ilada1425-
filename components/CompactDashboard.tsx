import React from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import {
  IndianRupee,
  Users,
  ShoppingBag,
  UserCheck,
  Receipt,
  FileText,
  Truck,
  Landmark,
  BarChart3,
  Settings,
  AlertTriangle,
  ShieldAlert,
  Bell,
  SlidersHorizontal,
  HardDrive
} from 'lucide-react';
import StickyPageHeader from './StickyPageHeader';
import type { SharedDashboardViewProps } from './ModernDashboard';

const formatInr = (val: number) => `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;

const CompactDashboard: React.FC<SharedDashboardViewProps> = ({
  societyName,
  fyLabel,
  showFYWarning,
  stats,
  activeSeasonCode,
  paddyStats,
  alerts,
  recentTransactions,
  backupStatus
}) => {
  return (
    <div className="w-full px-2.5 sm:px-4 md:px-6 pt-3 pb-28 bg-slate-50 dark:bg-slate-950 min-h-screen space-y-3.5">
      {/* Compact Sticky Header */}
      <StickyPageHeader
        className="-mx-2.5 sm:-mx-4 md:-mx-6 px-2.5 sm:px-4 md:px-6 -mt-3 pt-2.5 pb-2 flex items-center justify-between gap-2"
        scrolledClassName="bg-slate-50/80 dark:bg-slate-950/80 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-800/80 shadow-md"
      >
        <div className="min-w-0">
          <h1 className="hidden md:block text-xl font-black text-slate-900 dark:text-white truncate">
            {societyName || 'Society Ilada'}
          </h1>
          <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-bold text-slate-600 dark:text-slate-300">
            <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
              {fyLabel}
            </span>
            {activeSeasonCode && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                हंगाम {activeSeasonCode}
              </span>
            )}
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              कॉम्पॅक्ट • {format(new Date(), 'dd/MM/yyyy')}
            </span>
          </div>
        </div>
        <Link
          to="/settings"
          className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
          title="Dashboard स्टाइल बदला"
        >
          <SlidersHorizontal size={16} />
        </Link>
      </StickyPageHeader>

      {/* Alert Pills */}
      {(showFYWarning || alerts.pendingAuditNotes > 0 || alerts.pendingNoticeFarmers > 0 || backupStatus.isOverdue) && (
        <div className="flex flex-wrap gap-1.5 print:hidden">
          {showFYWarning && (
            <Link to="/settings" className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[11px] font-bold inline-flex items-center gap-1">
              <AlertTriangle size={12} /> FY अपडेट करा
            </Link>
          )}
          {alerts.pendingAuditNotes > 0 && (
            <Link to="/bank-audit" className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 text-[11px] font-bold inline-flex items-center gap-1">
              <ShieldAlert size={12} /> ऑडिट: {alerts.pendingAuditNotes}
            </Link>
          )}
          {alerts.pendingNoticeFarmers > 0 && (
            <Link to="/paddy-farmers?view=notices" className="px-2.5 py-1 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300 text-[11px] font-bold inline-flex items-center gap-1">
              <Bell size={12} /> टोकन बाकी: {alerts.pendingNoticeFarmers}
            </Link>
          )}
          {backupStatus.isOverdue && (
            <Link to="/settings" className="px-2.5 py-1 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300 text-[11px] font-bold inline-flex items-center gap-1">
              <HardDrive size={12} /> {backupStatus.daysAgo === null ? 'बॅकअप घ्या' : `बॅकअप: ${backupStatus.daysAgo} दि. जुना`}
            </Link>
          )}
        </div>
      )}

      {/* 2x2 Essential Numbers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-bold text-slate-500">हातातील रोख</div>
          <div className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono truncate">{formatInr(stats.cashInHand)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-bold text-slate-500">बँक शिल्लक</div>
          <div className="text-lg font-black text-indigo-600 dark:text-indigo-400 font-mono truncate">{formatInr(stats.totalBankBalance)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-bold text-slate-500">आजची जमा / खर्च</div>
          <div className="text-xs font-black font-mono mt-1">
            <span className="text-emerald-600">+{formatInr(stats.todayCollection)}</span>
            <span className="text-slate-400 mx-1">/</span>
            <span className="text-rose-600">-{formatInr(stats.todayExpense)}</span>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] font-bold text-slate-500">धान साठा ({activeSeasonCode || 'All'})</div>
          <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono">{paddyStats.stockBags.toLocaleString()} पोती</div>
        </div>
      </div>

      {/* Big Thumb-Friendly Shortcuts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 print:hidden">
        {[
          { to: '/transactions', label: 'जमा / नावे', icon: <IndianRupee size={22} />, cls: 'bg-blue-600 text-white' },
          { to: '/paddy-purchase', label: 'धान खरेदी', icon: <ShoppingBag size={22} />, cls: 'bg-emerald-600 text-white' },
          { to: '/paddy-farmers', label: 'शेतकरी व टोकन', icon: <UserCheck size={22} />, cls: 'bg-amber-600 text-white' },
          { to: '/members', label: `सभासद (${stats.totalMembers})`, icon: <Users size={22} />, cls: 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-800' },
          { to: '/dispatch', label: 'डिस्पॅच', icon: <Truck size={22} />, cls: 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-800' },
          { to: '/paddy-billing', label: 'कमिशन व बिले', icon: <Receipt size={22} />, cls: 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-800' },
          { to: '/ncl', label: 'NCL पत्रके', icon: <FileText size={22} />, cls: 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-800' },
          { to: '/bank-audit', label: 'बँक व ऑडिट', icon: <Landmark size={22} />, cls: 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-800' },
          { to: '/reports', label: 'अहवाल (Reports)', icon: <BarChart3 size={22} />, cls: 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-800' },
          { to: '/settings', label: 'सेटिंग्ज', icon: <Settings size={22} />, cls: 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-white' }
        ].map(btn => (
          <Link
            key={btn.to}
            to={btn.to}
            className={`p-4 rounded-2xl shadow-sm flex flex-col items-center justify-center gap-2 text-xs font-black active:scale-95 transition ${btn.cls}`}
          >
            {btn.icon}
            <span className="text-center leading-tight">{btn.label}</span>
          </Link>
        ))}
      </div>

      {/* Compact Recent 3 Transactions */}
      <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-black text-slate-700 dark:text-slate-200">शेवटचे ३ व्यवहार</span>
          <Link to="/transactions" className="text-[11px] font-bold text-blue-600 hover:underline">सर्व पहा →</Link>
        </div>
        {recentTransactions.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-3">व्यवहार उपलब्ध नाहीत.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentTransactions.slice(0, 3).map(t => (
              <div key={t.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800 dark:text-white truncate">
                  {t.memberName || t.details || t.accountType}
                </span>
                <span className={`font-mono font-black shrink-0 ${t.type === 'Credit' ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {t.type === 'Credit' ? '+' : '-'}{formatInr(t.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default CompactDashboard;
