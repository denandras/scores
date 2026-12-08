import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

// In Server Components we can only READ cookies.
export async function getServerSupabase() {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
      },
    }
  );

  return supabase;
}

/**
 * Service-role client for server-only reads that must bypass RLS
 * (e.g. resolving which folders a signed-in user may open).
 */
export function getServiceSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

/**
 * Guard for every route that can WRITE to the score library.
 *
 * Before this existed, POST /api/s4/upload executed a server-side PutObject
 * and POST /api/s4/presign minted signed PUT URLs for anonymous callers — the
 * library was writable by anyone who found the endpoint. Uploads now require a
 * signed-in, allow-listed user (`allowed_users` / `scores_files` ownership is
 * the existing model for reads).
 *
 * Returns `{ user }` on success or `{ response }` with a ready-made error.
 */
export async function requireUploadAuth(): Promise<
  | { user: { id: string; email?: string }; response: null }
  | { user: null; response: Response }
> {
  const supabase = await getServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      user: null,
      response: Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 }),
    };
  }

  // Optional hard allow-list. When UPLOAD_ALLOWED_EMAILS is unset, any
  // authenticated user may upload (the historical behaviour, minus anon).
  const allow = (process.env.UPLOAD_ALLOWED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (allow.length > 0) {
    const email = (user.email || '').toLowerCase();
    if (!allow.includes(email)) {
      return {
        user: null,
        response: Response.json({ error: 'Ehhez nincs jogosultságod.' }, { status: 403 }),
      };
    }
  }

  return { user: { id: user.id, email: user.email ?? undefined }, response: null };
}
