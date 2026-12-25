import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Info, X, FileText, ShieldCheck, ChevronRight } from 'lucide-react';
import { PolicyPreviewLink } from './PolicyPreviewLink';
import { LegalReviewModal } from './LegalReviewModal';
import type { PolicyKind } from '../utils/policyContentLoader';

export interface LegalConsentCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  id?: string;
  disabled?: boolean;
}

export const LegalConsentCheckbox: React.FC<LegalConsentCheckboxProps> = ({
  checked,
  onChange,
  error,
  id = 'legal-consent-checkbox',
  disabled = false,
}) => {
  const errorId = `${id}-error`;
  const popupId = `${id}-legal-popup`;

  const [popupOpen, setPopupOpen] = useState(false);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewInitialTab, setReviewInitialTab] = useState<PolicyKind>('terms');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const checkboxRef = useRef<HTMLInputElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const suppressFocusOpenRef = useRef(false);
  const lastPointerTypeRef = useRef<string>('mouse');
  const openedAtRef = useRef<number>(0);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const openPopup = useCallback(() => {
    clearCloseTimer();
    setPopupOpen((prev) => {
      if (!prev) openedAtRef.current = Date.now();
      return true;
    });
  }, [clearCloseTimer]);

  const scheduleClosePopup = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setPopupOpen(false);
    }, 160);
  }, [clearCloseTimer]);

  const dismissPopup = useCallback((restoreFocus = false) => {
    clearCloseTimer();
    setPopupOpen(false);
    if (restoreFocus) {
      suppressFocusOpenRef.current = true;
      triggerBtnRef.current?.focus();
    }
  }, [clearCloseTimer]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

  useEffect(() => {
    if (!popupOpen) return;

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        dismissPopup(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismissPopup(true);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [popupOpen, dismissPopup]);

  const openReviewModal = useCallback(
    (tab: PolicyKind = 'terms') => {
      clearCloseTimer();
      setPopupOpen(false);
      setReviewInitialTab(tab);
      setReviewModalOpen(true);
    },
    [clearCloseTimer]
  );

  const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (checked) {
      // Allow unchecking an already-confirmed checkbox
      onChange(false);
      return;
    }
    // Never immediately check: intercept and open the mandatory review modal
    e.preventDefault();
    openReviewModal('terms');
  };

  return (
    <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800/70 space-y-2">
      {/* Stage 1: Legal Agreement Header + Hover/Focus/Tap Popup */}
      <div
        ref={containerRef}
        className="relative inline-flex items-center"
        onPointerEnter={(e) => {
          lastPointerTypeRef.current = e.pointerType || 'mouse';
          if (e.pointerType !== 'touch') openPopup();
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'touch') scheduleClosePopup();
        }}
        onBlur={(e) => {
          const next = e.relatedTarget as Node | null;
          if (!containerRef.current?.contains(next)) {
            scheduleClosePopup();
          }
        }}
      >
        <button
          ref={triggerBtnRef}
          type="button"
          aria-haspopup="true"
          aria-expanded={popupOpen}
          aria-controls={popupOpen ? popupId : undefined}
          onPointerDown={(e) => {
            lastPointerTypeRef.current = e.pointerType || 'mouse';
          }}
          onFocus={() => {
            if (suppressFocusOpenRef.current) {
              suppressFocusOpenRef.current = false;
              return;
            }
            if (lastPointerTypeRef.current !== 'touch') {
              openPopup();
            }
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (popupOpen && Date.now() - openedAtRef.current > 250) {
              dismissPopup(false);
            } else {
              openPopup();
            }
          }}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider hover:text-indigo-600 dark:hover:text-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded px-1 py-0.5 transition-colors cursor-pointer bg-transparent border-none"
        >
          <span>Legal Agreement</span>
          <Info className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
          <span className="text-rose-500" aria-hidden="true">*</span>
        </button>

        {popupOpen && (
          <div
            id={popupId}
            role="dialog"
            aria-modal="false"
            aria-label="Legal policies quick access"
            onMouseEnter={openPopup}
            className="absolute bottom-full left-0 mb-2 z-[9990] w-72 sm:w-80 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-xl p-3.5 space-y-2.5 animate-fadeIn"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Review Legal Policies
                </p>
                <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400 mt-0.5">
                  Click a policy below to open the legal agreement modal.
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissPopup(true);
                }}
                aria-label="Close legal policies popup"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => openReviewModal('terms')}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:border-indigo-300 dark:hover:border-indigo-500/40 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer group"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Terms &amp; Conditions</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-500 transition-colors" />
              </button>

              <button
                type="button"
                onClick={() => openReviewModal('privacy')}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:border-indigo-300 dark:hover:border-indigo-500/40 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer group"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Privacy Policy</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-500 transition-colors" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mandatory Acceptance Checkbox (clicking when unchecked opens LegalReviewModal) */}
      <div
        className={`rounded-xl border p-3.5 transition-colors duration-200 ${
          error
            ? 'border-rose-500/60 bg-rose-500/5'
            : checked
              ? 'border-indigo-500/40 bg-indigo-500/5'
              : 'border-slate-200/80 dark:border-slate-800/80 bg-white/40 dark:bg-slate-950/30'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <input
            ref={checkboxRef}
            id={id}
            type="checkbox"
            checked={checked}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            onChange={handleCheckboxChange}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 cursor-pointer disabled:opacity-60"
          />
          <label
            htmlFor={id}
            className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 cursor-pointer select-none"
          >
            I agree to the{' '}
            <PolicyPreviewLink
              kind="terms"
              href="/terms"
              label="Terms & Conditions"
              onOpenPolicy={(k) => openReviewModal(k)}
            />{' '}
            and acknowledge the{' '}
            <PolicyPreviewLink
              kind="privacy"
              href="/privacy"
              label="Privacy Policy"
              onOpenPolicy={(k) => openReviewModal(k)}
            />.
          </label>
        </div>
      </div>

      {error && (
        <p id={errorId} role="alert" className="text-xs text-rose-500 font-medium mt-1.5 ml-1">
          {error}
        </p>
      )}

      {/* Stage 2: Mandatory Dual-Document Review Modal */}
      <LegalReviewModal
        isOpen={reviewModalOpen}
        initialTab={reviewInitialTab}
        onClose={() => setReviewModalOpen(false)}
        onConfirm={() => {
          setReviewModalOpen(false);
          onChange(true);
        }}
        returnFocusRef={checkboxRef}
      />
    </div>
  );
};
