import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { supabaseSignIn, supabaseSignOut } from './supabaseService';
import { isAuthorizedAdminUser, isValidAdminSessionToken } from './utils/securityGuard';

type AdminAuthState = {
  adminToken: string | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AdminAuthState | null>(null);
const KEY = 'playgolf.admin_token';
const TOKEN_KEY = 'playgolf.token';

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const t = localStorage.getItem(KEY) || localStorage.getItem(TOKEN_KEY);
      if (t && isValidAdminSessionToken(t)) {
        setAdminToken(t);
      } else {
        localStorage.removeItem(KEY);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await supabaseSignIn(email, password);
    if (!isAuthorizedAdminUser(res.user.email, res.user.role)) {
      await supabaseSignOut();
      throw new Error('Access denied: Staff or Administrator credentials required.');
    }
    const tok = res.session?.access_token || '';
    localStorage.setItem(KEY, tok);
    localStorage.setItem(TOKEN_KEY, tok);
    setAdminToken(tok);
  }, []);

  const signOut = useCallback(async () => {
    await supabaseSignOut();
    localStorage.removeItem(KEY);
    localStorage.removeItem(TOKEN_KEY);
    setAdminToken(null);
  }, []);

  const value = useMemo(() => ({ adminToken, loading, signIn, signOut }), [adminToken, loading, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAdminAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAdminAuth must be used within AdminAuthProvider');
  return ctx;
}
