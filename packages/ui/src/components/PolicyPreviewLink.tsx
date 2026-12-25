import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, ExternalLink, Loader2, List } from 'lucide-react';
import {
  loadPolicyDocument,
  getCachedPolicyDocument,
  type PolicyKind,
  type PolicyDocument,
  type PolicyLink,
} from '../utils/policyContentLoader';

export interface PolicyDocumentModalProps {
  isOpen: boolean;
  kind: PolicyKind;
  href: string;
  label: string;
  onClose: () => void;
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

export const PolicyDocumentModal: React.FC<PolicyDocumentModalProps> = ({
  isOpen,
  kind,
  href,
  label,
  onClose,
  returnFocusRef,
}) => {
  const [rendered, setRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(false);
  const [doc, setDoc] = useState<PolicyDocument | null>(() => getCachedPolicyDocument(kind));
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const ensureLoaded = useCallback(async () => {
    const cached = getCachedPolicyDocument(kind);
    if (cached) {
      setDoc(cached);
      return;
    }
    setDoc(null);
    setLoading(true);
    setLoadError('');
    try {
      const loaded = await loadPolicyDocument(kind);
      setDoc(loaded);
    } catch {
      setLoadError('Unable to load the policy document right now. You can open the full policy page below.');
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (isOpen) {
      setRendered(true);
      ensureLoaded();
      const raf = window.requestAnimationFrame(() => {
        setIsVisible(true);
      });
      return () => window.cancelAnimationFrame(raf);
    } else if (rendered) {
      setIsVisible(false);
      closeTimerRef.current = window.setTimeout(() => {
        setRendered(false);
        closeTimerRef.current = null;
        returnFocusRef?.current?.focus();
      }, 180);
    }
  }, [isOpen, rendered, ensureLoaded, returnFocusRef]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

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

  const scrollToSection = (sectionId: string) => {
    const container = scrollBodyRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`[data-policy-section="${sectionId}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const modalId = `policy-modal-${kind}`;
  const titleId = `policy-modal-title-${kind}`;
  const descId = `policy-modal-desc-${kind}`;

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
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
          >
            <span>{l.text}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        ))}
      </div>
    );
  };

  const renderDocumentBody = () => {
    if (loading && !doc) {
      return (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span>Loading {label}...</span>
        </div>
      );
    }

    if (loadError && !doc) {
      return (
        <div className="py-10 text-sm text-rose-600 space-y-4 text-center">
          <p>{loadError}</p>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 hover:underline"
          >
            <span>Open {label} page</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      );
    }

    if (!doc) return null;

    return (
      <div className="space-y-6 text-[14px] leading-relaxed text-slate-700">
        {doc.sections.length > 2 && (
          <nav
            aria-label="Document Table of Contents"
            className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5"
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 mb-3">
              <List className="w-4 h-4 text-indigo-600" />
              <span>Table of Contents</span>
            </div>
            <ol className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              {doc.sections.map((section) => (
                <li key={`toc-${section.id}`}>
                  <button
                    type="button"
                    onClick={() => scrollToSection(section.id)}
                    className="text-left text-indigo-600 hover:text-indigo-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded px-1 py-0.5 cursor-pointer bg-transparent border-none font-medium"
                  >
                    {section.heading}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}

        {doc.sections.map((section) => (
          <section
            key={section.id}
            data-policy-section={section.id}
            className="space-y-3 pb-5 border-b border-slate-100 last:border-b-0 scroll-mt-4"
          >
            <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              {section.heading}
            </h3>
            <div className="space-y-2.5">
              {section.blocks.map((block, idx) => {
                if (block.type === 'subheading') {
                  return (
                    <h4 key={idx} className="text-sm font-semibold text-slate-800 pt-1">
                      {block.text}
                    </h4>
                  );
                }
                if (block.type === 'paragraph') {
                  return (
                    <div key={idx} className="space-y-1">
                      <p className="text-slate-700 leading-relaxed">{block.text}</p>
                      {renderLinksRow(block.links)}
                    </div>
                  );
                }
                if (block.type === 'ordered-list' && block.items) {
                  return (
                    <div key={idx} className="space-y-1">
                      <ol className="list-decimal pl-5 space-y-1.5 text-slate-700">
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
                      <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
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
                      className="p-3.5 rounded-xl bg-indigo-50/80 border border-indigo-200/80 text-xs sm:text-[13px] text-slate-700 space-y-1.5"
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
        id={modalId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:w-[90vw] lg:max-w-[820px] h-[92vh] sm:h-[80vh] lg:h-[82vh] max-h-[850px] rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden flex flex-col transition-all duration-200 ${
          isVisible ? 'translate-y-0 sm:scale-100 opacity-100' : 'translate-y-4 sm:scale-95 opacity-0'
        }`}
      >
        <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-200 bg-slate-50/90 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white border border-slate-200 shadow-xs shrink-0 overflow-hidden p-1">
                <img src="/zentrio-mark.png" alt="Zentrio Logo" className="w-full h-full object-contain" />
              </span>
              <h2
                id={titleId}
                className="text-base sm:text-lg font-bold text-slate-900 tracking-tight"
              >
                {doc?.title || label}
              </h2>
              <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                Version {doc?.version || '2026-12-01'}
              </span>
            </div>
            <p className="text-xs text-slate-500 pl-10">
              Last Updated: {doc?.lastUpdated || '1 December 2026'}
            </p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={`Close ${label} modal`}
            className="p-2.5 sm:p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          ref={scrollBodyRef}
          id={descId}
          tabIndex={0}
          aria-label={`${label} document content`}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 sm:py-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
        >
          {renderDocumentBody()}
        </div>

        <div className="px-5 py-3.5 sm:px-7 sm:py-4 border-t border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3 shrink-0">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded px-1 py-1"
          >
            <span>Open Full Policy Page</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 sm:py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export interface PolicyPreviewLinkProps {
  kind: PolicyKind;
  href: string;
  label: string;
  onOpenPolicy?: (kind: PolicyKind) => void;
}

export const PolicyPreviewLink: React.FC<PolicyPreviewLinkProps> = ({
  kind,
  href,
  label,
  onOpenPolicy,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLAnchorElement | null>(null);
  const modalId = `policy-modal-${kind}`;

  return (
    <>
      <a
        ref={triggerRef}
        href={href}
        aria-haspopup="dialog"
        aria-expanded={onOpenPolicy ? undefined : isOpen}
        aria-controls={!onOpenPolicy && isOpen ? modalId : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (onOpenPolicy) {
            onOpenPolicy(kind);
          } else {
            setIsOpen(true);
          }
        }}
        className="font-semibold text-indigo-600 dark:text-indigo-400 underline-offset-4 hover:text-indigo-500 dark:hover:text-indigo-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 rounded px-0.5 transition-colors duration-200 inline-flex items-center cursor-pointer"
      >
        {label}
      </a>

      {!onOpenPolicy && (
        <PolicyDocumentModal
          isOpen={isOpen}
          kind={kind}
          href={href}
          label={label}
          onClose={() => setIsOpen(false)}
          returnFocusRef={triggerRef}
        />
      )}
    </>
  );
};
