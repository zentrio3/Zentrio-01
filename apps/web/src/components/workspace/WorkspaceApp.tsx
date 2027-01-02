import React, { Suspense, lazy, useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { useLiveSync } from '../../lib/useLiveSync';
import {
  enableRealPushNotifications,
  getNotificationPermission,
  isPushSupported,
  sendTestPush,
} from '../../lib/pushNotifications';
import type { SystemNotification, WorkspaceUser } from '../../lib/types';

const ClientWorkspace = lazy(() =>
  import('./ClientWorkspace').then((m) => ({ default: m.ClientWorkspace }))
);
const WorkerWorkspace = lazy(() =>
  import('./WorkerWorkspace').then((m) => ({ default: m.WorkerWorkspace }))
);
const AdminWorkspace = lazy(() =>
  import('./AdminWorkspace').then((m) => ({ default: m.AdminWorkspace }))
);
import {
  BarChart3,
  Bell,
  CalendarDays,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  FolderKanban,
  Home,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  MessageSquareHeart,
  PackageCheck,
  ShieldCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';

export interface NavSectionItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CLIENT_SECTIONS: NavSectionItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'quotations', label: 'Quotations', icon: FileSpreadsheet },
  { id: 'payments', label: 'Invoices & Payments', icon: CreditCard },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'profile', label: 'Profile', icon: UserCircle },
];

const ADMIN_SECTIONS: NavSectionItem[] = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'deliveries', label: 'Deliveries', icon: PackageCheck },
  { id: 'quotations', label: 'Quotations', icon: FileSpreadsheet },
  { id: 'payments', label: 'Invoices & Payments', icon: CreditCard },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'enquiries', label: 'Enquiries', icon: Inbox },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'profile', label: 'Profile', icon: UserCircle },
];

const WORKER_SECTIONS: NavSectionItem[] = [
  { id: 'tasks', label: 'Tasks', icon: ClipboardList },
  { id: 'deliveries', label: 'Deliveries', icon: PackageCheck },
  { id: 'hr', label: 'HR & Leave', icon: CalendarDays },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'profile', label: 'Profile', icon: UserCircle },
];

