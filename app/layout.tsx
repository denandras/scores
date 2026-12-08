import './globals.css';
import { Bitter, Familjen_Grotesk } from 'next/font/google';

export const metadata = {
  title: 'TBSL — The Brass Score Library',
  description: 'A clean, modern library for uploading, browsing, and downloading brass scores.'
};

// Display face for the title and the masthead. A slab: even stroke, no hairline
// to vanish at 36px — the didone was rejected twice for exactly that.
const display = Bitter({
  subsets: ['latin'],
  display: 'swap',
  preload: true,
  adjustFontFallback: true,
  variable: '--font-tbsl-display',
  fallback: ['Rockwell', 'Roboto Slab', 'Georgia', 'serif'],
});

// UI face: a neo-grotesque that holds at 13px in a 1700-row table and ships
// real tabular figures for the size column.
const ui = Familjen_Grotesk({
  subsets: ['latin'],
  display: 'swap',
  preload: true,
  adjustFontFallback: true,
  variable: '--font-tbsl-ui',
  fallback: ['-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
});

import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable}`}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=2.0, viewport-fit=cover" />
      </head>
      <body style={{
        margin: 0,
        minHeight: '100svh',
        display: 'flex',
        flexDirection: 'column',
      }}>
        <SiteHeader />
        <div style={{ flex: 1 }}>
          <div style={{ maxWidth: 1200, margin: '0 auto', padding: '28px clamp(16px, 4vw, 32px) 40px' }}>
            {children}
          </div>
        </div>
        <SiteFooter />
      </body>
    </html>
  );
}
