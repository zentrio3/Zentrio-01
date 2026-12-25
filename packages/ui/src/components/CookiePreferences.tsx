import React, { useEffect, useState } from 'react';
import { ShieldCheck, BarChart3, Megaphone, X, Check } from 'lucide-react';
import type { CookieConsentPreferences } from '@zentrio/shared';

interface CookiePreferencesProps {
  initialPreferences: CookieConsentPreferences | null;
  onSave: (prefs: { analytics: boolean; marketing: boolean }) => void;
  onAcceptAll: () => void;
  onRejectOptional: () => void;
  onClose: () => void;
}

export const CookiePreferences: React.FC<CookiePreferencesProps> = ({
  initialPreferences,
  onSave,
  onAcceptAll,
  onRejectOptional,
  onClose,
}) => {
  const [analytics, setAnalytics] = useState<boolean>(Boolean(initialPreferences?.analytics));
  const [marketing, setMarketing] = useState<boolean>(Boolean(initialPreferences?.marketing));

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zentrio-cookie-prefs-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-indigo-500/25 bg-slate-900/95 text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5" />
                <circle cx="8.5" cy="10.5" r="1" fill="currentColor" />
                <circle cx="11.5" cy="15.5" r="1" fill="currentColor" />
                <circle cx="15.5" cy="13.5" r="1" fill="currentColor" />
              </svg>
            </div>
            <div>
              <h2 id="zentrio-cookie-prefs-title" className="text-lg font-bold tracking-tight text-white">
                Cookie Preferences
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Manage how Zentrio uses cookies and optional tracking technologies.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cookie preferences"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-3.5 max-h-[60vh] overflow-y-auto">
          <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/60 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white">Necessary Cookies</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                    Always Enabled
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Required for HTTP-only authentication sessions, CSRF security, and core site navigation. Cannot be disabled.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={true}
              aria-disabled="true"
              disabled
              aria-label="Necessary Cookies always enabled"
              className="w-11 h-6 rounded-full bg-emerald-600/80 border border-emerald-400/40 relative shrink-0 opacity-85 cursor-not-allowed"
            >
              <span className="block w-4 h-4 rounded-full bg-white translate-x-6 transition-transform" />
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/60 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <BarChart3 className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white">Analytics Cookies</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Optional
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Help us understand website traffic and feature usage. Activated only after your explicit consent.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={analytics}
              aria-label="Toggle Analytics Cookies"
              onClick={() => setAnalytics((v) => !v)}
              className={`w-11 h-6 rounded-full border relative shrink-0 transition-colors cursor-pointer ${
                analytics
                  ? 'bg-indigo-600 border-indigo-400/50'
                  : 'bg-slate-800 border-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  analytics ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/60 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <Megaphone className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white">Marketing Cookies</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Optional
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Used for advertising measurement and personalized communications. Disabled unless you opt in.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={marketing}
              aria-label="Toggle Marketing Cookies"
              onClick={() => setMarketing((v) => !v)}
              className={`w-11 h-6 rounded-full border relative shrink-0 transition-colors cursor-pointer ${
                marketing
                  ? 'bg-indigo-600 border-indigo-400/50'
                  : 'bg-slate-800 border-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  marketing ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {initialPreferences?.timestamp && (
            <p className="text-[11px] text-slate-500 pt-1">
              Last saved: {new Date(initialPreferences.timestamp).toLocaleString()} (Policy v{initialPreferences.version})
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-800/80 bg-slate-950/50 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRejectOptional}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white transition cursor-pointer"
            >
              Reject Optional
            </button>
            <button
              type="button"
              onClick={onAcceptAll}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 transition cursor-pointer"
            >
              Accept All
            </button>
          </div>
          <button
            type="button"
            onClick={() => onSave({ analytics, marketing })}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/25 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Save Preferences</span>
          </button>
        </div>
      </div>
    </div>
  );
};
