const getCookie = (name: string): string => {
  if (typeof document === 'undefined') return '';
  const prefix = `${name}=`;
  const match = document.cookie.split('; ').find((row) => row.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : '';
};

const isApiUrl = (input: RequestInfo | URL): boolean => {
  const url = typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.pathname
      : input.url;
  return (
    url.startsWith('/api/') ||
    url === '/admin/payments' ||
    url === '/admin/revenue' ||
    url === '/admin/refunds' ||
    url === '/admin/subscriptions'
  );
};

let installed = false;
let csrfPromise: Promise<void> | null = null;

export const installSecureApiFetch = () => {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const nativeFetch = window.fetch.bind(window);

  const ensureCsrfCookie = async () => {
    if (getCookie('csrfToken')) return;
    if (!csrfPromise) {
      csrfPromise = nativeFetch('/api/auth/csrf-token', {
        method: 'GET',
        credentials: 'include',
      })
        .then(() => undefined)
        .catch(() => undefined)
        .finally(() => {
          csrfPromise = null;
        });
    }
    await csrfPromise;
  };

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (!isApiUrl(input)) {
      return nativeFetch(input, init);
    }

    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);

    if (isMutating) {
      await ensureCsrfCookie();
    }

    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    if (isMutating && !headers.has('X-CSRF-Token')) {
      const csrf = getCookie('csrfToken');
      if (csrf) {
        headers.set('X-CSRF-Token', csrf);
      }
    }

    return nativeFetch(input, {
      ...init,
      credentials: init?.credentials || 'include',
      headers,
    });
  };
};
