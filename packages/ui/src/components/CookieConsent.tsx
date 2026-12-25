import React, { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  applyConsentRuntime,
  getStoredConsent,
  saveConsentPreferences,
  type CookieConsentPreferences,
} from '@zentrio/shared';
import { CookiePreferences } from './CookiePreferences';

export const CookieConsent: React.FC = () => {
  const [consent, setConsent] = useState<CookieConsentPreferences | null>(() => getStoredConsent());
  const [bannerVisible, setBannerVisible] = useState<boolean>(() => getStoredConsent() === null);
  const [prefsOpen, setPrefsOpen] = useState<boolean>(false);

  useEffect(() => {
    applyConsentRuntime(getStoredConsent());

    const handleOpenSettings = () => {
      setConsent(getStoredConsent());
      setPrefsOpen(true);
    };

    window.addEventListener('zentrio:open-cookie-settings', handleOpenSettings);
    return () => {
      window.removeEventListener('zentrio:open-cookie-settings', handleOpenSettings);
    };
  }, []);

  const handleAcceptAll = () => {
    const saved = saveConsentPreferences({ analytics: true, marketing: true });
    setConsent(saved);
    setBannerVisible(false);
    setPrefsOpen(false);
  };

  const handleRejectOptional = () => {
    const saved = saveConsentPreferences({ analytics: false, marketing: false });
    setConsent(saved);
    setBannerVisible(false);
    setPrefsOpen(false);
  };

  const handleSavePreferences = (prefs: { analytics: boolean; marketing: boolean }) => {
    const saved = saveConsentPreferences(prefs);
    setConsent(saved);
    setBannerVisible(false);
    setPrefsOpen(false);
  };

  return (
    <>
      {bannerVisible && !prefsOpen && (
        <aside
          role="dialog"
          aria-live="polite"
          aria-label="Cookie Consent"
          aria-labelledby="zentrio-cookie-banner-title"
          className="fixed bottom-4 left-4 right-4 md:left-6 md:right-6 lg:left-auto lg:right-6 lg:max-w-xl z-[9990] rounded-2xl border border-indigo-500/25 bg-slate-900/95 backdrop-blur-xl text-slate-100 shadow-2xl p-5 transition-all duration-300"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0 mt-0.5">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5" />
                <circle cx="8.5" cy="10.5" r="1" fill="currentColor" />
                <circle cx="11.5" cy="15.5" r="1" fill="currentColor" />
                <circle cx="15.5" cy="13.5" r="1" fill="currentColor" />
              </svg>
            </div>
            <div className="flex-1 min-w-0">
              <h3 id="zentrio-cookie-banner-title" className="text-base font-bold tracking-tight text-white">
                Your Privacy Matters
              </h3>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                Zentrio uses strictly necessary cookies for secure sign-in and session integrity. Optional analytics and marketing cookies are only enabled with your explicit consent.{' '}
                <a href="/privacy-policy" className="text-indigo-400 hover:underline font-medium">
                  Privacy Policy
                </a>
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAcceptAll}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/25 transition cursor-pointer"
                >
                  Accept All
                </button>
                <button
                  type="button"
                  onClick={handleRejectOptional}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200 transition cursor-pointer"
                >
                  Reject Optional
                </button>
                <button
                  type="button"
                  onClick={() => setPrefsOpen(true)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-indigo-300 hover:text-white hover:bg-slate-800/70 flex items-center gap-1.5 transition cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Customize Preferences</span>
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {prefsOpen && (
        <CookiePreferences
          initialPreferences={consent}
          onSave={handleSavePreferences}
          onAcceptAll={handleAcceptAll}
          onRejectOptional={handleRejectOptional}
          onClose={() => setPrefsOpen(false)}
        />
      )}
    </>
  );
};
