
import React, { useState, useEffect, Suspense, lazy } from 'react';
import { HashRouter, Routes, Route, Navigate, Link, useNavigate, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { DialogProvider } from './context/DialogContext';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import AIChatWidget from './components/AIChatWidget';
import GlobalSearchModal from './components/GlobalSearchModal';

// Lazy-load secondary pages to slash initial mobile bundle size and speed up startup
const Members = lazy(() => import('./pages/Members'));
const MemberDetails = lazy(() => import('./pages/MemberDetails'));
const Transactions = lazy(() => import('./pages/Transactions'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const LoanCalculatorPage = lazy(() => import('./pages/LoanCalculatorPage'));
const Meetings = lazy(() => import('./pages/Meetings'));
const Expenses = lazy(() => import('./pages/Expenses'));
const PaddyPurchase = lazy(() => import('./pages/PaddyPurchase'));
const PaddyBilling = lazy(() => import('./pages/PaddyBilling'));
const PaddyFarmers = lazy(() => import('./pages/PaddyFarmers'));
const PaddyFarmerProfile = lazy(() => import('./pages/PaddyFarmerProfile'));
const CustomRegisters = lazy(() => import('./pages/CustomRegisters'));
const Dispatch = lazy(() => import('./pages/Dispatch'));
const InventoryEntry = lazy(() => import('./pages/InventoryEntry'));
const BankAudit = lazy(() => import('./pages/BankAudit'));
const Tools = lazy(() => import('./pages/Tools'));
const NclManager = lazy(() => import('./pages/NclManager'));
const MyAccount = lazy(() => import('./pages/MyAccount'));

const RouteFallback = () => (
  <div className="min-h-[50vh] flex flex-col items-center justify-center gap-2.5 text-slate-500 dark:text-slate-400">
    <Loader2 className="w-8 h-8 animate-spin text-blue-600 dark:text-blue-400" />
    <span className="text-xs font-bold">लोड होत आहे...</span>
  </div>
);
import { ShieldCheck, Menu, ArrowUp, Search, LogOut, Ban, Loader2, Unlock, Mail, Lock, Eye, EyeOff, AlertTriangle, ChevronDown, ChevronUp, CheckCircle2 } from 'lucide-react';
import { StatusBar, Style } from '@capacitor/status-bar';
import { App as CapacitorApp } from '@capacitor/app';
import { canAccessRoute, getDefaultRouteForAccess, PRIMARY_ADMIN_EMAIL } from './utils/accessControl';
import { formatAuthErrorMessage } from './utils/authHelpers';

// Initialize Status Bar for Android
if (typeof window !== 'undefined' && (window as any).Capacitor) {
  StatusBar.setStyle({ style: Style.Dark }).catch(() => { });
  StatusBar.setBackgroundColor({ color: '#1e293b' }).catch(() => { });
  StatusBar.setOverlaysWebView({ overlay: false }).catch(() => { });
}

const GoogleLogoIcon = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const LoginScreen = () => {
  const {
    loginWithGoogle,
    loginWithGoogleRedirect,
    login,
    resetPassword,
    logout,
    accessDeniedInfo,
    authRedirectError,
    clearAuthRedirectError,
    isLocalHost,
    devPreviewRole,
    setDevPreviewRole,
  } = useApp();
  const [error, setError] = useState('');
  const [popupBlockedHint, setPopupBlockedHint] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showPopupFallback, setShowPopupFallback] = useState(false);
  const [showEmailLogin, setShowEmailLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState('');

  const displayedError = error || authRedirectError || '';
  const showBrowserHelpBox =
    popupBlockedHint || Boolean(authRedirectError);

  useEffect(() => {
    if (!loading) {
      setShowPopupFallback(false);
      return;
    }
    const timer = setTimeout(() => setShowPopupFallback(true), 8000);
    return () => clearTimeout(timer);
  }, [loading]);

  const clearFeedback = () => {
    setError('');
    setResetMessage('');
    setPopupBlockedHint(false);
    clearAuthRedirectError();
  };

  const handleGoogleLogin = async () => {
    clearFeedback();
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      const code = err?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setPopupBlockedHint(true);
      }
      setError(formatAuthErrorMessage(code, err?.message, 'google'));
    } finally {
      setLoading(false);
    }
  };

  const handleRedirectLogin = async () => {
    clearFeedback();
    setLoading(true);
    try {
      await loginWithGoogleRedirect();
    } catch (err: any) {
      setError(formatAuthErrorMessage(err?.code, err?.message, 'google'));
      setLoading(false);
    }
  };

  const handleEmailLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('कृपया तुमचा अधिकृत ईमेल पत्ता टाका.');
      return;
    }
    if (!password) {
      setError('कृपया पासवर्ड टाका.');
      return;
    }
    setEmailLoading(true);
    try {
      await login(trimmedEmail, password);
    } catch (err: any) {
      setError(formatAuthErrorMessage(err?.code, err?.message, 'email'));
    } finally {
      setEmailLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    clearFeedback();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('पासवर्ड सेट / रिसेट लिंक पाठवण्यासाठी आधी वर तुमचा ईमेल पत्ता टाका.');
      return;
    }
    setEmailLoading(true);
    try {
      await resetPassword(trimmedEmail);
      setResetMessage(
        `${trimmedEmail} वर पासवर्ड सेट/रिसेट लिंक पाठवली आहे (Inbox किंवा Spam फोल्डर तपासा).`
      );
    } catch (err: any) {
      setError(formatAuthErrorMessage(err?.code, err?.message, 'reset'));
    } finally {
      setEmailLoading(false);
    }
  };

  if (accessDeniedInfo) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 text-white p-4">
        <div className="bg-slate-800 p-7 md:p-8 rounded-2xl shadow-2xl w-full max-w-md border border-red-500/40 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-full bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400">
            <Ban size={34} />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">प्रवेश नाकारला (Access Denied)</h1>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              {accessDeniedInfo.reason === 'inactive'
                ? 'तुमचा Google अकाउंट तात्पुरता निष्क्रिय (Inactive) केला आहे.'
                : 'हा Google ईमेल या App च्या अधिकृत वापरकर्ता यादीत नाही.'}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-900 border border-slate-700 text-xs">
            <span className="text-slate-400">साइन-इन केलेला ईमेल:</span>
            <div className="font-mono font-bold text-amber-400 mt-0.5 break-all">
              {accessDeniedInfo.email}
            </div>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            प्रवेशासाठी Admin (<span className="text-blue-300 font-mono">{PRIMARY_ADMIN_EMAIL}</span>) यांच्याशी संपर्क साधा.
          </p>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-white text-slate-900 hover:bg-slate-100 font-bold text-sm flex items-center justify-center gap-3 shadow transition disabled:opacity-50"
            >
              <GoogleLogoIcon />
              <span>{loading ? 'साइन-इन होत आहे...' : 'दुसऱ्या Google अकाउंटने Sign-In करा'}</span>
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 transition"
            >
              <LogOut size={15} />
              Sign Out करा
            </button>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 text-white p-4">
      <div className="bg-slate-800 p-7 md:p-8 rounded-2xl shadow-2xl w-full max-w-md border border-slate-700 space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-3">
            <div className="bg-blue-600 p-4 rounded-2xl shadow-lg shadow-blue-600/30">
              <ShieldCheck size={44} className="text-white" />
            </div>
          </div>
          <h1 className="text-2xl font-extrabold">Society Ilada Manager</h1>
          <p className="text-xs text-slate-300">
            आदिवासी विविध कार्यकारी सहकारी संस्था मर्या. ईळदा र.नं. १४२५
          </p>
          <p className="text-xs text-slate-400 pt-1">
            सुरक्षित प्रवेशासाठी फक्त अधिकृत Google अकाउंटने Sign-In करा
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading || emailLoading}
            className="w-full py-3.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-sm flex items-center justify-center gap-3 shadow-lg transition active:scale-[0.99] disabled:opacity-50"
          >
            {loading ? <Loader2 size={20} className="animate-spin text-blue-600" /> : <GoogleLogoIcon />}
            <span>{loading ? 'Google तपासणी सुरू आहे...' : 'Google द्वारे Sign-In करा'}</span>
          </button>

          {showPopupFallback && loading && (
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs text-center space-y-2">
              <div>पॉप-अप विंडो उघडायला वेळ लागत आहे किंवा ब्लॉक झाली आहे.</div>
              <button
                type="button"
                onClick={handleRedirectLogin}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition"
              >
                थेट Redirect ने Sign-In करा
              </button>
            </div>
          )}

          {!loading && (
            <button
              type="button"
              onClick={handleRedirectLogin}
              disabled={emailLoading}
              className="w-full py-2 px-3 rounded-xl bg-slate-700/60 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition border border-slate-600/70 disabled:opacity-50"
            >
              मोबाईल पॉप-अप अडकत असल्यास येथे Redirect ने Login करा
            </button>
          )}
        </div>

        {displayedError && (
          <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs space-y-2">
            <div className="flex items-start gap-2 leading-relaxed">
              <AlertTriangle size={16} className="text-red-400 shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
            {showBrowserHelpBox && (
              <div className="pt-2 border-t border-red-500/25 text-[11px] text-amber-200 space-y-1.5 leading-relaxed">
                <div className="font-bold text-amber-300">Edge / इतर डिव्हाइसवर झटपट उपाय:</div>
                <div>• ब्राउझरच्या अ‍ॅड्रेस बारमध्ये <b>Pop-up blocked</b> आयकॉन दिसल्यास <b>Always allow pop-ups</b> निवडा आणि वर पुन्हा क्लिक करा.</div>
                <div>• किंवा पॉप-अप/Redirect शिवाय थेट लॉगिनसाठी खालील बटण वापरा:</div>
                <button
                  type="button"
                  onClick={() => setShowEmailLogin(true)}
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition"
                >
                  <Mail size={13} />
                  ईमेल व पासवर्डने Login उघडा
                </button>
              </div>
            )}
          </div>
        )}

        {resetMessage && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2 leading-relaxed">
            <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
            <span>{resetMessage}</span>
          </div>
        )}

        <div className="border-t border-slate-700/80 pt-3">
          <button
            type="button"
            onClick={() => {
              setShowEmailLogin(prev => !prev);
              setResetMessage('');
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-900/70 hover:bg-slate-900 border border-slate-700 text-slate-300 text-xs font-semibold flex items-center justify-between transition"
          >
            <span className="flex items-center gap-2">
              <Mail size={14} className="text-blue-400" />
              ईमेल व पासवर्डने Login करा (पॉप-अपशिवाय)
            </span>
            {showEmailLogin ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showEmailLogin && (
            <form onSubmit={handleEmailLoginSubmit} className="mt-3 p-3.5 rounded-xl bg-slate-900/80 border border-slate-700 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  अधिकृत ईमेल पत्ता (Email)
                </label>
                <div className="relative">
                  <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="उदा. secretaryilada1425@gmail.com"
                    autoComplete="email"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-800 border border-slate-600 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  पासवर्ड (Password)
                </label>
                <div className="relative">
                  <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="पासवर्ड टाका"
                    autoComplete="current-password"
                    className="w-full pl-9 pr-9 py-2 rounded-lg bg-slate-800 border border-slate-600 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(prev => !prev)}
                    aria-label={showPassword ? 'पासवर्ड लपवा' : 'पासवर्ड पहा'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={emailLoading || loading}
                className="w-full py-2.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                {emailLoading && <Loader2 size={14} className="animate-spin" />}
                <span>{emailLoading ? 'लॉगिन तपासत आहे...' : 'ईमेल व पासवर्डने Login करा'}</span>
              </button>

              <button
                type="button"
                onClick={handlePasswordReset}
                disabled={emailLoading || loading}
                className="w-full text-[11px] text-blue-300 hover:text-blue-200 underline underline-offset-2 text-center py-0.5 disabled:opacity-50"
              >
                पासवर्ड माहित नाही / प्रथमच सेट करायचा आहे? (Reset Link ईमेलवर पाठवा)
              </button>
            </form>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 text-[11px] text-slate-400 space-y-1.5">
          <div className="font-semibold text-slate-300">प्रवेश स्तर (Authorized Access):</div>
          <div>• <b>Admin:</b> <span className="font-mono text-blue-300">{PRIMARY_ADMIN_EMAIL}</span></div>
          <div>• <b>साधा User:</b> Admin ने मान्यता दिलेले <b>Limited Entry</b> किंवा <b>Self Member View</b> Google ईमेल्स</div>
        </div>

        {isLocalHost && devPreviewRole === 'logged_out' && (
          <button
            type="button"
            onClick={() => setDevPreviewRole(null)}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
          >
            <Unlock size={15} />
            Localhost पूर्ण App उघडा (Bypass Login)
          </button>
        )}
      </div>
    </div>
  );
};

const MainLayout = () => {
  const { isAuthenticated, authLoading, currentAccess } = useApp();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const isGlobalSearchOpenRef = React.useRef(isGlobalSearchOpen);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    isGlobalSearchOpenRef.current = isGlobalSearchOpen;
  }, [isGlobalSearchOpen]);

  // Global Keyboard Shortcut (Ctrl+K / Cmd+K or '/') for Quick Search (Admin only)
  useEffect(() => {
    if (!isAuthenticated || !currentAccess?.isAdmin) return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsGlobalSearchOpen(prev => !prev);
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !target?.isContentEditable) {
          e.preventDefault();
          setIsGlobalSearchOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isAuthenticated, currentAccess?.isAdmin]);

  // Handle Android hardware back button for step-by-step navigation
  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).Capacitor) {
      let listener: any;

      CapacitorApp.addListener('backButton', () => {
        if (isGlobalSearchOpenRef.current) {
          setIsGlobalSearchOpen(false);
          return;
        }
        const currentHash = window.location.hash;

        // Check if we're on the dashboard/home page
        if (currentHash === '#/' || currentHash === '' || currentHash === '#') {
          // Exit app if on dashboard
          CapacitorApp.exitApp();
        } else {
          // Step-by-step navigation using React Router
          navigate(-1);
        }
      }).then(handle => {
        listener = handle;
      });

      return () => {
        if (listener) listener.remove();
      };
    }
  }, [navigate]);

  // Redirect to login if not authenticated
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated && location.pathname !== '/login') {
      navigate('/login', { replace: true });
    }
  }, [authLoading, isAuthenticated, location.pathname, navigate]);

  // Redirect role-restricted routes cleanly
  useEffect(() => {
    if (!isAuthenticated || !currentAccess) return;
    if (!canAccessRoute(currentAccess, location.pathname)) {
      navigate(getDefaultRouteForAccess(currentAccess), { replace: true });
    }
  }, [isAuthenticated, currentAccess, location.pathname, navigate]);

  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 300);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 text-white gap-3">
        <Loader2 className="w-10 h-10 animate-spin text-blue-500" />
        <p className="text-xs text-slate-400">प्रवेश तपासणी सुरू आहे...</p>
      </div>
    );
  }

  // Show Google Sign-In screen for unauthenticated / unauthorized users
  if (!isAuthenticated || !currentAccess) {
    return (
      <Routes>
        <Route path="/login" element={<LoginScreen />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const defaultRoute = getDefaultRouteForAccess(currentAccess);
  const guardElement = (path: string, element: React.ReactElement) =>
    canAccessRoute(currentAccess, path) ? element : <Navigate to={defaultRoute} replace />;

  // Protected routes for authenticated users
  return (
    <div className="flex bg-slate-50 dark:bg-slate-900 min-h-screen transition-colors duration-200">
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} onOpenSearch={() => setIsGlobalSearchOpen(true)} />
      <div className="flex-1 min-w-0 md:ml-64 flex flex-col w-full transition-all duration-300 print:ml-0 print:w-full overflow-x-clip pt-16 md:pt-0">
        <div className="md:hidden flex items-center justify-between bg-slate-900 text-white fixed top-0 left-0 right-0 z-50 shadow-md no-print h-16 px-4 w-full" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <Link
            to={defaultRoute}
            onClick={() => {
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            title="डॅशबोर्डवर जा (Dashboard)"
            className="flex items-center gap-2 min-w-0 hover:opacity-90 active:scale-[0.98] transition cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full overflow-hidden ring-1 ring-blue-400/50 bg-amber-50 shrink-0 shadow">
              <img
                src="./icon-512.png"
                alt="Society Ilada Logo"
                className="w-full h-full object-cover scale-[1.03]"
              />
            </div>
            <div className="font-bold text-base text-blue-400 truncate">Society Ilada</div>
          </Link>
          <div className="flex items-center gap-2">
            {currentAccess.isAdmin && (
              <button
                onClick={() => setIsGlobalSearchOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-full border border-slate-700 text-xs font-semibold transition active:scale-95"
                title="झटपट शोधा (Quick Search)"
              >
                <Search size={14} className="text-blue-400" />
                <span>शोधा</span>
              </button>
            )}
            <button onClick={() => setIsSidebarOpen(true)} className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-full transition"><Menu size={20} /></button>
          </div>
        </div>
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/my-account" element={guardElement('/my-account', <MyAccount />)} />
          <Route path="/" element={guardElement('/', <Dashboard />)} />
          <Route path="/members" element={guardElement('/members', <Members />)} />
          <Route path="/members/:id" element={guardElement('/members/detail', <MemberDetails />)} />
          <Route path="/transactions" element={guardElement('/transactions', <Transactions />)} />
          <Route path="/expenses" element={guardElement('/expenses', <Expenses />)} />
          <Route path="/bank-audit" element={guardElement('/bank-audit', <BankAudit />)} />
          <Route path="/meetings" element={guardElement('/meetings', <Meetings />)} />
          <Route path="/paddy-purchase" element={guardElement('/paddy-purchase', <PaddyPurchase />)} />
          <Route path="/paddy-farmers" element={guardElement('/paddy-farmers', <PaddyFarmers />)} />
          <Route path="/paddy-billing" element={guardElement('/paddy-billing', <PaddyBilling />)} />
          <Route path="/paddy-farmer/:season/:farmerKey" element={guardElement('/paddy-farmer/item/key', <PaddyFarmerProfile />)} />
          <Route path="/custom-registers" element={guardElement('/custom-registers', <CustomRegisters />)} />
          <Route path="/dispatch" element={guardElement('/dispatch', <Dispatch />)} />
          <Route path="/inventory-entry" element={guardElement('/inventory-entry', <InventoryEntry />)} />
          <Route path="/reports" element={guardElement('/reports', <Reports />)} />
          <Route path="/reports/:categoryId" element={guardElement('/reports', <Reports />)} />
          <Route path="/reports/:categoryId/:subTab" element={guardElement('/reports', <Reports />)} />
          <Route path="/reports/:categoryId/*" element={guardElement('/reports', <Reports />)} />
          <Route path="/loan-calculator" element={guardElement('/loan-calculator', <LoanCalculatorPage />)} />
          <Route path="/ncl" element={guardElement('/ncl', <NclManager />)} />
          <Route path="/tools" element={guardElement('/tools', <Tools />)} />
          <Route path="/settings" element={guardElement('/settings', <Settings />)} />
          <Route path="*" element={<Navigate to={defaultRoute} replace />} />
        </Routes>
        </Suspense>
      </div>
      {currentAccess.isAdmin && <AIChatWidget />}
      {currentAccess.isAdmin && (
        <GlobalSearchModal isOpen={isGlobalSearchOpen} onClose={() => setIsGlobalSearchOpen(false)} />
      )}
      {showScrollTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-24 md:bottom-4 right-3 md:right-4 z-[99] p-2.5 bg-blue-600/95 dark:bg-blue-500/95 text-white rounded-full shadow-lg hover:bg-blue-700 active:scale-95 transition-all duration-200 print:hidden border border-white/25"
          title="Scroll to Top"
          aria-label="वर स्क्रोल करा"
        >
          <ArrowUp size={18} />
        </button>
      )}
    </div>
  );
};

const App = () => {
  return (
    <AppProvider>
      <DialogProvider>
        <HashRouter>
          <MainLayout />
        </HashRouter>
      </DialogProvider>
    </AppProvider>
  );
};

export default App;
