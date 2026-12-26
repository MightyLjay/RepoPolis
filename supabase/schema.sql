-- Everything RepoPolis needs in its database. Run it in the Supabase SQL editor. Running it again is fine: it only
-- adds what's missing, and keeps what's saved.
create table if not exists results (
  key text primary key,                          -- what it is, for example "map:pallets/flask@<commit>"
  data text not null,                            -- the result as JSON, zipped, written as base64
  created_at timestamptz not null default now()
);

-- Nobody can read or write it from a browser. Only our server can, because it uses the secret key.
alter table results enable row level security;

-- Newer projects may not let the API reach a new table by itself. Our server's secret key acts as
-- service_role, which needs these four; the browser keys (anon and authenticated) get nothing.
grant select, insert, update, delete on table results to service_role;
revoke all on table results from anon, authenticated;

-- Keeps all saved maps together under a size, given in bytes. The oldest go first, because a map can always be made
-- again. Answers are never touched: people share links to them. The site calls this after saving a new map.
create or replace function clear_old_maps(most bigint) returns setof text
language sql
set search_path = ''
as $$
  with maps as (
    select key, sum(pg_column_size(data)) over (order by created_at desc, key) as size_so_far
    from public.results
    where key like 'map:%'
  )
  delete from public.results
  using maps
  where results.key = maps.key and maps.size_so_far > most
  returning results.key;
$$;

revoke all on function clear_old_maps(bigint) from public, anon, authenticated;
grant execute on function clear_old_maps(bigint) to service_role;
