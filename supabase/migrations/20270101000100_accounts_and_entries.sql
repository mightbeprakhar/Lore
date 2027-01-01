-- Step 1: accounts and entries.

-- Start with everything closed. Each table and function below is opened on purpose.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

-- Helpers that the API can't call directly.
create schema private;
revoke all on schema private from public;


-- PROFILES -------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  time_zone text not null default 'UTC',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
grant select, update (time_zone) on public.profiles to authenticated;

create policy "Read own profile" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Change own profile" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create function private.is_time_zone(zone text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = zone);
$$;

create function private.check_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_time_zone(new.time_zone) then
    raise exception 'unknown_time_zone';
  end if;
  return new;
end;
$$;

create trigger check_profile
  before insert or update of time_zone on public.profiles
  for each row execute function private.check_profile();

-- Every new account gets a profile, using the time zone the browser sent.
create function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  zone text := new.raw_user_meta_data ->> 'time_zone';
begin
  insert into public.profiles (user_id, time_zone)
  values (new.id, case when private.is_time_zone(zone) then zone else 'UTC' end);
  return new;
end;
$$;

create trigger create_profile
  after insert on auth.users
  for each row execute function private.create_profile();

-- Today's date where this person lives.
create function private.today_for(person uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce(
    (select time_zone from public.profiles where user_id = person), 'UTC'
  ))::date;
$$;


-- ENTRIES --------------------------------------------------------------------

create table public.entries (
  id uuid primary key,                              -- made on the device
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_date date not null,                         -- the day it is about
  body text not null default '',
  written_at timestamptz not null default now(),    -- when it was started
  updated_at timestamptz not null default now(),
  revision uuid not null                            -- changes with every save
);

create index entries_newest_first
  on public.entries (user_id, entry_date desc, written_at desc, id desc);

alter table public.entries enable row level security;
grant select, delete on public.entries to authenticated;
grant insert (id, entry_date, body, written_at, revision) on public.entries to authenticated;
grant update (entry_date, body, revision, updated_at) on public.entries to authenticated;

create policy "Read own entries" on public.entries
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Add own entries" on public.entries
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Change own entries" on public.entries
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "Delete own entries" on public.entries
  for delete to authenticated using (user_id = (select auth.uid()));

-- These rules are a trigger and not check constraints, because Postgres writes
-- the whole failing row (diary text included) to its log when a constraint fails.
create function private.check_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.entry_date is null or new.body is null or new.revision is null then
    raise exception 'missing_value';
  end if;
  if octet_length(new.body) > 1000000 then
    raise exception 'too_long';
  end if;
  if (tg_op = 'INSERT' or new.entry_date is distinct from old.entry_date)
    and new.entry_date > private.today_for(new.user_id) then
    raise exception 'future_date';
  end if;
  new.written_at := least(coalesce(new.written_at, now()), now());
  return new;
end;
$$;

create trigger check_entry
  before insert or update on public.entries
  for each row execute function private.check_entry();

-- Saves an entry, and is safe to call again with the same values.
-- p_base_revisions lists the revisions this device knows its text is built on.
-- If the saved entry is at some other revision, another device changed it, so
-- nothing is overwritten and the app keeps both versions.
create function public.save_entry(
  p_id uuid,
  p_entry_date date,
  p_body text,
  p_written_at timestamptz,
  p_revision uuid,
  p_base_revisions uuid[]
) returns text
language plpgsql security invoker set search_path = '' as $$
begin
  -- Two tries, because the same new entry can arrive twice at the same moment.
  -- The slower one fails to insert, then finds the row on its second look.
  for try in 1..2 loop
    update public.entries
    set entry_date = p_entry_date, body = p_body, revision = p_revision, updated_at = now()
    where id = p_id and (revision = p_revision or revision = any (p_base_revisions));
    if found then
      return 'saved';
    end if;

    insert into public.entries (id, entry_date, body, written_at, revision)
    values (p_id, p_entry_date, p_body, p_written_at, p_revision)
    on conflict (id) do nothing;
    if found then
      return 'saved';
    end if;
  end loop;
  return 'conflict';
end;
$$;

revoke execute on function public.save_entry from public, anon;
grant execute on function public.save_entry to authenticated;
