import React, { useEffect, useRef, useState } from 'react';
import {
  COUNTRIES,
  getPasswordStrength,
  validateManualRegistrationForm,
  validateGoogleCompletionForm,
} from '@zentrio/shared';
import { apiFetch } from '../../lib/api';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Shield,
  Users,
  Briefcase,
  Lock,
} from 'lucide-react';

type PortalView =
  | 'client-login'
  | 'worker-login'
  | 'admin-login'
  | 'client-register'
  | 'google-register'
  | 'google-link'
  | 'reset-password'
  | 'portal-selector';

const resolveViewFromPath = (): PortalView => {
  if (typeof window === 'undefined') return 'client-login';
  const p = window.location.pathname.toLowerCase();
  if (p.includes('worker-login')) return 'worker-login';
  if (p.includes('admin-login')) return 'admin-login';
  if (p.includes('client-register') || p.includes('register') || p.includes('signup')) {
    return p.includes('google-register') ? 'google-register' : 'client-register';
  }
  if (p.includes('google-register')) return 'google-register';
  if (p.includes('reset-password')) return 'reset-password';
  if (p.includes('portal-selector')) return 'portal-selector';
  return 'client-login';
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: any) => void;
          renderButton: (el: HTMLElement, cfg: any) => void;
        };
      };
    };
  }
}

