create table if not exists public.guestbook (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 24),
  message     text not null check (char_length(btrim(message)) between 1 and 140),
  created_at  timestamptz not null default now()
);

create index if not exists guestbook_created_at_idx on public.guestbook (created_at desc);

alter table public.guestbook enable row level security;

drop policy if exists "guestbook: public read" on public.guestbook;
create policy "guestbook: public read"
  on public.guestbook for select
  to anon, authenticated
  using (true);

drop policy if exists "guestbook: public insert" on public.guestbook;
create policy "guestbook: public insert"
  on public.guestbook for insert
  to anon, authenticated
  with check (
    char_length(btrim(name)) between 1 and 24
    and char_length(btrim(message)) between 1 and 140
  );

-- Visitors can't choose their own id or timestamp.
revoke insert on public.guestbook from anon, authenticated;
grant insert (name, message) on public.guestbook to anon, authenticated;
grant select on public.guestbook to anon, authenticated;

-- Simple global flood guard: at most 20 new notes per minute across all visitors.
create or replace function public.guestbook_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.guestbook where created_at > now() - interval '1 minute') >= 20 then
    raise exception 'rate limit: too many guestbook entries, try again soon';
  end if;
  return new;
end;
$$;

drop trigger if exists guestbook_rate_limit on public.guestbook;
create trigger guestbook_rate_limit
  before insert on public.guestbook
  for each row execute function public.guestbook_rate_limit();

-- Live updates: broadcast inserts over Supabase Realtime.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'guestbook'
  ) then
    alter publication supabase_realtime add table public.guestbook;
  end if;
end $$;
