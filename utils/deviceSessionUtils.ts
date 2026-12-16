import { DeviceCategory, LoginSessionRecord, UserRole } from '../types';

export const SESSION_ID_STORAGE_KEY = 'ilada_active_session_id';
export const DEVICE_LABEL_STORAGE_KEY = 'ilada_custom_device_label';
export const LOGIN_SESSIONS_LOCAL_KEY = 'ilada_login_sessions';
export const MAX_LOGIN_HISTORY_SESSIONS = 30;
export const SESSION_HEARTBEAT_INTERVAL_MS = 10 * 60 * 1000;

export interface ParsedDeviceMetadata {
  deviceCategory: DeviceCategory;
  osName: string;
  browserName: string;
  deviceModel?: string;
  deviceLabel: string;
  isNativeApp: boolean;
}

const generateSessionId = (): string =>
  `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export const getOrCreateActiveSessionId = (): string => {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'sess_ssr';
  }
  const existing = window.localStorage.getItem(SESSION_ID_STORAGE_KEY);
  if (existing && existing.trim()) return existing.trim();
  const next = generateSessionId();
  try {
    window.localStorage.setItem(SESSION_ID_STORAGE_KEY, next);
  } catch {
    // Ignore quota errors
  }
  return next;
};

export const rotateActiveSessionId = (): string => {
  const next = generateSessionId();
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SESSION_ID_STORAGE_KEY, next);
    } catch {
      // Ignore quota errors
    }
  }
  return next;
};

export const getStoredCustomDeviceLabel = (): string => {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  return window.localStorage.getItem(DEVICE_LABEL_STORAGE_KEY) || '';
};

export const setStoredCustomDeviceLabel = (label: string): void => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const trimmed = label.trim();
  try {
    if (trimmed) window.localStorage.setItem(DEVICE_LABEL_STORAGE_KEY, trimmed);
    else window.localStorage.removeItem(DEVICE_LABEL_STORAGE_KEY);
  } catch {
    // Ignore quota errors
  }
};

const formatFriendlyMobileModel = (rawModel: string): string => {
  const m = rawModel.trim().replace(/\s+Build\/.*$/i, '').trim();
  if (!m || m === 'K' || m.length <= 1) return '';
  if (/^SM-/i.test(m)) return `Samsung ${m.toUpperCase()}`;
  if (/^CPH\d+/i.test(m)) return `OPPO ${m.toUpperCase()}`;
  if (/^RMX\d+/i.test(m)) return `realme ${m.toUpperCase()}`;
  if (/^(2[2-6]\d{4,}|Redmi|M\d{4}|POCO)/i.test(m) && !/^Redmi|^POCO/i.test(m)) {
    return `Xiaomi ${m.toUpperCase()}`;
  }
  if (/^(V\d{4}|vivo)/i.test(m) && !/^vivo/i.test(m)) return `vivo ${m.toUpperCase()}`;
  if (/^(LE\d{4}|NE\d{4}|CPH2\d+|OnePlus)/i.test(m) && !/^OnePlus/i.test(m)) return m.toUpperCase();
  if (/^(Moto|XT\d{4})/i.test(m)) return `Motorola ${m}`;
  return m;
};

/**
 * Parses browser / Android WebView / Capacitor User-Agent and optional Chromium Client Hints
 * into friendly PC/Mobile category, OS, Browser, and exposed device model.
 */
export const parseDeviceMetadata = (options: {
  userAgent?: string;
  platform?: string;
  isNativePlatform?: boolean;
  highEntropyModel?: string;
} = {}): ParsedDeviceMetadata => {
  const ua = options.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isNativeApp = Boolean(options.isNativePlatform);

  let deviceCategory: DeviceCategory = 'desktop';
  let osName = 'Unknown OS';
  let deviceModel: string | undefined;

  if (/iPad/i.test(ua) || (/\bMacintosh\b/i.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document)) {
    deviceCategory = 'tablet';
    osName = 'iPadOS';
    deviceModel = 'iPad';
  } else if (/iPhone/i.test(ua)) {
    deviceCategory = 'mobile';
    const iosMatch = ua.match(/OS\s(\d+[_\d]*)/i);
    const ver = iosMatch ? iosMatch[1].replace(/_/g, '.') : '';
    osName = ver ? `iOS ${ver}` : 'iOS';
    deviceModel = 'iPhone';
  } else if (/Android/i.test(ua)) {
    const andVerMatch = ua.match(/Android\s([\d.]+)/i);
    osName = andVerMatch ? `Android ${andVerMatch[1]}` : 'Android';
    deviceCategory = /Mobile/i.test(ua) || isNativeApp ? 'mobile' : 'tablet';

    if (options.highEntropyModel) {
      const formattedHint = formatFriendlyMobileModel(options.highEntropyModel);
      if (formattedHint) deviceModel = formattedHint;
    }
    if (!deviceModel) {
      const uaModelMatch = ua.match(/Android[^;)]*;\s*([^;)]+?)\s*(?:Build\/|\))/i);
      if (uaModelMatch && uaModelMatch[1]) {
        const cleaned = formatFriendlyMobileModel(uaModelMatch[1]);
        if (cleaned) deviceModel = cleaned;
      }
    }
  } else if (/Windows NT/i.test(ua)) {
    deviceCategory = 'desktop';
    osName = /Windows NT 10\.0/i.test(ua) ? 'Windows 10/11 PC' : 'Windows PC';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    deviceCategory = 'desktop';
    osName = 'Mac PC';
  } else if (/CrOS/i.test(ua)) {
    deviceCategory = 'desktop';
    osName = 'Chromebook';
  } else if (/Linux/i.test(ua)) {
    deviceCategory = 'desktop';
    osName = 'Linux PC';
  }

  let browserName = 'Browser';
  if (isNativeApp) {
    browserName = 'Android App';
  } else if (/EdgA?\/|EdgiOS\//i.test(ua)) {
    browserName = 'Edge';
  } else if (/OPR\/|Opera/i.test(ua)) {
    browserName = 'Opera';
  } else if (/SamsungBrowser\//i.test(ua)) {
    browserName = 'Samsung Internet';
  } else if (/Firefox\/|FxiOS\//i.test(ua)) {
    browserName = 'Firefox';
  } else if (/\bwv\b|Version\/[\d.]+.*Chrome\//i.test(ua)) {
    browserName = 'Android WebView';
  } else if (/Chrome\/|CriOS\//i.test(ua)) {
    browserName = 'Chrome';
  } else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) {
    browserName = 'Safari';
  }

  const labelParts: string[] = [];
  if (deviceCategory === 'desktop') {
    labelParts.push(osName);
    labelParts.push(browserName);
  } else {
    labelParts.push(osName);
    if (deviceModel && deviceModel.toLowerCase() !== osName.toLowerCase()) {
      labelParts.push(deviceModel);
    }
    labelParts.push(browserName);
  }

  return {
    deviceCategory,
    osName,
    browserName,
    ...(deviceModel ? { deviceModel } : {}),
    deviceLabel: labelParts.join(' • '),
    isNativeApp
  };
};

/**
 * Queries Chromium Client Hints (`navigator.userAgentData.getHighEntropyValues`) asynchronously
 * when supported to extract an exact hardware phone model when UA strings freeze it as `K`.
 */
export const detectLiveDeviceMetadata = async (isNativePlatform = false): Promise<ParsedDeviceMetadata> => {
  let highEntropyModel: string | undefined;
  try {
    const navAny = typeof navigator !== 'undefined' ? (navigator as any) : null;
    if (navAny?.userAgentData?.getHighEntropyValues) {
      const hints = await navAny.userAgentData.getHighEntropyValues(['model']);
      if (hints?.model) highEntropyModel = String(hints.model);
    }
  } catch {
    // Ignore browsers that block or disallow high-entropy UA hints
  }
  return parseDeviceMetadata({
    isNativePlatform,
    highEntropyModel
  });
};

export const pruneAndSortLoginSessions = (
  sessions: LoginSessionRecord[],
  maxCount = MAX_LOGIN_HISTORY_SESSIONS
): LoginSessionRecord[] => {
  const dedup = new Map<string, LoginSessionRecord>();
  sessions.forEach(s => {
    if (!s?.sessionId) return;
    const prev = dedup.get(s.sessionId);
    if (!prev) {
      dedup.set(s.sessionId, s);
      return;
    }
    // Never un-revoke a revoked session once marked revoked
    if (prev.status === 'revoked' || s.status === 'revoked') {
      const revokedOne = s.status === 'revoked' ? s : prev;
      dedup.set(s.sessionId, {
        ...prev,
        ...s,
        status: 'revoked',
        loggedOutAt: revokedOne.loggedOutAt || Math.max(prev.lastSeenAt, s.lastSeenAt),
        revokedByEmail: revokedOne.revokedByEmail || prev.revokedByEmail || s.revokedByEmail
      });
    } else {
      dedup.set(s.sessionId, s.lastSeenAt >= prev.lastSeenAt ? s : prev);
    }
  });

  return Array.from(dedup.values())
    .sort((a, b) => {
      const aActive = a.status === 'active' ? 0 : 1;
      const bActive = b.status === 'active' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return (b.lastSeenAt || b.loginAt) - (a.lastSeenAt || a.loginAt);
    })
    .slice(0, Math.max(1, maxCount));
};

export const buildSessionRecord = (params: {
  sessionId: string;
  userEmail: string;
  displayName?: string;
  role: UserRole;
  meta: ParsedDeviceMetadata;
  customLabel?: string;
  existing?: LoginSessionRecord;
  now?: number;
}): LoginSessionRecord => {
  const ts = params.now ?? Date.now();
  const resolvedCustomLabel = (params.customLabel ?? params.existing?.customLabel ?? '').trim();
  const next: LoginSessionRecord = {
    sessionId: params.sessionId,
    userEmail: params.userEmail,
    ...(params.displayName ? { displayName: params.displayName } : {}),
    role: params.role,
    deviceCategory: params.meta.deviceCategory,
    deviceLabel: params.meta.deviceLabel,
    ...(resolvedCustomLabel ? { customLabel: resolvedCustomLabel } : {}),
    osName: params.meta.osName,
    browserName: params.meta.browserName,
    ...(params.meta.deviceModel || params.existing?.deviceModel
      ? { deviceModel: params.meta.deviceModel || params.existing?.deviceModel }
      : {}),
    ...(params.meta.isNativeApp ? { isNativeApp: true } : {}),
    status: 'active',
    loginAt: params.existing?.loginAt || ts,
    lastSeenAt: ts
  };
  return next;
};

export const upsertLoginSession = (
  sessions: LoginSessionRecord[],
  record: LoginSessionRecord,
  maxCount = MAX_LOGIN_HISTORY_SESSIONS
): LoginSessionRecord[] => {
  const withoutTarget = sessions.filter(s => s.sessionId !== record.sessionId);
  return pruneAndSortLoginSessions([record, ...withoutTarget], maxCount);
};

export const revokeLoginSessions = (
  sessions: LoginSessionRecord[],
  targetSessionIds: ReadonlySet<string>,
  revokedByEmail?: string,
  now: number = Date.now()
): LoginSessionRecord[] =>
  pruneAndSortLoginSessions(
    sessions.map(s =>
      targetSessionIds.has(s.sessionId)
        ? {
            ...s,
            status: 'revoked',
            loggedOutAt: s.loggedOutAt || now,
            lastSeenAt: Math.max(s.lastSeenAt, now),
            ...(revokedByEmail ? { revokedByEmail } : {})
          }
        : s
    )
  );

export const markSessionLoggedOut = (
  sessions: LoginSessionRecord[],
  sessionId: string,
  now: number = Date.now()
): LoginSessionRecord[] =>
  pruneAndSortLoginSessions(
    sessions.map(s =>
      s.sessionId === sessionId && s.status !== 'revoked'
        ? {
            ...s,
            status: 'logged_out',
            loggedOutAt: now,
            lastSeenAt: Math.max(s.lastSeenAt, now)
          }
        : s
    )
  );

export const updateSessionCustomLabel = (
  sessions: LoginSessionRecord[],
  sessionId: string,
  customLabel: string
): LoginSessionRecord[] => {
  const trimmed = customLabel.trim();
  return sessions.map(s => {
    if (s.sessionId !== sessionId) return s;
    const copy = { ...s };
    if (trimmed) copy.customLabel = trimmed;
    else delete copy.customLabel;
    return copy;
  });
};

export const isSessionRevoked = (
  sessions: LoginSessionRecord[],
  sessionId: string
): boolean => sessions.some(s => s.sessionId === sessionId && s.status === 'revoked');
