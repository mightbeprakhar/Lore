-- Step 3: letters to the future.
--
-- A letter is split in two. "letters" holds what its owner may always see.
-- "letter_contents" holds the text and the real open date, and the database
-- itself refuses to show that row between locking and opening.
-- Nobody can write to either table directly. All changes go through the
-- functions below, which check the owner.

-- Development switches. Only supabase/seed.sql fills this in, and that file
-- runs on the local database only.
create table private.settings (
  name text primary key,
  is_on boolean not null
);
alter table private.settings enable row level security;

alter table public.profiles
  add column birth_month smallint,
  add column birth_day smallint;

create table public.letters (
  id uuid primary key,                          -- made on the device
  user_id uuid not null references auth.users (id) on delete cascade,
  is_locked boolean not null default false,
  is_surprise boolean not null default false,
  shown_open_at timestamptz,                    -- stays empty for a surprise
  every_year boolean not null default false,
  locked_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index letters_of_person on public.letters (user_id);

create table public.letter_contents (
  letter_id uuid primary key references public.letters (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  revision uuid not null,
  updated_at timestamptz not null default now(),
  planned_on date,                              -- a suggestion, only used by drafts
  is_leap_day boolean not null default false,   -- belongs to 29 February
  open_on date,
  open_at timestamptz                           -- empty while it is a draft
);
create index letter_contents_by_opening on public.letter_contents (open_at);

create table public.letter_replies (
  letter_id uuid primary key references public.letters (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  revision uuid not null,
  written_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.letters enable row level security;
alter table public.letter_contents enable row level security;
alter table public.letter_replies enable row level security;

grant select, delete on public.letters to authenticated;
grant select on public.letter_contents, public.letter_replies to authenticated;

create policy "Read own letters" on public.letters
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Delete own letters" on public.letters
  for delete to authenticated using (user_id = (select auth.uid()));

-- The seal. now() is the database's clock, so changing the time on a phone does nothing.
create policy "Read own letter text in drafts and after opening" on public.letter_contents
  for select to authenticated
  using (user_id = (select auth.uid()) and (open_at is null or open_at <= now()));

create policy "Read own replies" on public.letter_replies
  for select to authenticated using (user_id = (select auth.uid()));


-- DATES ----------------------------------------------------------------------

-- The same day in some year, or the last day of the month if it doesn't exist
-- that year. In practice that turns 29 February into 28 February.
create function private.day_in_year(p_year integer, p_month integer, p_day integer) returns date
language sql immutable set search_path = '' as $$
  select least(
    make_date(p_year, p_month, 1) + (p_day - 1),
    (make_date(p_year, p_month, 1) + interval '1 month' - interval '1 day')::date
  );
$$;

-- The next time this day of the year comes round, always after p_today.
create function private.next_yearly_day(p_today date, p_month integer, p_day integer) returns date
language sql immutable set search_path = '' as $$
  select case when this_year > p_today then this_year
    else private.day_in_year(extract(year from p_today)::integer + 1, p_month, p_day) end
  from private.day_in_year(extract(year from p_today)::integer, p_month, p_day) as this_year;
$$;

create function private.letter_date(
  p_choice text, p_today date, p_custom date, p_birth_month integer, p_birth_day integer
) returns date
language plpgsql volatile set search_path = '' as $$
declare
  earliest date;
  latest date;
begin
  case p_choice
    when 'week' then return p_today + 7;
    when 'month' then return (p_today + interval '1 month')::date;
    when 'birthday' then return private.next_yearly_day(p_today, p_birth_month, p_birth_day);
    when 'year_end' then return private.next_yearly_day(p_today, 12, 31);
    when 'one_year' then return (p_today + interval '1 year')::date;
    when 'five_years' then return (p_today + interval '5 years')::date;
    when 'custom' then
      if p_custom is null or p_custom <= p_today then
        raise exception 'date_not_future';
      end if;
      if p_custom > p_today + interval '100 years' then
        raise exception 'date_too_far';
      end if;
      return p_custom;
    when 'surprise' then
      earliest := (p_today + interval '1 month')::date;
      latest := (p_today + interval '24 months')::date;
      return earliest + floor(random() * (latest - earliest + 1))::integer;
    else
      raise exception 'unknown_choice';
  end case;
end;
$$;


-- WRITING A DRAFT ------------------------------------------------------------

-- Works like save_entry. Also answers 'locked' if the letter was locked on
-- another device in the meantime, so the app can keep the new text as a new draft.
create function public.save_letter(
  p_id uuid, p_body text, p_revision uuid, p_base_revisions uuid[]
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  person uuid := auth.uid();
  letter public.letters;
begin
  if person is null or p_id is null or p_body is null or p_revision is null then
    raise exception 'missing_value';
  end if;
  if octet_length(p_body) > 1000000 then
    raise exception 'too_long';
  end if;

  insert into public.letters (id, user_id) values (p_id, person) on conflict (id) do nothing;
  if found then
    insert into public.letter_contents (letter_id, user_id, body, revision)
    values (p_id, person, p_body, p_revision);
    return 'saved';
  end if;

  -- "for update" makes saving and locking wait for each other.
  select * into letter from public.letters where id = p_id and user_id = person for update;
  if not found then
    return 'conflict';
  end if;
  if letter.is_locked then
    return 'locked';
  end if;
  update public.letter_contents
  set body = p_body, revision = p_revision, updated_at = now()
  where letter_id = p_id and (revision = p_revision or revision = any (p_base_revisions));
  return case when found then 'saved' else 'conflict' end;
end;
$$;


-- LOCKING --------------------------------------------------------------------

-- p_revision is the text the person sees on screen. Locking stops if the saved
-- text is any different, because after this nobody can check.
create function public.lock_letter(
  p_id uuid,
  p_revision uuid,
  p_choice text,
  p_every_year boolean default false,
  p_custom_date date default null,
  p_birth_month integer default null,
  p_birth_day integer default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid := auth.uid();
  letter public.letters;
  contents public.letter_contents;
  today date := private.today_for(person);
  opens_on date;
  opens_at timestamptz;
begin
  select * into letter from public.letters where id = p_id and user_id = person for update;
  if not found then
    raise exception 'letter_not_found';
  end if;
  if letter.is_locked then
    raise exception 'already_locked';
  end if;
  select * into contents from public.letter_contents where letter_id = p_id;
  if contents.revision is distinct from p_revision then
    raise exception 'letter_changed';
  end if;

  if p_choice = 'birthday' then
    -- 2000 was a leap year, so 29 February counts as a real birthday.
    if p_birth_month is null or p_birth_day is null
      or p_birth_month not between 1 and 12 or p_birth_day < 1
      or p_birth_day > extract(day from make_date(2000, p_birth_month, 1) + interval '1 month' - interval '1 day') then
      raise exception 'invalid_birthday';
    end if;
    update public.profiles set birth_month = p_birth_month, birth_day = p_birth_day where user_id = person;
  end if;

  if p_choice = 'two_minutes' then
    if not exists (select 1 from private.settings where name = 'two_minute_letters' and is_on) then
      raise exception 'unknown_choice';
    end if;
    opens_on := today;
    opens_at := now() + interval '2 minutes';
  else
    opens_on := private.letter_date(p_choice, today, p_custom_date, p_birth_month, p_birth_day);
    opens_at := (opens_on + time '08:00') at time zone
      (select time_zone from public.profiles where user_id = person);
  end if;

  update public.letter_contents
  set open_on = opens_on,
      open_at = opens_at,
      planned_on = null,
      is_leap_day = to_char(opens_on, 'MM-DD') = '02-29'
        or (is_leap_day and to_char(opens_on, 'MM-DD') = '02-28')
  where letter_id = p_id;

  update public.letters
  set is_locked = true,
      locked_at = now(),
      every_year = coalesce(p_every_year, false),
      is_surprise = p_choice = 'surprise',
      shown_open_at = case when p_choice = 'surprise' then null else opens_at end
  where id = p_id;
end;
$$;


-- AFTER OPENING --------------------------------------------------------------

-- Finds an open letter of this person, or nothing.
create function private.open_letter(p_id uuid, p_person uuid) returns public.letter_contents
language sql stable security definer set search_path = '' as $$
  select * from public.letter_contents
  where letter_id = p_id and user_id = p_person and open_at <= now();
$$;

create function public.mark_letter_read(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (private.open_letter(p_id, auth.uid())).letter_id is not null then
    update public.letters set read_at = coalesce(read_at, now()) where id = p_id;
  end if;
end;
$$;

-- Works like save_entry. Answers 'missing' if the letter was deleted.
create function public.save_reply(
  p_letter_id uuid, p_body text, p_written_at timestamptz, p_revision uuid, p_base_revisions uuid[]
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  person uuid := auth.uid();
begin
  if person is null or p_body is null or p_revision is null then
    raise exception 'missing_value';
  end if;
  if octet_length(p_body) > 1000000 then
    raise exception 'too_long';
  end if;
  perform 1 from public.letters where id = p_letter_id and user_id = person for update;
  if not found then
    return 'missing';
  end if;
  if (private.open_letter(p_letter_id, person)).letter_id is null then
    raise exception 'not_open_yet';
  end if;

  insert into public.letter_replies (letter_id, user_id, body, revision, written_at)
  values (p_letter_id, person, p_body, p_revision, least(coalesce(p_written_at, now()), now()))
  on conflict (letter_id) do nothing;
  if found then
    return 'saved';
  end if;
  update public.letter_replies
  set body = p_body, revision = p_revision, updated_at = now()
  where letter_id = p_letter_id and (revision = p_revision or revision = any (p_base_revisions));
  return case when found then 'saved' else 'conflict' end;
end;
$$;

-- The date offered for the next letter in a yearly tradition: one year after
-- the last one, or the next one still ahead if it was opened late.
create function public.next_yearly_date(p_letter_id uuid) returns date
language plpgsql stable security definer set search_path = '' as $$
declare
  person uuid := auth.uid();
  contents public.letter_contents := private.open_letter(p_letter_id, person);
begin
  if contents.letter_id is null then
    raise exception 'not_open_yet';
  end if;
  return private.next_yearly_day(
    private.today_for(person),
    extract(month from contents.open_on)::integer,
    case when contents.is_leap_day then 29 else extract(day from contents.open_on)::integer end
  );
end;
$$;

-- Runs only when the person presses the button. Makes a blank draft with next
-- year's date filled in, and locks nothing.
create function public.start_next_yearly_letter(p_letter_id uuid, p_new_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid := auth.uid();
  planned date := public.next_yearly_date(p_letter_id);
begin
  insert into public.letters (id, user_id, every_year) values (p_new_id, person, true);
  insert into public.letter_contents (letter_id, user_id, body, revision, planned_on, is_leap_day)
  select p_new_id, person, '', gen_random_uuid(), planned, is_leap_day
  from public.letter_contents where letter_id = p_letter_id;
end;
$$;

revoke execute on function
  public.save_letter, public.lock_letter, public.mark_letter_read,
  public.save_reply, public.next_yearly_date, public.start_next_yearly_letter
  from public, anon;
grant execute on function
  public.save_letter, public.lock_letter, public.mark_letter_read,
  public.save_reply, public.next_yearly_date, public.start_next_yearly_letter
  to authenticated;