export const WorkspaceApp: React.FC = () => {
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [pushPerm, setPushPerm] = useState<NotificationPermission | 'unsupported'>('default');
  const [pushStatusMsg, setPushStatusMsg] = useState('');
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    setPushPerm(getNotificationPermission());
  }, []);

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushStatusMsg('');
    const result = await enableRealPushNotifications();
    setPushBusy(false);
    setPushPerm(getNotificationPermission());
    setPushStatusMsg(result.message);
    if (result.ok) {
      await sendTestPush().catch(() => {});
    }
  };

  const [needsConsent, setNeedsConsent] = useState(false);
  const [consentTerms, setConsentTerms] = useState(false);
  const [consentPrivacy, setConsentPrivacy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const me = await apiFetch<{ authenticated?: boolean; user: WorkspaceUser | null }>('/api/auth/session');
      if (!active) return;

      if (!me.ok || !me.data?.authenticated || !me.data?.user) {
        window.location.replace('/portal/client-login');
        return;
      }
      const u = me.data.user;
      const r = String(u.role || 'client').toLowerCase();
      const allowedSections =
        r === 'admin' || r === 'admin_owner' || r === 'owner'
          ? ADMIN_SECTIONS
          : r === 'worker'
            ? WORKER_SECTIONS
            : CLIENT_SECTIONS;
      const urlTab = new URLSearchParams(window.location.search).get('tab');
      const initialTab =
        urlTab && allowedSections.some((s) => s.id === urlTab)
          ? urlTab
          : r === 'worker'
            ? 'tasks'
            : 'overview';

      setUser(u);
      setActiveTab(initialTab);
      setLoading(false);

      // Load consent status and notifications in the background without blocking workspace render
      Promise.all([
        apiFetch('/api/auth/consent-status'),
        apiFetch<{ notifications: SystemNotification[] }>('/api/notifications'),
      ]).then(([consentRes, notifRes]) => {
        if (!active) return;
        if (consentRes.ok && consentRes.data?.consentStatus?.needsReacceptance) {
          setNeedsConsent(true);
        }
        if (notifRes.ok && Array.isArray(notifRes.data?.notifications)) {
          setNotifications(notifRes.data.notifications);
        }
      });
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadNotifications = async () => {
    const notifRes = await apiFetch<{ notifications: SystemNotification[] }>('/api/notifications');
    if (notifRes.ok && Array.isArray(notifRes.data?.notifications)) {
      setNotifications(notifRes.data.notifications);
    }
  };

  useLiveSync(['notifications'], loadNotifications, { enabled: Boolean(user) });

  const markAllRead = async () => {
    const res = await apiFetch('/api/notifications/read-all', { method: 'PUT' });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    }
  };

  const acceptUpdatedPolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentTerms || !consentPrivacy) return;
    const res = await apiFetch('/api/auth/accept-policies', {
      method: 'POST',
      body: JSON.stringify({
        termsAccepted: true,
        privacyAcknowledged: true,
      }),
    });
    if (res.ok && res.data?.success) {
      setNeedsConsent(false);
    }
  };

  const signOut = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/';
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <img src="/zentrio-mark.png" alt="Zentrio" className="h-7 w-7 object-contain" />
              <span className="font-heading text-sm font-extrabold uppercase tracking-[0.18em] text-slate-950">
                Zentrio
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-600" />
                Loading Workspace
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="hidden md:block h-4 w-28 animate-pulse rounded bg-slate-200/80" />
              <div className="h-9 w-9 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-9 w-20 animate-pulse rounded-xl bg-slate-100" />
            </div>
          </div>
        </header>

        <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-6 px-4 py-6 sm:px-6">
          <aside className="hidden w-60 shrink-0 lg:block">
            <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className={`h-10 w-full animate-pulse rounded-xl ${i === 1 ? 'bg-indigo-50' : 'bg-slate-100/90'}`}
                />
              ))}
            </div>
          </aside>

          <main className="flex-1 space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-2">
                <div className="h-7 w-48 animate-pulse rounded-lg bg-slate-200/80" />
                <div className="h-4 w-72 animate-pulse rounded bg-slate-200/60" />
              </div>
              <div className="h-10 w-32 animate-pulse rounded-xl bg-indigo-100/70" />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="h-3.5 w-24 animate-pulse rounded bg-slate-200/80" />
                  <div className="h-7 w-16 animate-pulse rounded-lg bg-slate-200/90" />
                  <div className="h-3 w-32 animate-pulse rounded bg-slate-100" />
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="h-5 w-40 animate-pulse rounded bg-slate-200/80" />
                <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-100" />
              </div>
              <div className="space-y-3 pt-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 w-full animate-pulse rounded-xl bg-slate-100/80" />
                ))}
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const role = String(user.role || 'client').toLowerCase();
  const isAdmin = role === 'admin' || role === 'admin_owner' || role === 'owner';
  const isWorker = role === 'worker';
  const sections = isAdmin ? ADMIN_SECTIONS : isWorker ? WORKER_SECTIONS : CLIENT_SECTIONS;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const selectTab = (id: string) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
    setNotifOpen(false);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', id);
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {/* Unified Authenticated Top Header (replaces public website navbar) */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-700 transition hover:bg-slate-50 lg:hidden cursor-pointer"
              aria-label="Toggle workspace menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <a href="/" className="flex items-center gap-2 shrink-0">
              <img src="/zentrio-mark.png" alt="Zentrio" className="h-7 w-7 object-contain" />
              <span className="font-heading text-sm font-extrabold uppercase tracking-[0.18em] text-slate-950">
                Zentrio
              </span>
            </a>
            <span className="hidden sm:inline-flex rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
              {isAdmin ? 'Admin Portal' : isWorker ? 'Engineer Portal' : 'Client Portal'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden md:inline text-xs font-medium text-slate-500 truncate max-w-[180px]">
              {user.username || user.name || user.email}
            </span>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                aria-expanded={notifOpen}
                aria-haspopup="menu"
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    aria-hidden="true"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div
                    role="dialog"
                    aria-label="Notifications"
                    className="animate-modal-in absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="text-xs font-bold text-slate-900">Notifications</span>
                      <button type="button" onClick={markAllRead} className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer">
                        Mark all read
                      </button>
                    </div>
                    {isPushSupported() && (
                      <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-700">
                            {pushPerm === 'granted' ? 'Push alerts active' : 'Device push alerts'}
                          </span>
                          <button
                            type="button"
                            disabled={pushBusy}
                            onClick={handleEnablePush}
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${
                              pushPerm === 'granted'
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-[#141922] text-white hover:bg-indigo-600'
                            }`}
                          >
                            {pushBusy ? '...' : pushPerm === 'granted' ? 'Test / Sync' : 'Enable Alerts'}
                          </button>
                        </div>
                        {pushStatusMsg && (
                          <p className="mt-1 text-[10px] text-slate-600">{pushStatusMsg}</p>
                        )}
                      </div>
                    )}
                    <div className="mt-2 max-h-64 space-y-2 overflow-y-auto text-xs">
                      {notifications.length === 0 ? (
                        <p className="py-4 text-center text-slate-400">No notifications.</p>
                      ) : (
                        notifications.map((n) => (
                          <div key={n.id} className={n.read ? 'rounded-lg p-2 text-slate-500' : 'rounded-lg bg-indigo-50/70 p-2 text-slate-800'}>
                            <div className="font-semibold">{n.title}</div>
                            <div>{n.message}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={signOut}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-6 px-4 py-5 sm:px-6">
        {/* Desktop Sidebar Navigation: Home + Portal Sections + Feedback */}
        <aside className="hidden w-60 shrink-0 lg:block">
          <nav aria-label="Workspace navigation" className="sticky top-21 space-y-1 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs">
            <a
              href="/"
              className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-950"
            >
              <Home className="h-4 w-4 text-slate-400" />
              <span>Home</span>
            </a>

            <div className="my-2 border-t border-slate-100" />

            {sections.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => selectTab(item.id)}
                  className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition cursor-pointer ${
                    active
                      ? 'bg-[#141922] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-[#ff7a1a]' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <div className="my-2 border-t border-slate-100" />

            <a
              href="/feedback"
              className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-950"
            >
              <MessageSquareHeart className="h-4 w-4 text-slate-400" />
              <span>Feedback</span>
            </a>
          </nav>
        </aside>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Workspace menu">
            <div className="animate-fade-in fixed inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
            <nav aria-label="Mobile workspace navigation" className="animate-drawer-in relative z-10 flex w-72 max-w-[84vw] flex-col bg-white p-4 shadow-2xl">
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <img src="/zentrio-mark.png" alt="Zentrio" className="h-6 w-6 object-contain" />
                  <span className="font-heading text-sm font-extrabold uppercase tracking-[0.16em]">Zentrio</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close workspace menu"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 space-y-1 overflow-y-auto">
                <a
                  href="/"
                  className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  <Home className="h-4 w-4 text-slate-400" />
                  <span>Home</span>
                </a>
                <div className="my-2 border-t border-slate-100" />
                {sections.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => selectTab(item.id)}
                      className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition cursor-pointer ${
                        active ? 'bg-[#141922] text-white' : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-[#ff7a1a]' : 'text-slate-400'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
                <div className="my-2 border-t border-slate-100" />
                <a
                  href="/feedback"
                  className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  <MessageSquareHeart className="h-4 w-4 text-slate-400" />
                  <span>Feedback</span>
                </a>
              </div>
            </nav>
          </div>
        )}

        {/* Main Content Canvas */}
        <main className="min-w-0 flex-1 pb-8">
          <div key={activeTab} className="animate-tab-in">
            <Suspense
              fallback={
                <div className="flex min-h-[320px] items-center justify-center">
                  <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-600" />
                </div>
              }
            >
              {isAdmin ? (
                <AdminWorkspace
                  user={user}
                  onUserUpdated={setUser}
                  activeTab={activeTab as any}
                  onChangeTab={selectTab}
                />
              ) : isWorker ? (
                <WorkerWorkspace
                  user={user}
                  onUserUpdated={setUser}
                  activeTab={activeTab as any}
                  onChangeTab={selectTab}
                />
              ) : (
                <ClientWorkspace
                  user={user}
                  onUserUpdated={setUser}
                  activeTab={activeTab as any}
                  onChangeTab={selectTab}
                />
              )}
            </Suspense>
          </div>
        </main>
      </div>

      {/* Policy Re-acceptance Modal */}
      {needsConsent && (
        <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="policy-modal-title">
          <form onSubmit={acceptUpdatedPolicies} className="animate-modal-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-indigo-600">
              <ShieldCheck className="h-5 w-5" />
              <h2 id="policy-modal-title" className="font-heading text-lg font-bold text-slate-950">Updated Policy Acceptance</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Please review and accept our updated Terms &amp; Conditions and Privacy Policy to continue using your workspace.
            </p>
            <div className="mt-4 space-y-2.5 text-xs text-slate-700">
              <label className="flex cursor-pointer items-start gap-2">
                <input type="checkbox" required checked={consentTerms} onChange={(e) => setConsentTerms(e.target.checked)} className="mt-0.5 accent-indigo-600" />
                <span>I accept the <a href="/terms" target="_blank" className="text-indigo-600 underline">Terms &amp; Conditions</a>.</span>
              </label>
              <label className="flex cursor-pointer items-start gap-2">
                <input type="checkbox" required checked={consentPrivacy} onChange={(e) => setConsentPrivacy(e.target.checked)} className="mt-0.5 accent-indigo-600" />
                <span>I acknowledge the <a href="/privacy" target="_blank" className="text-indigo-600 underline">Privacy Policy</a>.</span>
              </label>
            </div>
            <button type="submit" className="mt-5 w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer">
              Confirm &amp; Continue
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
