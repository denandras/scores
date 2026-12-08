import { getServerSupabase } from "@/lib/server/supabaseServer";
import { getRequesterEmail } from "@/lib/server/restrictedFolderGuard";
import { NextRequest, NextResponse } from "next/server";
import { canAccessRestrictedPathAsync, normalizeS4Path } from "@/lib/folderAccess";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

type IndexRow = { path: string; filename: string; size_bytes: number };

// Ranked search lives in Postgres (db/20261209_search.sql):
//   search_scores(query, limit) folds accents, splits the query into words
//   (all of them must match), ranks filename hits above path hits, and falls
//   back to near-miss words only when the literal pass finds nothing.
// We fetch a few extra rows so the restricted-folder filter below cannot
// starve the visible result list.
const RESULT_LIMIT = 100;
const FETCH_LIMIT = 150;

// scores_files has RLS (authenticated-only). The index is just a public
// filename listing — restricted folders are filtered per-requester below —
// so read it with the service role key server-side. This keeps search working
// for anonymous visitors too (public folders only). If the service key is not
// configured, fall back to the session client.
function getIndexClient(): SupabaseClient | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Last-resort path if the search_scores function is not deployed yet: the old
// single-substring ILIKE. PostgREST filter syntax treats % , ( ) as structure,
// so strip them from the term instead of breaking the request.
function legacyKeyword(keyword: string): string {
  return keyword.replace(/[%,()\\]/g, " ").replace(/\s+/g, " ").trim();
}

async function runSearch(
  client: SupabaseClient,
  keyword: string,
): Promise<{ rows: IndexRow[] | null; error: unknown }> {
  const rpc = await client.rpc("search_scores", { p_query: keyword, p_limit: FETCH_LIMIT });
  if (!rpc.error) {
    return { rows: ((rpc.data || []) as IndexRow[]), error: null };
  }

  console.error("search_scores RPC failed, falling back to ILIKE:", rpc.error.message);
  const term = legacyKeyword(keyword);
  if (!term) return { rows: [], error: null };
  const legacy = await client
    .from("scores_files")
    .select("path, filename, size_bytes")
    .or(`filename.ilike.%${term}%,path.ilike.%${term}%`)
    .order("path")
    .limit(FETCH_LIMIT);
  return { rows: (legacy.data || []) as IndexRow[] | null, error: legacy.error };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const keyword = (searchParams.get("keyword") || "").trim();

  if (keyword === "") {
    return NextResponse.json({ results: [] });
  }

  // Requester identity: Bearer token first (the client sends it from its
  // localStorage session, same as the dashboard does for /api/s4/*), then
  // supabase cookies. Anonymous → null → restricted folders hidden.
  const requesterEmail = await getRequesterEmail(request);

  const indexClient = getIndexClient();
  const queryClient = indexClient ?? (await getServerSupabase());
  const { rows, error } = await runSearch(queryClient, keyword);

  if (error || rows === null) {
    console.error("Search error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }

  // The index stores S3 paths RELATIVE to the scores/ prefix (e.g.
  // "07 Trombone/..."), but restricted_folder_access rules are keyed by the
  // FULL S4 path ("scores/07 Trombone/..."). Prepend the S4 root so rule
  // matching sees the same shape the /api/s4/* routes use.
  const s4Root = (process.env.NEXT_PUBLIC_S4_ROOT || '').trim();
  const visibility = await Promise.all(
    rows.map(async (row) => {
      const normalizedPath = normalizeS4Path(s4Root + (row.path || '').replace(/^\/+/, ''));
      return (await canAccessRestrictedPathAsync(normalizedPath, requesterEmail)) ? row : null;
    })
  );
  const results = visibility
    .filter((row): row is IndexRow => row !== null)
    .slice(0, RESULT_LIMIT);

  return NextResponse.json({ results });
}
