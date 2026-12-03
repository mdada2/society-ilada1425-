import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, ShieldCheck, KeyRound } from 'lucide-react';

export interface ConfirmDialogOptions {
    title: string;
    titleMr?: string;
    message: string;
    messageMr?: string;
    icon?: string;
    confirmText?: string;
    confirmTextMr?: string;
    cancelText?: string;
    cancelTextMr?: string;
    confirmColor?: 'red' | 'blue' | 'green' | 'amber';
    /** When provided, user must enter matching Security PIN before confirming */
    requirePin?: string;
    pinLabelMr?: string;
    pinLabel?: string;
}

interface ConfirmDialogProps {
    isOpen: boolean;
    options: ConfirmDialogOptions;
    onConfirm: () => void;
    onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ isOpen, options, onConfirm, onCancel }) => {
    const [show, setShow] = useState(false);
    const [pinInput, setPinInput] = useState('');
    const [pinError, setPinError] = useState('');
    const pinInputRef = useRef<HTMLInputElement>(null);

    const expectedPin = typeof options.requirePin === 'string' ? options.requirePin.trim() : '';
    const needsPin = expectedPin.length > 0;

    useEffect(() => {
        if (isOpen) {
            setPinInput('');
            setPinError('');
            setTimeout(() => {
                setShow(true);
                if (needsPin) {
                    pinInputRef.current?.focus();
                }
            }, 15);
        } else {
            setShow(false);
            setPinInput('');
            setPinError('');
        }
    }, [isOpen, options, needsPin]);

    if (!isOpen || typeof document === 'undefined') return null;

    const {
        title,
        titleMr,
        message,
        messageMr,
        icon = '⚠️',
        confirmText = 'Confirm',
        confirmTextMr = 'होय',
        cancelText = 'Cancel',
        cancelTextMr = 'रद्द करा',
        confirmColor = 'blue',
        pinLabelMr = 'पुष्टी करण्यासाठी Security PIN टाका',
        pinLabel = 'Enter Security PIN (configured in Settings)'
    } = options;

    const handleConfirmAction = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (needsPin) {
            const entered = pinInput.trim();
            if (!entered) {
                setPinError('कृपया Security PIN टाका! (PIN Required)');
                pinInputRef.current?.focus();
                return;
            }
            if (entered !== expectedPin) {
                setPinError('चुकीचा Security PIN! कृपया योग्य PIN टाका. (Incorrect PIN)');
                setPinInput('');
                pinInputRef.current?.focus();
                return;
            }
        }
        onConfirm();
    };

    const colorClasses = {
        red: 'bg-red-600 hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-800',
        blue: 'bg-blue-600 hover:bg-blue-700 dark:bg-blue-700 dark:hover:bg-blue-800',
        green: 'bg-green-600 hover:bg-green-700 dark:bg-green-700 dark:hover:bg-green-800',
        amber: 'bg-amber-600 hover:bg-amber-700 dark:bg-amber-700 dark:hover:bg-amber-800'
    };

    return createPortal(
        <div
            className={`fixed inset-0 z-[210] !mt-0 overflow-y-auto flex items-center justify-center p-4 transition-all duration-200 ${show ? 'opacity-100' : 'opacity-0'
                }`}
            onClick={onCancel}
        >
            {/* Backdrop */}
            <div className="fixed inset-0 bg-black/55 dark:bg-black/75 backdrop-blur-sm" />

            {/* Dialog */}
            <div
                className={`relative my-auto bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-2xl shadow-2xl max-w-md w-full transform transition-all duration-200 ${show ? 'scale-100 translate-y-0' : 'scale-95 translate-y-4'
                    }`}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Close button */}
                <button
                    onClick={onCancel}
                    className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                >
                    <X size={20} />
                </button>

                {/* Content */}
                <form onSubmit={handleConfirmAction} className="p-6">
                    {/* Icon */}
                    <div className="flex justify-center mb-4">
                        {needsPin ? (
                            <div className="w-14 h-14 rounded-2xl bg-red-100 dark:bg-red-900/40 border border-red-200 dark:border-red-800/70 flex items-center justify-center text-red-600 dark:text-red-400 shadow-sm">
                                <ShieldCheck size={30} />
                            </div>
                        ) : (
                            <span className="text-5xl">{icon}</span>
                        )}
                    </div>

                    {/* Title */}
                    <div className="text-center mb-3">
                        {titleMr && (
                            <h2 className="text-xl font-bold text-slate-800 dark:text-white mb-1">
                                {titleMr}
                            </h2>
                        )}
                        <h3 className={`${titleMr ? 'text-sm' : 'text-xl font-bold'} text-slate-600 dark:text-slate-300`}>
                            {title}
                        </h3>
                    </div>

                    {/* Message */}
                    <div className={`text-center ${needsPin ? 'mb-4' : 'mb-6'}`}>
                        {messageMr && (
                            <p className="text-slate-700 dark:text-slate-300 mb-1 whitespace-pre-line">
                                {messageMr}
                            </p>
                        )}
                        <p className={`${messageMr ? 'text-sm' : ''} text-slate-600 dark:text-slate-400 whitespace-pre-line`}>
                            {message}
                        </p>
                    </div>

                    {/* Security PIN Gate (when requirePin is provided) */}
                    {needsPin && (
                        <div className="mb-5 p-3.5 rounded-xl bg-red-50/75 dark:bg-red-950/30 border border-red-200/80 dark:border-red-900/60">
                            <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-red-700 dark:text-red-300 mb-2">
                                <KeyRound size={14} />
                                <span>{pinLabelMr}</span>
                            </div>
                            <input
                                ref={pinInputRef}
                                type="password"
                                inputMode="numeric"
                                autoComplete="off"
                                maxLength={Math.max(4, expectedPin.length)}
                                value={pinInput}
                                onChange={(e) => {
                                    setPinInput(e.target.value);
                                    if (pinError) setPinError('');
                                }}
                                placeholder="••••"
                                aria-label="Security PIN"
                                className="w-full text-center text-2xl tracking-[0.55em] font-bold py-2 px-3 bg-white dark:bg-slate-900 border-2 border-red-200 dark:border-red-800 rounded-xl focus:border-red-500 outline-none text-slate-800 dark:text-white placeholder-slate-300 dark:placeholder-slate-600 transition-colors"
                            />
                            <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 mt-1.5">
                                {pinLabel}
                            </p>
                            {pinError && (
                                <p className="text-xs text-center font-bold text-red-600 dark:text-red-400 mt-2">
                                    {pinError}
                                </p>
                            )}
                        </div>
                    )}

                    {/* Buttons */}
                    <div className="flex gap-3">
                        <button
                            type="button"
                            onClick={onCancel}
                            className="flex-1 px-4 py-3 rounded-lg font-semibold bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-white transition-colors"
                        >
                            <div className="text-sm">{cancelTextMr}</div>
                            <div className="text-xs text-slate-600 dark:text-slate-400">{cancelText}</div>
                        </button>
                        <button
                            type="submit"
                            className={`flex-1 px-4 py-3 rounded-lg font-semibold text-white transition-colors ${colorClasses[confirmColor]}`}
                        >
                            <div className="text-sm">{confirmTextMr}</div>
                            <div className="text-xs opacity-90">{confirmText}</div>
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
};
