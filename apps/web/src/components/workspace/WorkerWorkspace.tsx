import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { useLiveSync } from '../../lib/useLiveSync';
import type { Delivery, LeaveRequest, Payslip, TaskAssignment, WorkspaceUser } from '../../lib/types';
import { MessagesAndAiPanel, AccountProfilePanel } from './SharedPanels';
import { Sparkles } from 'lucide-react';

export type WorkerTab = 'tasks' | 'deliveries' | 'hr' | 'messages' | 'profile';

export const WorkerWorkspace: React.FC<{
  user: WorkspaceUser;
  onUserUpdated: (u: WorkspaceUser) => void;
  activeTab: WorkerTab;
  onChangeTab: (tab: WorkerTab) => void;
}> = ({ user, onUserUpdated, activeTab }) => {
  const tab = activeTab;
  const [tasks, setTasks] = useState<TaskAssignment[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [payslips, setPayslips] = useState<Payslip[]>([]);

  // Delivery submission
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [delTitle, setDelTitle] = useState('');
  const [delDesc, setDelDesc] = useState('');
  const [delGithub, setDelGithub] = useState('');
  const [delLive, setDelLive] = useState('');
  const [delFiles, setDelFiles] = useState<any[]>([]);
  const [delStatusMsg, setDelStatusMsg] = useState('');

  // Leave form
  const [leaveStart, setLeaveStart] = useState('');
  const [leaveEnd, setLeaveEnd] = useState('');
  const [leaveType, setLeaveType] = useState('casual');
  const [leaveReason, setLeaveReason] = useState('');

  // Zenora AI helper
  const [zenoraOut, setZenoraOut] = useState<any>(null);
  const [zenoraLoading, setZenoraLoading] = useState(false);

  const loadData = async () => {
    const [tRes, dRes, lRes, pRes] = await Promise.all([
      apiFetch<{ tasks: TaskAssignment[] }>('/api/tasks'),
      apiFetch<{ deliveries: Delivery[] }>('/api/deliveries'),
      apiFetch<{ leaves: LeaveRequest[] }>('/api/leaves'),
      apiFetch<{ payslips: Payslip[] }>('/api/payroll'),
    ]);
    if (tRes.ok && Array.isArray(tRes.data?.tasks)) {
      setTasks(tRes.data.tasks);
      if (!selectedTaskId && tRes.data.tasks[0]) setSelectedTaskId(tRes.data.tasks[0].id);
    }
    if (dRes.ok && Array.isArray(dRes.data?.deliveries)) setDeliveries(dRes.data.deliveries);
    if (lRes.ok && Array.isArray(lRes.data?.leaves)) setLeaves(lRes.data.leaves);
    if (pRes.ok && Array.isArray(pRes.data?.payslips)) setPayslips(pRes.data.payslips);
  };

  useEffect(() => {
    loadData();
  }, []);

  useLiveSync(['tasks', 'deliveries', 'leaves', 'payslips'], loadData);

  const startTask = async (id: string) => {
    const res = await apiFetch(`/api/tasks/${encodeURIComponent(id)}/start`, { method: 'POST' });
    if (res.ok) loadData();
  };

  const runZenora = async (task: TaskAssignment) => {
    setZenoraLoading(true);
    setZenoraOut(null);
    const res = await apiFetch('/api/ai/zenora-generate', {
      method: 'POST',
      body: JSON.stringify({
        title: task.title,
        description: task.description,
        projectTitle: task.projectTitle,
      }),
    });
    setZenoraLoading(false);
    if (res.ok) setZenoraOut(res.data);
  };

  const uploadDeliveryFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const form = new FormData();
    Array.from(files).forEach((f) => form.append('files', f));
    const res = await apiFetch<{ files: any[] }>('/api/upload/multiple', {
      method: 'POST',
      body: form,
    });
    if (res.ok && Array.isArray(res.data?.files)) {
      setDelFiles((prev) => [...prev, ...res.data.files]);
    }
  };

  const submitDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    setDelStatusMsg('');
    const res = await apiFetch('/api/deliveries', {
      method: 'POST',
      body: JSON.stringify({
        assignmentId: selectedTaskId,
        title: delTitle.trim(),
        description: delDesc.trim(),
        githubUrl: delGithub.trim(),
        liveUrl: delLive.trim(),
        files: delFiles,
      }),
    });
    if (res.ok && res.data?.success) {
      setDelTitle('');
      setDelDesc('');
      setDelGithub('');
      setDelLive('');
      setDelFiles([]);
      setDelStatusMsg('Delivery submitted for review.');
      loadData();
    } else {
      setDelStatusMsg(res.data?.message || 'Submission failed.');
    }
  };

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/leaves', {
      method: 'POST',
      body: JSON.stringify({
        startDate: leaveStart,
        endDate: leaveEnd,
        type: leaveType,
        reason: leaveReason,
      }),
    });
    if (res.ok && res.data?.success) {
      setLeaveStart('');
      setLeaveEnd('');
      setLeaveReason('');
      loadData();
    }
  };

  return (
    <div className="space-y-6">
      {tab === 'tasks' && (
        <div className="space-y-4">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-950">Assignments</h1>
            <p className="mt-1 text-sm text-slate-500">
              View your assigned tasks, start work, or generate a quick AI engineering brief.
            </p>
          </div>
          {tasks.length === 0 ? (
            <div className="enterprise-card p-8 text-center text-sm text-slate-500">
              No active assignments right now.
            </div>
          ) : (
            tasks.map((t) => (
              <div key={t.id} className="enterprise-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs text-slate-400">
                      {t.id} · {t.projectTitle}
                    </div>
                    <h3 className="mt-1 font-heading text-lg font-bold text-slate-900">{t.title}</h3>
                    <p className="mt-1 text-sm text-slate-600">{t.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-700">
                      {t.status}
                    </span>
                    {t.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => startTask(t.id)}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                      >
                        Start Work
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => runZenora(t)}
                      disabled={zenoraLoading}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                      <span>{zenoraLoading ? 'Drafting...' : 'AI Brief'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}

          {zenoraOut && (
            <div className="enterprise-card p-5">
              <h4 className="font-heading text-sm font-bold text-slate-900">Zenora Engineering Brief</h4>
              <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                {JSON.stringify(zenoraOut, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}

      {tab === 'deliveries' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-950">Deliveries</h1>
            <p className="mt-1 text-sm text-slate-500">
              Submit completed builds, repository links, and supporting files for admin review.
            </p>
          </div>
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="enterprise-card p-6 lg:col-span-5">
              <h2 className="font-heading text-lg font-bold text-slate-900">Submit Assignment Delivery</h2>
              <form onSubmit={submitDelivery} className="mt-4 space-y-3.5 text-sm">
                <select
                  required
                  aria-label="Select assignment"
                  value={selectedTaskId}
                  onChange={(e) => setSelectedTaskId(e.target.value)}
                  className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">Select assignment</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id} — {t.title}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  aria-label="Delivery title"
                  placeholder="Delivery title"
                  value={delTitle}
                  onChange={(e) => setDelTitle(e.target.value)}
                  className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2"
                />
                <textarea
                  rows={3}
                  required
                  aria-label="Implementation notes"
                  placeholder="Implementation notes..."
                  value={delDesc}
                  onChange={(e) => setDelDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
                <input
                  type="url"
                  aria-label="GitHub or repository URL"
                  placeholder="GitHub / Repository URL"
                  value={delGithub}
                  onChange={(e) => setDelGithub(e.target.value)}
                  className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2"
                />
                <input
                  type="url"
                  aria-label="Live preview URL"
                  placeholder="Live Preview URL"
                  value={delLive}
                  onChange={(e) => setDelLive(e.target.value)}
                  className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2"
                />
                <div>
                  <label htmlFor="worker-del-files" className="block text-xs font-semibold text-slate-600">Attach Files</label>
                  <input
                    id="worker-del-files"
                    type="file"
                    multiple
                    onChange={(e) => uploadDeliveryFiles(e.target.files)}
                    className="mt-1 block w-full text-xs text-slate-600"
                  />
                  {delFiles.length > 0 && (
                    <div className="mt-1 text-xs text-teal-700">{delFiles.length} file(s) uploaded</div>
                  )}
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] w-full rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white transition hover:bg-indigo-700 cursor-pointer"
                >
                  Submit Delivery
                </button>
                {delStatusMsg && <p role="status" aria-live="polite" className="text-xs font-medium text-teal-700">{delStatusMsg}</p>}
              </form>
            </div>

            <div className="enterprise-card p-6 lg:col-span-7">
              <h2 className="font-heading text-lg font-bold text-slate-900">Your Submissions</h2>
              <div className="mt-4 space-y-3">
                {deliveries.length === 0 ? (
                  <p className="text-sm text-slate-500">No deliveries submitted yet.</p>
                ) : (
                  deliveries.map((d) => (
                    <div key={d.id} className="rounded-xl border border-slate-200 p-4 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{d.title} (v{d.version})</span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {d.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{d.description}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'hr' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-950">HR &amp; Leave</h1>
            <p className="mt-1 text-sm text-slate-500">Request time off and review issued payslips.</p>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="enterprise-card p-6">
              <h2 className="font-heading text-lg font-bold text-slate-900">Request Leave</h2>
              <form onSubmit={submitLeave} className="mt-4 space-y-3 text-sm">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input type="date" aria-label="Leave start date" required value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} className="min-h-[42px] rounded-lg border border-slate-300 px-3 py-2" />
                  <input type="date" aria-label="Leave end date" required value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} className="min-h-[42px] rounded-lg border border-slate-300 px-3 py-2" />
                </div>
                <select aria-label="Leave type" value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="casual">Casual Leave</option>
                  <option value="sick">Sick Leave</option>
                  <option value="paid">Paid Leave</option>
                </select>
                <textarea rows={2} required aria-label="Leave reason" placeholder="Reason" value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <button type="submit" className="min-h-[42px] rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white transition hover:bg-indigo-700 cursor-pointer">
                  Submit Request
                </button>
              </form>
              <div className="mt-5 space-y-2 text-xs">
                {leaves.length === 0 ? (
                  <p className="text-slate-500">No leave requests yet.</p>
                ) : (
                  leaves.map((l) => (
                    <div key={l.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-slate-200 p-2.5">
                      <span>{l.startDate} → {l.endDate} ({l.type})</span>
                      <span className="font-semibold capitalize">{l.status}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="enterprise-card p-6">
              <h2 className="font-heading text-lg font-bold text-slate-900">Payslips</h2>
              <div className="mt-4 space-y-2.5 text-sm">
                {payslips.length === 0 ? (
                  <p className="text-slate-500">No payslips issued yet.</p>
                ) : (
                  payslips.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5">
                      <div>
                        <div className="font-semibold text-slate-900">{p.month} {p.year}</div>
                        <div className="text-xs text-slate-500">Net: ₹{Number(p.netSalary || 0).toLocaleString('en-IN')}</div>
                      </div>
                      <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-teal-700">
                        {p.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'messages' && <MessagesAndAiPanel user={user} />}
      {tab === 'profile' && <AccountProfilePanel user={user} onUserUpdated={onUserUpdated} />}
    </div>
  );
};
