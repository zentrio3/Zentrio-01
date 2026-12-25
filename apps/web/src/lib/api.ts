export function getCookie(name: string): string {
  if (typeof document === 'undefined') return '';
  const prefix = `${name}=`;
  const parts = document.cookie ? document.cookie.split('; ') : [];
  for (const part of parts) {
    if (part.startsWith(prefix)) {
      return decodeURIComponent(part.slice(prefix.length));
    }
  }
  return '';
}

export async function ensureCsrfToken(): Promise<string> {
  let token = getCookie('csrfToken');
  if (token) return token;
  try {
    await fetch('/api/auth/csrf-token', { credentials: 'include' });
    token = getCookie('csrfToken');
  } catch {
    // Ignore network error; request will surface error
  }
  return token;
}

export interface ApiResult<T = any> {
  ok: boolean;
  status: number;
  data: T & { success?: boolean; message?: string; code?: string };
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<ApiResult<T>> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = await ensureCsrfToken();
    if (csrf && !headers.has('X-CSRF-Token')) {
      headers.set('X-CSRF-Token', csrf);
    }
    if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
  }

  const res = await fetch(url, {
    ...options,
    method,
    credentials: 'include',
    headers,
  });

  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}
