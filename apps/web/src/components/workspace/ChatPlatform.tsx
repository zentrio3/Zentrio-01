import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { useLiveSync } from '../../lib/useLiveSync';
import type { ChatAttachment, ChatConversation, ChatMessage, WorkspaceUser } from '../../lib/types';
import {
  ArrowLeft,
  CheckCheck,
  Image as ImageIcon,
  Mic,
  Pause,
  Play,
  Search,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';

const formatTime = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const formatDuration = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const formatDayLabel = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Custom WhatsApp / Instagram-style voice note bubble player */
const VoiceNotePlayer: React.FC<{
  src: string;
  durationHint?: number;
  mine: boolean;
}> = ({ src, durationHint = 0, mine }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(durationHint);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      el.play().catch(() => {});
    }
  };

  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;
  const barHeights = [28, 52, 74, 42, 86, 60, 95, 48, 70, 38, 82, 56, 44, 68, 90, 50, 36, 62, 78, 40, 58, 30];

  return (
    <div className="flex min-w-[215px] sm:min-w-[245px] items-center gap-2.5 py-0.5">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onLoadedMetadata={(e) => {
          const d = (e.currentTarget as HTMLAudioElement).duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrent((e.currentTarget as HTMLAudioElement).currentTime);
        }}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
          mine ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-indigo-600 text-white hover:bg-indigo-700'
        }`}
      >
        {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
      </button>

      <div className="flex flex-1 flex-col gap-1">
        <div
          role="slider"
          tabIndex={0}
          aria-label="Voice note playback position"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration) || 0}
          aria-valuenow={Math.round(current) || 0}
          className="flex h-6 cursor-pointer items-center gap-[2px] rounded"
          onKeyDown={(e) => {
            const el = audioRef.current;
            if (!el || !duration) return;
            if (e.key === 'ArrowRight') {
              el.currentTime = Math.min(duration, el.currentTime + 5);
              setCurrent(el.currentTime);
            } else if (e.key === 'ArrowLeft') {
              el.currentTime = Math.max(0, el.currentTime - 5);
              setCurrent(el.currentTime);
            }
          }}
          onClick={(e) => {
            const el = audioRef.current;
            if (!el || !duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            el.currentTime = ratio * duration;
            setCurrent(el.currentTime);
          }}
        >
          {barHeights.map((h, i) => {
            const filled = (i / barHeights.length) * 100 <= pct;
            return (
              <span
                key={i}
                style={{ height: `${Math.max(20, h)}%` }}
                className={`w-[3px] flex-1 rounded-full transition-colors ${
                  mine
                    ? filled ? 'bg-[#ff7a1a]' : 'bg-white/35'
                    : filled ? 'bg-indigo-600' : 'bg-slate-300'
                }`}
              />
            );
          })}
        </div>
        <div className={`flex justify-between font-mono text-[10px] ${mine ? 'text-slate-300' : 'text-slate-500'}`}>
          <span>{playing || current > 0 ? formatDuration(current) : formatDuration(duration)}</span>
          <span>Voice note</span>
        </div>
      </div>
    </div>
  );
};

export const ChatPlatform: React.FC<{ user: WorkspaceUser }> = ({ user }) => {
  const role = String(user.role || 'client').toLowerCase();
  const isAdmin = role === 'admin' || role === 'admin_owner' || role === 'owner';

  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [search, setSearch] = useState('');
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [mobileShowThread, setMobileShowThread] = useState(!isAdmin);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Pending image preview
  const [pendingImage, setPendingImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [recordedAudio, setRecordedAudio] = useState<{ blob: Blob; url: string; ext: string; durationSec: number } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadConversations = async () => {
    const res = await apiFetch<{ conversations: ChatConversation[] }>('/api/messages/conversations');
    if (res.ok && Array.isArray(res.data?.conversations)) {
      setConversations(res.data.conversations);
      if (!activeConvId && res.data.conversations[0]) {
        setActiveConvId(res.data.conversations[0].conversationId);
        if (!isAdmin) setMobileShowThread(true);
      }
    }
  };

  const loadMessages = async (convId: string) => {
    if (!convId) return;
    const url = isAdmin
      ? `/api/messages?conversationId=${encodeURIComponent(convId)}`
      : '/api/messages';
    const res = await apiFetch<{ messages: ChatMessage[] }>(url);
    if (res.ok && Array.isArray(res.data?.messages)) {
      setMessages(res.data.messages);
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    if (!activeConvId) return;
    loadMessages(activeConvId);
  }, [activeConvId]);

  useLiveSync(
    ['messages'],
    async () => {
      await Promise.all([
        loadConversations(),
        activeConvId ? loadMessages(activeConvId) : Promise.resolve(),
      ]);
    },
    { fallbackIntervalMs: 5000 }
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConvId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxUrl(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (pendingImage) URL.revokeObjectURL(pendingImage.previewUrl);
      if (recordedAudio) URL.revokeObjectURL(recordedAudio.url);
    };
  }, []);

  const uploadTempMedia = async (fileOrBlob: File | Blob, filename: string): Promise<ChatAttachment | null> => {
    const form = new FormData();
    form.append('media', fileOrBlob, filename);
    const res = await apiFetch<{ attachment: ChatAttachment }>('/api/messages/upload', {
      method: 'POST',
      body: form,
    });
    if (!res.ok || !res.data?.attachment) {
      setError(res.data?.message || 'Could not upload attachment.');
      return null;
    }
    return res.data.attachment;
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Select a valid image (PNG, JPG, WEBP, GIF).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Image must be under 8 MB.');
      return;
    }
    if (pendingImage) URL.revokeObjectURL(pendingImage.previewUrl);
    setPendingImage({ file, previewUrl: URL.createObjectURL(file) });
    if (recordedAudio) {
      URL.revokeObjectURL(recordedAudio.url);
      setRecordedAudio(null);
    }
    e.target.value = '';
  };

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Audio recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/ogg')
            ? 'audio/ogg'
            : 'audio/mp4';
      const ext = preferredMime.includes('ogg') ? '.ogg' : preferredMime.includes('mp4') ? '.mp4' : '.webm';
      const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
      recordChunksRef.current = [];
      recordStartRef.current = Date.now();
      setRecordSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const blob = new Blob(recordChunksRef.current, { type: preferredMime.split(';')[0] });
        const dur = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        if (blob.size > 0) {
          if (recordedAudio) URL.revokeObjectURL(recordedAudio.url);
          setRecordedAudio({ blob, url: URL.createObjectURL(blob), ext, durationSec: dur });
          if (pendingImage) {
            URL.revokeObjectURL(pendingImage.previewUrl);
            setPendingImage(null);
          }
        }
        setRecording(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch {
      setError('Allow microphone permission to record voice messages.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const discardAudio = () => {
    if (recordedAudio) URL.revokeObjectURL(recordedAudio.url);
    setRecordedAudio(null);
  };

  const sendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    if (!activeConvId) return;
    if (!text.trim() && !pendingImage && !recordedAudio) return;

    setSending(true);
    let attachment: ChatAttachment | undefined;

    if (pendingImage) {
      const up = await uploadTempMedia(pendingImage.file, pendingImage.file.name);
      if (!up) {
        setSending(false);
        return;
      }
      attachment = up;
    } else if (recordedAudio) {
      const up = await uploadTempMedia(recordedAudio.blob, `voice-${Date.now()}${recordedAudio.ext}`);
      if (!up) {
        setSending(false);
        return;
      }
      attachment = { ...up, durationSec: recordedAudio.durationSec };
    }

    const res = await apiFetch<{ message: ChatMessage }>('/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        conversationId: activeConvId,
        recipientId: isAdmin ? activeConvId.replace(/^client:/, '') : 'admin_team',
        content: text.trim(),
        ...(attachment ? { attachment } : {}),
      }),
    });
    setSending(false);

    if (!res.ok) {
      setError(res.data?.message || 'Failed to send message.');
      return;
    }

    setText('');
    if (pendingImage) {
      URL.revokeObjectURL(pendingImage.previewUrl);
      setPendingImage(null);
    }
    if (recordedAudio) {
      URL.revokeObjectURL(recordedAudio.url);
      setRecordedAudio(null);
    }
    await Promise.all([loadMessages(activeConvId), loadConversations()]);
  };

  const filteredConversations = conversations.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return c.clientName.toLowerCase().includes(q) || c.clientEmail.toLowerCase().includes(q);
  });

  const activeConv = conversations.find((c) => c.conversationId === activeConvId);
  const callerId = String(user.id || '').toLowerCase();
  const callerEmail = String(user.email || '').toLowerCase();
  const canSend = Boolean(activeConvId) && (text.trim().length > 0 || pendingImage || recordedAudio);

  // Subtle WhatsApp-inspired dot pattern background
  const chatBgStyle: React.CSSProperties = {
    backgroundColor: '#f3f4f8',
    backgroundImage: 'radial-gradient(rgba(15, 23, 42, 0.055) 1px, transparent 1px)',
    backgroundSize: '18px 18px',
  };

  return (
    <div className="flex h-[calc(100dvh-132px)] min-h-[480px] overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm sm:h-[calc(100svh-124px)] sm:min-h-[520px]">
      {/* Left Conversation List (Instagram DM / WhatsApp inbox) */}
      <aside
        className={`${
          isAdmin && mobileShowThread ? 'hidden md:flex' : 'flex'
        } ${isAdmin ? 'w-full md:w-[310px]' : 'hidden lg:flex lg:w-[290px]'} shrink-0 flex-col border-r border-slate-200 bg-white`}
      >
        <div className="px-4 pb-3 pt-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg font-extrabold tracking-tight text-slate-950">
              {isAdmin ? 'Chats' : 'Messages'}
            </h2>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
              Live
            </span>
          </div>

          {isAdmin && (
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search clients..."
                className="h-9 w-full rounded-full bg-slate-100 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {filteredConversations.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-400">No conversations yet.</p>
          ) : (
            filteredConversations.map((c) => {
              const selected = c.conversationId === activeConvId;
              const initials = (c.clientName || c.clientEmail || 'Z').slice(0, 2).toUpperCase();
              return (
                <button
                  key={c.conversationId}
                  type="button"
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => {
                    setActiveConvId(c.conversationId);
                    setMobileShowThread(true);
                  }}
                  className={`mb-1 flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition cursor-pointer ${
                    selected ? 'bg-indigo-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#141922] to-indigo-700 font-heading text-xs font-bold text-white">
                    {initials}
                    <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${selected ? 'font-bold text-indigo-950' : 'font-semibold text-slate-900'}`}>
                        {c.clientName}
                      </span>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        {formatTime(c.lastMessageAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {c.lastMessage || 'Start a conversation'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <section
        className={`${
          isAdmin && !mobileShowThread ? 'hidden md:flex' : 'flex'
        } min-w-0 flex-1 flex-col`}
      >
        {/* Top DM Header */}
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setMobileShowThread(false)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 md:hidden cursor-pointer"
              aria-label="Back to chats"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-[#141922] font-heading text-xs font-bold text-white">
            {isAdmin ? (activeConv?.clientName || 'CL').slice(0, 2).toUpperCase() : 'ZA'}
            <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate text-sm font-bold text-slate-950">
                {isAdmin ? (activeConv?.clientName || 'Select a client') : 'Zentrio Admin Team'}
              </h3>
              {!isAdmin && <ShieldCheck className="h-4 w-4 text-indigo-600" />}
            </div>
            <p className="truncate text-[11px] font-medium text-emerald-600">
              {isAdmin ? 'Shared with all admins · Active' : 'Online · All admins can reply'}
            </p>
          </div>
          <span className="hidden sm:inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-slate-500">
            Media expires in 24h
          </span>
        </div>

        {/* Messages Feed */}
        <div style={chatBgStyle} className="flex-1 overflow-y-auto px-3 py-4 sm:px-6">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-sm">
                <Send className="h-6 w-6 text-indigo-600" />
              </div>
              <p className="mt-3 text-sm font-bold text-slate-800">Say hello 👋</p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Send a message, attach a photo, or record a voice note.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {messages.map((m, idx) => {
                const prev = messages[idx - 1];
                const dayLabel = formatDayLabel(m.timestamp);
                const prevDayLabel = prev ? formatDayLabel(prev.timestamp) : '';
                const showDate = dayLabel && dayLabel !== prevDayLabel;

                const isMine =
                  String(m.senderId || '').toLowerCase() === callerId ||
                  String(m.senderId || '').toLowerCase() === callerEmail;
                const isMsgAdmin = String(m.senderRole || '').toLowerCase() === 'admin';
                const sameAsPrev =
                  !showDate &&
                  prev &&
                  String(prev.senderId || '').toLowerCase() === String(m.senderId || '').toLowerCase();

                return (
                  <React.Fragment key={m.id}>
                    {showDate && (
                      <div className="my-3 flex justify-center">
                        <span className="rounded-full bg-white/90 px-3 py-1 text-[10px] font-semibold text-slate-500 shadow-2xs">
                          {dayLabel}
                        </span>
                      </div>
                    )}

                    <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} ${sameAsPrev ? 'mt-0.5' : 'mt-2.5'}`}>
                      {!isMine && !sameAsPrev && (
                        <div className="mb-1 flex items-center gap-1.5 px-2 text-[10px] text-slate-500">
                          <span className="font-semibold text-slate-700">{m.senderName}</span>
                          {isMsgAdmin && (
                            <span className="rounded bg-indigo-100 px-1.5 py-0.2 font-mono text-[9px] font-bold uppercase text-indigo-700">
                              Admin
                            </span>
                          )}
                        </div>
                      )}

                      <div
                        className={`relative max-w-[82%] sm:max-w-[66%] shadow-2xs ${
                          m.attachment?.type === 'image' && !m.content ? 'p-1' : 'px-3.5 py-2'
                        } rounded-[20px] ${
                          isMine
                            ? `${sameAsPrev ? 'rounded-tr-md' : 'rounded-br-md'} bg-[#141922] text-white`
                            : `${sameAsPrev ? 'rounded-tl-md' : 'rounded-bl-md'} bg-white text-slate-900`
                        }`}
                      >
                        {m.attachment?.type === 'image' && (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(m.attachment!.url)}
                            className="block overflow-hidden rounded-2xl cursor-pointer"
                          >
                            <img
                              src={m.attachment.url}
                              alt={m.attachment.fileName || 'Photo'}
                              className="max-h-72 w-auto rounded-2xl object-cover"
                            />
                          </button>
                        )}

                        {m.attachment?.type === 'audio' && (
                          <VoiceNotePlayer
                            src={m.attachment.url}
                            durationHint={m.attachment.durationSec}
                            mine={isMine}
                          />
                        )}

                        {m.content && (
                          <p className={`whitespace-pre-wrap break-words text-[13.5px] leading-relaxed ${m.attachment?.type === 'image' ? 'px-2 pt-1.5' : ''}`}>
                            {m.content}
                          </p>
                        )}

                        <div
                          className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                            m.attachment?.type === 'image' && !m.content
                              ? 'absolute bottom-2.5 right-3 rounded-full bg-black/55 px-1.5 py-0.5 text-white'
                              : isMine
                                ? 'text-slate-400'
                                : 'text-slate-400'
                          }`}
                        >
                          <span>{formatTime(m.timestamp)}</span>
                          {isMine && <CheckCheck className="h-3.5 w-3.5 text-sky-400" />}
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* Preview / Error Strip */}
        {(pendingImage || recordedAudio || error) && (
          <div className="border-t border-slate-200 bg-white px-4 py-2.5">
            {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
            {pendingImage && (
              <div className="flex items-center gap-3">
                <img src={pendingImage.previewUrl} alt="Preview" className="h-12 w-12 rounded-xl object-cover border border-slate-200" />
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">{pendingImage.file.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(pendingImage.previewUrl);
                    setPendingImage(null);
                  }}
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                  aria-label="Remove image"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {recordedAudio && (
              <div className="flex items-center gap-2">
                <div className="flex-1 rounded-2xl bg-slate-100 px-3 py-1.5">
                  <VoiceNotePlayer src={recordedAudio.url} durationHint={recordedAudio.durationSec} mine={false} />
                </div>
                <button
                  type="button"
                  onClick={discardAudio}
                  className="rounded-full p-2 text-rose-600 hover:bg-rose-50 cursor-pointer"
                  aria-label="Discard voice note"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Floating WhatsApp / Instagram Pill Composer */}
        <form onSubmit={sendMessage} className="bg-white px-3 py-2.5 sm:px-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleImagePick}
            className="hidden"
          />

          <div className="flex items-center gap-2">
            <div className="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 pl-2 pr-3 focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-500/15">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={recording || sending}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-200/70 hover:text-indigo-600 disabled:opacity-40 cursor-pointer"
                aria-label="Attach image"
                title="Send image"
              >
                <ImageIcon className="h-5 w-5" />
              </button>

              {recording ? (
                <div className="flex flex-1 items-center gap-2 px-1 text-xs font-semibold text-rose-600">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" />
                  <span>Recording {formatDuration(recordSec)}</span>
                </div>
              ) : (
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  disabled={!activeConvId}
                  placeholder="Message..."
                  className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              )}
            </div>

            {recording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white shadow-sm hover:bg-rose-700 cursor-pointer"
                aria-label="Stop recording"
                title="Stop recording"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : canSend ? (
              <button
                type="submit"
                disabled={sending}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={sending || !activeConvId}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#141922] text-white shadow-sm transition hover:bg-indigo-600 disabled:opacity-40 cursor-pointer"
                aria-label="Record voice note"
                title="Record voice note"
              >
                <Mic className="h-5 w-5" />
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Fullscreen Image Lightbox */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 cursor-pointer"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Preview"
            className="max-h-[90vh] max-w-[92vw] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
