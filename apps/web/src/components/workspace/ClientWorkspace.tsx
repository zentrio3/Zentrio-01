import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { useLiveSync } from '../../lib/useLiveSync';
import type {
  PaymentRecord,
  PaymentSettings,
  Project,
  ProjectBillingSummary,
  Quotation,
  WorkspaceUser,
} from '../../lib/types';
import { AccountProfilePanel } from './SharedPanels';
import { ChatPlatform } from './ChatPlatform';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  FileSpreadsheet,
  FolderKanban,
  MessageSquare,
  Plus,
  QrCode,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';

export type ClientTab = 'overview' | 'projects' | 'quotations' | 'payments' | 'messages' | 'profile';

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

const PHASE_META: { key: 'advance' | 'remaining' | 'per_change' | 'maintenance'; label: string; optional: boolean }[] = [
  { key: 'advance', label: 'Advance', optional: false },
  { key: 'remaining', label: 'Remaining', optional: false },
  { key: 'per_change', label: 'Per Change', optional: true },
  { key: 'maintenance', label: 'Maintenance', optional: true },
];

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

export const ClientWorkspace: React.FC<{
  user: WorkspaceUser;
  onUserUpdated: (u: WorkspaceUser) => void;
  activeTab: ClientTab;
  onChangeTab: (tab: ClientTab) => void;
}> = ({ user, onUserUpdated, activeTab, onChangeTab }) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [billingSummaries, setBillingSummaries] = useState<Record<string, ProjectBillingSummary>>({});
  const [paySettings, setPaySettings] = useState<PaymentSettings | null>(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [proofInvoice, setProofInvoice] = useState<PaymentRecord | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofUtr, setProofUtr] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [proofUploading, setProofUploading] = useState(false);
  const [proofMsg, setProofMsg] = useState('');
  const [qrZoomUrl, setQrZoomUrl] = useState<string | null>(null);

  // New project form (no fixed prices; silent server-side threshold validation)
  const [projTitle, setProjTitle] = useState('');
  const [projCategory, setProjCategory] = useState('Web Application');
  const [projCriticality, setProjCriticality] = useState<'standard' | 'medium' | 'high' | 'critical'>('standard');
  const [projExpectedAmount, setProjExpectedAmount] = useState('');
  const [projDeadline, setProjDeadline] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projNotes, setProjNotes] = useState('');
  const [projMsg, setProjMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submittingProj, setSubmittingProj] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);

  // Project-linked quotation request
  const [quoteProjectId, setQuoteProjectId] = useState('');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteMsg, setQuoteMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [rejectingQuoteId, setRejectingQuoteId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProjectModalOpen(false);
        setRejectingQuoteId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadData = async () => {
    const [pRes, qRes, payRes] = await Promise.all([
      apiFetch<{ projects: Project[] }>('/api/projects'),
      apiFetch<{ quotations: Quotation[] }>('/api/quotations'),
      apiFetch<{
        payments: PaymentRecord[];
        billingSummaries?: Record<string, ProjectBillingSummary>;
        paymentSettings?: PaymentSettings;
      }>('/api/payments'),
    ]);
    if (pRes.ok && Array.isArray(pRes.data?.projects)) {
      setProjects(pRes.data.projects);
      if (!quoteProjectId && pRes.data.projects[0]) {
        setQuoteProjectId(pRes.data.projects[0].id);
      }
    }
    if (qRes.ok && Array.isArray(qRes.data?.quotations)) setQuotations(qRes.data.quotations);
    if (payRes.ok && Array.isArray(payRes.data?.payments)) {
      setPayments(payRes.data.payments);
      if (payRes.data?.billingSummaries) setBillingSummaries(payRes.data.billingSummaries);
      if (payRes.data?.paymentSettings) setPaySettings(payRes.data.paymentSettings);
    }
  };

  const copyText = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const buildUpiPayLink = (amount: number, remark: string) => {
    if (!paySettings) return '';
    if (paySettings.upiUrl && /^upi:\/\//i.test(paySettings.upiUrl)) {
      const sep = paySettings.upiUrl.includes('?') ? '&' : '?';
      return `${paySettings.upiUrl}${sep}am=${encodeURIComponent(String(amount))}&cu=INR&tn=${encodeURIComponent(remark)}`;
    }
    if (paySettings.upiId) {
      return `upi://pay?pa=${encodeURIComponent(paySettings.upiId)}&pn=${encodeURIComponent(paySettings.accountHolder || 'Zentrio')}&am=${encodeURIComponent(String(amount))}&cu=INR&tn=${encodeURIComponent(remark)}`;
    }
    return paySettings.upiUrl || '';
  };

  const submitPaymentProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofInvoice || !proofFile) return;
    setProofUploading(true);
    setProofMsg('');
    const form = new FormData();
    form.append('screenshot', proofFile);
    form.append('utrReference', proofUtr.trim());
    form.append('note', proofNote.trim());
    const res = await apiFetch(`/api/payments/${encodeURIComponent(proofInvoice.id)}/proof`, {
      method: 'POST',
      body: form,
    });
    setProofUploading(false);
    if (res.ok && res.data?.success) {
      setProofInvoice(null);
      setProofFile(null);
      setProofUtr('');
      setProofNote('');
      setProofMsg('');
      loadData();
    } else {
      setProofMsg(res.data?.message || 'Could not upload payment screenshot.');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useLiveSync(['projects', 'quotations', 'payments', 'deliveries'], loadData);

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setProjMsg(null);
    const amountNum = Number(projExpectedAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setProjMsg({ type: 'err', text: 'Please enter a valid expected budget amount.' });
      return;
    }

    setSubmittingProj(true);
    const res = await apiFetch('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        title: projTitle.trim(),
        category: projCategory,
        criticality: projCriticality,
        expectedAmount: amountNum,
        budget: amountNum,
        deadline: projDeadline,
        description: projDesc.trim(),
        additionalNotes: projNotes.trim(),
      }),
    });
    setSubmittingProj(false);

    if (res.ok && res.data?.success) {
      setProjTitle('');
      setProjExpectedAmount('');
      setProjDeadline('');
      setProjDesc('');
      setProjNotes('');
      setProjectModalOpen(false);
      setProjMsg({ type: 'ok', text: 'Project submitted! Request a custom quotation under Quotations anytime.' });
      loadData();
    } else {
      setProjMsg({ type: 'err', text: res.data?.message || 'Unable to submit project request.' });
    }
  };

  const requestProjectQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuoteMsg(null);
    if (!quoteProjectId) {
      setQuoteMsg({ type: 'err', text: 'Select a requested project first.' });
      return;
    }
    const res = await apiFetch('/api/quotations/from-project', {
      method: 'POST',
      body: JSON.stringify({
        projectId: quoteProjectId,
        notes: quoteNotes.trim(),
      }),
    });
    if (res.ok && res.data?.success) {
      setQuoteNotes('');
      setQuoteMsg({ type: 'ok', text: 'Custom quotation requested. Our team will review your requirements and respond.' });
      loadData();
    } else {
      setQuoteMsg({ type: 'err', text: res.data?.message || 'Failed to request quotation.' });
    }
  };

  const handleQuoteAction = async (id: string, action: 'accept' | 'reject') => {
    if (action === 'reject') {
      setRejectingQuoteId(id);
      setRejectNote('');
      return;
    }
    const res = await apiFetch(`/api/quotations/${encodeURIComponent(id)}/client-action`, {
      method: 'POST',
      body: JSON.stringify({ action: 'accept' }),
    });
    if (res.ok) {
      loadData();
    } else {
      setQuoteMsg({ type: 'err', text: res.data?.message || 'Failed to accept quotation.' });
    }
  };

  const submitQuoteRejection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingQuoteId || !rejectNote.trim()) return;
    const res = await apiFetch(`/api/quotations/${encodeURIComponent(rejectingQuoteId)}/client-action`, {
      method: 'POST',
      body: JSON.stringify({ action: 'reject', note: rejectNote.trim() }),
    });
    if (res.ok) {
      setRejectingQuoteId(null);
      setRejectNote('');
      loadData();
    } else {
      setQuoteMsg({ type: 'err', text: res.data?.message || 'Failed to request revision.' });
    }
  };

  const confirmedProjects = projects.filter((p) => CONFIRMED_STATUSES.has(String(p.status || '').toLowerCase()));
  const totalPaid = payments
    .filter((p) => p.status === 'success' || p.status === 'paid')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  return (
    <div className="space-y-6">
      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-950">
              Welcome back, {user.firstName || user.username || user.name || 'Client'}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Track your requested projects, tailored quotations, confirmed billing, and messages.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => onChangeTab('projects')}
              className="enterprise-card p-5 text-left transition hover:border-indigo-300 cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Projects</span>
                <FolderKanban className="h-4 w-4 text-indigo-600" />
              </div>
              <div className="mt-2 font-heading text-3xl font-extrabold text-slate-950">{projects.length}</div>
              <div className="mt-1 text-xs text-slate-500">{confirmedProjects.length} confirmed by admin</div>
            </button>

            <button
              type="button"
              onClick={() => onChangeTab('quotations')}
              className="enterprise-card p-5 text-left transition hover:border-indigo-300 cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Quotations</span>
                <FileSpreadsheet className="h-4 w-4 text-indigo-600" />
              </div>
              <div className="mt-2 font-heading text-3xl font-extrabold text-slate-950">{quotations.length}</div>
              <div className="mt-1 text-xs text-slate-500">Linked to requested projects</div>
            </button>

            <button
              type="button"
              onClick={() => onChangeTab('payments')}
              className="enterprise-card p-5 text-left transition hover:border-teal-300 cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Total Paid</span>
                <CreditCard className="h-4 w-4 text-teal-600" />
              </div>
              <div className="mt-2 font-heading text-3xl font-extrabold text-slate-950">
                ₹{totalPaid.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-xs text-slate-500">Across confirmed projects</div>
            </button>
          </div>

          <div className="enterprise-card p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg font-bold text-slate-900">Recent Projects</h2>
              <button
                type="button"
                onClick={() => onChangeTab('projects')}
                className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
              >
                Manage Projects →
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {projects.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                  No projects submitted yet. Go to <strong>Projects</strong> to submit your first requirement.
                </div>
              ) : (
                projects.slice(0, 4).map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900">{p.title}</div>
                        <div className="text-xs text-slate-500">
                          {p.category} · Expected ₹{Number(p.expectedAmount || p.budget || 0).toLocaleString('en-IN')}
                        </div>
                      </div>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${statusBadgeClass(p.status)}`}>
                        {p.status}
                      </span>
                    </div>
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${p.progress || 0}%` }} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="enterprise-card flex flex-wrap items-center justify-between gap-4 bg-[#141922] p-6 text-white">
            <div>
              <h3 className="font-heading text-lg font-bold">Need to discuss requirements directly?</h3>
              <p className="mt-1 text-xs text-slate-300">
                Message all Zentrio admins in real time with text, screenshots, or voice notes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeTab('messages')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#ff7a1a] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0b0f17] hover:bg-amber-400 cursor-pointer"
            >
              <MessageSquare className="h-4 w-4" />
              <span>Open Messages</span>
            </button>
          </div>
        </div>
      )}

      {/* PROJECTS — clean full-width current projects list + single "+ Project" popup button */}
      {activeTab === 'projects' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-heading text-2xl font-bold text-slate-950">Projects</h1>
              <p className="mt-1 text-sm text-slate-500">
                Your current projects, progress, and approved deliverables.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setProjMsg(null);
                setProjectModalOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#141922] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-600 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Project</span>
            </button>
          </div>

          {projMsg && !projectModalOpen && (
            <p
              role="status"
              aria-live="polite"
              className={`rounded-xl border px-4 py-3 text-xs font-medium ${
              projMsg.type === 'err' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}>
              {projMsg.text}
            </p>
          )}

          {projects.length === 0 ? (
            <div className="enterprise-card flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                <FolderKanban className="h-7 w-7" />
              </div>
              <h2 className="mt-4 font-heading text-lg font-bold text-slate-900">No projects</h2>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Click <strong>+ Project</strong> to submit your first project requirements.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {projects.map((p) => (
                <div key={p.id} className="enterprise-card flex flex-col p-6 transition hover:border-indigo-200">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        <span className="font-mono font-medium">{p.id}</span>
                        <span>·</span>
                        <span className="font-medium text-slate-500">{p.category}</span>
                        {p.criticality && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                            {p.criticality}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 font-heading text-lg font-bold text-slate-950">{p.title}</h3>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClass(p.status)}`}>
                      {p.status}
                    </span>
                  </div>

                  <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-slate-600">{p.description}</p>

                  <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Expected Budget</div>
                      <div className="mt-0.5 font-heading text-sm font-bold text-slate-950">
                        ₹{Number(p.expectedAmount || p.budget || 0).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Deadline</div>
                      <div className="mt-0.5 flex items-center gap-1 font-medium text-slate-700">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        <span>{p.deadline || 'Flexible'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-500">Progress</span>
                      <span className="font-mono font-bold text-slate-900">{p.progress || 0}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-[#ff7a1a] transition-all"
                        style={{ width: `${p.progress || 0}%` }}
                      />
                    </div>
                  </div>

                  {Array.isArray(p.approvedDeliveries) && p.approvedDeliveries.length > 0 && (
                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Approved Deliverables</div>
                      <div className="space-y-2">
                        {p.approvedDeliveries.map((del) => (
                          <div key={del.id} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                            <div className="flex items-center justify-between font-semibold text-slate-900">
                              <span>{del.title} (v{del.version})</span>
                              {del.liveUrl && (
                                <a href={del.liveUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline">
                                  Live <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                            {del.files?.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {del.files.map((f, idx) => (
                                  <a key={idx} href={f.url} target="_blank" rel="noopener noreferrer" className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 hover:border-indigo-300">
                                    {f.originalName || f.fileName || 'Download'}
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* + Project Submission Modal Popup */}
          {projectModalOpen && (
            <div
              className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              aria-labelledby="new-project-modal-title"
              onClick={() => setProjectModalOpen(false)}
            >
              <div
                className="animate-modal-in max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h2 id="new-project-modal-title" className="font-heading text-xl font-bold text-slate-950">New Project</h2>
                    <p className="text-xs text-slate-500">Enter your project requirements to get started.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProjectModalOpen(false)}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 cursor-pointer"
                    aria-label="Close popup"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <form onSubmit={createProject} className="mt-4 space-y-3.5 text-sm">
                  <div>
                    <label htmlFor="proj-title" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Project Title *</label>
                    <input
                      id="proj-title"
                      type="text"
                      required
                      placeholder="e.g., Inventory & Analytics Portal"
                      value={projTitle}
                      onChange={(e) => setProjTitle(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 py-2.5 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="proj-category" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Category *</label>
                      <select
                        id="proj-category"
                        value={projCategory}
                        onChange={(e) => setProjCategory(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 focus:border-indigo-600 focus:outline-none"
                      >
                        <option>Web Application</option>
                        <option>Mobile Application</option>
                        <option>AI Chatbot / RAG</option>
                        <option>Machine Learning</option>
                        <option>Data Analytics</option>
                        <option>UI/UX Design</option>
                        <option>Branding &amp; Logo</option>
                        <option>Project Report</option>
                        <option>Invitation Design</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="proj-criticality" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Criticality *</label>
                      <select
                        id="proj-criticality"
                        value={projCriticality}
                        onChange={(e) => setProjCriticality(e.target.value as any)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 focus:border-indigo-600 focus:outline-none"
                      >
                        <option value="standard">Standard</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="critical">Mission Critical</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="proj-amount" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Expected Amount (INR) *</label>
                      <input
                        id="proj-amount"
                        type="number"
                        required
                        min="1"
                        placeholder="Enter expected budget"
                        value={projExpectedAmount}
                        onChange={(e) => setProjExpectedAmount(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 py-2.5 focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="proj-deadline" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Target Deadline</label>
                      <input
                        id="proj-deadline"
                        type="date"
                        value={projDeadline}
                        onChange={(e) => setProjDeadline(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 py-2.5 focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="proj-desc" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Requirements &amp; Goals *</label>
                    <textarea
                      id="proj-desc"
                      rows={4}
                      required
                      placeholder="Describe features, user roles, integrations, and expected outcomes..."
                      value={projDesc}
                      onChange={(e) => setProjDesc(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="proj-notes" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Additional Notes (Optional)</label>
                    <input
                      id="proj-notes"
                      type="text"
                      placeholder="Reference links, preferred stack, etc."
                      value={projNotes}
                      onChange={(e) => setProjNotes(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 py-2.5 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  {projMsg && projMsg.type === 'err' && (
                    <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                      {projMsg.text}
                    </p>
                  )}

                  <div className="flex flex-wrap justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setProjectModalOpen(false)}
                      className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingProj}
                      className="min-h-[42px] rounded-xl bg-[#141922] px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-600 disabled:opacity-60 cursor-pointer"
                    >
                      {submittingProj ? 'Submitting...' : 'Submit Project'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* QUOTATIONS (only for already-requested projects; no fixed price calculator) */}
      {activeTab === 'quotations' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-950">Quotations</h1>
            <p className="mt-1 text-sm text-slate-500">
              Custom quotations prepared strictly for your already-requested projects. There are no fixed prices.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="enterprise-card p-6 lg:col-span-5">
              <h2 className="font-heading text-lg font-bold text-slate-900">Request Quotation for a Project</h2>
              {projects.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-5 text-xs text-slate-600">
                  Submit a project requirement first under{' '}
                  <button type="button" onClick={() => onChangeTab('projects')} className="font-semibold text-indigo-600 underline cursor-pointer">
                    Projects
                  </button>{' '}
                  before requesting a quotation.
                </div>
              ) : (
                <form onSubmit={requestProjectQuotation} className="mt-4 space-y-3.5 text-sm">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Requested Project *</label>
                    <select
                      value={quoteProjectId}
                      onChange={(e) => setQuoteProjectId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 focus:border-indigo-600 focus:outline-none"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({p.id})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Additional Scope Notes</label>
                    <textarea
                      rows={4}
                      placeholder="Any clarifications or changes to discuss for the quote..."
                      value={quoteNotes}
                      onChange={(e) => setQuoteNotes(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    Request Custom Quotation
                  </button>
                  {quoteMsg && (
                    <p className={`rounded-lg p-2.5 text-xs font-medium ${
                      quoteMsg.type === 'err' ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}>
                      {quoteMsg.text}
                    </p>
                  )}
                </form>
              )}
            </div>

            <div className="enterprise-card p-6 lg:col-span-7">
              <h2 className="font-heading text-lg font-bold text-slate-900">Your Project Quotations</h2>
              <div className="mt-4 space-y-3">
                {quotations.length === 0 ? (
                  <p className="text-sm text-slate-500">No quotations requested yet.</p>
                ) : (
                  quotations.map((q) => {
                    const amount = Number(q.quotedAmount || q.breakdown?.finalEstimatedAmount || q.finalAmount || q.totalAmount || 0);
                    return (
                      <div key={q.id} className="rounded-xl border border-slate-200 p-4 text-sm">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="font-mono text-[11px] text-slate-400">
                              {q.id}{q.projectId ? ` · Project ${q.projectId}` : ''}
                            </div>
                            <div className="font-semibold text-slate-950">{q.projectTitle}</div>
                          </div>
                          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClass(q.status)}`}>
                            {q.status}
                          </span>
                        </div>

                        <div className="mt-2 text-xs text-slate-600">
                          {q.quotedAmount && q.quotedAmount > 0 ? (
                            <span>Quoted Amount: <strong className="text-slate-950">₹{amount.toLocaleString('en-IN')}</strong></span>
                          ) : (
                            <span>Approx. Expected: <strong className="text-slate-900">₹{Number(q.expectedAmount || amount).toLocaleString('en-IN')}</strong> · <em>Awaiting admin quote</em></span>
                          )}
                        </div>

                        {q.adminNotes && (
                          <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">{q.adminNotes}</p>
                        )}

                        {q.status === 'Sent to Client' && (
                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleQuoteAction(q.id, 'accept')}
                              className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 cursor-pointer"
                            >
                              Accept Quote
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuoteAction(q.id, 'reject')}
                              className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              Request Revision / Reject
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {rejectingQuoteId && (
            <div
              className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reject-quote-title"
              onClick={() => setRejectingQuoteId(null)}
            >
              <form
                onSubmit={submitQuoteRejection}
                onClick={(e) => e.stopPropagation()}
                className="animate-modal-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h3 id="reject-quote-title" className="font-heading text-lg font-bold text-slate-950">
                    Request Revision / Reject
                  </h3>
                  <button
                    type="button"
                    onClick={() => setRejectingQuoteId(null)}
                    aria-label="Close modal"
                    className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Share a short reason or adjustment note for quotation <span className="font-mono">{rejectingQuoteId}</span>.
                </p>
                <textarea
                  rows={3}
                  required
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                  placeholder="Describe the changes or reason..."
                  className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRejectingQuoteId(null)}
                    className="min-h-[40px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[40px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    Submit Note
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* INVOICES & PAYMENTS (40% Advance / Remaining + QR/UPI + Screenshot Proof Upload) */}
      {activeTab === 'payments' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-950">Invoices &amp; Payments</h1>
            <p className="mt-1 text-sm text-slate-500">
              40% Advance to start, remaining balance calculated from obtained payments. Pay via QR / UPI and upload your screenshot for confirmation.
            </p>
          </div>

          {/* Admin Payment Account Details & QR Code */}
          {paySettings && (paySettings.upiId || paySettings.upiUrl || paySettings.qrImageUrl || paySettings.accountNumber) && (
            <div className="enterprise-card p-6">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3">
                <QrCode className="h-5 w-5 text-indigo-600" />
                <h2 className="font-heading text-lg font-bold text-slate-950">Payment Account Details</h2>
              </div>
              <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-start">
                {paySettings.qrImageUrl && (
                  <button
                    type="button"
                    onClick={() => setQrZoomUrl(paySettings.qrImageUrl)}
                    className="shrink-0 self-center rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs transition hover:border-indigo-300 cursor-pointer sm:self-start"
                    title="Tap to enlarge QR code"
                  >
                    <img src={paySettings.qrImageUrl} alt="Zentrio Payment QR Code" className="h-36 w-36 rounded-xl object-contain" />
                    <div className="mt-1 text-center text-[10px] font-semibold text-indigo-600">Tap to enlarge</div>
                  </button>
                )}

                <div className="flex-1 space-y-2.5 text-xs">
                  {paySettings.upiId && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-slate-400">UPI ID</span>
                        <div className="font-mono text-sm font-bold text-slate-950">{paySettings.upiId}</div>
                      </div>
                      <button type="button" onClick={() => copyText('upi', paySettings.upiId)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 cursor-pointer">
                        {copiedKey === 'upi' ? <><Check className="h-3.5 w-3.5 text-emerald-600" /> Copied</> : <><Copy className="h-3.5 w-3.5" /> Copy</>}
                      </button>
                    </div>
                  )}

                  {(paySettings.accountNumber || paySettings.bankName) && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {paySettings.accountHolder && (
                        <div className="rounded-xl bg-slate-50 px-3 py-2">
                          <span className="text-[10px] font-semibold uppercase text-slate-400">Account Holder</span>
                          <div className="font-semibold text-slate-900">{paySettings.accountHolder}</div>
                        </div>
                      )}
                      {paySettings.bankName && (
                        <div className="rounded-xl bg-slate-50 px-3 py-2">
                          <span className="text-[10px] font-semibold uppercase text-slate-400">Bank</span>
                          <div className="font-semibold text-slate-900">{paySettings.bankName}</div>
                        </div>
                      )}
                      {paySettings.accountNumber && (
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                          <div>
                            <span className="text-[10px] font-semibold uppercase text-slate-400">Account No.</span>
                            <div className="font-mono font-semibold text-slate-900">{paySettings.accountNumber}</div>
                          </div>
                          <button type="button" onClick={() => copyText('acct', paySettings.accountNumber)} className="text-indigo-600 font-semibold cursor-pointer">
                            {copiedKey === 'acct' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      )}
                      {paySettings.ifsc && (
                        <div className="rounded-xl bg-slate-50 px-3 py-2">
                          <span className="text-[10px] font-semibold uppercase text-slate-400">IFSC</span>
                          <div className="font-mono font-semibold text-slate-900">{paySettings.ifsc}</div>
                        </div>
                      )}
                    </div>
                  )}

                  {paySettings.notes && <p className="text-xs text-slate-500">{paySettings.notes}</p>}
                </div>
              </div>
            </div>
          )}

          {confirmedProjects.length === 0 ? (
            <div className="enterprise-card p-10 text-center text-sm text-slate-500">
              No admin-confirmed projects yet. Once an administrator confirms your project, your invoices (40% Advance, Remaining, and optional Per Change / Maintenance) will appear here.
            </div>
          ) : (
            <div className="space-y-5">
              {confirmedProjects.map((proj) => {
                const projPayments = payments.filter((p) => p.projectId === proj.id);
                const summary = billingSummaries[proj.id];
                return (
                  <div key={proj.id} className="enterprise-card p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                      <div>
                        <div className="font-mono text-xs text-slate-400">{proj.id}</div>
                        <h2 className="font-heading text-lg font-bold text-slate-950">{proj.title}</h2>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold uppercase ${statusBadgeClass(proj.status)}`}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Confirmed · {proj.status}
                      </span>
                    </div>

                    {summary && (
                      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                          <span className="text-xs font-bold text-slate-600">Project Total</span>
                          <div className="mt-1 font-heading text-xl font-extrabold text-slate-950">₹{summary.projectTotal.toLocaleString('en-IN')}</div>
                          <div className="mt-1 text-[11px] text-slate-500">Base agreed value</div>
                        </div>
                        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
                          <span className="text-xs font-bold text-indigo-800">Advance (40%)</span>
                          <div className="mt-1 font-heading text-xl font-extrabold text-indigo-950">₹{summary.advanceTarget.toLocaleString('en-IN')}</div>
                          <div className="mt-1 text-[11px] font-medium text-indigo-700">Paid: ₹{summary.advancePaid.toLocaleString('en-IN')}</div>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                          <span className="text-xs font-bold text-emerald-800">Total Obtained</span>
                          <div className="mt-1 font-heading text-xl font-extrabold text-emerald-950">₹{summary.totalObtained.toLocaleString('en-IN')}</div>
                          <div className="mt-1 text-[11px] text-emerald-700">Confirmed payments</div>
                        </div>
                        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                          <span className="text-xs font-bold text-amber-800">Remaining Balance</span>
                          <div className="mt-1 font-heading text-xl font-extrabold text-amber-950">₹{summary.remainingDue.toLocaleString('en-IN')}</div>
                          <div className="mt-1 text-[11px] text-amber-700">Optional add-ons: ₹{summary.optionalTotal.toLocaleString('en-IN')}</div>
                        </div>
                      </div>
                    )}

                    {projPayments.length > 0 && (
                      <div className="mt-4 space-y-2.5 text-xs">
                        {projPayments.map((pay) => {
                          const upiHref = buildUpiPayLink(Number(pay.amount || 0), pay.invoiceNumber || pay.id);
                          const isPaid = pay.status === 'success' || pay.status === 'paid';
                          return (
                            <div key={pay.id} className="rounded-xl border border-slate-200 p-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <div className="font-semibold text-slate-950">
                                    {pay.phaseLabel || pay.phase || 'Advance'} · <span className="font-mono text-slate-500">{pay.invoiceNumber || pay.id}</span>
                                  </div>
                                  <div className="mt-0.5 text-slate-500">{pay.description || '—'}</div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-heading text-base font-extrabold text-slate-950">₹{Number(pay.amount || 0).toLocaleString('en-IN')}</span>
                                  <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClass(pay.status)}`}>
                                    {isPaid ? 'Paid' : pay.status === 'pending_verification' ? 'Verifying' : pay.status}
                                  </span>
                                </div>
                              </div>

                              {pay.rejectionNote && !isPaid && (
                                <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-medium text-rose-700">
                                  Update required: {pay.rejectionNote}
                                </p>
                              )}

                              {!isPaid && (
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  {upiHref && (
                                    <a
                                      href={upiHref}
                                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                                    >
                                      <Smartphone className="h-3.5 w-3.5" />
                                      <span>Pay via UPI App</span>
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => { setProofInvoice(pay); setProofFile(null); setProofUtr(pay.proof?.utrReference || ''); setProofNote(pay.proof?.note || ''); setProofMsg(''); }}
                                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#141922] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Upload className="h-3.5 w-3.5" />
                                    <span>{pay.proof ? 'Re-upload Screenshot' : 'Upload Payment Screenshot'}</span>
                                  </button>
                                </div>
                              )}

                              {pay.proof && (
                                <div className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-600">
                                  <img src={pay.proof.url} alt="Uploaded proof" className="h-10 w-10 rounded-lg border border-slate-200 object-cover" />
                                  <span>
                                    Proof uploaded{pay.proof.utrReference ? ` · UTR: ${pay.proof.utrReference}` : ''}{' '}
                                    {isPaid ? '(Confirmed)' : '(Awaiting admin verification)'}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Client Payment Screenshot Upload Modal */}
          {proofInvoice && (
            <div role="dialog" aria-modal="true" className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs" onClick={() => setProofInvoice(null)}>
              <form onSubmit={submitPaymentProof} onClick={(e) => e.stopPropagation()} className="animate-modal-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
                <div className="flex items-center justify-between">
                  <h3 className="font-heading text-lg font-bold text-slate-950">Upload Payment Proof</h3>
                  <button type="button" onClick={() => setProofInvoice(null)} aria-label="Close" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"><X className="h-4 w-4" /></button>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {proofInvoice.invoiceNumber} · <strong>₹{Number(proofInvoice.amount || 0).toLocaleString('en-IN')}</strong> ({proofInvoice.phaseLabel || proofInvoice.phase})
                </p>
                <div className="mt-4 space-y-3 text-sm">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-500">Payment Screenshot *</label>
                    <input type="file" required accept="image/png,image/jpeg,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs text-slate-700" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-500">UTR / Transaction ID (Optional)</label>
                    <input type="text" placeholder="e.g., 435123456789" value={proofUtr} onChange={(e) => setProofUtr(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-500">Note (Optional)</label>
                    <input type="text" placeholder="Paid from GPay / PhonePe" value={proofNote} onChange={(e) => setProofNote(e.target.value)} className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 py-2" />
                  </div>
                  {proofMsg && <p role="alert" className="text-xs font-medium text-rose-600">{proofMsg}</p>}
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <button type="button" onClick={() => setProofInvoice(null)} className="min-h-[40px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">Cancel</button>
                  <button type="submit" disabled={proofUploading || !proofFile} className="min-h-[40px] rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer">
                    {proofUploading ? 'Uploading...' : 'Submit Proof'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {qrZoomUrl && (
            <div role="dialog" aria-modal="true" className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4" onClick={() => setQrZoomUrl(null)}>
              <button type="button" onClick={() => setQrZoomUrl(null)} aria-label="Close QR preview" className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white cursor-pointer"><X className="h-5 w-5" /></button>
              <img src={qrZoomUrl} alt="Payment QR Code" className="max-h-[82vh] max-w-[88vw] rounded-2xl bg-white p-3 object-contain" onClick={(e) => e.stopPropagation()} />
            </div>
          )}
        </div>
      )}

      {/* MESSAGES (Instagram-style, mobile-responsive, shared with ALL admins) */}
      {activeTab === 'messages' && <ChatPlatform user={user} />}

      {/* PROFILE (renamed from Account & Security) */}
      {activeTab === 'profile' && <AccountProfilePanel user={user} onUserUpdated={onUserUpdated} />}
    </div>
  );
};
