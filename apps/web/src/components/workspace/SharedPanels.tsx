import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { ChatMessage, WorkspaceUser } from '../../lib/types';
import {
  Camera,
  Check,
  Download,
  Globe,
  Lock,
  Pencil,
  Send,
  Shield,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';

export const MessagesAndAiPanel: React.FC<{ user: WorkspaceUser }> = ({ user }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [msgText, setMsgText] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiReply, setAiReply] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const loadMessages = async () => {
    const res = await apiFetch<{ messages: ChatMessage[] }>('/api/messages');
    if (res.ok && Array.isArray(res.data?.messages)) {
      setMessages(res.data.messages);
    }
  };

  useEffect(() => {
    loadMessages();
  }, []);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim()) return;
    const res = await apiFetch('/api/messages', {
      method: 'POST',
      body: JSON.stringify({ content: msgText.trim(), recipientId: 'internal-team' }),
    });
    if (res.ok) {
      setMsgText('');
      loadMessages();
    }
  };

  const askAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiReply('');
    const res = await apiFetch<{ response: string }>('/api/ai/ask', {
      method: 'POST',
      body: JSON.stringify({ prompt: aiPrompt.trim() }),
    });
    setAiLoading(false);
    setAiReply(res.data?.response || res.data?.message || 'Unable to generate response.');
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="enterprise-card flex h-[480px] flex-col p-5">
        <h3 className="font-heading text-lg font-bold text-slate-900">Team Messages</h3>
        <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
          {messages.length === 0 ? (
            <p className="py-8 text-center text-slate-400">No messages yet.</p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={
                  m.senderId === user.id || m.senderId === user.email
                    ? 'ml-auto max-w-[85%] rounded-xl bg-indigo-600 px-3 py-2 text-white'
                    : 'mr-auto max-w-[85%] rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800'
                }
              >
                <div className="mb-0.5 text-[10px] opacity-75">{m.senderName}</div>
                <div>{m.content}</div>
              </div>
            ))
          )}
        </div>
        <form onSubmit={sendMessage} className="mt-3 flex gap-2">
          <input
            type="text"
            value={msgText}
            onChange={(e) => setMsgText(e.target.value)}
            placeholder="Write a message..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white cursor-pointer">
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="enterprise-card flex h-[480px] flex-col p-5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-indigo-600" />
          <h3 className="font-heading text-lg font-bold text-slate-900">Workspace Assistant</h3>
        </div>
        <div className="mt-3 flex-1 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-700">
          {aiLoading ? (
            <p className="text-slate-500">Thinking...</p>
          ) : aiReply ? (
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{aiReply}</pre>
          ) : (
            <p className="text-xs text-slate-400">Ask about project tracking, team stats, or code tips.</p>
          )}
        </div>
        <form onSubmit={askAi} className="mt-3 flex gap-2">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="Ask the workspace assistant..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" disabled={aiLoading} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white cursor-pointer">
            Ask
          </button>
        </form>
      </div>
    </div>
  );
};

type ProfileSection = 'bio' | 'account' | 'privacy' | 'language';

const splitName = (user: WorkspaceUser) => {
  const full = String(user.name || user.username || '').trim();
  const parts = full ? full.split(/\s+/) : [];
  return {
    first: user.firstName || parts[0] || '',
    last: user.lastName || parts.slice(1).join(' ') || '',
  };
};

