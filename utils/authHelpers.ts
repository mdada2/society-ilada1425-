export const GOOGLE_REDIRECT_PENDING_KEY = 'ilada_google_redirect_pending_ts';
export const GOOGLE_REDIRECT_MAX_AGE_MS = 15 * 60 * 1000;

export interface GoogleRedirectOutcome<TUser = unknown> {
  user: TUser | null;
  errorCode: string | null;
  errorMessage: string | null;
  bouncedCrossOrigin: boolean;
}

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  'auth/popup-blocked':
    'ब्राउझरने Google Login पॉप-अप विंडो अडवली आहे. अ‍ॅड्रेस बारच्या कडेला असलेल्या पॉप-अप आयकॉनवर क्लिक करून "Always allow pop-ups" निवडा आणि पुन्हा क्लिक करा, किंवा खालील "ईमेल व पासवर्डने Login" वापरा.',
  'auth/popup-closed-by-user':
    'Google साइन-इन विंडो पूर्ण होण्यापूर्वी बंद झाली. कृपया पुन्हा प्रयत्न करा किंवा खालील "ईमेल व पासवर्डने Login" पर्याय वापरा.',
  'auth/cancelled-popup-request':
    'पूर्वीची साइन-इन विनंती रद्द झाली. कृपया पुन्हा प्रयत्न करा.',
  'auth/redirect-state-lost':
    'Google वरून परत आल्यावर ब्राउझरच्या Tracking Prevention / Third-Party Cookies मर्यादेमुळे Redirect सत्र पूर्ण झाले नाही (Edge / Safari Privacy). कृपया पॉप-अप Allow करून मुख्य "Google द्वारे Sign-In" वापरा किंवा खालील "ईमेल व पासवर्डने Login" करा.',
  'auth/operation-not-supported-in-this-environment':
    'या ब्राउझरमध्ये पॉप-अप साइन-इन समर्थित नाही. कृपया पॉप-अप सेटिंग तपासा किंवा खालील "ईमेल व पासवर्डने Login" वापरा.',
  'auth/unauthorized-domain':
    'हा डोमेन Firebase Console → Authorized Domains मध्ये जोडलेला नाही.',
  'auth/network-request-failed':
    'इंटरनेट कनेक्शन तपासा आणि पुन्हा प्रयत्न करा.',
  'auth/web-storage-unsupported':
    'तुमच्या ब्राउझरमध्ये Cookies / Storage बंद आहे. कृपया ते सुरू करा किंवा खाजगी (Incognito / InPrivate) मोड बंद करा.',
  'auth/invalid-credential':
    'ईमेल किंवा पासवर्ड चुकीचा आहे. (जर तुम्ही आधी फक्त Google ने लॉगिन केले असेल तर खालील "नवीन पासवर्ड सेट / Reset Link" ने पासवर्ड तयार करा.)',
  'auth/wrong-password':
    'पासवर्ड चुकीचा आहे. कृपया पुन्हा तपासा किंवा Reset Link मागवा.',
  'auth/user-not-found':
    'या ईमेलचा पासवर्ड लॉगिन खाते उपलब्ध नाही. खालील "नवीन पासवर्ड सेट / Reset Link" पाठवा किंवा Google द्वारे Sign-In करा.',
  'auth/invalid-email':
    'कृपया वैध ईमेल पत्ता (उदा. name@gmail.com) टाका.',
  'auth/missing-password':
    'कृपया पासवर्ड टाका.',
  'auth/too-many-requests':
    'अनेक अयशस्वी प्रयत्न झाल्यामुळे तात्पुरती सुरक्षा मर्यादा आली आहे. काही मिनिटांनी पुन्हा प्रयत्न करा.',
  'auth/account-exists-with-different-credential':
    'हा ईमेल दुसऱ्या लॉगिन पद्धतीशी जोडलेला आहे. कृपया Google द्वारे किंवा Reset Link सेट करून प्रयत्न करा.',
};

export function markGoogleRedirectPending(
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof window !== 'undefined' ? window.sessionStorage : null,
  now: number = Date.now()
): void {
  if (!storage) return;
  try {
    storage.setItem(GOOGLE_REDIRECT_PENDING_KEY, String(now));
  } catch {
    // Ignore storage restriction errors cleanly
  }
}

export function consumeGoogleRedirectPending(
  storage: Pick<Storage, 'getItem' | 'removeItem'> | null | undefined = typeof window !== 'undefined' ? window.sessionStorage : null,
  now: number = Date.now()
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(GOOGLE_REDIRECT_PENDING_KEY);
    storage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || ts <= 0) return false;
    const age = now - ts;
    return age >= -60_000 && age <= GOOGLE_REDIRECT_MAX_AGE_MS;
  } catch {
    return false;
  }
}

export function resolveGoogleRedirectOutcome<TUser>(params: {
  redirectUser: TUser | null | undefined;
  hasCurrentUser: boolean;
  pendingRedirectWasSet: boolean;
  errorCode?: string | null;
  errorMessage?: string | null;
}): GoogleRedirectOutcome<TUser> {
  if (params.redirectUser) {
    return {
      user: params.redirectUser,
      errorCode: null,
      errorMessage: null,
      bouncedCrossOrigin: false,
    };
  }

  if (params.errorCode) {
    return {
      user: null,
      errorCode: params.errorCode,
      errorMessage: params.errorMessage || null,
      bouncedCrossOrigin: false,
    };
  }

  if (params.pendingRedirectWasSet && !params.hasCurrentUser) {
    return {
      user: null,
      errorCode: 'auth/redirect-state-lost',
      errorMessage: null,
      bouncedCrossOrigin: true,
    };
  }

  return {
    user: null,
    errorCode: null,
    errorMessage: null,
    bouncedCrossOrigin: false,
  };
}

export function formatAuthErrorMessage(
  code?: string | null,
  fallbackMessage?: string | null,
  mode: 'google' | 'email' | 'reset' = 'google'
): string {
  if (code === 'auth/operation-not-allowed') {
    return mode === 'google'
      ? 'Firebase Console मध्ये Google Sign-In सुरू (Enable) केलेले नाही.'
      : 'Firebase Console मध्ये Email/Password साइन-इन सुरू (Enable) नाही. कृपया Authentication → Sign-in method मध्ये Email/Password सुरू करा किंवा Google ने Login करा.';
  }

  if (code && AUTH_ERROR_MESSAGES[code]) {
    return AUTH_ERROR_MESSAGES[code];
  }

  if (fallbackMessage && fallbackMessage.trim()) {
    return fallbackMessage;
  }

  if (mode === 'reset') {
    return 'पासवर्ड रिसेट ईमेल पाठवताना अडचण आली. कृपया ईमेल तपासा.';
  }
  return mode === 'email'
    ? 'ईमेल / पासवर्ड लॉगिन अयशस्वी. कृपया माहिती तपासून पुन्हा प्रयत्न करा.'
    : 'Google Sign-In अयशस्वी. कृपया पुन्हा प्रयत्न करा.';
}
