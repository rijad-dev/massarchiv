// Dünne Hülle um fetch für die lokale API. Fehler kommen als Error mit
// verständlicher Meldung (und Liste) zurück, Zeitlimit standardmäßig 30 s.

export class ApiError extends Error {
  constructor(message, { status, errors, data } = {}) {
    super(message);
    this.status = status;
    this.errors = errors ?? [];
    this.data = data ?? null;
  }
}

async function request(method, url, body, { signal, timeout = 30_000 } = {}) {
  const timer = AbortSignal.timeout(timeout);
  const combined = signal ? AbortSignal.any([signal, timer]) : timer;
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: combined,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw new ApiError('Abgebrochen.', { status: 499 });
    if (error?.name === 'TimeoutError') throw new ApiError('Der Server hat nicht rechtzeitig geantwortet.', { status: 504 });
    throw new ApiError('Der lokale Server ist nicht erreichbar. Läuft Maßarchiv?', { status: 0 });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(data?.error ?? `Fehler ${response.status}`, { status: response.status, errors: data?.errors, data });
  }
  return data;
}

export const api = {
  get: (url, opts) => request('GET', url, undefined, opts),
  post: (url, body, opts) => request('POST', url, body ?? {}, opts),
  put: (url, body, opts) => request('PUT', url, body ?? {}, opts),
  patch: (url, body, opts) => request('PATCH', url, body ?? {}, opts),
  del: (url, opts) => request('DELETE', url, undefined, opts),
};
