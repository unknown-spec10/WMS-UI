import type { AuthResponse } from './types';

// Vite injects __API_BASE_URL__; the fallback covers unit/renderer contexts
// where the define is unavailable. Trailing slashes are stripped in both
// places so composed paths are always `/api/...`, never `//api/...`.
const injectedBase =
  typeof __API_BASE_URL__ === 'undefined' ? '' : __API_BASE_URL__;
export const API_BASE_URL = (
  injectedBase || 'http://127.0.0.1:8000'
).replace(/\/+$/, '');

const ACCESS_KEY = 'wms.access';
const REFRESH_KEY = 'wms.refresh';
const USER_KEY = 'wms.user';
const REQUEST_TIMEOUT_MS = 60_000;
const COLD_START_HINT_MS = 3_000;

// Monotonic across logins/logouts. Requests and refreshes capture the epoch
// before they start so work belonging to account A cannot mutate account B.
let authSessionEpoch = 0;

export function advanceAuthSessionEpoch(): number {
  authSessionEpoch += 1;
  return authSessionEpoch;
}

export class ApiError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(status: number, message: string, payload: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

// ---------------------------------------------------------------------------
// Token storage
// ---------------------------------------------------------------------------
export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY);
}

export function setTokens(access: string, refresh?: string): void {
  localStorage.setItem(ACCESS_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
}

export function setStoredUser(user: unknown): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function getStoredUser<T>(): T | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearAuth(): void {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

// ---------------------------------------------------------------------------
// "Waking up server…" cold-start indicator
// ---------------------------------------------------------------------------
type WakingListener = (waking: boolean) => void;
const wakingListeners = new Set<WakingListener>();
let pendingRequests = 0;
let waking = false;
let wakingTimer: ReturnType<typeof setTimeout> | null = null;

function publishWaking(next: boolean): void {
  if (waking === next) return;
  waking = next;
  wakingListeners.forEach((listener) => listener(next));
}

function requestStarted(): void {
  pendingRequests += 1;
  if (pendingRequests === 1 && wakingTimer === null) {
    wakingTimer = setTimeout(() => {
      wakingTimer = null;
      if (pendingRequests > 0) publishWaking(true);
    }, COLD_START_HINT_MS);
  }
}

function requestFinished(): void {
  pendingRequests = Math.max(0, pendingRequests - 1);
  if (pendingRequests === 0) {
    if (wakingTimer !== null) {
      clearTimeout(wakingTimer);
      wakingTimer = null;
    }
    publishWaking(false);
  }
}

export function subscribeWaking(listener: WakingListener): () => void {
  wakingListeners.add(listener);
  listener(waking);
  return () => {
    wakingListeners.delete(listener);
  };
}

/** Stable snapshot getter for useSyncExternalStore. */
export function getWakingSnapshot(): boolean {
  return waking;
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------
function buildUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

function humanizeField(field: string): string {
  return field.replace(/_/g, ' ').replace(/^./, (char) => char.toUpperCase());
}

function extractMessage(payload: unknown, status: number): string {
  if (typeof payload === 'string' && payload.trim()) return payload.trim();
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (typeof record.detail === 'string' && record.detail.trim()) {
      return record.detail.trim();
    }
    const fieldMessages = Object.entries(record)
      .filter(([, value]) => {
        if (Array.isArray(value)) return value.length > 0;
        return value !== null && value !== undefined && value !== '';
      })
      .map(([field, value]) => {
        const text = Array.isArray(value) ? value.join(' ') : String(value);
        return `${humanizeField(field)}: ${text}`;
      });
    if (fieldMessages.length > 0) return fieldMessages.join(' · ');
  }
  return `Request failed with status ${status}.`;
}

async function parseResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { detail: text };
  }
}

function isPublicAuthPath(path: string): boolean {
  return (
    path.startsWith('/api/auth/login/') || path.startsWith('/api/auth/refresh/')
  );
}

interface RequestOptions extends RequestInit {
  /** Attach the bearer token (default true). */
  auth?: boolean;
  /** Allow a single silent refresh + retry on 401 (default true). */
  retryOn401?: boolean;
}