export const AccountProfilePanel: React.FC<{
  user: WorkspaceUser;
  onUserUpdated: (u: WorkspaceUser) => void;
}> = ({ user, onUserUpdated }) => {
  const [section, setSection] = useState<ProfileSection>('bio');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const initialNames = splitName(user);
  const [firstName, setFirstName] = useState(initialNames.first);
  const [lastName, setLastName] = useState(initialNames.last);
  const [bio, setBio] = useState(user.businessDescription || '');
  const [designation, setDesignation] = useState(user.designation || user.workerDesignation || '');
  const [organization, setOrganization] = useState(user.organization || user.companyName || '');
  const [industry, setIndustry] = useState(user.industry || '');
  const [website, setWebsite] = useState(user.website || '');
  const [linkedinProfile, setLinkedinProfile] = useState(user.linkedinProfile || '');
  const [mobile, setMobile] = useState(user.mobile || user.phoneNumber || '');
  const [alternatePhone, setAlternatePhone] = useState(user.alternatePhone || '');
  const [accountType, setAccountType] = useState<'individual' | 'organization'>(
    user.accountType === 'organization' ? 'organization' : 'individual'
  );
  const [country, setCountry] = useState(user.country || 'India');
  const [stateName, setStateName] = useState(user.state || '');
  const [city, setCity] = useState(user.city || '');
  const [postalCode, setPostalCode] = useState(user.postalCode || '');

  // Preferences (Privacy & Language)
  const [showProfileInWorkspace, setShowProfileInWorkspace] = useState(
    user.preferences?.privacy?.showProfileInWorkspace !== false
  );
  const [allowAnalytics, setAllowAnalytics] = useState(
    user.preferences?.privacy?.allowAnalytics !== false
  );
  const [emailProjectUpdates, setEmailProjectUpdates] = useState(
    user.preferences?.emailNotifications?.projectUpdates !== false
  );
  const [emailBilling, setEmailBilling] = useState(
    user.preferences?.emailNotifications?.billing !== false
  );
  const [emailMarketing, setEmailMarketing] = useState(
    user.preferences?.emailNotifications?.marketing === true
  );
  const [language, setLanguage] = useState(user.preferences?.language || 'en');
  const [timezone, setTimezone] = useState(user.preferences?.timezone || 'Asia/Kolkata');
  const [currency, setCurrency] = useState(user.preferences?.currency || 'INR');

  // Password & sessions
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);

  const resetDraft = () => {
    const n = splitName(user);
    setFirstName(n.first);
    setLastName(n.last);
    setBio(user.businessDescription || '');
    setDesignation(user.designation || user.workerDesignation || '');
    setOrganization(user.organization || user.companyName || '');
    setIndustry(user.industry || '');
    setWebsite(user.website || '');
    setLinkedinProfile(user.linkedinProfile || '');
    setMobile(user.mobile || user.phoneNumber || '');
    setAlternatePhone(user.alternatePhone || '');
    setAccountType(user.accountType === 'organization' ? 'organization' : 'individual');
    setCountry(user.country || 'India');
    setStateName(user.state || '');
    setCity(user.city || '');
    setPostalCode(user.postalCode || '');
    setShowProfileInWorkspace(user.preferences?.privacy?.showProfileInWorkspace !== false);
    setAllowAnalytics(user.preferences?.privacy?.allowAnalytics !== false);
    setEmailProjectUpdates(user.preferences?.emailNotifications?.projectUpdates !== false);
    setEmailBilling(user.preferences?.emailNotifications?.billing !== false);
    setEmailMarketing(user.preferences?.emailNotifications?.marketing === true);
    setLanguage(user.preferences?.language || 'en');
    setTimezone(user.preferences?.timezone || 'Asia/Kolkata');
    setCurrency(user.preferences?.currency || 'INR');
  };

  useEffect(() => {
    resetDraft();
  }, [user]);

  useEffect(() => {
    apiFetch('/api/users/sessions').then((r) => {
      if (r.ok && Array.isArray(r.data?.sessions)) setSessions(r.data.sessions);
    });
  }, []);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    setAvatarUploading(true);
    const form = new FormData();
    form.append('avatar', file);
    const res = await apiFetch<{ user?: WorkspaceUser; photoURL?: string }>('/api/users/profile/avatar', {
      method: 'POST',
      body: form,
    });
    setAvatarUploading(false);
    e.target.value = '';
    if (res.ok && res.data?.user) {
      onUserUpdated(res.data.user);
      setStatusMsg({ type: 'ok', text: 'Profile photo updated.' });
    } else {
      setStatusMsg({ type: 'err', text: res.data?.message || 'Failed to upload photo.' });
    }
  };

  const handleSave = async () => {
    setStatusMsg(null);
    const safeFirst = firstName.trim() || 'User';
    const safeLast = lastName.trim() || '.';
    setSaving(true);

    const [profileRes, settingsRes] = await Promise.all([
      apiFetch<{ user: WorkspaceUser }>('/api/users/profile', {
        method: 'PUT',
        body: JSON.stringify({
          firstName: safeFirst,
          lastName: safeLast,
          mobile: mobile.trim(),
          alternatePhone: alternatePhone.trim(),
          accountType,
          organization: organization.trim(),
          designation: designation.trim(),
          industry: industry.trim(),
          country: country.trim(),
          state: stateName.trim(),
          city: city.trim(),
          postalCode: postalCode.trim(),
          website: website.trim(),
          linkedinProfile: linkedinProfile.trim(),
          businessDescription: bio.trim(),
        }),
      }),
      apiFetch<{ user: WorkspaceUser }>('/api/users/settings', {
        method: 'PUT',
        body: JSON.stringify({
          preferences: {
            language,
            timezone,
            currency,
            privacy: {
              showProfileInWorkspace,
              allowAnalytics,
            },
            emailNotifications: {
              projectUpdates: emailProjectUpdates,
              billing: emailBilling,
              marketing: emailMarketing,
            },
          },
        }),
      }),
    ]);
    setSaving(false);

    if (profileRes.ok && settingsRes.ok) {
      onUserUpdated(settingsRes.data?.user || profileRes.data?.user || user);
      setEditing(false);
      setStatusMsg({ type: 'ok', text: 'Profile changes saved.' });
    } else {
      setStatusMsg({
        type: 'err',
        text: profileRes.data?.message || settingsRes.data?.message || 'Failed to save changes.',
      });
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    const res = await apiFetch('/api/users/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (res.ok && res.data?.success) {
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg({ type: 'ok', text: 'Password updated.' });
    } else {
      setPwMsg({ type: 'err', text: res.data?.message || 'Could not update password.' });
    }
  };

  const revokeSession = async (sid: string) => {
    const res = await apiFetch(`/api/users/sessions/${encodeURIComponent(sid)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => (s.sid || s.id) !== sid));
    }
  };

  const exportMyData = async () => {
    const res = await apiFetch('/api/users/export-data');
    if (res.ok) {
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zentrio-data-${user.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const displayName = `${firstName} ${lastName}`.replace(/\s+\.\s*$/, '').trim() || user.username || user.name || user.email;
  const avatarSrc = user.photoURL || user.profilePicture || user.avatar || '';
  const initials = displayName.slice(0, 2).toUpperCase();

  const SUBSECTIONS: { id: ProfileSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'bio', label: 'Bio', icon: User },
    { id: 'account', label: 'Account', icon: Lock },
    { id: 'privacy', label: 'Privacy', icon: Shield },
    { id: 'language', label: 'Language', icon: Globe },
  ];

  const langLabel = language === 'ta' ? 'Tamil (தமிழ்)' : language === 'hi' ? 'Hindi (हिन्दी)' : 'English';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Top Profile Hero Card (Social-media style with circular photo & top-right pencil Edit/Save) */}
      <div className="enterprise-card relative overflow-hidden p-0">
        <div className="h-24 bg-gradient-to-r from-[#141922] via-slate-800 to-indigo-900" />

        {/* Top-right Pencil Edit / Save / Cancel buttons */}
        <div className="absolute right-4 top-4 flex items-center gap-2">
          {editing ? (
            <>
              <button
                type="button"
                onClick={() => {
                  resetDraft();
                  setEditing(false);
                  setStatusMsg(null);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#ff7a1a] px-4 text-xs font-bold text-[#0b0f17] shadow-sm hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : 'Save'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setStatusMsg(null);
                setEditing(true);
              }}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-slate-800 shadow-md transition hover:scale-105 hover:bg-white cursor-pointer"
              aria-label="Edit profile"
              title="Edit profile"
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="px-6 pb-6">
          <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              {/* Single Circular Avatar (default image/initials fallback) */}
              <div className="relative h-24 w-24 shrink-0">
                {avatarSrc ? (
                  <img
                    src={avatarSrc}
                    alt={displayName}
                    className="h-24 w-24 rounded-full border-4 border-white bg-slate-100 object-cover shadow-md"
                  />
                ) : (
                  <div className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-white bg-gradient-to-br from-[#141922] to-indigo-600 font-heading text-2xl font-extrabold text-white shadow-md">
                    {initials}
                  </div>
                )}

                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                {editing && (
                  <button
                    type="button"
                    disabled={avatarUploading}
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label="Upload profile picture"
                    className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-white shadow hover:bg-indigo-700 cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="pb-1">
                <h1 className="font-heading text-xl font-extrabold text-slate-950 sm:text-2xl">
                  {displayName}
                </h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{user.email}</span>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                    {user.workerDesignation || user.role}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {bio && !editing && (
            <p className="mt-4 max-w-2xl text-sm text-slate-600">{bio}</p>
          )}

          {statusMsg && (
            <p
              role="status"
              aria-live="polite"
              className={`mt-4 rounded-xl px-3.5 py-2 text-xs font-medium ${
              statusMsg.type === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
            }`}>
              {statusMsg.text}
            </p>
          )}

          {/* Social-style Subsection Pills */}
          <div role="tablist" aria-label="Profile sections" className="mt-5 flex gap-1 overflow-x-auto border-t border-slate-100 pt-4">
            {SUBSECTIONS.map((s) => {
              const Icon = s.icon;
              const active = section === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSection(s.id)}
                  className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-[#141922] text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* BIO SUBSECTION */}
      {section === 'bio' && (
        <div role="tabpanel" className="animate-tab-in enterprise-card p-6">
          <h2 className="font-heading text-base font-bold text-slate-950">Bio &amp; Profile Info</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 text-sm">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Bio</label>
              {editing ? (
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell your team a little about yourself or your business..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 focus:border-indigo-500 focus:outline-none"
                />
              ) : (
                <p className="mt-1 text-slate-700">{bio || 'No bio added yet.'}</p>
              )}
            </div>

            {[
              { label: 'Role / Designation', val: designation, set: setDesignation, placeholder: 'e.g., Founder / Lead Engineer' },
              { label: 'Organization', val: organization, set: setOrganization, placeholder: 'Company name' },
              { label: 'Industry', val: industry, set: setIndustry, placeholder: 'e.g., AI / SaaS / Education' },
              { label: 'Website', val: website, set: setWebsite, placeholder: 'https://example.com' },
              { label: 'LinkedIn', val: linkedinProfile, set: setLinkedinProfile, placeholder: 'https://linkedin.com/in/...' },
              { label: 'City', val: city, set: setCity, placeholder: 'City' },
              { label: 'State', val: stateName, set: setStateName, placeholder: 'State' },
              { label: 'Country', val: country, set: setCountry, placeholder: 'Country' },
            ].map((field) => (
              <div key={field.label}>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">{field.label}</label>
                {editing ? (
                  <input
                    type="text"
                    value={field.val}
                    onChange={(e) => field.set(e.target.value)}
                    placeholder={field.placeholder}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 focus:border-indigo-500 focus:outline-none"
                  />
                ) : (
                  <p className="mt-1 font-medium text-slate-800">{field.val || '—'}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ACCOUNT SUBSECTION */}
      {section === 'account' && (
        <div role="tabpanel" className="animate-tab-in space-y-5">
          <div className="enterprise-card p-6">
            <h2 className="font-heading text-base font-bold text-slate-950">Account Details</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 text-sm">
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">First Name</label>
                {editing ? (
                  <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2" />
                ) : (
                  <p className="mt-1 font-medium text-slate-800">{firstName || '—'}</p>
                )}
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Last Name</label>
                {editing ? (
                  <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2" />
                ) : (
                  <p className="mt-1 font-medium text-slate-800">{lastName || '—'}</p>
                )}
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Email</label>
                <p className="mt-1 font-medium text-slate-800">{user.email}</p>
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Account Type</label>
                {editing ? (
                  <select value={accountType} onChange={(e) => setAccountType(e.target.value as any)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2">
                    <option value="individual">Individual</option>
                    <option value="organization">Organization</option>
                  </select>
                ) : (
                  <p className="mt-1 font-medium capitalize text-slate-800">{accountType}</p>
                )}
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Phone</label>
                {editing ? (
                  <input type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2" />
                ) : (
                  <p className="mt-1 font-medium text-slate-800">{mobile || '—'}</p>
                )}
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Alternate Phone</label>
                {editing ? (
                  <input type="tel" value={alternatePhone} onChange={(e) => setAlternatePhone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2" />
                ) : (
                  <p className="mt-1 font-medium text-slate-800">{alternatePhone || '—'}</p>
                )}
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Postal Code</label>
                {editing ? (
                  <input type="text" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2" />
                ) : (
                  <p className="mt-1 font-medium text-slate-800">{postalCode || '—'}</p>
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="enterprise-card p-6">
              <h3 className="font-heading text-sm font-bold text-slate-950">Change Password</h3>
              <form onSubmit={changePassword} className="mt-3 space-y-3 text-sm">
                <input
                  type="password"
                  placeholder="Current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2"
                />
                <input
                  type="password"
                  required
                  placeholder="New password (min 8 chars)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2"
                />
                <button type="submit" className="rounded-xl bg-[#141922] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer">
                  Update Password
                </button>
                {pwMsg && (
                  <p role="status" aria-live="polite" className={`text-xs font-medium ${pwMsg.type === 'ok' ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {pwMsg.text}
                  </p>
                )}
              </form>
            </div>

            <div className="enterprise-card p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-sm font-bold text-slate-950">Active Sessions</h3>
                <button
                  type="button"
                  onClick={exportMyData}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="h-3 w-3" /> Export JSON
                </button>
              </div>
              <div className="mt-3 space-y-2 text-xs">
                {sessions.length === 0 ? (
                  <p className="text-slate-500">Current session active.</p>
                ) : (
                  sessions.map((s) => {
                    const sessionKey = s.sid || s.id;
                    return (
                      <div key={sessionKey} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5">
                        <span className="truncate text-slate-700">{s.userAgent || s.device || sessionKey}</span>
                        <button
                          type="button"
                          onClick={() => revokeSession(sessionKey)}
                          className="text-rose-600 hover:text-rose-700 cursor-pointer"
                          aria-label="Revoke session"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PRIVACY SUBSECTION */}
      {section === 'privacy' && (
        <div role="tabpanel" className="animate-tab-in enterprise-card p-6">
          <h2 className="font-heading text-base font-bold text-slate-950">Privacy &amp; Notifications</h2>
          <p className="mt-1 text-xs text-slate-500">
            {editing ? 'Toggle preferences and click Save above.' : 'Click the pencil icon at top-right to update preferences.'}
          </p>
          <div className="mt-4 divide-y divide-slate-100 text-sm">
            {[
              { label: 'Show profile in workspace directory', desc: 'Let teammates/admins view your name and avatar', val: showProfileInWorkspace, set: setShowProfileInWorkspace },
              { label: 'Allow analytics telemetry', desc: 'Help improve platform reliability and UX', val: allowAnalytics, set: setAllowAnalytics },
              { label: 'Project update emails', desc: 'Receive emails on milestones & delivery status', val: emailProjectUpdates, set: setEmailProjectUpdates },
              { label: 'Billing & invoice emails', desc: 'Receive notifications when invoices are issued', val: emailBilling, set: setEmailBilling },
              { label: 'Product updates & announcements', desc: 'Optional emails about new Zentrio releases', val: emailMarketing, set: setEmailMarketing },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div className="font-medium text-slate-900">{item.label}</div>
                  <div className="text-xs text-slate-500">{item.desc}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.val}
                  disabled={!editing}
                  onClick={() => item.set(!item.val)}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    item.val ? 'bg-indigo-600' : 'bg-slate-200'
                  } ${editing ? 'cursor-pointer' : 'opacity-70 cursor-default'}`}
                  aria-label={item.label}
                >
                  <span
                    className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      item.val ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <a href="/privacy" target="_blank" className="font-semibold text-indigo-600 hover:underline">Privacy Policy</a>
            <a href="/terms" target="_blank" className="font-semibold text-indigo-600 hover:underline">Terms &amp; Conditions</a>
          </div>
        </div>
      )}

      {/* LANGUAGE SUBSECTION */}
      {section === 'language' && (
        <div role="tabpanel" className="animate-tab-in enterprise-card p-6">
          <h2 className="font-heading text-base font-bold text-slate-950">Language &amp; Region</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3 text-sm">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Language</label>
              {editing ? (
                <select value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2">
                  <option value="en">English</option>
                  <option value="ta">Tamil (தமிழ்)</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                </select>
              ) : (
                <p className="mt-1 font-medium text-slate-800">{langLabel}</p>
              )}
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Timezone</label>
              {editing ? (
                <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2">
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America/New_York</option>
                  <option value="Europe/London">Europe/London</option>
                </select>
              ) : (
                <p className="mt-1 font-medium text-slate-800">{timezone}</p>
              )}
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Currency</label>
              {editing ? (
                <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2">
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              ) : (
                <p className="mt-1 font-medium text-slate-800">{currency}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
