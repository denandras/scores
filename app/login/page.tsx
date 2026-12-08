"use client";

import { supabase } from "@/lib/supabaseClient";
import { Suspense, useMemo, useState } from "react";
import { styles, theme } from "@/components/ui/theme";
import { useSearchParams } from "next/navigation";

function LoginContent() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const sp = useSearchParams();
  const expired = useMemo(() => (sp?.get('expired') === '1'), [sp]);

  const signInWithGoogle = async () => {
    setError(null);
    setSent(false);
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) throw error;
      // Success redirects away; keep the button disabled until then.
    } catch (e: any) {
      setError(e?.message ?? "Failed to sign in with Google");
      setLoading(false);
    }
  };

  const sendMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSent(false);
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) throw error;
      setSent(true);
    } catch (e: any) {
      setError(e?.message ?? "Failed to send sign-in link");
    } finally {
      setLoading(false);
    }
  };

  return (
  <main style={{ padding: theme.space(8) }}>
      <div style={{ maxWidth: 480, margin: '0 auto' }}>
        <section style={{
          ...styles.card,
          borderRadius: theme.radius.lg,
          boxShadow: theme.shadow.md,
          padding: 24,
        }}>
          <h1 className="tbsl-h1 tbsl-h1-login">Sign in</h1>
          {expired && (
            <div style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid var(--danger-border)',
              background: 'var(--danger-surface)'
            }}>
              <div style={{ fontWeight: 600, color: 'var(--danger)' }}>Your magic link expired</div>
              <div style={{ marginTop: 4, color: theme.color.text }}>Please request a new sign-in link below.</div>
            </div>
          )}
          <p className="tbsl-meta" style={{ margin: '8px 0 0' }}>
            Sign in with your Google account, or request a sign-in link by email.
            Access is limited to accounts that have been provisioned.
          </p>

          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={loading}
            style={{
              ...styles.buttonBase,
              ...styles.buttonPrimary,
              marginTop: 16,
              width: '100%',
              justifyContent: 'center',
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            Continue with Google
          </button>

          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            margin: '18px 0 4px', color: theme.color.muted, fontSize: 13,
          }}>
            <span style={{ flex: 1, height: 1, background: theme.color.border }} />
            or use email
            <span style={{ flex: 1, height: 1, background: theme.color.border }} />
          </div>

          <form onSubmit={sendMagicLink} style={{ marginTop: 16 }}>
            <label htmlFor="email" style={{ fontSize: 13, fontWeight: 600, color: theme.color.text }}>Email</label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="tbsl-input"
              style={{ display: 'block', marginTop: 6 }}
            />
            <button
              type="submit"
              disabled={loading}
              style={{
                ...styles.buttonBase,
                marginTop: 12,
                width: '100%',
                justifyContent: 'center',
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? 'Sending…' : 'Send magic link'}
            </button>
          </form>

          {sent && (
            <p style={{ color: 'var(--success)', marginTop: 12 }}>
              Check your inbox for the sign-in link.
            </p>
          )}

          {error && (
            <p style={{ color: 'var(--danger)', marginTop: 12 }}>{error}</p>
          )}
          <div style={{ marginTop: 16, fontSize: 13, color: theme.color.muted }}>
            One of the largest brass sheet music collections. For academic use only. By using this site, you agree to the
            {' '}<a href="/terms" style={{ color: 'var(--text)', textDecoration: 'underline', textUnderlineOffset: 3 }}>terms of use</a>.
          </div>
        </section>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main style={{ padding: theme.space(8) }}><p style={{ color: theme.color.muted }}>Loading…</p></main>}>
      <LoginContent />
    </Suspense>
  );
}