async function performFetch<T>(
  path: string,
  init: RequestInit,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  requestStarted();
  try {
    const response = await fetch(buildUrl(path), {
      ...init,
      signal: controller.signal,
    });
    const payload = await parseResponse(response);
    if (!response.ok) {
      throw new ApiError(
        response.status,
        extractMessage(payload, response.status),
        payload,
      );
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError(408, 'The server took too long to respond. Please retry.', null);
    }
    throw new ApiError(0, 'Network error — unable to reach the server.', null);
  } finally {
    clearTimeout(timeout);
    requestFinished();
  }
}

// A burst of 401s must produce exactly one refresh request. All callers await
// this same promise, so a slow refresh cannot cause false sign-outs elsewhere.
interface RefreshResult {
  access: string | null;
  currentSession: boolean;
}

interface InFlightRefresh {
  epoch: number;
  refreshToken: string;
  promise: Promise<RefreshResult>;
}

let inFlightRefresh: InFlightRefresh | null = null;

function silentRefreshOnce(
  epoch: number,
  refreshToken: string,
): Promise<RefreshResult> {
  const isCurrentSession = () =>
    epoch === authSessionEpoch && getRefreshToken() === refreshToken;

  if (!isCurrentSession()) {
    return Promise.resolve({ access: null, currentSession: false });
  }
  if (
    inFlightRefresh?.epoch === epoch &&
    inFlightRefresh.refreshToken === refreshToken
  ) {
    return inFlightRefresh.promise;
  }

  const promise = (async (): Promise<RefreshResult> => {
    try {
      const result = await performFetch<{ access: string }>(
        '/api/auth/refresh/',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh: refreshToken }),
        },
      );
      if (!isCurrentSession()) return { access: null, currentSession: false };
      setTokens(result.access);
      return { access: result.access, currentSession: true };
    } catch {
      return { access: null, currentSession: isCurrentSession() };
    } finally {
      if (
        inFlightRefresh?.epoch === epoch &&
        inFlightRefresh.refreshToken === refreshToken
      ) {
        inFlightRefresh = null;
      }
    }
  })();
  inFlightRefresh = { epoch, refreshToken, promise };
  return promise;
}

function redirectToLogin(): void {
  if (window.location.pathname !== '/login') {
    window.location.assign('/login');
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { auth = true, retryOn401 = true, headers, ...init } = options;
  const requestEpoch = authSessionEpoch;
  const requestRefreshToken = auth ? getRefreshToken() : null;
  const finalHeaders = new Headers(headers);
  if (init.body && !finalHeaders.has('Content-Type')) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  if (auth) {
    const token = getAccessToken();
    if (token) finalHeaders.set('Authorization', `Bearer ${token}`);
  }

  try {
    return await performFetch<T>(path, { ...init, headers: finalHeaders });
  } catch (error) {
    // A response that arrives after logout/login belongs to the old account.
    // It must not refresh, clear tokens, or redirect the new session.
    if (requestEpoch !== authSessionEpoch) throw error;

    const isApiError = error instanceof ApiError;
    const canRefresh =
      isApiError &&
      error.status === 401 &&
      auth &&
      retryOn401 &&
      !isPublicAuthPath(path);

    if (canRefresh) {
      if (!requestRefreshToken) {
        clearAuth();
        redirectToLogin();
        throw error;
      }
      const refreshed = await silentRefreshOnce(requestEpoch, requestRefreshToken);
      if (!refreshed.currentSession || requestEpoch !== authSessionEpoch) {
        throw error;
      }
      if (refreshed.access) {
        return apiFetch<T>(path, { ...options, retryOn401: false });
      }
      clearAuth();
      redirectToLogin();
      throw error;
    }

    // A 403 is a definitive authorization failure. Network errors, timeouts
    // and 5xx responses are deliberately left alone so a cold start or other
    // transient outage never destroys an otherwise valid session.
    if (
      isApiError &&
      error.status === 403 &&
      auth &&
      !isPublicAuthPath(path)
    ) {
      clearAuth();
      redirectToLogin();
    }
    throw error;
  }
}

export async function loginRequest(
  username: string,
  password: string,
): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/login/', {
    method: 'POST',
    auth: false,
    retryOn401: false,
    body: JSON.stringify({ username, password }),
  });
}
