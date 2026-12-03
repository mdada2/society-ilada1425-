export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
    id: string;
    message: string;
    title?: string;
    type: ToastType;
    durationMs: number;
    createdAt: number;
}

type ToastListener = (toasts: ToastMessage[]) => void;

const MAX_TOASTS = 4;
let activeToasts: ToastMessage[] = [];
const listeners = new Set<ToastListener>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

const emit = () => {
    const snapshot = [...activeToasts];
    listeners.forEach((listener) => listener(snapshot));
};

/**
 * Infers toast severity cleanly from legacy alert or utility strings (Marathi & English).
 */
export function inferToastType(rawMessage: string): ToastType {
    const msg = rawMessage.trim();
    const lower = msg.toLowerCase();

    if (
        msg.startsWith('❌') ||
        msg.startsWith('🚫') ||
        /(error|failed|failure|invalid|cannot|corrupt|denied|permission|mismatch|rejected|crash)/i.test(lower) ||
        /(त्रुटी|अयशस्वी|चूक|वैध नाही|नाकारली|नाकारले|डेटा सापडला नाही|जुळला नाही|जुळत नाही|रद्द झाले)/.test(msg)
    ) {
        return 'error';
    }

    if (
        msg.startsWith('⚠️') ||
        msg.startsWith('⚠') ||
        /(warning|please |required|missing|not found|empty|select at least|exceed|limit|no data|no records|timeout)/i.test(lower) ||
        /(कृपया|आवश्यक|किमान|मर्यादा|सापडले नाहीत|माहिती नाही|निवडा|रिकामे|प्रतीक्षा|तात्पुरते)/.test(msg)
    ) {
        return 'warning';
    }

    if (
        msg.startsWith('✅') ||
        msg.startsWith('✔') ||
        /(success|saved|updated|deleted|removed|copied|exported|imported|restored|downloaded|completed|verified|done|added|linked|synced)/i.test(lower) ||
        /(यशस्वी|नोंद झाले|नोंद झाली|नोंदणी|सेव्ह|जतन|अपडेट|सुधारणा|कॉपी|काढून टाकले|काढली|काढला|डिलीट|डाउनलोड|पूर्ण झाले|पूर्ण झाली|तयार|जोडले|जोडली|लिंक|मिलावली|इम्पोर्ट|एक्सपोर्ट|रिस्टोअर|पेमेंट जमा)/.test(msg)
    ) {
        return 'success';
    }

    return 'info';
}

function cleanToastText(message: string): string {
    return message.replace(/^(✅|✔️|✔|❌|🚫|⚠️|⚠|ℹ️|ℹ)\s*/u, '').trim();
}

export function dismissAppToast(id: string): void {
    const timer = timers.get(id);
    if (timer) {
        clearTimeout(timer);
        timers.delete(id);
    }
    const next = activeToasts.filter((t) => t.id !== id);
    if (next.length !== activeToasts.length) {
        activeToasts = next;
        emit();
    }
}

export function clearAllAppToasts(): void {
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
    if (activeToasts.length > 0) {
        activeToasts = [];
        emit();
    }
}

export function showAppToast(
    message: string,
    type?: ToastType,
    title?: string,
    durationMs?: number
): string {
    const cleaned = cleanToastText(String(message ?? ''));
    if (!cleaned) return '';

    const resolvedType = type ?? inferToastType(String(message ?? ''));
    const defaultDuration =
        resolvedType === 'error' ? 5200 : resolvedType === 'warning' ? 4400 : 3400;
    const resolvedDuration = durationMs ?? defaultDuration;
    const now = Date.now();

    // Prevent accidental rapid duplicate toasts within 500ms
    const duplicate = activeToasts.find(
        (t) => t.message === cleaned && t.type === resolvedType && now - t.createdAt < 500
    );
    if (duplicate) return duplicate.id;

    const id = `toast-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const entry: ToastMessage = {
        id,
        message: cleaned,
        title,
        type: resolvedType,
        durationMs: resolvedDuration,
        createdAt: now,
    };

    const next = [...activeToasts, entry];
    if (next.length > MAX_TOASTS) {
        const overflow = next.slice(0, next.length - MAX_TOASTS);
        overflow.forEach((o) => {
            const oldTimer = timers.get(o.id);
            if (oldTimer) {
                clearTimeout(oldTimer);
                timers.delete(o.id);
            }
        });
        activeToasts = next.slice(next.length - MAX_TOASTS);
    } else {
        activeToasts = next;
    }

    emit();

    if (resolvedDuration > 0) {
        const timer = setTimeout(() => dismissAppToast(id), resolvedDuration);
        timers.set(id, timer);
    }

    return id;
}

export function subscribeToasts(listener: ToastListener): () => void {
    listeners.add(listener);
    listener([...activeToasts]);
    return () => {
        listeners.delete(listener);
    };
}
