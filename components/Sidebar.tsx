
import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users, UserCheck, IndianRupee, FileText, Settings, LogOut, X, Calculator, Handshake, Receipt, ShoppingBag, Cloud, CloudOff, AlertTriangle, RefreshCw, Loader2, Landmark, Truck, Package, Wrench, Search, Table2, ShieldCheck, UserCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { canAccessRoute, getDefaultRouteForAccess } from '../utils/accessControl';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSearch: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose, onOpenSearch }) => {
  const {
    logout,
    isCloudSynced,
    isSyncing,
    cloudPermissionError,
    syncToCloud,
    currentAccess,
    isLocalHost,
    devPreviewRole,
    devPreviewMemberId,
    setDevPreviewRole,
    allMembersForAdmin,
  } = useApp();
  const location = useLocation();
  const homeRoute = getDefaultRouteForAccess(currentAccess);

  const mainNavItems = [
    { path: '/my-account', label: 'माझे खाते', icon: <UserCircle size={22} />, shortLabel: 'माझे खाते', memberOnly: true },
    { path: '/', label: 'Dashboard', icon: <LayoutDashboard size={22} />, shortLabel: 'Home' },
    { path: '/members', label: 'Members', icon: <Users size={22} />, shortLabel: 'Members' },
    { path: '/transactions', label: 'Transactions', icon: <IndianRupee size={22} />, shortLabel: 'Money' },
    { path: '/paddy-farmers', label: 'शेतकरी व टोकन', icon: <UserCheck size={22} />, shortLabel: 'टोकन' },
    { path: '/reports', label: 'Reports', icon: <FileText size={22} />, shortLabel: 'Reports' },
    { path: '/loan-calculator', label: 'Calculator', icon: <Calculator size={22} />, shortLabel: 'व्याज' },
    { path: '/tools', label: 'Tools', icon: <Wrench size={22} />, shortLabel: 'Tools' },
    { path: '/settings', label: 'Settings', icon: <Settings size={22} />, shortLabel: 'Settings' },
  ]
    .filter(item => (item.memberOnly ? !!currentAccess?.isMemberView : canAccessRoute(currentAccess, item.path)))
    .slice(0, 6);

  const allNavItems = [
    { path: '/my-account', label: 'माझे सभासद खाते', icon: <UserCircle size={18} />, memberOnly: true },
    { path: '/', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
    { path: '/members', label: 'Members', icon: <Users size={18} /> },
    { path: '/transactions', label: 'Daily Transactions', icon: <IndianRupee size={18} /> },
    { path: '/expenses', label: 'Expense Manager', icon: <Receipt size={18} /> },
    { path: '/bank-audit', label: 'Bank & Audit', icon: <Landmark size={18} /> },
    { path: '/meetings', label: 'Meetings & Resolutions', icon: <Handshake size={18} /> },
    { path: '/paddy-purchase', label: 'Paddy Purchase', icon: <ShoppingBag size={18} /> },
    { path: '/paddy-farmers', label: 'धान शेतकरी व टोकन', icon: <UserCheck size={18} /> },
    { path: '/paddy-billing', label: 'धान कमिशन व बिले', icon: <Receipt size={18} /> },
    { path: '/dispatch', label: 'Dispatch', icon: <Truck size={18} /> },
    { path: '/inventory-entry', label: 'Inventory Entry', icon: <Package size={18} /> },
    { path: '/reports', label: 'Reports', icon: <FileText size={18} /> },
    { path: '/ncl', label: 'NCL (कर्ज मर्यादा)', icon: <FileText size={18} /> },
    { path: '/custom-registers', label: 'कस्टम नोंदवही व टेबल्स', icon: <Table2 size={18} /> },
    { path: '/loan-calculator', label: 'Loan Calculator', icon: <Calculator size={18} /> },
    { path: '/tools', label: 'Tools', icon: <Wrench size={18} /> },
    { path: '/settings', label: 'Settings', icon: <Settings size={18} /> },
  ].filter(item => (item.memberOnly ? !!currentAccess?.isMemberView : canAccessRoute(currentAccess, item.path)));

  const roleBadgeLabel = currentAccess?.isAdmin
    ? 'Admin'
    : currentAccess?.isLimitedEntry
      ? 'Limited Entry'
      : 'Self Member View';

  const roleBadgeClass = currentAccess?.isAdmin
    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
    : currentAccess?.isLimitedEntry
      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
      : 'bg-blue-500/20 text-blue-300 border-blue-500/40';

  return (
    <>
      {/* Mobile Bottom Tab Bar - iOS Style */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 safe-bottom print:hidden no-print">
        <div className="ios-tabbar px-2 py-2">
          <div className="flex items-center justify-around">
            {mainNavItems.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-ios transition-all duration-200 ios-touch ${isActive ? 'text-ios-blue' : 'text-ios-gray-500 dark:text-ios-gray-400'
                    }`}
                >
                  <div className={`transition-transform duration-200 ${isActive ? 'scale-110' : 'scale-100'}`}>
                    {item.icon}
                  </div>
                  <span className={`text-[10px] mt-1 font-medium ${isActive ? 'font-semibold' : ''}`}>
                    {item.shortLabel}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Desktop Sidebar - iOS Style */}
      {isOpen && (
        <div className="fixed inset-0 bg-black/30 z-[60] md:hidden backdrop-blur-sm print:hidden no-print" onClick={onClose} />
      )}

      <div
        className={`w-64 bg-ios-gray-950 dark:bg-black text-white h-[100dvh] flex flex-col fixed left-0 top-0 z-[70] border-r border-ios-gray-800 transition-transform duration-300 print:hidden no-print ${isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="px-4 py-3 border-b border-ios-gray-800 flex items-center justify-between gap-2 shrink-0">
          <Link
            to={homeRoute}
            onClick={() => {
              onClose();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            title="डॅशबोर्डवर जा (Dashboard)"
            className="flex items-center justify-between gap-2 flex-1 min-w-0 group hover:opacity-90 active:scale-[0.98] transition cursor-pointer"
          >
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-ios-blue leading-tight truncate group-hover:text-blue-400 transition-colors">Society Ilada</h1>
              <p className="text-[11px] text-ios-gray-400 leading-tight mt-0.5 truncate">Management System</p>
            </div>
            <div className="w-11 h-11 rounded-full overflow-hidden ring-2 ring-ios-blue/40 bg-amber-50 shadow-md shrink-0 group-hover:ring-blue-400 transition">
              <img
                src="./icon-512.png"
                alt="Society Ilada Logo"
                className="w-full h-full object-cover scale-[1.03]"
              />
            </div>
          </Link>
          <button onClick={onClose} className="md:hidden p-1 text-ios-gray-400 hover:text-white ios-touch shrink-0" aria-label="Close sidebar">
            <X size={20} />
          </button>
        </div>

        {/* Global Quick Search Trigger (Admin only) */}
        {currentAccess?.isAdmin && (
          <div className="px-2.5 pt-2 pb-1 shrink-0">
            <button
              type="button"
              onClick={() => { onClose(); onOpenSearch(); }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-ios-lg bg-ios-gray-900 hover:bg-ios-gray-800 border border-ios-gray-800 text-ios-gray-300 transition-all ios-touch group"
              title="ग्लोबल क्विक सर्च (Ctrl+K)"
            >
              <span className="flex items-center gap-2 text-xs font-medium truncate">
                <Search size={14} className="text-ios-blue shrink-0 group-hover:scale-110 transition-transform" />
                <span className="truncate">झटपट शोधा (Search)...</span>
              </span>
              <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-bold bg-ios-gray-800 text-ios-gray-400 rounded border border-ios-gray-700 shrink-0">
                Ctrl+K
              </kbd>
            </button>
          </div>
        )}

        <nav className="flex-1 px-2.5 py-1.5 space-y-0.5 overflow-y-auto min-h-0">
          {allNavItems.map((item) => {
            const isActive =
              item.path === '/paddy-farmers'
                ? location.pathname === '/paddy-farmers' || location.pathname.startsWith('/paddy-farmer/')
                : location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={onClose}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-ios-lg transition-all duration-200 ios-touch ${isActive
                    ? 'bg-ios-blue text-white shadow-ios'
                    : 'text-ios-gray-300 hover:bg-ios-gray-900'
                  }`}
              >
                <div className={`shrink-0 transition-transform ${isActive ? 'scale-105' : 'scale-100'}`}>
                  {item.icon}
                </div>
                <span className={`text-[13px] leading-tight truncate ${isActive ? 'font-semibold' : 'font-medium'}`}>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Compact Footer: Signed-in User + Cloud Sync + Localhost Mode + Logout */}
        <div
          className="px-2.5 py-2 border-t border-ios-gray-800 space-y-1.5 shrink-0"
          style={{ paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom, 0px))' }}
        >
          {currentAccess && (
            <div className="px-2.5 py-1.5 rounded-ios-lg bg-ios-gray-900 border border-ios-gray-800 space-y-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold text-white truncate flex items-center gap-1">
                  <ShieldCheck size={12} className="text-ios-blue shrink-0" />
                  {currentAccess.displayName}
                </span>
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0 leading-none ${roleBadgeClass}`}>
                  {roleBadgeLabel}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-ios-gray-400 truncate font-mono">
                  {currentAccess.email}
                </span>
                {currentAccess.isAdmin && (
                  cloudPermissionError ? (
                    <Link
                      to="/settings"
                      onClick={onClose}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-ios-red/20 text-[9px] font-bold text-ios-red shrink-0 hover:bg-ios-red/30"
                      title="Click to fix Firebase Rules"
                    >
                      <AlertTriangle size={10} /> Rules Error
                    </Link>
                  ) : (
                    <span className={`inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider shrink-0 ${isCloudSynced ? 'text-ios-green' : 'text-ios-orange'}`}>
                      {isSyncing ? (
                        <><Loader2 size={10} className="animate-spin" /> Syncing</>
                      ) : isCloudSynced ? (
                        <><Cloud size={10} /> Synced</>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); syncToCloud(); }}
                          className="inline-flex items-center gap-1 hover:text-white transition"
                          title="Retry Cloud Sync"
                        >
                          <CloudOff size={10} /> Pending <RefreshCw size={9} />
                        </button>
                      )}
                    </span>
                  )
                )}
              </div>
            </div>
          )}

          {isLocalHost && (
            <div className="px-2 py-1.5 rounded-ios-lg bg-slate-900/90 border border-indigo-500/30 space-y-1">
              <div className="text-[9px] font-bold uppercase tracking-wider text-indigo-300 flex items-center justify-between">
                <span>Localhost Open</span>
                <span className="text-emerald-400">Unlocked</span>
              </div>
              <div className="grid grid-cols-4 gap-1 text-[9px]">
                <button
                  type="button"
                  onClick={() => setDevPreviewRole(null)}
                  className={`px-1 py-1 rounded font-semibold transition truncate ${
                    !devPreviewRole || devPreviewRole === 'admin'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-ios-gray-800 text-ios-gray-300 hover:bg-ios-gray-700'
                  }`}
                >
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => setDevPreviewRole('limited_entry')}
                  className={`px-1 py-1 rounded font-semibold transition truncate ${
                    devPreviewRole === 'limited_entry'
                      ? 'bg-amber-600 text-white'
                      : 'bg-ios-gray-800 text-ios-gray-300 hover:bg-ios-gray-700'
                  }`}
                >
                  Limited
                </button>
                <button
                  type="button"
                  onClick={() => setDevPreviewRole('member_view', devPreviewMemberId || allMembersForAdmin[0]?.id)}
                  className={`px-1 py-1 rounded font-semibold transition truncate ${
                    devPreviewRole === 'member_view'
                      ? 'bg-blue-600 text-white'
                      : 'bg-ios-gray-800 text-ios-gray-300 hover:bg-ios-gray-700'
                  }`}
                >
                  Member
                </button>
                <button
                  type="button"
                  onClick={() => setDevPreviewRole('logged_out')}
                  className="px-1 py-1 rounded font-semibold bg-ios-gray-800 text-ios-gray-300 hover:bg-ios-gray-700 transition truncate"
                >
                  Login
                </button>
              </div>
              {devPreviewRole === 'member_view' && allMembersForAdmin.length > 0 && (
                <select
                  value={devPreviewMemberId || allMembersForAdmin[0]?.id || ''}
                  onChange={(e) => setDevPreviewRole('member_view', e.target.value)}
                  className="w-full text-[10px] bg-ios-gray-800 text-white border border-ios-gray-700 rounded px-1.5 py-0.5"
                >
                  {allMembersForAdmin.slice(0, 150).map(m => (
                    <option key={m.id} value={m.id}>
                      {m.memberNo} - {m.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <button
            onClick={logout}
            className="flex items-center gap-2.5 px-3 py-2 w-full text-left text-sm text-ios-red hover:bg-ios-gray-900 rounded-ios-lg transition ios-touch"
          >
            <LogOut size={18} />
            <span className="font-medium">Logout</span>
          </button>
        </div>
      </div>
    </>
  );
};

export default Sidebar;
