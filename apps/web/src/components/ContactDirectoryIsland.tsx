import React, { useEffect, useRef, useState } from 'react';
import type { TeamMember } from '../data/site';
import {
  Mail,
  X,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  Award,
  Copy,
  Check,
  Clock,
  Globe,
  Send,
} from 'lucide-react';

interface SocialLink {
  label: string;
  href: string;
}

interface Props {
  members: TeamMember[];
  contactEmail: string;
  supportEmail?: string;
  location?: string;
  socials?: SocialLink[];
}

const TOPIC_PRESETS = [
  'Custom Web Platform',
  'Applied AI & RAG',
  'Computer Vision / YOLO',
  'Mobile App Engineering',
  'Architecture Review',
];

const getInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

export const ContactDirectoryIsland: React.FC<Props> = ({
  members,
  contactEmail,
  supportEmail,
  location = 'India (Remote-First Global Delivery)',
  socials = [],
}) => {
  const [selectedMember, setSelectedMember] = useState<TeamMember | null>(null);
  const [modalSkillsReady, setModalSkillsReady] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [copiedEmail, setCopiedEmail] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const formSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedMember) {
      setModalSkillsReady(false);
      return;
    }
    const t = setTimeout(() => setModalSkillsReady(true), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedMember(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedMember]);

  const markImageFailed = (id: string) => {
    setFailedImages((prev) => ({ ...prev, [id]: true }));
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(contactEmail);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2200);
    } catch {
      // Clipboard fallback ignored; mailto link remains active
    }
  };

  const handleRouteToMember = (member: TeamMember) => {
    setSubject(`Architecture Consultation — ${member.name}`);
    setSelectedMember(null);
    setTimeout(() => {
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim() || sending) return;

    setSending(true);
    setStatus(null);

    try {
      let match = document.cookie.match(/(?:^|;\s*)csrfToken=([^;]+)/);
      let csrf = match ? decodeURIComponent(match[1]) : '';
      if (!csrf) {
        await fetch('/api/auth/csrf-token', { credentials: 'include' }).catch(() => {});
        match = document.cookie.match(/(?:^|;\s*)csrfToken=([^;]+)/);
        csrf = match ? decodeURIComponent(match[1]) : '';
      }

      const res = await fetch('/api/contact', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          company: company.trim(),
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setStatus({
          type: 'success',
          text: data.message || 'Inquiry received. Our engineering team will respond shortly.',
        });
        setName('');
        setEmail('');
        setCompany('');
        setSubject('');
        setMessage('');
      } else {
        setStatus({ type: 'error', text: data.message || 'Could not submit inquiry.' });
      }
    } catch {
      setStatus({ type: 'error', text: 'Network error. Please email ' + contactEmail });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-16 sm:space-y-20">
      {/* =====================================================================
          01. HIGH-VISIBILITY 4-MEMBER FOUNDING COLLECTIVE GRID
         ===================================================================== */}
      <div>
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-[#ff7a1a]">
              01 / Engineering Leadership
            </span>
            <h2 className="mt-1.5 font-heading text-2xl font-extrabold tracking-[-0.02em] text-[#141922] sm:text-3xl">
              Meet the Founding Architects
            </h2>
            <p className="mt-1.5 max-w-xl text-sm text-slate-600">
              Hover any card for quick credentials or click to inspect full technical proficiency and contact directly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyEmail}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:border-[#ff7a1a] hover:text-[#141922]"
            >
              {copiedEmail ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Copied {contactEmail}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#ff7a1a]" />
                  <span>{contactEmail}</span>
                </>
              )}
            </button>
            <a
              href="#inquiry-form"
              className="logo-blade-pill inline-flex items-center gap-1.5 bg-[#141922] px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#ff7a1a] hover:text-[#0b0f17]"
            >
              <span>Start Brief</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* 4-Column Responsive Card Showcase (Uncropped Portraits + Clean Footer + Hover/Click Details) */}
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {members.map((member, index) => {
            const imgBroken = Boolean(failedImages[member.id]);
            return (
              <button
                key={member.id}
                type="button"
                onClick={() => setSelectedMember(member)}
                style={{ animationDelay: `${index * 80}ms` }}
                className="group animate-card-stagger relative flex w-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white text-left shadow-[0_8px_28px_rgba(20,25,34,0.06)] transition-all duration-300 hover:-translate-y-1.5 hover:border-[#ff7a1a]/60 hover:shadow-[0_20px_44px_rgba(20,25,34,0.12)] focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]/40"
              >
                {/* Full Uncropped Portrait Stage */}
                <div className="relative flex h-[340px] w-full items-center justify-center overflow-hidden border-b border-slate-200/80 bg-[radial-gradient(circle_at_50%_28%,#ffffff_0%,#edf2f7_100%)] p-2.5 sm:h-[360px]">
                  <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-md border border-slate-200/80 bg-white/95 px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.16em] text-[#141922] shadow-2xs backdrop-blur-xs">
                    0{index + 1}
                  </span>

                  {!imgBroken ? (
                    <img
                      src={member.image}
                      alt={member.name}
                      loading="eager"
                      decoding="async"
                      onError={() => markImageFailed(member.id)}
                      className="h-full w-full object-contain object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-100 to-amber-50">
                      <span className="font-heading text-4xl font-extrabold text-[#141922]">
                        {getInitials(member.name)}
                      </span>
                    </div>
                  )}

                  {/* High-Contrast Obsidian Hover Detail Overlay */}
                  <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between bg-[#141922]/92 p-5 text-white opacity-0 backdrop-blur-[4px] transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#ff9a4d]">
                        <Award className="h-3 w-3" />
                        <span>{member.experience}</span>
                      </span>
                      <span className="font-mono text-[10px] text-slate-300">
                        0{index + 1} / 0{members.length}
                      </span>
                    </div>

                    <div>
                      <p className="text-xs leading-relaxed text-slate-200">
                        {member.bio}
                      </p>
                      <blockquote className="mt-3 border-l-2 border-[#ff7a1a] pl-2.5 text-[11px] italic leading-relaxed text-slate-300">
                        &ldquo;{member.quote}&rdquo;
                      </blockquote>
                    </div>

                    <div>
                      <div className="flex flex-wrap gap-1.5">
                        {member.skills.map((s) => (
                          <span
                            key={s.name}
                            className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[10.5px] font-medium text-white"
                          >
                            {s.name}
                          </span>
                        ))}
                      </div>
                      <div className="mt-3.5 flex items-center justify-between border-t border-white/15 pt-2.5 text-[11px]">
                        <span className="truncate text-slate-300">{member.email}</span>
                        <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#ff9a4d]">
                          Profile <ArrowUpRight className="h-3 w-3" />
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Clean Card Footer: Name & Position */}
                <div className="flex flex-1 items-center justify-between gap-3 bg-white px-5 py-4">
                  <div className="min-w-0">
                    <h3 className="truncate font-heading text-lg font-bold text-[#141922] transition-colors group-hover:text-[#ff7a1a]">
                      {member.name}
                    </h3>
                    <div className="mt-0.5 line-clamp-1 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                      {member.role}
                    </div>
                  </div>
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500 transition-colors group-hover:border-[#ff7a1a] group-hover:bg-[#ff7a1a] group-hover:text-white">
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* =====================================================================
          02. ARCHITECTURAL INQUIRY STUDIO & DIRECT CHANNELS HUB
         ===================================================================== */}
      <div id="inquiry-form" ref={formSectionRef} className="grid gap-8 lg:grid-cols-12 lg:items-stretch">
        {/* Left Obsidian Studio Hub */}
        <div className="lg:col-span-5">
          <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-3xl bg-[#141922] p-7 text-white shadow-[0_22px_52px_rgba(20,25,34,0.18)] sm:p-8">
            <div
              className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full opacity-20 blur-3xl"
              style={{ background: 'radial-gradient(circle, #ff7a1a 0%, transparent 70%)' }}
              aria-hidden="true"
            />

            <div className="relative z-10">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 p-2">
                  <img src="/zentrio-mark.png" alt="Zentrio" className="h-full w-auto object-contain brightness-0 invert" />
                </div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-[#ff7a1a]">
                  02 / Start a Conversation
                </span>
              </div>

              <h2 className="mt-5 font-heading text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-3xl">
                Scope Your Architecture or Request a Quote
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                Submit technical specs, AI workflow goals, or integration timelines. Every inquiry enters our workspace queue and is reviewed directly by our founding architects.
              </p>

              <div className="mt-8 space-y-4 border-t border-white/10 pt-6 text-sm">
                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#ff7a1a]" />
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                      Direct Engineering Desk
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <a href={`mailto:${contactEmail}`} className="font-semibold text-white hover:text-[#ff9a4d]">
                        {contactEmail}
                      </a>
                      {supportEmail && (
                        <a href={`mailto:${supportEmail}`} className="text-xs text-slate-400 hover:text-slate-200">
                          &bull; {supportEmail}
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#ff7a1a]" />
                  <div>
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                      Response Guarantee
                    </div>
                    <div className="mt-0.5 font-medium text-slate-200">
                      Technical triage within 1 business day
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#ff7a1a]" />
                  <div>
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                      Engineering Base
                    </div>
                    <div className="mt-0.5 font-medium text-slate-200">{location}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="relative z-10 mt-8 border-t border-white/10 pt-6">
              {socials.length > 0 && (
                <div className="mb-5 flex flex-wrap gap-2">
                  {socials.map((item) => (
                    <a
                      key={item.label}
                      href={item.href}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-[#ff7a1a] hover:bg-[#ff7a1a]/15 hover:text-white"
                    >
                      {item.label}
                    </a>
                  ))}
                </div>
              )}

              <a
                href="/portal/client-login"
                className="inline-flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-semibold text-white transition-colors hover:border-[#ff7a1a] hover:bg-white/10"
              >
                <span>Existing Client? Open Project Workspace</span>
                <ArrowUpRight className="h-4 w-4 text-[#ff7a1a]" />
              </a>
            </div>
          </div>
        </div>

        {/* Right Crisp Specification & Quote Card */}
        <div className="lg:col-span-7">
          <div className="flex h-full flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-6 shadow-[0_12px_36px_rgba(20,25,34,0.05)] sm:p-8">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-heading text-xl font-bold text-[#141922]">
                  Project Specification Brief
                </h3>
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                  Direct Architectural Routing
                </span>
              </div>

              {/* Topic Quick-Select Presets */}
              <div className="mt-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                  Quick Focus Area
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {TOPIC_PRESETS.map((preset) => {
                    const active = subject === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setSubject(preset)}
                        className={
                          active
                            ? 'cursor-pointer rounded-lg border border-[#ff7a1a] bg-[#ff7a1a]/10 px-3 py-1.5 text-xs font-semibold text-[#141922]'
                            : 'cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-[#141922]'
                        }
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              {status && (
                <div
                  className={
                    status.type === 'success'
                      ? 'mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-800'
                      : 'mt-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-800'
                  }
                >
                  {status.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{status.text}</span>
                </div>
              )}

              <form onSubmit={handleInquiry} className="mt-6 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="contactName" className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      Full Name *
                    </label>
                    <input
                      id="contactName"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-[#141922] transition-colors focus:border-[#ff7a1a] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="contactEmail" className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      Work Email *
                    </label>
                    <input
                      id="contactEmail"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@organization.com"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-[#141922] transition-colors focus:border-[#ff7a1a] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]/20"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="contactCompany" className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      Organization (Optional)
                    </label>
                    <input
                      id="contactCompany"
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="Organization name"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-[#141922] transition-colors focus:border-[#ff7a1a] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="contactSubject" className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      Topic / Service
                    </label>
                    <input
                      id="contactSubject"
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Web Portal, AI Assistant, ML..."
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-[#141922] transition-colors focus:border-[#ff7a1a] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="contactMessage" className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Project Details *
                  </label>
                  <textarea
                    id="contactMessage"
                    required
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe your objectives, expected timeline, and key engineering requirements..."
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-[#141922] transition-colors focus:border-[#ff7a1a] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]/20"
                  />
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={sending}
                    className="logo-blade-pill inline-flex w-full cursor-pointer items-center justify-center gap-2 bg-[#141922] px-6 py-3.5 font-mono text-xs font-bold uppercase tracking-[0.16em] text-white transition-colors hover:bg-[#ff7a1a] hover:text-[#0b0f17] disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{sending ? 'Routing Specification...' : 'Send Technical Inquiry'}</span>
                  </button>
                  <p className="mt-3 text-[11px] text-slate-500">
                    By submitting, you agree your details will be used to respond per our{' '}
                    <a href="/privacy" className="font-medium text-[#141922] underline hover:text-[#ff7a1a]">
                      Privacy Policy
                    </a>
                    .
                  </p>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          FOUNDER PROFILE MODAL
         ===================================================================== */}
      {selectedMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setSelectedMember(null)}
        >
          <div
            className="animate-modal-in w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
            style={{ backgroundColor: '#ffffff' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative flex items-center gap-4 border-b border-slate-200 bg-slate-50 p-6">
              {!failedImages[selectedMember.id] ? (
                <img
                  src={selectedMember.image}
                  alt={selectedMember.name}
                  className="h-24 w-20 rounded-2xl border border-slate-200 bg-white object-contain object-center p-1 shadow-xs"
                />
              ) : (
                <div className="flex h-24 w-20 items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 font-heading text-xl font-bold text-[#141922]">
                  {getInitials(selectedMember.name)}
                </div>
              )}
              <div className="min-w-0 flex-1 pr-6">
                <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#ff7a1a]">
                  {selectedMember.role}
                </div>
                <h3 className="mt-0.5 font-heading text-xl font-extrabold text-[#141922]">
                  {selectedMember.name}
                </h3>
                <div className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <Award className="h-3.5 w-3.5 text-[#ff7a1a]" />
                  <span>{selectedMember.experience} Engineering Experience</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                aria-label="Close modal"
                className="absolute right-4 top-4 cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6">
              <blockquote className="rounded-xl border-l-4 border-[#ff7a1a] bg-slate-50 p-3.5 text-xs italic leading-relaxed text-slate-600">
                &ldquo;{selectedMember.quote}&rdquo;
              </blockquote>

              <p className="mt-4 text-sm leading-relaxed text-slate-600">{selectedMember.bio}</p>

              <div className="mt-5 space-y-3">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Core Technical Proficiency
                </div>
                {selectedMember.skills.map((skill) => (
                  <div key={skill.name}>
                    <div className="flex justify-between text-xs font-medium text-slate-700">
                      <span>{skill.name}</span>
                      <span className="font-mono tabular-metric">{skill.level}%</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#141922] to-[#ff7a1a] transition-all duration-700 ease-out"
                        style={{ width: modalSkillsReady ? `${skill.level}%` : '0%' }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs">
                <a
                  href={`mailto:${selectedMember.email}`}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#141922] hover:text-[#ff7a1a]"
                >
                  <Mail className="h-3.5 w-3.5 text-[#ff7a1a]" />
                  <span>{selectedMember.email}</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleRouteToMember(selectedMember)}
                  className="logo-blade-pill inline-flex cursor-pointer items-center gap-1.5 bg-[#141922] px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#ff7a1a] hover:text-[#0b0f17]"
                >
                  <span>Request With {selectedMember.name.split(' ')[0]}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
