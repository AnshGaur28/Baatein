export class ApiError extends Error {
  constructor(status, { code, message, details } = {}) {
    super(message ?? 'Something went wrong. Please try again.');
    this.status = status;
    this.code = code ?? 'unknown';
    this.details = details;
  }
}

const OFFLINE = { code: 'offline', message: 'The server cannot be reached. Check your connection and try again.' };

// The access token lives in memory only. After a reload the httpOnly refresh
// cookie brings a new one.
let token = null;
let expiresAt = 0;
let refreshing = null;
let signedOutListener = () => {};
let renew = () => send('/auth/refresh', { method: 'POST' });

export const onSignedOut = (listener) => {
  signedOutListener = listener;
};

// The chat bubble on other websites cannot use the cookie.
export const renewWith = (request) => {
  renew = request;
};

export function acceptSession(session) {
  token = session?.accessToken ?? null;
  expiresAt = token ? Date.now() + session.expiresIn * 1000 : 0;
  return session?.user ?? null;
}

async function send(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      signal,
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(0, OFFLINE);
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  // A proxy in front of a stopped server answers without our JSON.
  if (!response.ok) throw new ApiError(response.status, data?.error ?? OFFLINE);
  return data;
}

// Requests that fail together share one refresh.
export function refreshSession() {
  refreshing ??= renew()
    .then((session) => {
      const user = acceptSession(session);
      if (!user) signedOutListener();
      return user;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// For the socket, which only presents a token when it connects.
export async function freshToken() {
  if (Date.now() > expiresAt - 30_000) await refreshSession();
  return token;
}

async function request(path, options) {
  try {
    return await send(path, options);
  } catch (error) {
    if (error.status !== 401 || !token) throw error;
    if (!(await refreshSession())) throw error;
    return send(path, options);
  }
}

export const api = {
  get: (path, options) => request(path, options),
  post: (path, body) => request(path, { method: 'POST', body }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  delete: (path) => request(path, { method: 'DELETE' }),
};

// fetch cannot report upload progress.
export function uploadFile({ url, headers }, file, onProgress) {
  return new Promise((resolve, reject) => {
    const call = new XMLHttpRequest();
    call.open('PUT', url);
    Object.entries(headers).forEach(([name, value]) => call.setRequestHeader(name, value));
    call.upload.onprogress = (event) => onProgress(event.loaded / event.total);
    call.onload = () =>
      call.status < 300
        ? resolve()
        : reject(new ApiError(call.status, { code: 'upload', message: 'The file could not be uploaded' }));
    call.onerror = () => reject(new ApiError(0, OFFLINE));
    call.send(file);
  });
}