const GOOGLE_CLIENT_ID = String(import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
const isGoogleConfigured =
  Boolean(GOOGLE_CLIENT_ID) &&
  !GOOGLE_CLIENT_ID.startsWith('YOUR_GOOGLE_CLIENT_ID') &&
  GOOGLE_CLIENT_ID.endsWith('.apps.googleusercontent.com');

export const AuthPortalApp: React.FC = () => {
  const [view, setView] = useState<PortalView>(() => resolveViewFromPath());
  const [checkingSession, setCheckingSession] = useState(true);

  // Login states
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');

  // Registration states
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [accountType, setAccountType] = useState<'individual' | 'organization'>('individual');
  const [organization, setOrganization] = useState('');
  const [country, setCountry] = useState('India');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false);
  const [regToken, setRegToken] = useState('');
  const [linkToken, setLinkToken] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [policyVersions, setPolicyVersions] = useState({ terms: '2026-12-01', privacy: '2026-12-01' });

  // Reset password query params
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetConfirmVal, setResetConfirmVal] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const googleBtnRef = useRef<HTMLDivElement>(null);
  const googleInitializedRef = useRef(false);
  const googleCallbackRef = useRef<(response: { credential?: string }) => void>(() => {});

  const navigateView = (next: PortalView) => {
    setError('');
    setSuccess('');
    setForgotMode(false);
    setView(next);
    const pathMap: Record<PortalView, string> = {
      'client-login': '/portal/client-login',
      'worker-login': '/portal/worker-login',
      'admin-login': '/portal/admin-login',
      'client-register': '/portal/client-register',
      'google-register': '/portal/google-register',
      'google-link': '/portal/client-login',
      'reset-password': '/portal/reset-password',
      'portal-selector': '/portal/portal-selector',
    };
    window.history.replaceState({}, '', pathMap[next]);
  };

  useEffect(() => {
    let active = true;
    const initialView = resolveViewFromPath();

    // Load legal policy versions in the background without blocking the portal UI
    apiFetch('/api/auth/legal-policies').then((policies) => {
      if (!active || !policies.ok || !policies.data?.policies) return;
      setPolicyVersions({
        terms: policies.data.policies.terms?.version || policies.data.policies.terms?.currentVersion || '2026-12-01',
        privacy: policies.data.policies.privacy?.version || policies.data.policies.privacy?.currentVersion || '2026-12-01',
      });
    });

    (async () => {
      try {
        const [me, pending] = await Promise.all([
          apiFetch('/api/auth/session'),
          initialView === 'google-register' ? apiFetch('/api/auth/google-pending') : Promise.resolve(null),
        ]);
        if (!active) return;

        if (me.ok && me.data?.authenticated && me.data?.user) {
          window.location.replace('/admin/');
          return;
        }
        if (pending && pending.ok && pending.data?.success) {
          setRegToken(pending.data.registrationToken || '');
          setFirstName(pending.data.prefill?.firstName || '');
          setLastName(pending.data.prefill?.lastName || '');
          setRegEmail(pending.data.prefill?.email || '');
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Keep Google callback up to date without calling google.accounts.id.initialize repeatedly
  useEffect(() => {
    googleCallbackRef.current = async (response: { credential?: string }) => {
      if (!response?.credential) return;
      setError('');
      setSuccess('');
      setSubmitting(true);
      const res = await apiFetch('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          credential: response.credential,
          mode: view === 'client-register' ? 'signup' : 'auto',
          role: view === 'admin-login' ? 'admin' : 'client',
        }),
      });
      setSubmitting(false);
      if (res.ok && (res.data?.requiresRegistration || res.data?.action === 'complete_registration')) {
        setRegToken(res.data.registrationToken || '');
        setFirstName(res.data.prefill?.firstName || '');
        setLastName(res.data.prefill?.lastName || '');
        setRegEmail(res.data.prefill?.email || '');
        navigateView('google-register');
        return;
      }
      if (res.ok && (res.data?.requiresLinking || res.data?.action === 'link_required')) {
        setLinkToken(res.data.linkToken || '');
        setLinkPassword('');
        setRegEmail(res.data.prefill?.email || '');
        navigateView('google-link');
        return;
      }
      if (res.ok && res.data?.success && res.data?.action === 'signed_in') {
        window.location.href = '/admin/';
        return;
      }
      setError(res.data?.message || 'Google sign-in failed.');
    };
  }, [view]);

  // Google Identity Services initialization (renders on client-login, client-register, and admin-login)
  useEffect(() => {
    if (!isGoogleConfigured || checkingSession) return;
    if (forgotMode || (view !== 'client-login' && view !== 'client-register' && view !== 'admin-login')) return;

    const renderGoogleBtn = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      if (!googleInitializedRef.current) {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (resp: { credential?: string }) => googleCallbackRef.current(resp),
        });
        googleInitializedRef.current = true;
      }
      googleBtnRef.current.innerHTML = '';
      const containerWidth = googleBtnRef.current.parentElement?.clientWidth || 340;
      const btnWidth = Math.max(220, Math.min(360, containerWidth));
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: btnWidth,
        text: view === 'client-register' ? 'signup_with' : 'signin_with',
      });
    };

    if (window.google?.accounts?.id) {
      renderGoogleBtn();
      return;
    }

    const handleLoadError = () => {
      setError('Could not load Google Sign-In. Check your internet connection or ad blocker.');
    };

    let script = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.addEventListener('load', renderGoogleBtn);
      script.addEventListener('error', handleLoadError);
      document.head.appendChild(script);
      return () => {
        script?.removeEventListener('load', renderGoogleBtn);
        script?.removeEventListener('error', handleLoadError);
      };
    }
    script.addEventListener('load', renderGoogleBtn);
    script.addEventListener('error', handleLoadError);
    return () => {
      script?.removeEventListener('load', renderGoogleBtn);
      script?.removeEventListener('error', handleLoadError);
    };
  }, [view, forgotMode, checkingSession]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);

    const role =
      view === 'admin-login' ? 'admin' : view === 'worker-login' ? 'worker' : 'client';

    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: identifier.trim(), password, role }),
    });
    setSubmitting(false);

    if (res.ok && res.data?.success) {
      setSuccess('Authenticated. Redirecting to workspace...');
      window.location.href = '/admin/';
      return;
    }
    setError(res.data?.message || 'Invalid credentials.');
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    const res = await apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: forgotEmail.trim() }),
    });
    setSubmitting(false);
    if (res.ok && res.data?.success) {
      setSuccess(res.data.message || 'If the email is registered, a reset link has been sent.');
    } else {
      setError(res.data?.message || 'Unable to send password reset link.');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const errors = validateManualRegistrationForm({
      name: `${firstName} ${lastName}`.trim(),
      email: regEmail,
      mobile: phone,
      accountType,
      organization,
      password: regPassword,
      confirmPassword: regConfirmPassword,
      termsAccepted,
      privacyAcknowledged,
    });

    const firstErr = Object.values(errors).find(Boolean);
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setSubmitting(true);
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: `${firstName.trim()} ${lastName.trim()}`.trim(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: regEmail.trim(),
        phoneNumber: phone.trim(),
        accountType,
        organization: organization.trim(),
        country,
        password: regPassword,
        confirmPassword: regConfirmPassword,
        termsAccepted,
        privacyAcknowledged,
        termsVersion: policyVersions.terms,
        privacyVersion: policyVersions.privacy,
      }),
    });
    setSubmitting(false);

    if (res.ok && res.data?.success) {
      setSuccess('Account created. Redirecting to workspace...');
      window.location.href = '/admin/';
      return;
    }
    setError(res.data?.message || 'Registration failed.');
  };

  const handleGoogleOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const errors = validateGoogleCompletionForm({
      firstName,
      lastName,
      mobile: phone,
      accountType,
      organization,
      country,
      termsAccepted,
      privacyAcknowledged,
    });
    const firstErr = Object.values(errors).find(Boolean);
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setSubmitting(true);
    const res = await apiFetch('/api/auth/google-onboard', {
      method: 'POST',
      body: JSON.stringify({
        registrationToken: regToken,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phoneNumber: phone.trim(),
        accountType,
        organization: organization.trim(),
        country,
        termsAccepted,
        privacyAcknowledged,
        termsVersion: policyVersions.terms,
        privacyVersion: policyVersions.privacy,
      }),
    });
    setSubmitting(false);
    if (res.ok && res.data?.success) {
      window.location.href = '/admin/';
      return;
    }
    setError(res.data?.message || 'Failed to complete Google registration.');
  };

  const handleGoogleCancel = async () => {
    await apiFetch('/api/auth/google-cancel', { method: 'POST' }).catch(() => {});
    setRegToken('');
    navigateView('client-login');
  };

  const handleGoogleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await apiFetch('/api/auth/google-link', {
      method: 'POST',
      body: JSON.stringify({
        linkToken,
        password: linkPassword,
      }),
    });
    setSubmitting(false);
    if (res.ok && res.data?.success) {
      window.location.href = '/admin/';
      return;
    }
    setError(res.data?.message || 'Failed to link Google account.');
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (resetPasswordVal !== resetConfirmVal) {
      setError('Passwords do not match.');
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') || '';
    const email = params.get('email') || '';
    if (!token || !email) {
      setError('Missing password reset token or email parameter.');
      return;
    }

    setSubmitting(true);
    const res = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email,
        token,
        newPassword: resetPasswordVal,
        password: resetPasswordVal,
      }),
    });
    setSubmitting(false);
    if (res.ok && res.data?.success) {
      setSuccess('Password updated. You may now sign in.');
    } else {
      setError(res.data?.message || 'Password reset failed.');
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-[82vh] items-center justify-center bg-slate-50 px-4 py-12">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center justify-between">
            <div className="h-4 w-24 animate-pulse rounded-md bg-slate-200/80" />
            <div className="h-4 w-20 animate-pulse rounded-md bg-slate-200/80" />
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm sm:p-8">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="/zentrio-mark.png" alt="Zentrio" className="h-8 w-8 rounded-lg object-contain" />
                <span className="font-heading text-lg font-bold text-slate-900">Zentrio Portal</span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-600">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-600" />
                Securing session
              </span>
            </div>

            <div className="mt-7 space-y-2.5">
              <div className="h-7 w-44 animate-pulse rounded-lg bg-slate-200/80" />
              <div className="h-4 w-64 animate-pulse rounded-md bg-slate-100" />
            </div>

            <div className="mt-6 h-11 w-full animate-pulse rounded-xl border border-slate-200/80 bg-slate-100/90" />

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <div className="h-3 w-8 animate-pulse rounded bg-slate-200/70" />
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="h-3.5 w-24 animate-pulse rounded bg-slate-200/80" />
                <div className="h-11 w-full animate-pulse rounded-xl bg-slate-100" />
              </div>
              <div className="space-y-1.5">
                <div className="h-3.5 w-20 animate-pulse rounded bg-slate-200/80" />
                <div className="h-11 w-full animate-pulse rounded-xl bg-slate-100" />
              </div>
              <div className="mt-2 h-11 w-full animate-pulse rounded-xl bg-indigo-100/80" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const strength = getPasswordStrength(regPassword);

  return (
    <div className="flex min-h-[82vh] items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Zentrio</span>
          </a>
          <button
            type="button"
            onClick={() => navigateView('portal-selector')}
            className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
          >
            Switch Portal
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
          <div className="flex items-center gap-2.5">
            <img src="/zentrio-mark.png" alt="Zentrio" className="h-8 w-8 rounded-lg object-contain" />
            <span className="font-heading text-lg font-bold text-slate-900">Zentrio Portal</span>
          </div>

          {error && (
            <div role="alert" aria-live="polite" className="animate-fade-in mt-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div role="status" aria-live="polite" className="animate-fade-in mt-5 flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs font-medium text-teal-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {view === 'portal-selector' && (
            <div className="mt-6 space-y-3">
              <h1 className="font-heading text-2xl font-bold text-slate-950">Select Workspace Portal</h1>
              <p className="text-sm text-slate-600">Choose your access role to sign in.</p>
              <button
                type="button"
                onClick={() => navigateView('client-login')}
                className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-indigo-300 hover:bg-slate-50 cursor-pointer"
              >
                <Users className="h-5 w-5 text-indigo-600" />
                <div>
                  <div className="text-sm font-bold text-slate-900">Client Portal</div>
                  <div className="text-xs text-slate-500">Projects, quotations, deliveries &amp; invoices</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => navigateView('worker-login')}
                className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-indigo-300 hover:bg-slate-50 cursor-pointer"
              >
                <Briefcase className="h-5 w-5 text-teal-600" />
                <div>
                  <div className="text-sm font-bold text-slate-900">Engineering / Worker Portal</div>
                  <div className="text-xs text-slate-500">Task assignments, delivery uploads &amp; payroll</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => navigateView('admin-login')}
                className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-indigo-300 hover:bg-slate-50 cursor-pointer"
              >
                <Shield className="h-5 w-5 text-slate-800" />
                <div>
                  <div className="text-sm font-bold text-slate-900">Executive Admin Portal</div>
                  <div className="text-xs text-slate-500">Operations, reviews, team & revenue audit</div>
                </div>
              </button>
            </div>
          )}

          {(view === 'client-login' || view === 'worker-login' || view === 'admin-login') && !forgotMode && (
            <div className="mt-6">
              <h1 className="font-heading text-2xl font-bold text-slate-950">
                {view === 'admin-login'
                  ? 'Admin Sign In'
                  : view === 'worker-login'
                  ? 'Engineer Sign In'
                  : 'Client Sign In'}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {view === 'client-login'
                  ? 'Access your projects, quotations, and deliverables.'
                  : 'Enter your assigned workspace credentials.'}
              </p>

              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    {view === 'client-login' ? 'Work Email' : 'Email or Staff ID'}
                  </label>
                  <input
                    type={view === 'client-login' ? 'email' : 'text'}
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={
                      view === 'admin-login'
                        ? 'syedrashid272005@gmail.com or admin_owner'
                        : view === 'worker-login'
                        ? 'syedrashid272005@gmail.com or w1'
                        : 'name@company.com'
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Password
                    </label>
                    {view === 'client-login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setForgotMode(true);
                          setError('');
                        }}
                        className="text-xs font-medium text-indigo-600 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative mt-1.5">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label="Toggle password visibility"
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Signing in...' : 'Sign In'}
                </button>
              </form>

              {(view === 'client-login' || view === 'admin-login') && isGoogleConfigured && (
                <div className="mt-5">
                  <div className="relative flex items-center py-2">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="mx-3 text-xs text-slate-400">or</span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>
                  <div ref={googleBtnRef} className="mt-2 flex justify-center" />
                  {view === 'admin-login' && (
                    <p className="mt-2 text-center text-[11px] text-slate-500">
                      Authorized admin Google accounts only (W1–W4).
                    </p>
                  )}
                </div>
              )}

              {view === 'client-login' && (
                <p className="mt-6 text-center text-xs text-slate-600">
                  New organization?{' '}
                  <button
                    type="button"
                    onClick={() => navigateView('client-register')}
                    className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    Create a client account
                  </button>
                </p>
              )}
            </div>
          )}

          {forgotMode && (
            <div className="mt-6">
              <h1 className="font-heading text-2xl font-bold text-slate-950">Reset Password</h1>
              <p className="mt-1 text-sm text-slate-600">
                Enter your registered email to receive a password reset link.
              </p>
              <form onSubmit={handleForgotPassword} className="mt-5 space-y-4">
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {submitting ? 'Sending...' : 'Send Reset Link'}
                </button>
                <button
                  type="button"
                  onClick={() => setForgotMode(false)}
                  className="w-full text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Back to Sign In
                </button>
              </form>
            </div>
          )}

          {view === 'client-register' && (
            <div className="mt-6">
              <h1 className="font-heading text-2xl font-bold text-slate-950">Create Client Account</h1>
              <p className="mt-1 text-sm text-slate-600">
                Set up your workspace for project scoping and deliveries.
              </p>

              <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">First Name *</label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Last Name *</label>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600">Work Email *</label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Phone *</label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 9876543210"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Country *</label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Account Type *</label>
                    <select
                      value={accountType}
                      onChange={(e) => setAccountType(e.target.value as any)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      <option value="individual">Individual</option>
                      <option value="organization">Organization</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Organization {accountType === 'organization' ? '*' : '(Opt.)'}
                    </label>
                    <input
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600">Password *</label>
                  <input
                    type="password"
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Min 8 chars, upper/lower/number"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                  {regPassword && (
                    <div className="mt-1 text-[11px] font-medium text-slate-500">
                      Strength: <span className="text-slate-900">{strength.text}</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600">Confirm Password *</label>
                  <input
                    type="password"
                    required
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-indigo-600"
                    />
                    <span>
                      I agree to the{' '}
                      <a href="/terms" target="_blank" className="font-semibold text-indigo-600 underline">
                        Terms & Conditions
                      </a>{' '}
                      (v{policyVersions.terms}).
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      checked={privacyAcknowledged}
                      onChange={(e) => setPrivacyAcknowledged(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-indigo-600"
                    />
                    <span>
                      I acknowledge the{' '}
                      <a href="/privacy" target="_blank" className="font-semibold text-indigo-600 underline">
                        Privacy Policy
                      </a>{' '}
                      (v{policyVersions.privacy}).
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Creating account...' : 'Create Account'}
                </button>
              </form>

              {isGoogleConfigured && (
                <div className="mt-4">
                  <div ref={googleBtnRef} className="flex justify-center" />
                </div>
              )}

              <p className="mt-5 text-center text-xs text-slate-600">
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => navigateView('client-login')}
                  className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </p>
            </div>
          )}

          {view === 'google-register' && (
            <div className="mt-6">
              <h1 className="font-heading text-2xl font-bold text-slate-950">Complete Google Sign-Up</h1>
              <p className="mt-1 text-xs text-slate-600">
                Signed in with Google as <strong>{regEmail || 'your Google account'}</strong>. Confirm profile and policy consent to finish.
              </p>
              <form onSubmit={handleGoogleOnboard} className="mt-5 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="First name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Last name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <input
                  type="tel"
                  required
                  placeholder="Phone number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value as any)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="individual">Individual</option>
                    <option value="organization">Organization</option>
                  </select>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                {accountType === 'organization' && (
                  <input
                    type="text"
                    required
                    placeholder="Organization name"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                )}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-indigo-600"
                    />
                    <span>I accept the <a href="/terms" target="_blank" className="text-indigo-600 underline">Terms & Conditions</a>.</span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      checked={privacyAcknowledged}
                      onChange={(e) => setPrivacyAcknowledged(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-indigo-600"
                    />
                    <span>I acknowledge the <a href="/privacy" target="_blank" className="text-indigo-600 underline">Privacy Policy</a>.</span>
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {submitting ? 'Completing...' : 'Complete Registration'}
                </button>
                <button
                  type="button"
                  onClick={handleGoogleCancel}
                  className="w-full text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel and return to sign in
                </button>
              </form>
            </div>
          )}

          {view === 'google-link' && (
            <div className="mt-6">
              <h1 className="font-heading text-2xl font-bold text-slate-950">Link Google Sign-In</h1>
              <p className="mt-1 text-xs text-slate-600">
                An account already exists for <strong>{regEmail}</strong>. Enter your existing password to securely link Google Sign-In.
              </p>
              <form onSubmit={handleGoogleLink} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Existing Account Password
                  </label>
                  <input
                    type="password"
                    required
                    value={linkPassword}
                    onChange={(e) => setLinkPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Linking...' : 'Verify Password & Link Google'}
                </button>
                <button
                  type="button"
                  onClick={() => navigateView('client-login')}
                  className="w-full text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </form>
            </div>
          )}

          {view === 'reset-password' && (
            <div className="mt-6">
              <div className="flex items-center gap-2 text-indigo-600">
                <Lock className="h-5 w-5" />
                <h1 className="font-heading text-2xl font-bold text-slate-950">Set New Password</h1>
              </div>
              <form onSubmit={handleResetPassword} className="mt-5 space-y-4">
                <input
                  type="password"
                  required
                  value={resetPasswordVal}
                  onChange={(e) => setResetPasswordVal(e.target.value)}
                  placeholder="New password"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                />
                <input
                  type="password"
                  required
                  value={resetConfirmVal}
                  onChange={(e) => setResetConfirmVal(e.target.value)}
                  placeholder="Confirm new password"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {submitting ? 'Updating...' : 'Update Password'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
