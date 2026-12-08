import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Supabase env vars are missing. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
}

// In the browser every auth call goes to our own origin (`/sb/*`, rewritten to
// the Supabase project by next.config.mjs). That keeps sign-in working on
// networks where *.supabase.co is blocked outright. Server-side and CLI code
// still talks to Supabase directly.
function clientUrl(): string {
  if (typeof window !== 'undefined') return `${window.location.origin}/sb`;
  return supabaseUrl;
}

// Storage key is pinned: deriving it from the URL would change between
// environments (project host vs our own host) and silently drop sessions.
const STORAGE_KEY = 'sb-tbsl-auth-token';

// Sessions created before the same-origin proxy were stored under the key
// derived from the project host. Carry them across once so nobody is logged out
// by the switch.
function migrateLegacySession() {
  if (typeof window === 'undefined') return;
  try {
    const legacy = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
    const old = window.localStorage.getItem(legacy);
    if (old && !window.localStorage.getItem(STORAGE_KEY)) {
      window.localStorage.setItem(STORAGE_KEY, old);
    }
  } catch {
    // no legacy key, or storage unavailable — nothing to migrate
  }
}

let _client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (!_client) {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error('Supabase env vars are missing. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
    }
    migrateLegacySession();
    _client = createClient(clientUrl(), supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: STORAGE_KEY,
      },
    });
  }
  return _client;
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    return (getClient() as any)[prop];
  },
});
