import React from 'react';

export interface LegalFooterProps {
  className?: string;
}

export const LegalFooter: React.FC<LegalFooterProps> = ({ className = '' }) => {
  return (
    <div className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 ${className}`}>
      <a
        href="/terms"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-indigo-500 dark:hover:text-indigo-400 hover:underline underline-offset-4 transition-colors duration-200"
      >
        Terms &amp; Conditions
      </a>
      <span aria-hidden="true">•</span>
      <a
        href="/privacy"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-indigo-500 dark:hover:text-indigo-400 hover:underline underline-offset-4 transition-colors duration-200"
      >
        Privacy Policy
      </a>
      <span aria-hidden="true">•</span>
      <a
        href="/contact"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-indigo-500 dark:hover:text-indigo-400 hover:underline underline-offset-4 transition-colors duration-200"
      >
        Contact
      </a>
    </div>
  );
};
