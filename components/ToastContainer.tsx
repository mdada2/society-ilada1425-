import React from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { ToastMessage, ToastType } from '../utils/toastBus';

interface ToastContainerProps {
    toasts: ToastMessage[];
    onDismiss: (id: string) => void;
}

const STYLE_MAP: Record<
    ToastType,
    {
        container: string;
        iconBg: string;
        accentBar: string;
        titleColor: string;
        defaultTitle: string;
        Icon: React.FC<{ className?: string }>;
    }
> = {
    success: {
        container:
            'border-emerald-200/90 dark:border-emerald-800/80 bg-white/95 dark:bg-slate-800/95 shadow-emerald-950/10',
        iconBg: 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-600 dark:text-emerald-400',
        accentBar: 'bg-emerald-500',
        titleColor: 'text-emerald-800 dark:text-emerald-300',
        defaultTitle: 'पूर्ण झाले',
        Icon: CheckCircle2,
    },
    error: {
        container:
            'border-red-200/90 dark:border-red-800/80 bg-white/95 dark:bg-slate-800/95 shadow-red-950/10',
        iconBg: 'bg-red-100 dark:bg-red-900/45 text-red-600 dark:text-red-400',
        accentBar: 'bg-red-500',
        titleColor: 'text-red-800 dark:text-red-300',
        defaultTitle: 'त्रुटी',
        Icon: AlertCircle,
    },
    warning: {
        container:
            'border-amber-200/90 dark:border-amber-800/80 bg-white/95 dark:bg-slate-800/95 shadow-amber-950/10',
        iconBg: 'bg-amber-100 dark:bg-amber-900/45 text-amber-600 dark:text-amber-400',
        accentBar: 'bg-amber-500',
        titleColor: 'text-amber-800 dark:text-amber-300',
        defaultTitle: 'सूचना',
        Icon: AlertTriangle,
    },
    info: {
        container:
            'border-blue-200/90 dark:border-blue-800/80 bg-white/95 dark:bg-slate-800/95 shadow-blue-950/10',
        iconBg: 'bg-blue-100 dark:bg-blue-900/45 text-blue-600 dark:text-blue-400',
        accentBar: 'bg-blue-500',
        titleColor: 'text-blue-800 dark:text-blue-300',
        defaultTitle: 'माहिती',
        Icon: Info,
    },
};

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
    if (toasts.length === 0 || typeof document === 'undefined') return null;

    return createPortal(
        <div
            aria-live="polite"
            aria-atomic="false"
            className="fixed z-[250] pointer-events-none left-1/2 -translate-x-1/2 sm:left-auto sm:right-5 sm:translate-x-0 w-[calc(100vw-1.5rem)] max-w-sm flex flex-col gap-2.5"
            style={{ top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' }}
        >
            {toasts.map((toast) => {
                const theme = STYLE_MAP[toast.type];
                const { Icon } = theme;
                const heading = toast.title ?? theme.defaultTitle;

                return (
                    <div
                        key={toast.id}
                        role="status"
                        className={`pointer-events-auto relative overflow-hidden rounded-2xl border backdrop-blur-md shadow-xl transition-all duration-200 animate-in fade-in slide-in-from-top-3 ${theme.container}`}
                    >
                        <div className={`absolute left-0 top-0 bottom-0 w-1 ${theme.accentBar}`} />

                        <div className="flex items-start gap-3 pl-4 pr-3 py-3">
                            <div
                                className={`shrink-0 w-8 h-8 rounded-xl flex items-center justify-center mt-0.5 ${theme.iconBg}`}
                            >
                                <Icon className="w-4 h-4" />
                            </div>

                            <div className="flex-1 min-w-0">
                                <p className={`text-[11px] font-bold uppercase tracking-wider leading-tight ${theme.titleColor}`}>
                                    {heading}
                                </p>
                                <p className="text-[13px] font-medium text-slate-700 dark:text-slate-100 leading-snug mt-0.5 whitespace-pre-line break-words">
                                    {toast.message}
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => onDismiss(toast.id)}
                                aria-label="Close notification"
                                className="shrink-0 p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 transition-colors"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>,
        document.body
    );
};
