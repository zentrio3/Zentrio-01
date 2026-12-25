import React, { useEffect, useState, useCallback } from 'react';
import { FileText, ShieldCheck, AlertTriangle, CheckCircle2, Trash2, ExternalLink, Clock, RefreshCw } from 'lucide-react';
import { LegalConsentCheckbox } from './LegalConsentCheckbox';

interface ConsentHistoryItem {
  id: string;
  consentType: string;
  accepted: boolean;
  version: string | null;
  timestamp: string | null;
  registrationMethod: string;
}

interface ConsentStatusResponse {
  success: boolean;
  hasRecordedConsent: boolean;
  needsReacceptance: boolean;
  hasMinorUpdate: boolean;
  reasons: string[];
  currentAcceptance: {
    termsAccepted: boolean;
    privacyAcknowledged: boolean;
    termsVersion: string | null;
    privacyVersion: string | null;
    acceptedAt: string | null;
    registrationMethod: string;
  } | null;
  activePolicies: {
    termsVersion: string;
    minRequiredTermsVersion: string;
    termsEffectiveDate: string;
    termsUrl: string;
    privacyVersion: string;
    minRequiredPrivacyVersion: string;
    privacyEffectiveDate: string;
    privacyUrl: string;
  };
  deletionRequestedAt: string | null;
  consentHistory: ConsentHistoryItem[];
}

const getCsrfToken = () => {
  if (typeof document === 'undefined') return '';
  return document.cookie.split('; ').find((row) => row.startsWith('csrfToken='))?.split('=')[1] || '';
};

export interface LegalAccountSettingsProps {
  userEmail?: string;
  hasPassword?: boolean;
}

