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
import SeasonSnow from "@/components/SeasonSnow";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable}`} suppressHydrationWarning>
      <head>
        {/* Winter edition switch. Parser-blocking and first in <head> so the
            attribute exists before the first paint — a useEffect version paints
            the summer theme first and swaps a frame later. The date is the
            visitor's own clock; 1 Feb simply falls through and the edition is
            gone with no deploy. Preview: ?season=winter | ?season=off. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var e=document.documentElement,s=sessionStorage," +
              "q=new URLSearchParams(location.search).get('season'),d=new Date()," +
              "m=d.getMonth(),w=(m===11||m===0);" +
              "if(q){w=q==='winter';s.setItem('tbsl-season',w?'winter':'off');}" +
              "else if(s.getItem('tbsl-season')==='winter'){w=true;}" +
              "else if(s.getItem('tbsl-season')==='off'){w=false;}" +
              "if(w){e.setAttribute('data-season','winter');}}catch(_){}})();"
          }}
        />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=2.0, viewport-fit=cover" />
      </head>
      <body style={{
        margin: 0,
        minHeight: '100svh',
        display: 'flex',
        flexDirection: 'column',
      }}>
        <SeasonSnow />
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
