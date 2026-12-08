/** @type {import('next').NextConfig} */
const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');

const nextConfig = {
  reactStrictMode: true,
  // Auth calls go through our own origin (`/sb/*` -> the Supabase project) so a
  // browser whose network path to *.supabase.co is blocked (Cloudflare deny,
  // ISP/VPN filtering) can still sign in. Server-side clients keep talking to
  // Supabase directly.
  async rewrites() {
    if (!supabaseUrl) return [];
    return [{ source: '/sb/:path*', destination: `${supabaseUrl}/:path*` }];
  },
};

export default nextConfig;
