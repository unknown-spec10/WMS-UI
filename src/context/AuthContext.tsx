import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiError,
  advanceAuthSessionEpoch,
  clearAuth,
  getAccessToken,
  getRefreshToken,
  getStoredUser,
  loginRequest,
  setStoredUser,
  setTokens,
} from '../api/client';
import { errorMessage, getMe } from '../api/service';
import type { Role, UserPayload } from '../api/types';

interface AuthContextValue {
  user: UserPayload | null;
  booting: boolean;
  authError: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  retryAuth: () => void;
  can: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isDefinitiveSessionError(error: unknown): boolean {
  return (
    error instanceof ApiError && (error.status === 401 || error.status === 403)
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Synchronous cleanup: a cached user with no token at all must never let
  // ProtectedRoute render protected UI, even for a single frame.
  const [user, setUser] = useState<UserPayload | null>(() => {
    const stored = getStoredUser<UserPayload>();
    if (stored && !getAccessToken() && !getRefreshToken()) {
      clearAuth();
      return null;
    }
    return stored;
  });
  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const authGenRef = useRef(0);
  const revalidationSeqRef = useRef(0);

  /** Re-read the live DB user; only definitive 401/403 end the session. */
  const revalidate = useCallback(async () => {
    if (!getAccessToken()) return;
    const generation = authGenRef.current;
    const requestSeq = ++revalidationSeqRef.current;
    const isCurrentSession = () =>
      generation === authGenRef.current && requestSeq === revalidationSeqRef.current;
    const hasSessionToken = () => Boolean(getAccessToken() || getRefreshToken());

    try {
      const me = await getMe();
      if (!isCurrentSession()) return;
      if (!hasSessionToken()) {
        clearAuth();
        setUser(null);
        setAuthError(null);
        return;
      }
      setUser(me);
      setStoredUser(me);
      setAuthError(null);
    } catch (caught) {
      if (!isCurrentSession()) return;
      if (!hasSessionToken()) {
        clearAuth();
        setUser(null);
        setAuthError(null);
      } else if (isDefinitiveSessionError(caught)) {
        clearAuth();
        setUser(null);
        setAuthError(null);
      } else {
        // Network failure, timeout or 5xx: keep tokens and the cached user.
        setAuthError(errorMessage(caught));
      }
    }
  }, []);

  useEffect(() => {
    if (!getAccessToken()) {
      setBooting(false);
      return;
    }
    void revalidate().finally(() => setBooting(false));
  }, [revalidate]);

  // Re-read the live DB user when the window regains focus so role changes and
  // access revocations show up in navigation without a manual reload.
  useEffect(() => {
    let lastRevalidation = 0;
    const handleFocus = () => {
      if (!getAccessToken()) return;
      const now = Date.now();
      if (now - lastRevalidation < 10_000) return;
      lastRevalidation = now;
      void revalidate();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [revalidate]);

  const login = useCallback(async (username: string, password: string) => {
    const result = await loginRequest(username, password);
    authGenRef.current += 1;
    advanceAuthSessionEpoch();
    setTokens(result.access, result.refresh);
    setStoredUser(result.user);
    setUser(result.user);
    setAuthError(null);
  }, []);

  const logout = useCallback(() => {
    authGenRef.current += 1;
    advanceAuthSessionEpoch();
    clearAuth();
    setUser(null);
    setAuthError(null);
  }, []);

  const can = useCallback(
    (...roles: Role[]) => Boolean(user && roles.includes(user.role)),
    [user],
  );

  const value = useMemo(
    () => ({
      user,
      booting,
      authError,
      login,
      logout,
      retryAuth: revalidate,
      can,
    }),
    [user, booting, authError, login, logout, revalidate, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}
