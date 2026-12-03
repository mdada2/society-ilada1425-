import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { ConfirmDialog, ConfirmDialogOptions } from '../components/ConfirmDialog';
import { ToastContainer } from '../components/ToastContainer';
import {
    ToastMessage,
    ToastType,
    showAppToast,
    dismissAppToast,
    subscribeToasts,
} from '../utils/toastBus';

interface DialogContextType {
    showConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
    showToast: (message: string, type?: ToastType, title?: string, durationMs?: number) => void;
}

const DialogContext = createContext<DialogContextType | undefined>(undefined);

export const DialogProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [toasts, setToasts] = useState<ToastMessage[]>([]);
    const [options, setOptions] = useState<ConfirmDialogOptions>({
        title: '',
        message: ''
    });
    const [resolvePromise, setResolvePromise] = useState<((value: boolean) => void) | null>(null);

    useEffect(() => {
        return subscribeToasts(setToasts);
    }, []);

    // Route browser-native window.alert calls across legacy screens into the App Toast UI
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const originalAlert = window.alert.bind(window);
        window.alert = (message?: unknown) => {
            const text = typeof message === 'string' ? message : String(message ?? '');
            if (!text.trim()) return;
            showAppToast(text);
        };
        return () => {
            window.alert = originalAlert;
        };
    }, []);

    const showToast = useCallback(
        (message: string, type?: ToastType, title?: string, durationMs?: number) => {
            showAppToast(message, type, title, durationMs);
        },
        []
    );

    const showConfirm = (opts: ConfirmDialogOptions): Promise<boolean> => {
        setOptions(opts);
        setIsOpen(true);

        return new Promise<boolean>((resolve) => {
            setResolvePromise(() => resolve);
        });
    };

    const handleConfirm = () => {
        setIsOpen(false);
        if (resolvePromise) {
            resolvePromise(true);
            setResolvePromise(null);
        }
    };

    const handleCancel = () => {
        setIsOpen(false);
        if (resolvePromise) {
            resolvePromise(false);
            setResolvePromise(null);
        }
    };

    return (
        <DialogContext.Provider value={{ showConfirm, showToast }}>
            {children}
            <ConfirmDialog
                isOpen={isOpen}
                options={options}
                onConfirm={handleConfirm}
                onCancel={handleCancel}
            />
            <ToastContainer toasts={toasts} onDismiss={dismissAppToast} />
        </DialogContext.Provider>
    );
};

export const useDialog = (): DialogContextType => {
    const context = useContext(DialogContext);
    if (!context) {
        throw new Error('useDialog must be used within DialogProvider');
    }
    return context;
};
