-- Score library search upgrade (applied 2026-12-09)
--
-- What this adds:
--   1. scores_fold(text)   — lowercase + de-accent + ligature folding, IMMUTABLE
--   2. filename_norm / path_norm generated columns on scores_files
--   3. pg_trgm GIN indexes so substring search on the folded text stays fast
--   4. search_scores(query, limit) — AND-of-tokens, substring, ranked results
--
-- The route (app/api/search/route.ts) calls search_scores over PostgREST with
-- the service role, then applies restricted-folder filtering per requester.
-- The indexer keeps writing only (path, filename, size_bytes); the generated
-- columns recompute on every insert/update/copy.

create extension if not exists pg_trgm with schema extensions;

-- Fold text for searching: lowercase, then strip diacritics and a few
-- multi-character ligatures so "Bartok" finds "Bartók" and "Strauss" finds
-- "Strauß". IMMUTABLE so it can back generated columns.
create or replace function public.scores_fold(input text)
returns text
language sql
immutable
parallel safe
as $$
  select translate(
    replace(
      replace(
        replace(
          replace(
            replace(
              replace(lower(coalesce(input, '')), 'ß', 'ss'),
            'æ', 'ae'),
          'œ', 'oe'),
        'þ', 'th'),
      'ð', 'd'),
    'ı', 'i'),
    'áàâãäåāăąǎȁȃạảấầẩẫậắằẳẵặéèêëēĕėęěȅȇẹẻẽếềểễệíìîïĩīĭįıǐȉȋịỉóòôõöøōŏőǒȍȏọỏơớờởỡợúùûüũūŭůűųǔȕȗụủưứừửữựýÿŷȳỳỵỷỹçćčĉċñńňņśšşșźżžțťţłĺľļďđřŕğģħķĵŵẋḿṕƀ',
    'aaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeiiiiiiiiiiiiiioooooooooooooooooooouuuuuuuuuuuuuuuuuuuuuyyyyyyyycccccnnnnsssszzztttllllddrrgghkjwxmpb'
  );
$$;

alter table public.scores_files
  add column if not exists filename_norm text
  generated always as (public.scores_fold(filename)) stored;

alter table public.scores_files
  add column if not exists path_norm text
  generated always as (public.scores_fold(path)) stored;

create index if not exists scores_files_filename_norm_trgm
  on public.scores_files using gin (filename_norm extensions.gin_trgm_ops);

create index if not exists scores_files_path_norm_trgm
  on public.scores_files using gin (path_norm extensions.gin_trgm_ops);

-- Ranked multi-word search.
--   * The query is folded, split on non-alphanumerics, tokens de-duplicated.
--   * A row must match EVERY token (in filename or path) — that is the "multi
--     word query" behaviour: "mouret rondeau" no longer needs the exact phrase.
--   * Score: filename hit 12, path-only hit 4, word-start in filename +8,
--     first token at the start of the filename +10, exact filename +400,
--     whole-query phrase in filename +80, at a word start +40, in path +25.
--   * Strict pass first. Only when it returns nothing, a relaxed pass allows a
--     token to match a similar word (pg_trgm word_similarity ≥ 0.6, tokens of
--     4+ chars) so a typo or a name variant — "cajkovszkij" for
--     "Csajkovszkij", "Rachmaninoff" for "Rachmaninov" — still finds the piece.
create or replace function public.search_scores(p_query text, p_limit integer default 100)
returns table(path text, filename text, size_bytes bigint, score integer)
language plpgsql
stable
as $$
declare
  v_q text;
  v_tokens text[];
  v_limit integer;
begin
  v_q := trim(regexp_replace(public.scores_fold(p_query), '\s+', ' ', 'g'));
  if v_q is null or v_q = '' then
    return;
  end if;

  select array_agg(t) into v_tokens
  from (
    select distinct t
    from regexp_split_to_table(v_q, '[^a-z0-9]+') as t
    where t <> ''
  ) s;
  if coalesce(array_length(v_tokens, 1), 0) = 0 then
    return;
  end if;

  v_limit := greatest(1, least(coalesce(p_limit, 100), 500));

  -- Pass 1: every token must appear literally in the folded filename or path.
  return query
  with tok as (
    select t, ord
    from unnest(v_tokens) with ordinality as u(t, ord)
  ), scored as (
    select f.id,
           f.path,
           f.filename,
           f.size_bytes,
           f.filename_norm,
           f.path_norm,
           sum(
             (case when f.filename_norm like '%' || k.t || '%' then 12
                   when f.path_norm like '%' || k.t || '%' then 4
                   else 0 end)
             + (case when (' ' || f.filename_norm || ' ') like '% ' || k.t || '%' then 8 else 0 end)
             + (case when k.ord = 1 and f.filename_norm like k.t || '%' then 10 else 0 end)
           ) as token_score
    from public.scores_files f
    cross join tok k
    group by f.id, f.path, f.filename, f.size_bytes, f.filename_norm, f.path_norm
    having count(*) filter (
      where f.filename_norm like '%' || k.t || '%'
         or f.path_norm like '%' || k.t || '%'
    ) = count(*)
  )
  select s.path,
         s.filename,
         s.size_bytes,
         (s.token_score
          + (case when s.filename_norm = v_q then 400 else 0 end)
          + (case when s.filename_norm like '%' || v_q || '%' then 80 else 0 end)
          + (case when (' ' || s.filename_norm || ' ') like '% ' || v_q || '%' then 40 else 0 end)
          + (case when s.path_norm like '%' || v_q || '%' then 25 else 0 end)
         )::integer as score
  from scored s
  order by score desc, length(s.filename), s.path
  limit v_limit;

  if found then
    return;
  end if;

  -- Pass 2: nothing matched literally — allow near-miss words.
  return query
  with tok as (
    select t, ord
    from unnest(v_tokens) with ordinality as u(t, ord)
  ), scored as (
    select f.id,
           f.path,
           f.filename,
           f.size_bytes,
           f.filename_norm,
           f.path_norm,
           sum(
             (case when f.filename_norm like '%' || k.t || '%' then 12
                   when f.path_norm like '%' || k.t || '%' then 4
                   else 0 end)
             + (case when (' ' || f.filename_norm || ' ') like '% ' || k.t || '%' then 8 else 0 end)
           ) as token_score,
           max(case when length(k.t) >= 4
                    then extensions.word_similarity(k.t, f.filename_norm)
                    else 0 end) as best_similarity
    from public.scores_files f
    cross join tok k
    group by f.id, f.path, f.filename, f.size_bytes, f.filename_norm, f.path_norm
    having count(*) filter (
      where f.filename_norm like '%' || k.t || '%'
         or f.path_norm like '%' || k.t || '%'
         or (length(k.t) >= 4
             and extensions.word_similarity(k.t, f.filename_norm) >= 0.6)
    ) = count(*)
  )
  select s.path,
         s.filename,
         s.size_bytes,
         (s.token_score
          + (s.best_similarity * 100)::integer
          + (case when s.filename_norm like '%' || v_q || '%' then 40 else 0 end)
         )::integer as score
  from scored s
  order by score desc, length(s.filename), s.path
  limit v_limit;
end;
$$;

-- Service role only: anon/authenticated must keep going through /api/search so
-- restricted-folder filtering always runs.
revoke all on function public.search_scores(text, integer) from public;
grant execute on function public.search_scores(text, integer) to service_role;
