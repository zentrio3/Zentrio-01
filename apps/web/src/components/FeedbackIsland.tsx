import React, { useEffect, useState } from 'react';
import { Star, CheckCircle2, AlertCircle } from 'lucide-react';

interface FeedbackItem {
  id: string;
  name: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export const FeedbackIsland: React.FC = () => {
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadFeedbacks = async () => {
    try {
      const res = await fetch('/api/feedback');
      const data = await res.json();
      if (data.success && Array.isArray(data.feedbacks)) {
        setFeedbacks(data.feedbacks);
      }
    } catch {
      // Keep empty fallback gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeedbacks();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !comment.trim() || submitting) return;

    setSubmitting(true);
    setStatus(null);

    try {
      let match = document.cookie.match(/(?:^|;\s*)csrfToken=([^;]+)/);
      let csrf = match ? decodeURIComponent(match[1]) : '';
      if (!csrf) {
        await fetch('/api/auth/csrf-token', { credentials: 'include' }).catch(() => {});
        match = document.cookie.match(/(?:^|;\s*)csrfToken=([^;]+)/);
        csrf = match ? decodeURIComponent(match[1]) : '';
      }

      const res = await fetch('/api/feedback', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          rating,
          comment: comment.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setStatus({ type: 'success', text: 'Thank you. Your review has been published.' });
        setName('');
        setEmail('');
        setRating(5);
        setComment('');
        await loadFeedbacks();
      } else {
        setStatus({ type: 'error', text: data.message || 'Unable to submit feedback.' });
      }
    } catch {
      setStatus({ type: 'error', text: 'Network error submitting feedback.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-10 lg:grid-cols-12">
      {/* Form */}
      <div className="lg:col-span-5">
        <div className="enterprise-card sticky top-24 p-6 sm:p-8">
          <h2 className="font-heading text-xl font-bold text-slate-900">Submit Client Feedback</h2>
          <p className="mt-1 text-sm text-slate-600">
            Share your experience working with Zentrio engineering.
          </p>

          {status && (
            <div
              className={
                status.type === 'success'
                  ? 'mt-4 flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs font-medium text-teal-800'
                  : 'mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800'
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

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="fbName" className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Name / Organization *
              </label>
              <input
                id="fbName"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe, Acme Corp"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
              />
            </div>

            <div>
              <label htmlFor="fbEmail" className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Work Email (Optional)
              </label>
              <input
                id="fbEmail"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jane@company.com"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Rating
              </span>
              <div className="mt-2 flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    aria-label={`${star} star${star > 1 ? 's' : ''}`}
                    className="p-1 cursor-pointer"
                  >
                    <Star
                      className={
                        star <= rating
                          ? 'h-6 w-6 fill-amber-400 text-amber-400'
                          : 'h-6 w-6 text-slate-300'
                      }
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-medium text-slate-500">{rating} / 5</span>
              </div>
            </div>

            <div>
              <label htmlFor="fbComment" className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Review *
              </label>
              <textarea
                id="fbComment"
                required
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share details about project delivery, communication, or quality..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Feedback'}
            </button>
            <p className="text-[11px] text-slate-500">
              Handled in accordance with our{' '}
              <a href="/privacy" className="text-indigo-600 underline">
                Privacy Policy
              </a>
              .
            </p>
          </form>
        </div>
      </div>

      {/* Reviews List */}
      <div className="lg:col-span-7">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <h2 className="font-heading text-xl font-bold text-slate-900">Published Reviews</h2>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
            {feedbacks.length} Review{feedbacks.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="mt-6 space-y-4">
          {loading ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">
              Loading reviews...
            </div>
          ) : feedbacks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">
              No reviews submitted yet. Be the first to share your experience.
            </div>
          ) : (
            feedbacks.map((fb) => (
              <article key={fb.id} className="enterprise-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-heading text-base font-bold text-slate-900">{fb.name}</div>
                  <div className="flex items-center gap-0.5" aria-label={`${fb.rating} out of 5 stars`}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={
                          s <= Number(fb.rating || 5)
                            ? 'h-4 w-4 fill-amber-400 text-amber-400'
                            : 'h-4 w-4 text-slate-200'
                        }
                      />
                    ))}
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">{fb.comment}</p>
                <div className="mt-3 text-xs text-slate-400">
                  {fb.createdAt
                    ? new Date(fb.createdAt).toLocaleDateString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })
                    : ''}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
