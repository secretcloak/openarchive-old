/**
 * Small fetch wrapper for the OpenArchive REST API.
 * - Sends cookies (same origin) and the CSRF token on state-changing requests.
 * - Turns RFC 9457 problem responses into ApiError with `status`, `detail` and field `errors`.
 */
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.detail || body?.title || `Request failed (${status})`);
    this.status = status;
    this.detail = body?.detail;
    this.errors = body?.errors || {};
    this.code = body?.code;
  }
}

let csrfToken = null;

export function setCsrfToken(token) {
  csrfToken = token;
}

async function getCsrfToken() {
  if (!csrfToken) {
    const res = await fetch('/api/v1/auth/csrf', { credentials: 'same-origin' });
    csrfToken = (await res.json()).csrfToken;
  }
  return csrfToken;
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json' };
  const unsafe = !['GET', 'HEAD'].includes(method);
  if (unsafe) headers['X-CSRF-Token'] = await getCsrfToken();
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';

  const res = await fetch(`/api/v1${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    signal,
  });

  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // A stale CSRF token (for example after the session expired): fetch a new one and retry once
    if (res.status === 403 && unsafe && /CSRF/i.test(data?.detail || '') && !api.retrying) {
      csrfToken = null;
      api.retrying = true;
      try {
        return await api(path, { method, body, signal });
      } finally {
        api.retrying = false;
      }
    }
    throw new ApiError(res.status, data);
  }
  if (data && data.csrfToken) csrfToken = data.csrfToken;
  return data;
}
