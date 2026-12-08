"use client";

import AuthGate from "@/components/AuthGate";
import { Suspense, useState } from "react";
import { styles, theme } from "@/components/ui/theme";
import { formatBytes } from "@/lib/format";
import { readJson } from "@/lib/http";
import { ArchiveIcon, EmptyIcon, FileIcon, FolderIcon, SearchIcon } from "@/components/ui/icons";

type SearchResult = {
  path: string;
  filename: string;
  size_bytes: number;
};

const _s4Root = (process.env.NEXT_PUBLIC_S4_ROOT || '').trim();
const S4_ROOT_PREFIX = _s4Root ? (_s4Root.endsWith('/') ? _s4Root : _s4Root + '/') : '';

// Send the logged-in user's access token so the server can identify the
// requester (restricted-folder visibility). Same pattern as the dashboard
// uses for /api/s4/* calls. Anonymous → no header → restricted hidden.
async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    const { supabase } = await import("@/lib/supabaseClient");
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) return { Authorization: `Bearer ${session.access_token}` };
  } catch {
    // ignore — anonymous search
  }
  return {};
}

function normalizePath(value: string): string {
  return (value || '').trim().replace(/^\/+/, '');
}

function ensureTrailingSlash(value: string): string {
  return value.endsWith('/') ? value : `${value}/`;
}

function isFolderResult(row: SearchResult): boolean {
  const path = normalizePath(row.path);
  return row.size_bytes <= 0 || path.endsWith('/');
}

function getFolderPrefix(row: SearchResult): string {
  const path = normalizePath(row.path);
  if (!path) return '';
  return ensureTrailingSlash(path);
}

function getFileKey(row: SearchResult): string {
  const path = normalizePath(row.path);
  const filename = (row.filename || '').trim();

  let key: string;
  if (!path) key = filename;
  else if (!filename) key = path;
  else {
    const pathLower = path.toLowerCase();
    const filenameLower = filename.toLowerCase();
    if (pathLower === filenameLower || pathLower.endsWith(`/${filenameLower}`)) {
      key = path;
    } else if (path.endsWith('/')) {
      key = `${path}${filename}`;
    } else {
      key = `${path}/${filename}`;
    }
  }

  // Prepend the S3 root prefix (e.g. "tb1/") if not already present.
  // scores_files.path stores paths without the root prefix, but the actual
  // S3 object keys include it.
  if (S4_ROOT_PREFIX && !key.startsWith(S4_ROOT_PREFIX)) {
    key = `${S4_ROOT_PREFIX}${key}`;
  }

  return key;
}

function getResultHref(row: SearchResult): string {
  if (isFolderResult(row)) {
    const prefix = getFolderPrefix(row);
    return `/dashboard?prefix=${encodeURIComponent(prefix)}`;
  }
  const key = getFileKey(row);
  return `/api/s4/view?key=${encodeURIComponent(key)}`;
}

function SearchContent() {
  const [keyword, setKeyword] = useState<string>("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const search = async (k: string) => {
    const trimmed = k.trim();
    if (!trimmed || trimmed.length < 2) {
      setResults([]);
      setHasSearched(false);
      return;
    }
    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const res = await fetch(`/api/search?keyword=${encodeURIComponent(trimmed)}`, {
        headers: await getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`Search failed: ${res.status}`);
      const data = await readJson<any>(res, 'Search');
      if (data.error) throw new Error(data.error);
      const rows: SearchResult[] = data.results || [];
      setResults(rows);
    } catch (e: any) {
      setError(e?.message || 'error');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    search(keyword);
  };

  return (
    <main style={{ padding: "2rem 0" }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' as const }}>
        <div>
          <h1 className="tbsl-h1">Search Scores</h1>
          {(() => {
            let text: string;
            let color: string = theme.color.muted as string;
            if (error) { text = 'Search is currently unavailable — the database may be unreachable'; color = 'var(--danger)'; }
            else if (loading) { text = 'Searching…'; }
            else if (results.length > 0) { text = `Found ${results.length}${results.length === 100 ? '+' : ''} result${results.length === 1 ? '' : 's'}`; }
            else if (hasSearched && keyword.trim()) { text = 'No results found'; }
            else if (keyword.trim() && keyword.trim().length < 2) { text = 'Enter at least 2 characters to search'; }
            else { text = 'Every word must match. Accents and punctuation are ignored.'; }
            return <p className="tbsl-meta" style={{ margin: '6px 0 0', color }}>{text}</p>;
          })()}
        </div>
      </header>

      <form onSubmit={handleSubmit} style={{ marginTop: 24, display: 'flex', gap: 8, alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <span aria-hidden="true" style={{
            position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
            display: 'inline-flex', color: 'var(--placeholder)',
          }}>
            <SearchIcon size={16} />
          </span>
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Composer, piece, part — several words are fine"
            className="tbsl-input"
            style={{ height: 44, paddingLeft: 38 }}
          />
        </div>
        <button
          type="submit"
          className="btn btn-secondary"
          disabled={loading}
        >
          Search
        </button>
      </form>

      {hasSearched && (
        <section style={{ marginTop: 16 }}>
          <div style={{ ...styles.tableWrap }} data-table="search">
            <div className="tbsl-header tbsl-grid">
              <div className="tbsl-h-name">Name</div>
              <div className="tbsl-h-path tbsl-header-path">Path</div>
              <div className="tbsl-h-size" style={{ textAlign: 'right' }}>Size</div>
            </div>

            {results.map((r, idx) => {
              const isFolder = isFolderResult(r);
              const href = getResultHref(r);
              return (
                <div
                  key={`${r.path}-${idx}`}
                  className="tbsl-row tbsl-grid"
                  style={styles.tableRow}
                >
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tbsl-h-name"
                    style={{ ...styles.tableIconAndName, textDecoration: 'none', color: theme.color.text }}
                    title={isFolder ? 'Open folder in library' : 'Open file'}
                  >
                    <span aria-hidden="true" style={{ display: 'inline-flex', color: isFolder ? theme.color.accent : theme.color.muted }}>
                      {isFolder ? <FolderIcon size={16} /> : (r.filename.toLowerCase().endsWith('.zip') ? <ArchiveIcon size={16} /> : <FileIcon size={16} />)}
                    </span>
                    <span className="tbsl-filename">{r.filename}</span>
                  </a>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tbsl-h-path tbsl-filename"
                    style={{ color: theme.color.muted, fontSize: 13 }}
                    title={r.path}
                  >
                    {r.path}
                  </a>
                  <div className="tbsl-num tbsl-h-size" style={{ textAlign: 'right', color: theme.color.muted }}>{isFolder ? '—' : formatBytes(r.size_bytes)}</div>
                </div>
              );
            })}
          </div>
          {!loading && results.length === 0 && keyword.trim() && !error && (
            <div style={styles.emptyState}>
              <EmptyIcon size={24} />
              <div className="tbsl-h2">No scores matched</div>
              <div className="tbsl-meta">Try fewer words, a composer surname, or a different spelling.</div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}

export default function SearchPage() {
  return (
    <AuthGate>
      <Suspense fallback={<main style={{ padding: "2rem 0" }}><p style={{ color: theme.color.muted, padding: 16 }}>Loading…</p></main>}>
        <SearchContent />
      </Suspense>
    </AuthGate>
  );
}