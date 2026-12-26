import { createClient } from '@supabase/supabase-js';

const PASSWORD_RECOVERY_FLAG_KEY = 'playgolf.password_recovery_pending';
const EMAIL_CONFIRMED_FLAG_KEY = 'playgolf.email_confirmed_callback';
export const REMEMBER_ME_KEY = 'playgolf.remember_me_v1';

export function getRememberMePreference(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    return localStorage.getItem(REMEMBER_ME_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setRememberMePreference(remember: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(REMEMBER_ME_KEY, remember ? '1' : '0');
  } catch {
    /* ignore storage errors */
  }
}

const authStorage = {
  getItem: (key: string): string | null => {
    try {
      if (getRememberMePreference()) {
        return localStorage.getItem(key) ?? sessionStorage.getItem(key);
      }
      return sessionStorage.getItem(key) ?? localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      if (getRememberMePreference()) {
        localStorage.setItem(key, value);
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, value);
        localStorage.removeItem(key);
      }
    } catch {
      /* ignore storage errors */
    }
  },
  removeItem: (key: string): void => {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      /* ignore storage errors */
    }
  },
};

function detectRecoveryInCurrentUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  const pathname = window.location.pathname || '';
  return (
    hash.includes('type=recovery') ||
    search.includes('type=recovery') ||
    search.includes('mode=recovery') ||
    pathname === '/reset-password'
  );
}

function detectEmailConfirmInCurrentUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  return (
    hash.includes('type=signup') ||
    hash.includes('type=email') ||
    search.includes('type=signup') ||
    search.includes('type=email')
  );
}

// Capture password-recovery or email-confirmation redirect BEFORE createClient parses and strips window.location.hash
if (detectRecoveryInCurrentUrl()) {
  try {
    sessionStorage.setItem(PASSWORD_RECOVERY_FLAG_KEY, '1');
  } catch {
    /* ignore storage errors */
  }
} else if (detectEmailConfirmInCurrentUrl()) {
  try {
    sessionStorage.setItem(EMAIL_CONFIRMED_FLAG_KEY, '1');
  } catch {
    /* ignore storage errors */
  }
}

export function consumeEmailConfirmedCallback(): boolean {
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(EMAIL_CONFIRMED_FLAG_KEY) === '1') {
      sessionStorage.removeItem(EMAIL_CONFIRMED_FLAG_KEY);
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function isPasswordRecoveryPending(): boolean {
  if (detectRecoveryInCurrentUrl()) return true;
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(PASSWORD_RECOVERY_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearPasswordRecoveryPending(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(PASSWORD_RECOVERY_FLAG_KEY);
    }
  } catch {
    /* ignore */
  }
}

const getEnv = (key: string, legacyKey: string) => {
  if (import.meta.env && import.meta.env[key]) return import.meta.env[key];
  if (typeof globalThis !== 'undefined' && (globalThis as any).process?.env?.[legacyKey]) {
    return (globalThis as any).process.env[legacyKey];
  }
  return '';
};

const supabaseUrl =
  getEnv('VITE_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_URL') ||
  'https://iddgdhxvvnjhimcpydtm.supabase.co';

const supabaseAnonKey =
  getEnv('VITE_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_SUPABASE_ANON_KEY') ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlkZGdkaHh2dm5qaGltY3B5ZHRtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2NDkwMTUsImV4cCI6MjA5NzIyNTAxNX0.1KPMwS3_bF2g4pUcR0uSgsmBkHJFjDS17nDM39dY9I8';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: authStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    // Bypass browser navigator.locks queue contention that can stall signInWithPassword
    lock: async <R>(_name: string, _acquireTimeout: number, fn: () => Promise<R>): Promise<R> => {
      return await fn();
    },
  },
  global: {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url || '';
      const isAuthEndpoint = urlStr.includes('/auth/v1/');
      // Allow up to 8s for Supabase Auth (signUp bcrypt + email dispatch) and 6s for PostgREST queries
      const timeoutMs = isAuthEndpoint ? 8000 : 6000;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(input, {
          ...init,
          signal: init?.signal || controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    },
  },
});

// Listen globally at module initialization so PASSWORD_RECOVERY is never missed before <Login /> mounts
supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') {
    try {
      sessionStorage.setItem(PASSWORD_RECOVERY_FLAG_KEY, '1');
    } catch {
      /* ignore */
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('playgolf-password-recovery'));
    }
  }
});