export const LegalAccountSettings: React.FC<LegalAccountSettingsProps> = ({ userEmail, hasPassword }) => {
  const [status, setStatus] = useState<ConsentStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  // Re-acceptance state
  const [renewChecked, setRenewChecked] = useState(false);
  const [renewLoading, setRenewLoading] = useState(false);

  // Withdrawal state
  const [withdrawLoading, setWithdrawLoading] = useState(false);

  // Deletion request state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);

  const loadConsentStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      await fetch('/api/auth/csrf-token', { credentials: 'include' }).catch(() => {});
      const res = await fetch('/api/auth/consent-status', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.message || 'Unable to load legal & consent records.');
      } else {
        setStatus(data);
      }
    } catch {
      setError('Network error while loading legal & privacy settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConsentStatus();
  }, [loadConsentStatus]);

  const handleAcceptPolicies = async () => {
    if (!renewChecked || !status) return;
    setRenewLoading(true);
    setError('');
    setActionMessage('');
    try {
      const res = await fetch('/api/auth/accept-policies', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken(),
        },
        body: JSON.stringify({
          termsAccepted: true,
          privacyAcknowledged: true,
          termsVersion: status.activePolicies.termsVersion,
          privacyVersion: status.activePolicies.privacyVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.message || 'Failed to record policy acceptance.');
      } else {
        setRenewChecked(false);
        setActionMessage('Your acceptance of the current Terms & Conditions and Privacy Policy has been recorded.');
        await loadConsentStatus();
      }
    } catch {
      setError('Network error while saving policy acceptance.');
    } finally {
      setRenewLoading(false);
    }
  };

  const handleWithdrawOptionalConsent = async () => {
    setWithdrawLoading(true);
    setError('');
    setActionMessage('');
    try {
      const res = await fetch('/api/auth/withdraw-consent', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken(),
        },
        body: JSON.stringify({
          scope: 'optional_communications',
          reason: 'User withdrew optional consent from Account Settings',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.message || 'Failed to record consent withdrawal.');
      } else {
        setActionMessage(data.message);
        await loadConsentStatus();
      }
    } catch {
      setError('Network error while recording consent withdrawal.');
    } finally {
      setWithdrawLoading(false);
    }
  };

  const handleRequestDeletion = async () => {
    if (!deleteConfirmEmail.trim()) {
      setError('Please enter your account email address to confirm deletion.');
      return;
    }
    if (hasPassword && !deletePassword) {
      setError('Please enter your current password to confirm account deletion.');
      return;
    }
    setDeleteLoading(true);
    setError('');
    setActionMessage('');
    try {
      const res = await fetch('/api/auth/request-deletion', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken(),
        },
        body: JSON.stringify({
          reason: deleteReason.trim(),
          confirmEmail: deleteConfirmEmail.trim(),
          ...(deletePassword ? { currentPassword: deletePassword } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.message || 'Failed to submit account deletion request.');
      } else {
        setShowDeleteConfirm(false);
        setDeleteReason('');
        setDeleteConfirmEmail('');
        setDeletePassword('');
        setActionMessage(data.message);
        await loadConsentStatus();
      }
    } catch {
      setError('Network error while submitting account deletion request.');
    } finally {
      setDeleteLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 flex items-center gap-3 text-sm text-slate-500">
        <RefreshCw className="w-4 h-4 animate-spin text-indigo-500" />
        <span>Loading legal policies and consent history...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-indigo-500" />
          <span>Legal Policies, Consent &amp; Account Privacy</span>
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Review Zentrio&apos;s active policies, inspect your recorded acceptance history, manage consent under the DPDP Act, 2023, or request account deletion.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-semibold">
          {error}
        </div>
      )}

      {actionMessage && (
        <div role="status" className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* Policy Documents & Current Versions */}
      {status && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <FileText className="w-4 h-4 text-indigo-500" />
                <span>Terms &amp; Conditions</span>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                v{status.activePolicies.termsVersion}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Effective Date: {status.activePolicies.termsEffectiveDate}
            </p>
            <a
              href={status.activePolicies.termsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <span>View Terms &amp; Conditions</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <ShieldCheck className="w-4 h-4 text-indigo-500" />
                <span>Privacy Policy</span>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                v{status.activePolicies.privacyVersion}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Effective Date: {status.activePolicies.privacyEffectiveDate}
            </p>
            <a
              href={status.activePolicies.privacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <span>View Privacy Policy</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}

      {/* Renewed Acceptance Prompt (only when required or no prior record) */}
      {status && status.needsReacceptance && (
        <div className="p-5 rounded-2xl border border-amber-500/40 bg-amber-500/5 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Policy Acceptance Required
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {status.currentAcceptance
                  ? 'Our policies have undergone a material update since your previous acceptance. Please review and accept the current policies.'
                  : 'This account does not have a recorded policy acceptance on file. Please review and accept the current Terms & Conditions and Privacy Policy.'}
              </p>
            </div>
          </div>

          <LegalConsentCheckbox
            id="settings-renew-legal-consent"
            checked={renewChecked}
            onChange={setRenewChecked}
            disabled={renewLoading}
          />

          <button
            type="button"
            disabled={!renewChecked || renewLoading}
            onClick={handleAcceptPolicies}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
          >
            {renewLoading ? 'Recording Acceptance...' : 'Confirm Policy Acceptance'}
          </button>
        </div>
      )}

      {/* Current Acceptance Summary */}
      {status && (
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Your Acceptance Record</h3>
          {status.currentAcceptance ? (
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/60 dark:border-slate-800/60">
                <div className="text-slate-400">Terms &amp; Conditions</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  Accepted (v{status.currentAcceptance.termsVersion})
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/60 dark:border-slate-800/60">
                <div className="text-slate-400">Privacy Policy</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  Acknowledged (v{status.currentAcceptance.privacyVersion})
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/60 dark:border-slate-800/60">
                <div className="text-slate-400">Accepted At (Server Timestamp)</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {status.currentAcceptance.acceptedAt
                    ? new Date(status.currentAcceptance.acceptedAt).toLocaleString()
                    : 'Not recorded'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/60 dark:border-slate-800/60">
                <div className="text-slate-400">Registration / Consent Method</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5 capitalize">
                  {status.currentAcceptance.registrationMethod}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No prior legal acceptance record exists for this account. Legacy accounts are never automatically marked as accepted.
            </p>
          )}

          {status.consentHistory && status.consentHistory.length > 0 && (
            <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800/70">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>Preserved Consent History ({status.consentHistory.length})</span>
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {status.consentHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950/40 border border-slate-200/50 dark:border-slate-800/50"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {item.consentType} {item.version ? `(v${item.version})` : ''} —{' '}
                      <span className={item.accepted ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                        {item.accepted ? 'Accepted' : 'Withdrawn'}
                      </span>
                    </span>
                    <span className="text-slate-400">
                      {item.timestamp ? new Date(item.timestamp).toLocaleString() : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Managing or Withdrawing Consent */}
      <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Managing &amp; Withdrawing Consent</h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Under the Digital Personal Data Protection Act, 2023, you may withdraw consent for optional communications or non-essential cookies at any time. Essential processing required to operate your active workspace can be terminated by requesting account deletion below, or by contacting{' '}
          <a href="mailto:zentrio3.contact@gmail.com" className="text-indigo-500 hover:underline font-medium">
            zentrio3.contact@gmail.com
          </a>.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={withdrawLoading}
            onClick={handleWithdrawOptionalConsent}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            {withdrawLoading ? 'Recording...' : 'Withdraw Optional Communications Consent'}
          </button>
        </div>
      </div>

      {/* Account Deletion Request */}
      <div className="p-5 rounded-2xl border border-rose-500/30 bg-rose-500/5 space-y-3">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-sm">
          <Trash2 className="w-4 h-4" />
          <span>Request Account Deletion</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Request permanent deletion of your Zentrio account and personal data, subject to statutory retention obligations (such as tax invoices or active dispute records).
        </p>

        {status?.deletionRequestedAt ? (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 font-medium">
            Deletion request submitted on {new Date(status.deletionRequestedAt).toLocaleString()}. Our privacy team will process your request.
          </div>
        ) : showDeleteConfirm ? (
          <div className="space-y-3 pt-1">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Confirm your email address{userEmail ? ` (${userEmail})` : ''}
              </label>
              <input
                type="email"
                required
                value={deleteConfirmEmail}
                onChange={(e) => setDeleteConfirmEmail(e.target.value)}
                placeholder={userEmail || 'Enter your account email'}
                className="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            {hasPassword && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Enter your current password"
                  className="w-full text-xs px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            )}
            <textarea
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Optional: Tell us why you are requesting account deletion..."
              rows={2}
              className="w-full text-xs p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={deleteLoading}
                onClick={handleRequestDeletion}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                {deleteLoading ? 'Submitting Request...' : 'Confirm Deletion Request'}
              </button>
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="px-4 py-2 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold transition cursor-pointer"
          >
            Request Account Deletion
          </button>
        )}
      </div>
    </div>
  );
};
