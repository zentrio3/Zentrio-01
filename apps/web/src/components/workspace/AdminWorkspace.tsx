import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { useLiveSync } from '../../lib/useLiveSync';
import type {
  Delivery,
  EnquiryItem,
  LeaveRequest,
  PaymentRecord,
  PaymentSettings,
  Project,
  ProjectBillingSummary,
  Quotation,
  TaskAssignment,
  WorkspaceUser,
} from '../../lib/types';
import { AccountProfilePanel } from './SharedPanels';
import { ChatPlatform } from './ChatPlatform';
import { Calculator, CheckCircle2, Image as ImageIcon, Plus, QrCode, Upload, X } from 'lucide-react';

export type AdminTab =
  | 'overview'
  | 'projects'
  | 'deliveries'
  | 'quotations'
  | 'payments'
  | 'team'
  | 'enquiries'
  | 'messages'
  | 'profile';

const CONFIRMED_STATUSES = new Set([
  'approved',
  'assigned',
  'in_progress',
  'development',
  'testing',
  'review',
  'completed',
  'delivered',
]);

const statusBadgeClass = (status: string) => {
  const s = String(status || '').toLowerCase();
  if (s === 'completed' || s === 'delivered' || s === 'approved' || s === 'accepted' || s === 'success') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s === 'pending_verification') {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  if (s === 'rejected' || s === 'cancelled') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (s === 'development' || s === 'in_progress' || s === 'assigned' || s === 'sent to client') {
    return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  }
  return 'bg-amber-50 text-amber-700 border-amber-200';
};

