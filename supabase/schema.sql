-- The one table RepoPolis needs. Run this once in the Supabase SQL editor.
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
