import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  clearAuth,
  getAccessToken,
  getStoredUser,
  loginRequest,
  setStoredUser,
  setTokens,
} from '../api/client';
import { getMe } from '../api/service';
import type { Role, UserPayload } from '../api/types';

interface AuthContextValue {
  user: UserPayload | null;
  booting: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  can: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserPayload | null>(() =>
    getStoredUser<UserPayload>(),
  );
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    let alive = true;
    if (!getAccessToken()) {
      setBooting(false);
      return () => {
        alive = false;
      };
    }
    getMe()
      .then((me) => {
        if (!alive) return;
        setUser(me);
        setStoredUser(me);
      })
      .catch(() => {
        if (!alive) return;
        clearAuth();
        setUser(null);
      })
      .finally(() => {
        if (alive) setBooting(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Re-read the live DB user when the window regains focus so role changes and
  // access revocations show up in navigation without a manual reload.
  useEffect(() => {
    let lastRevalidation = 0;
    const handleFocus = () => {
      if (!getAccessToken()) return;
      const now = Date.now();
      if (now - lastRevalidation < 10_000) return;
      lastRevalidation = now;
      getMe()
        .then((me) => {
          setUser(me);
          setStoredUser(me);
        })
        .catch(() => {
          clearAuth();
          setUser(null);
        });
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const result = await loginRequest(username, password);
    setTokens(result.access, result.refresh);
    setStoredUser(result.user);
    setUser(result.user);
  }, []);

  const logout = useCallback(() => {
    clearAuth();
    setUser(null);
  }, []);

  const can = useCallback(
    (...roles: Role[]) => Boolean(user && roles.includes(user.role)),
    [user],
  );

  const value = useMemo(
    () => ({ user, booting, login, logout, can }),
    [user, booting, login, logout, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}
