import React, { useEffect, useState } from 'react';
import { getStoredConsent, saveConsentPreferences } from '@zentrio/shared';
import { ShieldCheck, X } from 'lucide-react';

export const CookieBannerIsland: React.FC = () => {
  const [showBanner, setShowBanner] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const existing = getStoredConsent();
    if (!existing) {
      setShowBanner(true);
    } else {
      setAnalytics(existing.analytics);
      setMarketing(existing.marketing);
    }

    const openHandler = () => {
      const latest = getStoredConsent();
      if (latest) {
        setAnalytics(latest.analytics);
        setMarketing(latest.marketing);
      }
      setShowModal(true);
    };

    window.addEventListener('zentrio:open-cookie-preferences', openHandler);
    window.addEventListener('zentrio:open-cookie-settings', openHandler);
    return () => {
      window.removeEventListener('zentrio:open-cookie-preferences', openHandler);
      window.removeEventListener('zentrio:open-cookie-settings', openHandler);
    };
  }, []);

  const acceptAll = () => {
    saveConsentPreferences({ analytics: true, marketing: true });
    setAnalytics(true);
    setMarketing(true);
    setShowBanner(false);
    setShowModal(false);
  };

  const rejectOptional = () => {
    saveConsentPreferences({ analytics: false, marketing: false });
    setAnalytics(false);
    setMarketing(false);
    setShowBanner(false);
    setShowModal(false);
  };

  const saveCustom = () => {
    saveConsentPreferences({ analytics, marketing });
    setShowBanner(false);
    setShowModal(false);
  };

  return (
    <>
      {showBanner && !showModal && (
        <div
          role="region"
          aria-label="Cookie consent"
          className="fixed bottom-4 left-4 right-24 z-[48] mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:right-28 sm:flex sm:items-center sm:justify-between sm:gap-4"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
            <p className="text-xs leading-relaxed text-slate-600">
              We use strictly necessary cookies for secure session authentication and CSRF protection. Optional analytics cookies are disabled until you consent.{' '}
              <a href="/privacy" className="font-medium text-indigo-600 underline">
                Privacy Policy
              </a>
            </p>
          </div>
          <div className="mt-3 flex shrink-0 flex-wrap items-center gap-2 sm:mt-0">
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Preferences
            </button>
            <button
              type="button"
              onClick={rejectOptional}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Necessary Only
            </button>
            <button
              type="button"
              onClick={acceptAll}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              Accept All
            </button>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-slate-900">Cookie Preferences</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Manage your privacy preferences for Zentrio. Necessary session cookies cannot be disabled.
            </p>
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">Strictly Necessary</div>
                  <div className="text-xs text-slate-500">Auth cookies, CSRF security, consent state</div>
                </div>
                <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-700">
                  Always On
                </span>
              </div>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">Analytics</div>
                  <div className="text-xs text-slate-500">Product diagnostics and performance telemetry</div>
                </div>
                <input
                  type="checkbox"
                  checked={analytics}
                  onChange={(e) => setAnalytics(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">Marketing</div>
                  <div className="text-xs text-slate-500">Campaign attribution and release notices</div>
                </div>
                <input
                  type="checkbox"
                  checked={marketing}
                  onChange={(e) => setMarketing(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={rejectOptional}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Reject Optional
              </button>
              <button
                type="button"
                onClick={saveCustom}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
              >
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
