-- Step 5: photos.

-- A private bucket: files can only be opened through short-lived links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5 * 1024 * 1024, array['image/jpeg']);

create table public.photos (
  id uuid primary key,                           -- made on the device
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_id uuid not null references public.entries (id) on delete cascade,
  path text not null unique generated always as (user_id::text || '/' || id::text || '.jpg') stored,
  width integer not null,
  height integer not null,
  created_at timestamptz not null default now()
);
create index photos_of_entry on public.photos (entry_id, created_at);

alter table public.photos enable row level security;
grant select, delete on public.photos to authenticated;
grant insert (id, entry_id, width, height) on public.photos to authenticated;

create policy "Read own photos" on public.photos
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Add own photos" on public.photos
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Delete own photos" on public.photos
  for delete to authenticated using (user_id = (select auth.uid()));

create function private.check_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Locking the entry makes photos added at the same moment count one by one.
  perform 1 from public.entries where id = new.entry_id and user_id = new.user_id for update;
  if not found then
    raise exception 'entry_not_found';
  end if;
  if exists (select 1 from public.photos where id = new.id) then
    return new;   -- A repeat. The primary key turns it away.
  end if;
  if (select count(*) from public.photos where entry_id = new.entry_id) >= 4 then
    raise exception 'too_many_photos';
  end if;
  return new;
end;
$$;

create trigger check_photo
  before insert on public.photos
  for each row execute function private.check_photo();

-- FILES ----------------------------------------------------------------------

-- Each person's files are in a folder named after their id. A file can only be
-- added if its row exists, so there are never files nobody knows about.
create policy "Read own photo files" on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Add own photo files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.photos where path = name and user_id = (select auth.uid()))
  );
create policy "Delete own photo files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Deleting a row can't delete its file, so the path is noted here. The app
-- deletes the file itself, and the scheduled job clears anything it missed.
create table private.files_to_remove (
  path text primary key,
  added_at timestamptz not null default now()
);
alter table private.files_to_remove enable row level security;

create function private.note_removed_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.files_to_remove (path) values (old.path) on conflict do nothing;
  return old;
end;
$$;

create trigger note_removed_photo
  after delete on public.photos
  for each row execute function private.note_removed_photo();

create function public.list_files_to_remove() returns setof text
language sql stable security definer set search_path = '' as $$
  select path from private.files_to_remove order by added_at limit 100;
$$;

create function public.forget_removed_files(p_paths text[]) returns void
language sql security definer set search_path = '' as $$
  delete from private.files_to_remove where path = any (p_paths);
$$;

revoke execute on function public.list_files_to_remove, public.forget_removed_files
  from public, anon, authenticated;
grant execute on function public.list_files_to_remove, public.forget_removed_files to service_role;

-- The every-minute job now also wakes up when there are files to clear.
create or replace function private.has_something_to_send() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.letter_contents where open_at <= now() and not is_announced)
    or exists (select 1 from public.reminders where next_at <= now())
    or exists (select 1 from public.deliveries
      where status in ('waiting', 'sending') and next_try_at <= now())
    or exists (select 1 from private.files_to_remove);
$$;
