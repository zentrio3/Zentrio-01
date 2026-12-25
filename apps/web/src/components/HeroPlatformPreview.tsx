import React, { useState } from 'react';
import { ShieldCheck, Cpu, FileSpreadsheet, CheckCircle2, Lock, Sparkles } from 'lucide-react';

type PreviewTab = 'quote' | 'security' | 'ai';

export const HeroPlatformPreview: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PreviewTab>('quote');

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-15px_rgba(15,23,42,0.12)]">
      {/* Minimal Browser / Workspace Chrome */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/90 px-4 py-3">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
        </div>
        <div className="rounded-md border border-slate-200 bg-white px-3 py-1 font-mono text-[11px] text-slate-500">
          zentrio.ai/workspace
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-700 border border-teal-200">
          <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
          Live
        </span>
      </div>

      {/* Interactive Switcher Tabs */}
      <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/50 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('quote')}
          className={
            activeTab === 'quote'
              ? 'flex items-center justify-center gap-1.5 border-b-2 border-indigo-600 bg-white py-2.5 font-semibold text-indigo-700 cursor-pointer'
              : 'flex items-center justify-center gap-1.5 py-2.5 font-medium text-slate-500 hover:text-slate-800 cursor-pointer'
          }
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          <span>Quotation</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('security')}
          className={
            activeTab === 'security'
              ? 'flex items-center justify-center gap-1.5 border-b-2 border-indigo-600 bg-white py-2.5 font-semibold text-indigo-700 cursor-pointer'
              : 'flex items-center justify-center gap-1.5 py-2.5 font-medium text-slate-500 hover:text-slate-800 cursor-pointer'
          }
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Security</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ai')}
          className={
            activeTab === 'ai'
              ? 'flex items-center justify-center gap-1.5 border-b-2 border-indigo-600 bg-white py-2.5 font-semibold text-indigo-700 cursor-pointer'
              : 'flex items-center justify-center gap-1.5 py-2.5 font-medium text-slate-500 hover:text-slate-800 cursor-pointer'
          }
        >
          <Cpu className="h-3.5 w-3.5" />
          <span>Applied AI</span>
        </button>
      </div>

      {/* Interactive Panel Body */}
      <div className="p-5 sm:p-6">
        {activeTab === 'quote' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  QTN-2026-041 · Sample Scope
                </div>
                <div className="mt-0.5 font-heading text-base font-bold text-slate-900">
                  Web Portal + RAG Support Assistant
                </div>
              </div>
              <span className="rounded-md bg-indigo-50 px-2 py-1 font-mono text-[11px] font-semibold text-indigo-700">
                BUNDLE10 -10%
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                <span className="font-medium text-slate-800">Web Application Core</span>
                <span className="font-mono font-semibold text-slate-900 tabular-metric">₹9,999</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                <span className="font-medium text-slate-800">AI Chatbot / RAG Pipeline</span>
                <span className="font-mono font-semibold text-slate-900 tabular-metric">₹18,999</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50/60 px-3.5 py-2.5 text-teal-800">
                <span className="font-medium">Multi-Service Bundle Discount (10%)</span>
                <span className="font-mono font-semibold tabular-metric">-₹2,900</span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-3.5">
              <div>
                <div className="text-[11px] text-slate-500">Milestones: 40% / 30% / 30%</div>
                <div className="text-xs font-medium text-slate-700">Fixed Total Estimate</div>
              </div>
              <div className="font-heading text-2xl font-extrabold text-slate-950 tabular-metric">
                ₹26,098
              </div>
            </div>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-indigo-600" />
                <span className="font-heading text-sm font-bold text-slate-900">
                  Production Security Posture
                </span>
              </div>
              <span className="font-mono text-[11px] font-semibold text-teal-700">18/18 Verified</span>
            </div>

            {[
              { label: 'httpOnly JWT + Double-Submit CSRF', detail: 'Session & origin protection' },
              { label: 'Firebase Firestore & Storage', detail: 'Cloud-backed workspace persistence' },
              { label: 'Role-Based Access Control (RBAC)', detail: 'Scoped Client / Worker / Admin APIs' },
              { label: 'Helmet CSP & Recursive XSS Filter', detail: 'Strict header & payload sanitization' },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                  <div className="text-[11px] text-slate-500">{item.detail}</div>
                </div>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
              </div>
            ))}
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <span className="font-heading text-sm font-bold text-slate-900">
                  Applied AI &amp; Vision Telemetry
                </span>
              </div>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                PyTorch · Gemini · Claude
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-[11px] text-slate-500">RAG Ticket Deflection</div>
                <div className="mt-1 font-heading text-2xl font-extrabold text-slate-950 tabular-metric">
                  74%
                </div>
                <div className="mt-0.5 text-[11px] text-teal-700">Grounded vector citations</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-[11px] text-slate-500">YOLO Vision Precision</div>
                <div className="mt-1 font-heading text-2xl font-extrabold text-slate-950 tabular-metric">
                  99.8%
                </div>
                <div className="mt-0.5 text-[11px] text-indigo-700">Real-time frame pipeline</div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-300">
              <div className="text-teal-400">POST /api/ai/ask · Authenticated</div>
              <div className="mt-1 text-slate-400">
                &rarr; Role-scoped context · Rate-limited · Multi-LLM fallback ready
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
