import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ExternalLink,
  Loader2,
  List,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import {
  loadPolicyDocument,
  getCachedPolicyDocument,
  type PolicyKind,
  type PolicyDocument,
  type PolicyLink,
} from '../utils/policyContentLoader';

export interface LegalReviewModalProps {
  isOpen: boolean;
  initialTab?: PolicyKind;
  onClose: () => void;
  onConfirm: () => void;
  returnFocusRef?: React.RefObject<HTMLElement | null>;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const POLICY_META: Record<PolicyKind, { href: string; label: string; icon: React.FC<{ className?: string }> }> = {
  terms: { href: '/terms', label: 'Terms & Conditions', icon: FileText },
  privacy: { href: '/privacy', label: 'Privacy Policy', icon: ShieldCheck },
};

export const LegalReviewModal: React.FC<LegalReviewModalProps> = ({
  isOpen,
  initialTab = 'terms',
  onClose,
  onConfirm,
  returnFocusRef,
}) => {
  const [rendered, setRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<PolicyKind>(initialTab);

  const [docs, setDocs] = useState<Record<PolicyKind, PolicyDocument | null>>(() => ({
    terms: getCachedPolicyDocument('terms'),
    privacy: getCachedPolicyDocument('privacy'),
  }));
  const [loadingMap, setLoadingMap] = useState<Record<PolicyKind, boolean>>({
    terms: false,
    privacy: false,
  });
  const [errorMap, setErrorMap] = useState<Record<PolicyKind, string>>({
    terms: '',
    privacy: '',
  });

  const [modalConfirmedChecked, setModalConfirmedChecked] = useState(false);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const termsTabRef = useRef<HTMLButtonElement | null>(null);
  const privacyTabRef = useRef<HTMLButtonElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const loadBothDocuments = useCallback(async () => {
    (['terms', 'privacy'] as PolicyKind[]).forEach(async (kind) => {
      const cached = getCachedPolicyDocument(kind);
      if (cached) {
        setDocs((prev) => ({ ...prev, [kind]: cached }));
        return;
      }

      setLoadingMap((prev) => ({ ...prev, [kind]: true }));
      setErrorMap((prev) => ({ ...prev, [kind]: '' }));
      try {
        const loaded = await loadPolicyDocument(kind);
        setDocs((prev) => ({ ...prev, [kind]: loaded }));
      } catch {
        setErrorMap((prev) => ({
          ...prev,
          [kind]: `Unable to load ${POLICY_META[kind].label}. You can open the full policy page below.`,
        }));
      } finally {
        setLoadingMap((prev) => ({ ...prev, [kind]: false }));
      }
    });
  }, []);

  useEffect(() => {
    if (isOpen) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setActiveTab(initialTab);
      setModalConfirmedChecked(false);
      setRendered(true);
      loadBothDocuments();
      const raf = window.requestAnimationFrame(() => {
        setIsVisible(true);
      });
      return () => window.cancelAnimationFrame(raf);
    }

    setIsVisible(false);
    if (closeTimerRef.current === null) {
      closeTimerRef.current = window.setTimeout(() => {
        setRendered(false);
        closeTimerRef.current = null;
        returnFocusRef?.current?.focus();
      }, 180);
    }
  }, [isOpen, initialTab, loadBothDocuments, returnFocusRef]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  useEffect(() => {
    if (!rendered) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first || !modalRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !modalRef.current.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = prevOverflow;
    };
  }, [rendered, onClose]);

  if (!rendered || typeof document === 'undefined') {
    return null;
  }

  const activeDoc = docs[activeTab];
  const isLoading = loadingMap[activeTab];
  const loadError = errorMap[activeTab];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const nextTab: PolicyKind = activeTab === 'terms' ? 'privacy' : 'terms';
      setActiveTab(nextTab);
      if (nextTab === 'terms') {
        termsTabRef.current?.focus();
      } else {
        privacyTabRef.current?.focus();
      }
    }
  };

  const scrollToSection = (sectionId: string) => {
    const container = scrollBodyRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`[data-policy-section="${sectionId}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const renderLinksRow = (links?: PolicyLink[]) => {
    if (!links || links.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-2 pt-1">
        {links.map((l, i) => (
          <a
            key={`${l.href}-${i}`}
            href={l.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
          >
            <span>{l.text}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        ))}
      </div>
    );
  };

  const renderDocumentBody = () => {
    if (isLoading && !activeDoc) {
      return (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600 dark:text-indigo-400" />
          <span>Loading {POLICY_META[activeTab].label}...</span>
        </div>
      );
    }

    if (loadError && !activeDoc) {
      return (
        <div className="py-10 text-sm text-rose-600 dark:text-rose-400 space-y-4 text-center">
          <p>{loadError}</p>
          <a
            href={POLICY_META[activeTab].href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <span>Open {POLICY_META[activeTab].label} page</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      );
    }

    if (!activeDoc) return null;

    return (
      <div className="space-y-6 text-[14px] leading-relaxed text-slate-700 dark:text-slate-300">
        {/* Document Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              {activeDoc.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Last Updated: {activeDoc.lastUpdated}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              Version {activeDoc.version}
            </span>
            <a
              href={POLICY_META[activeTab].href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded px-1"
            >
              <span>Full Page</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Table of Contents */}
        {activeDoc.sections.length > 2 && (
          <nav
            aria-label="Document Table of Contents"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 sm:p-5"
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-3">
              <List className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Table of Contents</span>
            </div>
            <ol className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              {activeDoc.sections.map((section) => (
                <li key={`toc-${section.id}`}>
                  <button
                    type="button"
                    onClick={() => scrollToSection(section.id)}
                    className="text-left text-indigo-600 dark:text-indigo-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded px-1 py-0.5 cursor-pointer bg-transparent border-none font-medium"
                  >
                    {section.heading}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}

        {/* Sections */}
        {activeDoc.sections.map((section) => (
          <section
            key={section.id}
            data-policy-section={section.id}
            className="space-y-3 pb-5 border-b border-slate-100 dark:border-slate-800/70 last:border-b-0 scroll-mt-4"
          >
            <h4 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
              {section.heading}
            </h4>
            <div className="space-y-2.5">
              {section.blocks.map((block, idx) => {
                if (block.type === 'subheading') {
                  return (
                    <h5 key={idx} className="text-sm font-semibold text-slate-800 dark:text-slate-200 pt-1">
                      {block.text}
                    </h5>
                  );
                }
                if (block.type === 'paragraph') {
                  return (
                    <div key={idx} className="space-y-1">
                      <p className="leading-relaxed">{block.text}</p>
                      {renderLinksRow(block.links)}
                    </div>
                  );
                }
                if (block.type === 'ordered-list' && block.items) {
                  return (
                    <div key={idx} className="space-y-1">
                      <ol className="list-decimal pl-5 space-y-1.5">
                        {block.items.map((item, liIdx) => (
                          <li key={liIdx} className="pl-1 leading-relaxed">
                            {item}
                          </li>
                        ))}
                      </ol>
                      {renderLinksRow(block.links)}
                    </div>
                  );
                }
                if (block.type === 'list' && block.items) {
                  return (
                    <div key={idx} className="space-y-1">
                      <ul className="list-disc pl-5 space-y-1.5">
                        {block.items.map((item, liIdx) => (
                          <li key={liIdx} className="pl-1 leading-relaxed">
                            {item}
                          </li>
                        ))}
                      </ul>
                      {renderLinksRow(block.links)}
                    </div>
                  );
                }
                if (block.type === 'callout') {
                  return (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-indigo-500/5 border border-indigo-500/20 text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 space-y-1.5"
                    >
                      <p>{block.text}</p>
                      {renderLinksRow(block.links)}
                    </div>
                  );
                }
                return null;
              })}
            </div>
          </section>
        ))}
      </div>
    );
  };

  return createPortal(
    <div
      className={`fixed inset-0 z-[9995] flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6 bg-slate-950/70 backdrop-blur-xs transition-opacity duration-200 ${
        isVisible ? 'opacity-100' : 'opacity-0'
      }`}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        ref={modalRef}
        id="legal-review-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-review-modal-title"
        aria-describedby="legal-review-modal-desc"
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:w-[92vw] lg:max-w-[850px] h-[92vh] sm:h-[82vh] max-h-[850px] rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 shadow-2xl overflow-hidden flex flex-col transition-all duration-200 ${
          isVisible ? 'translate-y-0 sm:scale-100 opacity-100' : 'translate-y-4 sm:scale-95 opacity-0'
        }`}
      >
        {/* Header */}
        <div className="px-5 py-4 sm:px-7 sm:py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-xs shrink-0 overflow-hidden p-1">
              <img src="/zentrio-mark.png" alt="Zentrio Logo" className="w-full h-full object-contain" />
            </span>
            <div className="min-w-0">
              <h2
                id="legal-review-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight"
              >
                Legal Agreement
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review our Terms &amp; Conditions and Privacy Policy before confirming.
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close Legal Agreement modal"
            className="p-2.5 sm:p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Document Tabs */}
        <div className="px-5 py-3 sm:px-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 flex items-center gap-2 shrink-0">
          <div role="tablist" aria-label="Legal policy documents" className="flex items-center gap-2">
            {(['terms', 'privacy'] as PolicyKind[]).map((kind) => {
              const isSelected = activeTab === kind;
              const Icon = POLICY_META[kind].icon;
              return (
                <button
                  key={kind}
                  ref={kind === 'terms' ? termsTabRef : privacyTabRef}
                  type="button"
                  role="tab"
                  id={`legal-tab-${kind}`}
                  aria-selected={isSelected}
                  aria-controls="legal-review-modal-desc"
                  onClick={() => setActiveTab(kind)}
                  onKeyDown={handleTabKeyDown}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{POLICY_META[kind].label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Independently Scrollable Document Content */}
        <div
          ref={scrollBodyRef}
          id="legal-review-modal-desc"
          role="tabpanel"
          aria-labelledby={`legal-tab-${activeTab}`}
          tabIndex={0}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 sm:py-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
        >
          {renderDocumentBody()}
        </div>

        {/* Explicit Acceptance Footer */}
        <div className="px-5 py-4 sm:px-7 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 space-y-3 shrink-0">
          <div className="flex items-start gap-2.5">
            <input
              id="legal-review-modal-confirm-checkbox"
              type="checkbox"
              checked={modalConfirmedChecked}
              onChange={(e) => setModalConfirmedChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            />
            <label
              htmlFor="legal-review-modal-confirm-checkbox"
              className="text-xs leading-relaxed text-slate-700 dark:text-slate-200 cursor-pointer font-medium select-none"
            >
              I have read and agree to the Terms &amp; Conditions and acknowledge the Privacy Policy.
            </label>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              disabled={!modalConfirmedChecked}
              onClick={onConfirm}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 transition cursor-pointer shadow-sm"
            >
              Confirm &amp; Continue
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
