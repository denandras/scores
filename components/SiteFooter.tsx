import { HeartIcon } from "@/components/ui/icons";

export default function SiteFooter() {
  return (
    <footer style={{
      borderTop: '1px solid var(--header-border, rgba(47,36,25,0.08))',
      marginTop: 'auto',
      background: 'var(--footer-1, rgba(246,232,212,0.55))',
    }}>
      <div style={{
        maxWidth: 1200,
        margin: '0 auto',
        padding: '16px clamp(16px, 4vw, 32px) 20px',
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--muted, #6f5c48)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        flexWrap: 'wrap',
      }}>
        <span>© {new Date().getFullYear()} The Brass Score Library</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span className="tbsl-heart" aria-hidden="true" style={{ display: 'inline-flex', color: 'var(--accent, #b9602a)' }}>
            <HeartIcon size={12} />
          </span>
          <span>Made with love</span>
        </span>
      </div>
      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          .tbsl-heart { animation: tbsl-heart 1.6s ease-in-out infinite; transform-origin: center; }
        }
        @keyframes tbsl-heart {
          0%, 100% { transform: scale(1); }
          10% { transform: scale(1.08); }
          20% { transform: scale(1); }
          30% { transform: scale(1.08); }
          40% { transform: scale(1); }
        }
      `}</style>
    </footer>
  );
}
