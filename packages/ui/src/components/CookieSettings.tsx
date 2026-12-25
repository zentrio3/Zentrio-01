import React from 'react';
import { openCookiePreferencesModal } from '@zentrio/shared';

interface CookieSettingsProps {
  className?: string;
  label?: string;
}

export const CookieSettings: React.FC<CookieSettingsProps> = ({
  className = 'text-xs font-medium text-slate-400 hover:text-indigo-400 transition cursor-pointer bg-transparent border-none p-0',
  label = 'Cookie Settings',
}) => {
  return (
    <button
      type="button"
      onClick={openCookiePreferencesModal}
      className={className}
    >
      {label}
    </button>
  );
};
