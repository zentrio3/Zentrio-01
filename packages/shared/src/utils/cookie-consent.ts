export interface CookieConsentPreferences {
  version: string;
  timestamp: string;
  necessary: true;
  analytics: boolean;
  marketing: boolean;
}

export const CONSENT_STORAGE_KEY = 'zentrio_cookie_consent';
export const CONSENT_VERSION = '1.0';
export const CONSENT_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

const OPTIONAL_COOKIE_NAMES: Record<'analytics' | 'marketing', string[]> = {
  analytics: ['_ga', '_gid', '_gat', '_clck', '_clsk', 'zentrio_analytics'],
  marketing: ['_fbp', '_fbc', '_gcl_au', 'zentrio_marketing'],
};

const isValidConsent = (val: unknown): val is CookieConsentPreferences => {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    obj.version === CONSENT_VERSION &&
    typeof obj.timestamp === 'string' &&
    obj.timestamp.length > 0 &&
    obj.necessary === true &&
    typeof obj.analytics === 'boolean' &&
    typeof obj.marketing === 'boolean'
  );
};

const readConsentCookie = (): string | null => {
  if (typeof document === 'undefined') return null;
  const prefix = `${CONSENT_STORAGE_KEY}=`;
  const match = document.cookie.split('; ').find((row) => row.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : null;
};

export const getStoredConsent = (): CookieConsentPreferences | null => {
  if (typeof window === 'undefined') return null;

  const candidates = [
    readConsentCookie(),
    (() => {
      try {
        return window.localStorage.getItem(CONSENT_STORAGE_KEY);
      } catch {
        return null;
      }
    })(),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (isValidConsent(parsed)) {
        return parsed;
      }
    } catch {
      // Ignore malformed consent value
    }
  }

  return null;
};

const deleteOptionalCookie = (name: string) => {
  if (typeof document === 'undefined') return;
  const host = window.location.hostname;
  const base = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
  document.cookie = base;
  if (host && host !== 'localhost') {
    document.cookie = `${base}; domain=${host}`;
    document.cookie = `${base}; domain=.${host}`;
  }
};

export const applyConsentRuntime = (consent: CookieConsentPreferences | null) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const analyticsAllowed = Boolean(consent?.analytics);
  const marketingAllowed = Boolean(consent?.marketing);

  (window as any).__zentrioAnalyticsAllowed = analyticsAllowed;
  (window as any).__zentrioMarketingAllowed = marketingAllowed;

  if (!analyticsAllowed) {
    OPTIONAL_COOKIE_NAMES.analytics.forEach(deleteOptionalCookie);
    document.querySelectorAll('script[data-cookie-injected="analytics"]').forEach((el) => el.remove());
  } else {
    document
      .querySelectorAll<HTMLScriptElement>('script[type="text/plain"][data-cookie-category="analytics"]')
      .forEach((pending) => {
        const active = document.createElement('script');
        if (pending.src) active.src = pending.src;
        else active.textContent = pending.textContent;
        active.setAttribute('data-cookie-injected', 'analytics');
        pending.replaceWith(active);
      });
  }

  if (!marketingAllowed) {
    OPTIONAL_COOKIE_NAMES.marketing.forEach(deleteOptionalCookie);
    document.querySelectorAll('script[data-cookie-injected="marketing"]').forEach((el) => el.remove());
  } else {
    document
      .querySelectorAll<HTMLScriptElement>('script[type="text/plain"][data-cookie-category="marketing"]')
      .forEach((pending) => {
        const active = document.createElement('script');
        if (pending.src) active.src = pending.src;
        else active.textContent = pending.textContent;
        active.setAttribute('data-cookie-injected', 'marketing');
        pending.replaceWith(active);
      });
  }

  window.dispatchEvent(
    new CustomEvent('zentrio:cookie-consent-updated', {
      detail: consent || {
        version: CONSENT_VERSION,
        timestamp: '',
        necessary: true,
        analytics: false,
        marketing: false,
      },
    })
  );
};

export const saveConsentPreferences = (prefs: {
  analytics: boolean;
  marketing: boolean;
}): CookieConsentPreferences => {
  const record: CookieConsentPreferences = {
    version: CONSENT_VERSION,
    timestamp: new Date().toISOString(),
    necessary: true,
    analytics: Boolean(prefs.analytics),
    marketing: Boolean(prefs.marketing),
  };

  const serialized = JSON.stringify(record);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota issues
    }
  }

  if (typeof document !== 'undefined') {
    const isHttps = window.location.protocol === 'https:';
    const secureFlag = isHttps ? '; Secure' : '';
    document.cookie = `${CONSENT_STORAGE_KEY}=${encodeURIComponent(
      serialized
    )}; Max-Age=${CONSENT_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secureFlag}`;
  }

  applyConsentRuntime(record);
  return record;
};

export const openCookiePreferencesModal = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('zentrio:open-cookie-settings'));
  }
};