export const AdminWorkspace: React.FC<{
  user: WorkspaceUser;
  onUserUpdated: (u: WorkspaceUser) => void;
  activeTab: AdminTab;
  onChangeTab: (tab: AdminTab) => void;
}> = ({ user, onUserUpdated, activeTab, onChangeTab }) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<TaskAssignment[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [revenueSummary, setRevenueSummary] = useState<any>(null);

  // Assignment form
  const [assignProjectId, setAssignProjectId] = useState('');
  const [assignWorkerId, setAssignWorkerId] = useState('');
  const [assignTitle, setAssignTitle] = useState('');
  const [assignDesc, setAssignDesc] = useState('');
  const [assignMsg, setAssignMsg] = useState('');

  // Delivery review feedback
  const [reviewFeedback, setReviewFeedback] = useState<Record<string, string>>({});

  // Custom quotation amount inputs
  const [quoteAmounts, setQuoteAmounts] = useState<Record<string, string>>({});
  const [quoteNotes, setQuoteNotes] = useState<Record<string, string>>({});
  const [quoteActionMsg, setQuoteActionMsg] = useState('');

  // Invoice / Payment creation form (for confirmed projects)
  const [invProjectId, setInvProjectId] = useState('');
  const [invPhase, setInvPhase] = useState<'advance' | 'remaining' | 'per_change' | 'maintenance'>('advance');
  const [invAmount, setInvAmount] = useState('');
  const [invDesc, setInvDesc] = useState('');
  const [invStatus, setInvStatus] = useState<'pending' | 'paid'>('pending');
  const [invMsg, setInvMsg] = useState('');
  const [billingSummaries, setBillingSummaries] = useState<Record<string, ProjectBillingSummary>>({});
  const [paySettings, setPaySettings] = useState<PaymentSettings>({
    upiId: '',
    upiUrl: '',
    accountHolder: 'Zentrio',
    bankName: '',
    accountNumber: '',
    ifsc: '',
    qrImageUrl: '',
    notes: '',
  });
  const [paySettingsMsg, setPaySettingsMsg] = useState('');
  const [qrUploading, setQrUploading] = useState(false);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [rejectingPayId, setRejectingPayId] = useState<string | null>(null);
  const [rejectPayNote, setRejectPayNote] = useState('');

  const loadAll = async () => {
    const [p, t, d, q, u, l, pay, payDetail, rev, enq, logs] = await Promise.all([
      apiFetch('/api/projects'),
      apiFetch('/api/tasks'),
      apiFetch('/api/deliveries'),
      apiFetch('/api/quotations'),
      apiFetch('/api/users'),
      apiFetch('/api/leaves'),
      apiFetch('/api/admin/payments'),
      apiFetch('/api/payments'),
      apiFetch('/api/admin/revenue'),
      apiFetch('/api/contact'),
      apiFetch('/api/users/audit-logs'),
    ]);

    if (p.ok && Array.isArray(p.data?.projects)) {
      setProjects(p.data.projects);
      if (!assignProjectId && p.data.projects[0]) setAssignProjectId(p.data.projects[0].id);
      const firstConfirmed = p.data.projects.find((x: Project) =>
        CONFIRMED_STATUSES.has(String(x.status || '').toLowerCase())
      );
      if (!invProjectId && firstConfirmed) setInvProjectId(firstConfirmed.id);
    }
    if (t.ok && Array.isArray(t.data?.tasks)) setTasks(t.data.tasks);
    if (d.ok && Array.isArray(d.data?.deliveries)) setDeliveries(d.data.deliveries);
    if (q.ok && Array.isArray(q.data?.quotations)) setQuotations(q.data.quotations);
    if (u.ok && Array.isArray(u.data?.users)) {
      const rank = (usr: WorkspaceUser) => {
        const dStr = String(usr.workerDesignation || usr.id || '').toUpperCase();
        const m = dStr.match(/W(\d+)/);
        return m ? parseInt(m[1], 10) : 99;
      };
      const isTeam = (usr: WorkspaceUser) => usr.role === 'worker' || Boolean(usr.workerDesignation);
      const sortedUsers = [...u.data.users].sort((a: WorkspaceUser, b: WorkspaceUser) => {
        const aTeam = isTeam(a);
        const bTeam = isTeam(b);
        if (aTeam && bTeam) return rank(a) - rank(b);
        if (aTeam !== bTeam) return aTeam ? -1 : 1;
        return 0;
      });
      setUsers(sortedUsers);
      const firstWorker = sortedUsers.find((x: WorkspaceUser) => isTeam(x));
      if (!assignWorkerId && firstWorker) setAssignWorkerId(firstWorker.id);
    }
    if (l.ok && Array.isArray(l.data?.leaves)) setLeaves(l.data.leaves);
    if (payDetail.ok && Array.isArray(payDetail.data?.payments)) {
      setPayments(payDetail.data.payments);
      if (payDetail.data?.billingSummaries) setBillingSummaries(payDetail.data.billingSummaries);
      if (payDetail.data?.paymentSettings) setPaySettings(payDetail.data.paymentSettings);
    } else if (pay.ok && Array.isArray(pay.data?.payments)) {
      setPayments(pay.data.payments);
    }
    if (rev.ok) setRevenueSummary(rev.data);
    if (enq.ok && Array.isArray(enq.data?.enquiries)) setEnquiries(enq.data.enquiries);
    if (logs.ok && Array.isArray(logs.data?.logs)) setAuditLogs(logs.data.logs);
  };

  useEffect(() => {
    loadAll();
  }, []);

  useLiveSync(
    ['projects', 'tasks', 'deliveries', 'quotations', 'users', 'leaves', 'payments', 'enquiries'],
    loadAll
  );

  const createAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssignMsg('');
    const res = await apiFetch('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        projectId: assignProjectId,
        workerId: assignWorkerId,
        title: assignTitle.trim(),
        description: assignDesc.trim(),
      }),
    });
    if (res.ok && res.data?.success) {
      setAssignTitle('');
      setAssignDesc('');
      setAssignMsg('Assignment dispatched.');
      loadAll();
    } else {
      setAssignMsg(res.data?.message || 'Failed to create assignment.');
    }
  };

  const updateProjectStatus = async (id: string, status: string) => {
    const res = await apiFetch(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    if (res.ok) loadAll();
  };

  const reviewDelivery = async (id: string, action: 'approve' | 'request_revision' | 'reject') => {
    const res = await apiFetch(`/api/deliveries/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, feedback: reviewFeedback[id] || '' }),
    });
    if (res.ok) loadAll();
  };

  const sendQuotationToClient = async (q: Quotation) => {
    setQuoteActionMsg('');
    const rawAmt = Number(quoteAmounts[q.id] ?? q.quotedAmount ?? q.expectedAmount ?? q.breakdown?.finalEstimatedAmount ?? 0);
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
      setQuoteActionMsg('Enter a valid custom quote amount before sending.');
      return;
    }
    const res = await apiFetch(`/api/quotations/${encodeURIComponent(q.id)}`, {
      method: 'PUT',
      body: JSON.stringify({
        status: 'Sent to Client',
        sendToClient: true,
        quotedAmount: rawAmt,
        adminNotes: quoteNotes[q.id] || q.adminNotes || '',
      }),
    });
    if (res.ok) {
      setQuoteActionMsg(`Quotation ${q.id} sent to client (₹${rawAmt.toLocaleString('en-IN')}).`);
      loadAll();
    } else {
      setQuoteActionMsg(res.data?.message || 'Failed to send quotation.');
    }
  };

  const convertQuotation = async (id: string) => {
    const res = await apiFetch(`/api/quotations/${encodeURIComponent(id)}/convert`, {
      method: 'POST',
    });
    if (res.ok) loadAll();
  };

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvMsg('');
    const res = await apiFetch('/api/payments', {
      method: 'POST',
      body: JSON.stringify({
        projectId: invProjectId,
        phase: invPhase,
        amount: Number(invAmount),
        description: invDesc.trim(),
        status: invStatus,
      }),
    });
    if (res.ok && res.data?.success) {
      setInvAmount('');
      setInvDesc('');
      setInvMsg('Invoice created.');
      loadAll();
    } else {
      setInvMsg(res.data?.message || 'Failed to create invoice.');
    }
  };

  const markInvoicePaid = async (id: string) => {
    const res = await apiFetch(`/api/payments/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'paid' }),
    });
    if (res.ok) loadAll();
  };

  const rejectInvoiceProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingPayId) return;
    const res = await apiFetch(`/api/payments/${encodeURIComponent(rejectingPayId)}`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'pending', rejectionNote: rejectPayNote.trim() || 'Screenshot unclear — please re-upload.' }),
    });
    if (res.ok) {
      setRejectingPayId(null);
      setRejectPayNote('');
      loadAll();
    }
  };

  const savePaymentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaySettingsMsg('');
    const res = await apiFetch('/api/payments/settings', {
      method: 'PUT',
      body: JSON.stringify(paySettings),
    });
    if (res.ok && res.data?.settings) {
      setPaySettings(res.data.settings);
      setPaySettingsMsg('Payment account details saved and visible to clients.');
    } else {
      setPaySettingsMsg(res.data?.message || 'Could not save payment details.');
    }
  };

  const uploadQrImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrUploading(true);
    setPaySettingsMsg('');
    const form = new FormData();
    form.append('qr', file);
    const res = await apiFetch('/api/payments/settings/qr', { method: 'POST', body: form });
    setQrUploading(false);
    e.target.value = '';
    if (res.ok && res.data?.settings) {
      setPaySettings(res.data.settings);
      setPaySettingsMsg(
        res.data.storageProvider === 'cloudinary'
          ? 'Payment QR uploaded to Cloudinary!'
          : 'Payment QR uploaded!'
      );
    } else {
      setPaySettingsMsg(res.data?.message || 'QR upload failed.');
    }
  };

  const activeBilling = invProjectId ? billingSummaries[invProjectId] : undefined;

  const updateLeave = async (id: string, status: string) => {
    const res = await apiFetch(`/api/leaves/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    if (res.ok) loadAll();
  };

  const workers = users.filter((u) => u.role === 'worker' || Boolean(u.workerDesignation));
  const confirmedProjects = projects.filter((p) => CONFIRMED_STATUSES.has(String(p.status || '').toLowerCase()));
  const totalRevenue = Number(
    revenueSummary?.totalRevenue ??
      payments.filter((p) => p.status === 'success').reduce((s, p) => s + Number(p.amount || 0), 0)
  );

  return (
    <div className="space-y-6">
      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-950">Executive Overview</h1>
            <p className="mt-1 text-sm text-slate-500">
              Monitor projects, deliveries, custom quotations, confirmed billing, and client conversations.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <button type="button" onClick={() => onChangeTab('projects')} className="enterprise-card p-5 text-left hover:border-indigo-300 cursor-pointer">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Projects</div>
              <div className="mt-2 font-heading text-3xl font-extrabold text-slate-950">{projects.length}</div>
              <div className="mt-1 text-xs text-slate-500">{confirmedProjects.length} confirmed</div>
            </button>
            <button type="button" onClick={() => onChangeTab('deliveries')} className="enterprise-card p-5 text-left hover:border-amber-300 cursor-pointer">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Deliveries</div>
              <div className="mt-2 font-heading text-3xl font-extrabold text-amber-600">{deliveries.length}</div>
              <div className="mt-1 text-xs text-slate-500">{deliveries.filter((d) => d.status === 'Submitted').length} awaiting review</div>
            </button>
            <button type="button" onClick={() => onChangeTab('payments')} className="enterprise-card p-5 text-left hover:border-teal-300 cursor-pointer">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Revenue</div>
              <div className="mt-2 font-heading text-3xl font-extrabold text-teal-700">₹{totalRevenue.toLocaleString('en-IN')}</div>
              <div className="mt-1 text-xs text-slate-500">{payments.length} invoices</div>
            </button>
            <button type="button" onClick={() => onChangeTab('team')} className="enterprise-card p-5 text-left hover:border-slate-300 cursor-pointer">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Users / Workers</div>
              <div className="mt-2 font-heading text-3xl font-extrabold text-slate-950">{users.length} / {workers.length}</div>
              <div className="mt-1 text-xs text-slate-500">{enquiries.length} enquiries</div>
            </button>
          </div>
        </div>
      )}

      {/* PROJECTS */}
      {activeTab === 'projects' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-950">Projects &amp; Assignments</h1>
            <p className="mt-1 text-sm text-slate-500">
              Confirm client projects (unlocking Invoices &amp; Payments) and assign tasks in hierarchy order (W1–W4).
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="enterprise-card p-6 lg:col-span-5">
              <h2 className="font-heading text-lg font-bold text-slate-900">Assign Task to Engineer</h2>
              <form onSubmit={createAssignment} className="mt-4 space-y-3 text-sm">
                <select aria-label="Select project to assign" value={assignProjectId} onChange={(e) => setAssignProjectId(e.target.value)} className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.title} ({p.id})</option>)}
                </select>
                <select aria-label="Select team member to assign" value={assignWorkerId} onChange={(e) => setAssignWorkerId(e.target.value)} className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.workerDesignation ? `${w.workerDesignation} · ` : ''}{w.username || w.name || w.email} ({w.email})
                    </option>
                  ))}
                </select>
                <input type="text" required aria-label="Task title" placeholder="Task Title" value={assignTitle} onChange={(e) => setAssignTitle(e.target.value)} className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2" />
                <textarea rows={3} aria-label="Task instructions" placeholder="Instructions & acceptance criteria" value={assignDesc} onChange={(e) => setAssignDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <button type="submit" className="min-h-[44px] w-full rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white transition hover:bg-indigo-700 cursor-pointer">
                  Create Assignment
                </button>
                {assignMsg && <p role="status" aria-live="polite" className="text-xs font-medium text-teal-700">{assignMsg}</p>}
              </form>
            </div>

            <div className="enterprise-card p-6 lg:col-span-7">
              <h2 className="font-heading text-lg font-bold text-slate-900">Projects ({projects.length}) · Tasks ({tasks.length})</h2>
              <div className="mt-4 space-y-3">
                {projects.length === 0 ? (
                  <p className="text-sm text-slate-500">No projects submitted yet.</p>
                ) : (
                  projects.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-sm">
                      <div>
                        <div className="font-semibold text-slate-900">{p.title}</div>
                        <div className="text-xs text-slate-500">
                          {p.clientName} · {p.category} · {p.criticality || 'standard'} · Expected ₹{Number(p.expectedAmount || p.budget || 0).toLocaleString('en-IN')} · {p.progress || 0}%
                        </div>
                      </div>
                      <select
                        aria-label={`Status for ${p.title}`}
                        value={p.status}
                        onChange={(e) => updateProjectStatus(p.id, e.target.value)}
                        className="min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium"
                      >
                        <option value="pending">pending</option>
                        <option value="approved">approved (confirmed)</option>
                        <option value="assigned">assigned</option>
                        <option value="development">development</option>
                        <option value="testing">testing</option>
                        <option value="review">review</option>
                        <option value="completed">completed</option>
                        <option value="delivered">delivered</option>
                      </select>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELIVERIES */}
      {activeTab === 'deliveries' && (
        <div className="space-y-4">
          <h1 className="font-heading text-2xl font-bold text-slate-950">Deliveries Review</h1>
          {deliveries.length === 0 ? (
            <div className="enterprise-card p-8 text-center text-sm text-slate-500">No deliveries submitted yet.</div>
          ) : (
            deliveries.map((d) => (
              <div key={d.id} className="enterprise-card p-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs text-slate-400">{d.id} · v{d.version}</span>
                    <h3 className="font-heading text-base font-bold text-slate-900">{d.title}</h3>
                    <div className="text-xs text-slate-500">By {d.workerName} · {d.projectName}</div>
                  </div>
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClass(d.status)}`}>{d.status}</span>
                </div>
                <p className="mt-2 text-xs text-slate-600">{d.description}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Review feedback / revision note..."
                    value={reviewFeedback[d.id] || ''}
                    onChange={(e) => setReviewFeedback({ ...reviewFeedback, [d.id]: e.target.value })}
                    className="min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button type="button" onClick={() => reviewDelivery(d.id, 'approve')} className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">Approve</button>
                  <button type="button" onClick={() => reviewDelivery(d.id, 'request_revision')} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">Revision</button>
                  <button type="button" onClick={() => reviewDelivery(d.id, 'reject')} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">Reject</button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* QUOTATIONS */}
      {activeTab === 'quotations' && (
        <div className="enterprise-card p-6">
          <h1 className="font-heading text-2xl font-bold text-slate-950">Client Quotations</h1>
          <p className="mt-1 text-xs text-slate-500">Set custom quote amounts based on project requirements (no fixed pricing).</p>
          {quoteActionMsg && <p className="mt-3 rounded-lg bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800">{quoteActionMsg}</p>}
          <div className="mt-4 space-y-4">
            {quotations.length === 0 ? (
              <p className="text-sm text-slate-500">No quotation requests yet.</p>
            ) : (
              quotations.map((q) => (
                <div key={q.id} className="rounded-xl border border-slate-200 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-[11px] text-slate-400">{q.id}{q.projectId ? ` · Project ${q.projectId}` : ''}</div>
                      <div className="font-semibold text-slate-900">{q.projectTitle}</div>
                      <div className="text-xs text-slate-500">
                        {q.clientName || q.clientEmail || q.userId} · Expected ₹{Number(q.expectedAmount || q.breakdown?.finalEstimatedAmount || q.finalAmount || 0).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClass(q.status)}`}>{q.status}</span>
                  </div>

                  {q.status === 'Submitted' && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        placeholder="Custom quote (INR)"
                        value={quoteAmounts[q.id] ?? String(q.quotedAmount || q.expectedAmount || '')}
                        onChange={(e) => setQuoteAmounts({ ...quoteAmounts, [q.id]: e.target.value })}
                        className="w-44 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Notes for client..."
                        value={quoteNotes[q.id] || ''}
                        onChange={(e) => setQuoteNotes({ ...quoteNotes, [q.id]: e.target.value })}
                        className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                      <button type="button" onClick={() => sendQuotationToClient(q)} className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer">
                        Send Quote
                      </button>
                    </div>
                  )}

                  {(q.status === 'Accepted' || q.status === 'Approved') && !q.projectId && (
                    <button type="button" onClick={() => convertQuotation(q.id)} className="mt-3 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
                      Convert to Project
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* INVOICES & PAYMENTS (Smart 40% Advance / Remaining + QR/UPI + Proof Verification) */}
      {activeTab === 'payments' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-950">Invoices &amp; Payments</h1>
            <p className="mt-1 text-sm text-slate-500">
              Auto-calculate 40% Advance &amp; Remaining balances from obtained payments, configure UPI / QR details, and verify client payment screenshots.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left Column: Smart Invoice Calculator + Payment Account Details */}
            <div className="space-y-6 lg:col-span-5">
              <div className="enterprise-card p-6">
                <div className="flex items-center gap-2">
                  <Calculator className="h-5 w-5 text-indigo-600" />
                  <h2 className="font-heading text-lg font-bold text-slate-900">Create Invoice (40% Rule)</h2>
                </div>
                {confirmedProjects.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">Confirm a project under <strong>Projects</strong> first to issue invoices.</p>
                ) : (
                  <form onSubmit={createInvoice} className="mt-4 space-y-3 text-sm">
                    <select aria-label="Invoice project" value={invProjectId} onChange={(e) => setInvProjectId(e.target.value)} className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                      {confirmedProjects.map((p) => (
                        <option key={p.id} value={p.id}>{p.title} ({p.id})</option>
                      ))}
                    </select>

                    {activeBilling && (
                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="text-[10px] font-semibold uppercase text-slate-500">Project Total</div>
                            <div className="font-heading text-sm font-bold text-slate-950">₹{activeBilling.projectTotal.toLocaleString('en-IN')}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase text-slate-500">Advance (40%)</div>
                            <div className="font-heading text-sm font-bold text-indigo-700">₹{activeBilling.advanceTarget.toLocaleString('en-IN')}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase text-slate-500">Obtained</div>
                            <div className="font-heading text-sm font-bold text-emerald-700">₹{activeBilling.corePaid.toLocaleString('en-IN')}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase text-slate-500">Remaining Due</div>
                            <div className="font-heading text-sm font-bold text-amber-700">₹{activeBilling.remainingDue.toLocaleString('en-IN')}</div>
                          </div>
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setInvPhase('advance');
                              setInvAmount(String(activeBilling.advanceTarget));
                              setInvDesc('40% Advance Payment');
                            }}
                            className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                          >
                            Fill 40% Advance
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setInvPhase('remaining');
                              setInvAmount(String(activeBilling.remainingDue));
                              setInvDesc('Remaining Project Balance');
                            }}
                            className="rounded-lg bg-[#141922] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                          >
                            Fill Remaining
                          </button>
                        </div>
                      </div>
                    )}

                    <select aria-label="Invoice phase" value={invPhase} onChange={(e) => setInvPhase(e.target.value as any)} className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                      <option value="advance">Advance (40%)</option>
                      <option value="remaining">Remaining Balance</option>
                      <option value="per_change">Per Change (Optional)</option>
                      <option value="maintenance">Maintenance (Optional)</option>
                    </select>
                    <input type="number" required min="1" placeholder="Amount (INR)" value={invAmount} onChange={(e) => setInvAmount(e.target.value)} className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2" />
                    <input type="text" placeholder="Description (optional)" value={invDesc} onChange={(e) => setInvDesc(e.target.value)} className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2" />
                    <select aria-label="Invoice status" value={invStatus} onChange={(e) => setInvStatus(e.target.value as any)} className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                      <option value="pending">Pending</option>
                      <option value="paid">Paid</option>
                    </select>
                    <button type="submit" className="min-h-[44px] w-full rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white transition hover:bg-indigo-700 cursor-pointer">
                      Issue Invoice
                    </button>
                    {invMsg && <p role="status" aria-live="polite" className="text-xs font-medium text-teal-700">{invMsg}</p>}
                  </form>
                )}
              </div>

              {/* Admin Payment Account Details & QR Upload */}
              <div className="enterprise-card p-6">
                <div className="flex items-center gap-2">
                  <QrCode className="h-5 w-5 text-indigo-600" />
                  <h2 className="font-heading text-lg font-bold text-slate-900">Payment Account &amp; QR</h2>
                </div>
                <form onSubmit={savePaymentSettings} className="mt-4 space-y-3 text-xs">
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-slate-500">UPI ID</label>
                    <input type="text" placeholder="example@okaxis" value={paySettings.upiId} onChange={(e) => setPaySettings({ ...paySettings, upiId: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-slate-500">UPI Payment URL (Optional)</label>
                    <input type="text" placeholder="upi://pay?pa=example@okaxis&pn=Zentrio" value={paySettings.upiUrl} onChange={(e) => setPaySettings({ ...paySettings, upiUrl: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 py-2" />
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-slate-500">Account Holder</label>
                      <input type="text" value={paySettings.accountHolder} onChange={(e) => setPaySettings({ ...paySettings, accountHolder: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-slate-500">Bank Name</label>
                      <input type="text" value={paySettings.bankName} onChange={(e) => setPaySettings({ ...paySettings, bankName: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-slate-500">Account Number</label>
                      <input type="text" value={paySettings.accountNumber} onChange={(e) => setPaySettings({ ...paySettings, accountNumber: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-slate-500">IFSC Code</label>
                      <input type="text" value={paySettings.ifsc} onChange={(e) => setPaySettings({ ...paySettings, ifsc: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-slate-500">Payment Instructions</label>
                    <textarea rows={2} value={paySettings.notes} onChange={(e) => setPaySettings({ ...paySettings, notes: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                  </div>
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">Payment QR Image</span>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-50">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{qrUploading ? 'Uploading...' : 'Upload QR'}</span>
                        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadQrImage} className="hidden" />
                      </label>
                    </div>
                    {paySettings.qrImageUrl && (
                      <img src={paySettings.qrImageUrl} alt="Payment QR" className="mt-3 max-h-40 rounded-lg border border-slate-200 bg-white p-1" />
                    )}
                  </div>
                  <button type="submit" className="min-h-[40px] w-full rounded-xl bg-[#141922] px-4 py-2 font-semibold text-white hover:bg-slate-800 cursor-pointer">
                    Save Payment Account Details
                  </button>
                  {paySettingsMsg && <p role="status" aria-live="polite" className="font-medium text-emerald-700">{paySettingsMsg}</p>}
                </form>
              </div>
            </div>

            {/* Right Column: All Invoices + Client Screenshot Verification */}
            <div className="enterprise-card p-6 lg:col-span-7">
              <h2 className="font-heading text-lg font-bold text-slate-900">All Invoices ({payments.length})</h2>
              <div className="mt-4 space-y-3 text-xs">
                {payments.length === 0 ? (
                  <p className="text-slate-500">No invoices issued yet.</p>
                ) : (
                  payments.map((pay) => (
                    <div key={pay.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {pay.projectTitle || pay.projectId} · {pay.phaseLabel || pay.phase || 'Advance'}
                          </div>
                          <div className="text-slate-500">
                            {pay.invoiceNumber || pay.id} · {pay.clientName || pay.clientId} · <strong className="text-slate-900">₹{Number(pay.amount || 0).toLocaleString('en-IN')}</strong>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${statusBadgeClass(pay.status)}`}>
                            {pay.status === 'success' ? 'Paid' : pay.status === 'pending_verification' ? 'Verify Proof' : pay.status}
                          </span>
                          {pay.status !== 'success' && (
                            <button type="button" onClick={() => markInvoicePaid(pay.id)} className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1.5 font-semibold text-white hover:bg-teal-700 cursor-pointer">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Paid
                            </button>
                          )}
                          {pay.proof && pay.status !== 'success' && (
                            <button type="button" onClick={() => { setRejectingPayId(pay.id); setRejectPayNote(''); }} className="rounded-lg border border-rose-200 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer">
                              Reject Proof
                            </button>
                          )}
                        </div>
                      </div>

                      {pay.proof && (
                        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-sky-50/70 p-2.5">
                          <button type="button" onClick={() => setProofPreviewUrl(pay.proof!.url)} className="flex items-center gap-2 text-indigo-700 font-semibold hover:underline cursor-pointer">
                            <img src={pay.proof.url} alt="Payment proof" className="h-12 w-12 rounded-md border border-slate-200 object-cover bg-white" />
                            <span className="inline-flex items-center gap-1"><ImageIcon className="h-3.5 w-3.5" /> View Screenshot</span>
                          </button>
                          <div className="text-[11px] text-slate-600">
                            {pay.proof.utrReference && <div><strong>UTR:</strong> <span className="font-mono">{pay.proof.utrReference}</span></div>}
                            {pay.proof.note && <div>{pay.proof.note}</div>}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {proofPreviewUrl && (
            <div role="dialog" aria-modal="true" className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4" onClick={() => setProofPreviewUrl(null)}>
              <button type="button" onClick={() => setProofPreviewUrl(null)} aria-label="Close preview" className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white cursor-pointer"><X className="h-5 w-5" /></button>
              <img src={proofPreviewUrl} alt="Payment proof screenshot" className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain" onClick={(e) => e.stopPropagation()} />
            </div>
          )}

          {rejectingPayId && (
            <div role="dialog" aria-modal="true" className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4" onClick={() => setRejectingPayId(null)}>
              <form onSubmit={rejectInvoiceProof} onClick={(e) => e.stopPropagation()} className="animate-modal-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
                <h3 className="font-heading text-lg font-bold text-slate-950">Reject Payment Proof</h3>
                <p className="mt-1 text-xs text-slate-500">Explain why so the client can re-upload a valid screenshot.</p>
                <textarea rows={3} required value={rejectPayNote} onChange={(e) => setRejectPayNote(e.target.value)} placeholder="e.g., UTR mismatch or blurry screenshot..." className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" onClick={() => setRejectingPayId(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">Cancel</button>
                  <button type="submit" className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Send Feedback</button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TEAM */}
      {activeTab === 'team' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="enterprise-card p-6">
            <h2 className="font-heading text-lg font-bold text-slate-900">Registered Users ({users.length})</h2>
            <div className="mt-4 max-h-96 space-y-2 overflow-y-auto text-xs">
              {users.map((u) => (
                <div key={u.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {u.workerDesignation ? `${u.workerDesignation} · ` : ''}{u.username || u.name || u.email}
                    </div>
                    <div className="text-slate-500">{u.email}</div>
                  </div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold uppercase text-slate-700">{u.role}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="enterprise-card p-6">
            <h2 className="font-heading text-lg font-bold text-slate-900">Leave Requests</h2>
            <div className="mt-4 space-y-2.5 text-xs">
              {leaves.length === 0 ? (
                <p className="text-slate-500">No leave requests.</p>
              ) : (
                leaves.map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                    <div>
                      <div className="font-semibold text-slate-900">{l.workerName}</div>
                      <div className="text-slate-500">{l.startDate} → {l.endDate} ({l.type}) · {l.status}</div>
                    </div>
                    {l.status === 'pending' && (
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => updateLeave(l.id, 'approved')} className="rounded bg-teal-600 px-2.5 py-1 text-white cursor-pointer">Approve</button>
                        <button type="button" onClick={() => updateLeave(l.id, 'rejected')} className="rounded bg-rose-600 px-2.5 py-1 text-white cursor-pointer">Reject</button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ENQUIRIES */}
      {activeTab === 'enquiries' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="enterprise-card p-6">
            <h2 className="font-heading text-lg font-bold text-slate-900">Contact Inquiries ({enquiries.length})</h2>
            <div className="mt-4 max-h-96 space-y-3 overflow-y-auto text-xs">
              {enquiries.map((e) => (
                <div key={e.id} className="rounded-xl border border-slate-200 p-3.5">
                  <div className="font-semibold text-slate-900">{e.name} ({e.email})</div>
                  <p className="mt-1 text-slate-600">{e.message}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="enterprise-card p-6">
            <h2 className="font-heading text-lg font-bold text-slate-900">Recent Audit Logs</h2>
            <div className="mt-4 max-h-96 space-y-2 overflow-y-auto font-mono text-[11px]">
              {auditLogs.slice(0, 30).map((log, i) => (
                <div key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <div className="font-semibold text-slate-900">{log.action}</div>
                  <div className="text-slate-500">{log.userEmail} · {log.details}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MESSAGES (Shared Instagram-style Client Inbox across ALL Admins) */}
      {activeTab === 'messages' && <ChatPlatform user={user} />}

      {/* PROFILE */}
      {activeTab === 'profile' && <AccountProfilePanel user={user} onUserUpdated={onUserUpdated} />}
    </div>
  );
};
