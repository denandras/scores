"use client";

import AuthGate from "@/components/AuthGate";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { styles, theme } from "@/components/ui/theme";
import { formatBytes } from "@/lib/format";
import { readJson } from "@/lib/http";
import { ArchiveIcon, ChevronRightIcon, ClockIcon, DownloadIcon, EmptyIcon, FileIcon, FolderIcon, UpIcon } from "@/components/ui/icons";
import { supabase } from "@/lib/supabaseClient";

const _rootEnv = (process.env.NEXT_PUBLIC_S4_ROOT ?? '');
const ROOT = _rootEnv ? (_rootEnv.endsWith('/') ? _rootEnv : _rootEnv + '/') : '';

function normalizePrefixFromQuery(rawPrefix: string, rootPrefix: string): string {
  const normalized = (rawPrefix || '').trim().replace(/^\/+/, '');
  const root = (rootPrefix || '').trim();
  if (!normalized) return root;

  const withSlash = normalized.endsWith('/') ? normalized : `${normalized}/`;
  if (!root) return withSlash;
  if (withSlash.startsWith(root)) return withSlash;
  return `${root}${withSlash}`;
}

function DashboardContent() {
  const searchParams = useSearchParams();
  // Simple S3 browser: list folders/files and navigate prefixes.
  const [prefix, setPrefix] = useState<string>(ROOT);
  const [folders, setFolders] = useState<string[]>([]);
  const [files, setFiles] = useState<Array<{key:string;name:string;size:number;lastModified:string|null}>>([]);
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const loadRequestIdRef = useRef(0);
  const loadAbortControllerRef = useRef<AbortController | null>(null);

  const crumbs = useMemo(() => {
    const relative = prefix.startsWith(ROOT) ? prefix.slice(ROOT.length) : prefix;
    const parts = relative.split('/').filter(Boolean);
    const acc: Array<{name:string; pfx:string}> = [{ name: 'home', pfx: ROOT }];
    let cur = ROOT;
    for (const p of parts) {
      cur = `${cur}${p}/`;
      acc.push({ name: p, pfx: cur });
    }
    return acc;
  }, [prefix]);

  const parentPrefix = useMemo(() => {
    const trimmed = prefix.replace(/\/$/, '');
    const rootTrimmed = ROOT.replace(/\/$/, '');
    if (!trimmed || trimmed === rootTrimmed) return ROOT;
    const i = trimmed.lastIndexOf('/');
    if (i === -1) return ROOT;
    const parent = trimmed.slice(0, i + 1);
    return (ROOT && !parent.startsWith(ROOT)) ? ROOT : parent;
  }, [prefix]);

  const syntheticCount = (prefix !== ROOT ? 1 : 0); // Only Up row when not at root

  const load = async (p: string) => {
    const requestId = ++loadRequestIdRef.current;
    loadAbortControllerRef.current?.abort();
    const controller = new AbortController();
    loadAbortControllerRef.current = controller;

    setLoading(true);
    setStreaming(false);
    setError(null);

    try {
      const allFolders: string[] = [];
      const allFiles: Array<{key:string;name:string;size:number;lastModified:string|null}> = [];
      let token: string | null = null;
      let firstPage = true;

      // Fetch page by page, but render each page as soon as it arrives.
      // A folder with thousands of files used to stay blank until every
      // page had come back; now the first rows appear after one request.
      do {
        const params = new URLSearchParams();
        if (p) params.append('prefix', p);
        if (token) params.append('token', token);

        const qs = params.toString() ? `?${params.toString()}` : '';
        const headers: Record<string, string> = {};
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        const res = await fetch(`/api/s4/list${qs}`, {
          headers,
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) {
          let serverMessage = '';
          try {
            const body = await res.json();
            serverMessage = typeof body?.error === 'string' ? body.error : '';
          } catch {
            serverMessage = '';
          }
          throw new Error(serverMessage ? `List failed (${res.status}): ${serverMessage}` : `List failed: ${res.status}`);
        }
        const data = await readJson<any>(res, 'The library');
        if (!data.ok) throw new Error(data.error || 'list_error');

        if (loadRequestIdRef.current !== requestId) return;
        allFolders.push(...(data.folders || []));
        allFiles.push(...(data.files || []));

        // Sort folders: underscore-first, then alphabetical
        const sortedFolders = allFolders.slice().sort((a: string, b: string) => {
          const an = a.toLowerCase();
          const bn = b.toLowerCase();
          const au = an.startsWith('_');
          const bu = bn.startsWith('_');
          if (au && !bu) return -1;
          if (!au && bu) return 1;
          return an.localeCompare(bn);
        });

        setFolders(sortedFolders);
        setFiles(allFiles.slice());
        if (firstPage) {
          setLoading(false);
          firstPage = false;
        }

        token = data.nextToken || null;
        setStreaming(!!token);
      } while (token);
    } catch (e:any) {
      if (e?.name === 'AbortError') return;
      if (loadRequestIdRef.current !== requestId) return;
      setError(e?.message || 'error');
    } finally {
      if (loadAbortControllerRef.current === controller) {
        loadAbortControllerRef.current = null;
      }
      if (loadRequestIdRef.current === requestId) {
        setLoading(false);
        setStreaming(false);
      }
    }
  };

  useEffect(() => {
    load(prefix);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefix, accessToken]);

  useEffect(() => () => {
    loadAbortControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    const queryPrefix = searchParams.get('prefix') || '';
    const normalized = normalizePrefixFromQuery(queryPrefix, ROOT);
    if (normalized !== prefix) {
      setPrefix(normalized);
      setFolders([]);
      setFiles([]);
      setError(null);
      setLoading(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    let unsub = () => {};

    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setAccessToken(session?.access_token ?? null);

      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        setAccessToken(session?.access_token ?? null);
      });
      unsub = () => sub.subscription.unsubscribe();
    };

    init();
    return () => unsub();
  }, []);

  const go = (p: string) => {
    // Immediately reflect navigation intent
    setPrefix(p);
    // Clear previous content to avoid showing stale rows
    setFolders([]);
    setFiles([]);
    setError(null);
    setLoading(true);
  };
  const getPresignedGetUrl = async (key: string, download: boolean) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    const res = await fetch('/api/s4/presign-get', {
      method: 'POST',
      headers,
      body: JSON.stringify({ key, download }),
    });
    const data = await readJson<any>(res, 'The download link');
    if (!res.ok) throw new Error(`Presign failed: ${res.status}`);
    if (!data.ok || !data.url) throw new Error(data.error || 'presign_error');
    return data.url as string;
  };

  const openFile = async (key: string) => {
    try {
      const url = await getPresignedGetUrl(key, false);
      // Same-tab navigation: iOS Safari blocks window.open() after an async
      // await (no user gesture), which made the Open/Download buttons appear
      // dead on iPads. location.href is always allowed.
      window.location.href = url;
    } catch (e:any) {
      alert(e?.message || 'open_error');
    }
  };

  const download = async (key: string) => {
    try {
      const url = await getPresignedGetUrl(key, true);
      // Same-tab: the attachment Content-Disposition downloads without
      // leaving the dashboard.
      window.location.href = url;
    } catch (e:any) {
      alert(e?.message || 'download_error');
    }
  };

  return (
      <main style={{ padding: "2rem 0" }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' as const }}>
          <div>
            <h1 className="tbsl-h1">The Brass Score Library</h1>
            {(() => {
              const base = 'Upload, browse, and download brass scores.';
              let text: string = base;
              let color: string = theme.color.muted as string;
              if (error) { text = error; color = 'var(--danger)'; }
              else if (loading) { text = 'Loading…'; }
              else if (streaming) { text = `Loading… ${(folders.length + files.length).toLocaleString()} items so far`; }
              return <p className="tbsl-meta" style={{ margin: '6px 0 0', color }}>{text}</p>;
            })()}
          </div>
      </header>

        <section style={{ marginTop: 24 }}>
          <div style={{ ...styles.tableWrap, position: 'relative' }} data-table="dashboard">
            <div className="tbsl-header tbsl-grid">
              <div className="tbsl-h-name">Name</div>
              <div className="tbsl-h-size" style={{ textAlign: 'right' }}>Size</div>
              <div className="tbsl-h-action" style={{ textAlign: 'right' }}>Action</div>
            </div>
            {/* Up row (only if not at root) */}
            {prefix !== ROOT && (
              <div
                className="tbsl-row tbsl-grid"
                style={styles.tableRow}
              >
                <a
                  href="#"
                  onClick={(e)=>{e.preventDefault(); go(parentPrefix);}}
                  className="tbsl-h-name"
                  style={{ ...styles.tableIconAndName, textDecoration: 'none', color: theme.color.text }}
                >
                  <span aria-hidden="true" style={{ display: 'inline-flex', color: theme.color.muted }}><UpIcon size={16} /></span>
                  <span className="tbsl-filename" style={{ color: theme.color.muted }}>Up one level</span>
                </a>
                <div style={{ textAlign: 'right', color: theme.color.muted }}>—</div>
                <div style={{ textAlign: 'right' }}>
                  <a href="#" onClick={(e)=>{e.preventDefault(); go(parentPrefix);}} className="btn-row" style={styles.rowAction} aria-label="Go up one level"><span className="tbsl-action-label">Open</span><span className="tbsl-action-icon"><ChevronRightIcon size={16} /></span></a>
                </div>
              </div>
            )}

            {loading && (
              <div
                className="tbsl-row tbsl-grid"
                style={styles.tableRow}
              >
                <div style={{ ...styles.tableIconAndName, color: theme.color.muted }}>
                  <span aria-hidden="true" style={{ display: 'inline-flex' }}><ClockIcon size={16} /></span>
                  <span>Loading folder…</span>
                </div>
                <div style={{ textAlign: 'right', color: theme.color.muted }}>—</div>
                <div style={{ textAlign: 'right', color: theme.color.muted }}>—</div>
              </div>
            )}

            {folders.map((f, idx) => (
              <div
                key={f}
                className="tbsl-row tbsl-grid"
                style={styles.tableRow}
                data-last-folder={idx === folders.length - 1 ? 'true' : undefined}
              >
                <a
                  href="#"
                  onClick={(e)=>{e.preventDefault(); go(prefix + f);}}
                  className="tbsl-h-name"
                  style={{ ...styles.tableIconAndName, textDecoration: 'none', color: theme.color.text }}
                >
                  <span aria-hidden="true" style={{ display: 'inline-flex', color: theme.color.accent }}><FolderIcon size={16} /></span>
                  <span className="tbsl-filename" style={{ fontWeight: 600 }}>
                    {f.replace(/\/$/, '')}
                  </span>
                </a>
                <div className="tbsl-num tbsl-h-size" style={{ textAlign: 'right', color: theme.color.muted }}>—</div>
                <div className="tbsl-h-action" style={{ textAlign: 'right' }}>
                  <a href="#" onClick={(e)=>{e.preventDefault(); go(prefix + f);}} className="btn-row" style={styles.rowAction} aria-label={`Open ${f.replace(/\/$/, '')}`}><span className="tbsl-action-label">Open</span><span className="tbsl-action-icon"><ChevronRightIcon size={16} /></span></a>
                </div>
              </div>
            ))}

            {files.map((f, idx) => (
              <div
                key={f.key}
                className="tbsl-row tbsl-grid"
                style={styles.tableRow}
              >
                <a
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    openFile(f.key);
                  }}
                  className="tbsl-h-name"
                  style={{ ...styles.tableIconAndName, textDecoration: 'none', color: theme.color.text }}
                >
                  <span aria-hidden="true" style={{ display: 'inline-flex', color: theme.color.muted }}>
                    {f.name.toLowerCase().endsWith('.zip') ? <ArchiveIcon size={16} /> : <FileIcon size={16} />}
                  </span>
                  <span className="tbsl-filename">{f.name}</span>
                </a>
                <div className="tbsl-num tbsl-h-size" style={{ textAlign: 'right', color: theme.color.muted }}>{formatBytes(f.size)}</div>
                <div className="tbsl-h-action" style={{ textAlign: 'right' }}>
                  <a
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      download(f.key);
                    }}
                    className="btn-row"
                    style={styles.rowAction}
                    aria-label={`Download ${f.name}`}
                  >
                    <span className="tbsl-action-label">Download</span>
                    <span className="tbsl-action-icon"><DownloadIcon size={16} /></span>
                  </a>
                </div>
              </div>
            ))}
          </div>
          {!loading && folders.length === 0 && files.length === 0 && !error && (
            <div style={styles.emptyState}>
              <EmptyIcon size={24} />
              <div className="tbsl-h2">Nothing in this folder</div>
              <div className="tbsl-meta">Upload a score, or go back up a level.</div>
            </div>
          )}
          {/* No search UI */}
        </section>
      </main>
  );
}

export default function DashboardPage() {
  return (
    <AuthGate>
      <Suspense fallback={<main style={{ padding: "2rem 0" }}><p style={{ color: theme.color.muted, padding: 16 }}>Loading…</p></main>}>
        <DashboardContent />
      </Suspense>
    </AuthGate>
  );
}
