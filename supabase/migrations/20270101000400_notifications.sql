-- Step 4: notifications.
--
-- Every minute the database checks whether anything is due. If so, it asks the
-- app's server to send it. The server learns only who to tell and that a letter
-- is ready. It is never given any text.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;


-- DEVICES THAT WANT PUSH -----------------------------------------------------

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,   -- the address the browser's push service gave us
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_of_person on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
grant select, delete on public.push_subscriptions to authenticated;
grant delete on public.push_subscriptions to service_role;
grant select (id, user_id) on public.push_subscriptions to service_role;

create policy "Read own push subscriptions" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Remove own push subscriptions" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- A browser has one push address, whoever is logged in. If a second person logs
-- in on the same browser and turns push on, the address moves to them, so the
-- first person's notifications stop appearing there.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_endpoint is null or p_p256dh is null or p_auth_key is null
    or p_endpoint not like 'https://%' or length(p_endpoint) > 2000
    or length(p_p256dh) > 200 or length(p_auth_key) > 100 then
    raise exception 'missing_value';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_key)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth_key)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth_key = excluded.auth_key;
end;
$$;


-- WRITING REMINDERS ----------------------------------------------------------

-- No row means no reminders, which is how everyone starts.
create table public.reminders (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  frequency text not null,
  at_time time not null,
  weekday smallint,          -- 0 is Sunday. Only for weekly reminders.
  day_of_month smallint,     -- Only for monthly reminders.
  next_at timestamptz not null
);
create index reminders_due on public.reminders (next_at);
alter table public.reminders enable row level security;
grant select, delete on public.reminders to authenticated;
grant insert (frequency, at_time, weekday, day_of_month) on public.reminders to authenticated;
grant update (frequency, at_time, weekday, day_of_month) on public.reminders to authenticated;

create policy "Read own reminder" on public.reminders
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Add own reminder" on public.reminders
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Change own reminder" on public.reminders
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Remove own reminder" on public.reminders
  for delete to authenticated using (user_id = (select auth.uid()));

-- The first matching day and time after p_after, where the person lives. A
-- monthly reminder on the 31st comes on the last day of shorter months.
create function private.next_reminder(
  p_frequency text, p_time time, p_weekday integer, p_day_of_month integer, p_zone text, p_after timestamptz
) returns timestamptz
language sql stable set search_path = '' as $$
  select min((day + p_time) at time zone p_zone)
  from (
    select (p_after at time zone p_zone)::date + n as day from generate_series(0, 62) n
  ) days
  where (day + p_time) at time zone p_zone > p_after
    and case p_frequency
      when 'daily' then true
      when 'weekly' then extract(dow from day) = p_weekday
      when 'monthly' then day = private.day_in_year(
        extract(year from day)::integer, extract(month from day)::integer, p_day_of_month)
    end;
$$;

create function private.set_next_reminder() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.at_time is null or not coalesce(case new.frequency
    when 'daily' then true
    when 'weekly' then new.weekday between 0 and 6
    when 'monthly' then new.day_of_month between 1 and 31
  end, false) then
    raise exception 'missing_value';
  end if;
  new.next_at := private.next_reminder(
    new.frequency, new.at_time, new.weekday, new.day_of_month,
    (select time_zone from public.profiles where user_id = new.user_id), now()
  );
  return new;
end;
$$;

create trigger set_next_reminder
  before insert or update of frequency, at_time, weekday, day_of_month on public.reminders
  for each row execute function private.set_next_reminder();

-- Moving to another time zone moves the reminder too. "9 pm" stays 9 pm.
create function private.move_reminder() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.reminders set at_time = at_time where user_id = new.user_id;
  return new;
end;
$$;

create trigger move_reminder
  after update of time_zone on public.profiles
  for each row when (old.time_zone is distinct from new.time_zone)
  execute function private.move_reminder();


-- DELIVERY RECORDS -----------------------------------------------------------

alter table public.letter_contents add column is_announced boolean not null default false;
drop index public.letter_contents_by_opening;
create index letters_to_announce on public.letter_contents (open_at) where not is_announced;

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  letter_id uuid references public.letters (id) on delete cascade,   -- empty for a reminder
  reminder_at timestamptz,                                           -- empty for a letter
  channel text not null,                          -- email or push
  status text not null default 'waiting',         -- waiting, sending, sent, skipped or failed
  tries integer not null default 0,
  next_try_at timestamptz not null default now(),
  sent_at timestamptz,
  problem text,                                   -- a short code, never any text
  created_at timestamptz not null default now(),
  -- These two make a second email or push for the same thing impossible to record.
  unique (letter_id, channel),
  unique (user_id, reminder_at, channel)
);
create index deliveries_due on public.deliveries (next_try_at) where status in ('waiting', 'sending');
alter table public.deliveries enable row level security;
grant select on public.deliveries to authenticated;

create policy "Read own deliveries" on public.deliveries
  for select to authenticated using (user_id = (select auth.uid()));

create function private.has_push(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.push_subscriptions where user_id = person);
$$;

-- Step one of sending: writes a record for everything that became due, then
-- hands out the ones to send now. Anything handed out is reserved for 5 minutes,
-- so a second run at the same time gets nothing. If the first run crashes, the
-- reservation ends and it is tried again.
create function public.claim_deliveries(p_limit integer) returns table (
  id uuid, channel text, is_letter boolean, letter_id uuid, email text, devices jsonb
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  with opened as (
    update public.letter_contents set is_announced = true
    where open_at <= now() and not is_announced
    returning letter_id, user_id
  )
  insert into public.deliveries (user_id, letter_id, channel, status)
  select user_id, letter_id, way,
    case when way = 'push' and not private.has_push(user_id) then 'skipped' else 'waiting' end
  from opened cross join (values ('email'), ('push')) as ways (way)
  on conflict do nothing;

  -- A reminder more than 3 hours late, say after an outage, is dropped quietly.
  with due as (
    select user_id, next_at from public.reminders where next_at <= now() for update skip locked
  ), moved as (
    update public.reminders r
    set next_at = private.next_reminder(r.frequency, r.at_time, r.weekday, r.day_of_month, p.time_zone, now())
    from due join public.profiles p on p.user_id = due.user_id
    where r.user_id = due.user_id
  )
  insert into public.deliveries (user_id, reminder_at, channel)
  select user_id, next_at, case when private.has_push(user_id) then 'push' else 'email' end
  from due where next_at > now() - interval '3 hours'
  on conflict do nothing;

  -- Crashed on the very last try.
  update public.deliveries set status = 'failed', problem = 'no_answer'
  where status = 'sending' and next_try_at <= now() and tries >= 6;

  return query
  with picked as (
    select d.id from public.deliveries d
    where d.status in ('waiting', 'sending') and d.next_try_at <= now()
    order by d.next_try_at
    limit p_limit
    for update skip locked
  ), reserved as (
    update public.deliveries d
    set status = 'sending', tries = d.tries + 1, next_try_at = now() + interval '5 minutes'
    from picked where d.id = picked.id
    returning d.*
  )
  select r.id, r.channel, r.letter_id is not null, r.letter_id, u.email::text,
    case when r.channel = 'push' then coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth_key))
      from public.push_subscriptions s where s.user_id = r.user_id
    ), '[]') end
  from reserved r join auth.users u on u.id = r.user_id;
end;
$$;

-- Step two: writes down how it went. A failure is retried up to 5 times, waiting
-- longer each time.
create function public.finish_delivery(p_id uuid, p_result text, p_problem text default null) returns void
language sql security definer set search_path = '' as $$
  update public.deliveries
  set status = case
        when p_result <> 'retry' then p_result
        when tries >= 6 then 'failed'
        else 'waiting'
      end,
      sent_at = case when p_result = 'sent' then now() end,
      problem = left(p_problem, 40),
      next_try_at = now() + case tries
        when 1 then interval '1 minute'
        when 2 then interval '5 minutes'
        when 3 then interval '15 minutes'
        when 4 then interval '1 hour'
        else interval '3 hours'
      end
  where id = p_id and status = 'sending' and p_result in ('sent', 'skipped', 'retry');
$$;

revoke execute on function
  public.save_push_subscription, public.claim_deliveries, public.finish_delivery
  from public, anon, authenticated;
grant execute on function public.save_push_subscription to authenticated;
grant execute on function public.claim_deliveries, public.finish_delivery to service_role;


-- THE SCHEDULE ---------------------------------------------------------------

create function private.has_something_to_send() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.letter_contents where open_at <= now() and not is_announced)
    or exists (select 1 from public.reminders where next_at <= now())
    or exists (select 1 from public.deliveries
      where status in ('waiting', 'sending') and next_try_at <= now());
$$;

-- Calls the app's server. The address and the shared secret are kept in Supabase
-- Vault. The secret itself is never sent. Instead it signs the current time,
-- because pg_net stores requests in a table while they wait.
create function private.call_notification_job() returns void
language plpgsql security definer set search_path = '' as $$
declare
  app_url text;
  secret text;
  stamp text := extract(epoch from now())::bigint::text;
begin
  if not private.has_something_to_send() then
    return;
  end if;
  select decrypted_secret into app_url from vault.decrypted_secrets where name = 'lore_app_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'lore_job_secret';
  if app_url is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := rtrim(app_url, '/') || '/api/jobs/notifications',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-lore-time', stamp,
      'x-lore-signature', encode(extensions.hmac(stamp, secret, 'sha256'), 'hex')
    ),
    timeout_milliseconds := 30000
  );
end;
$$;

select cron.schedule('send-notifications', '* * * * *', 'select private.call_notification_job()');
select cron.schedule('tidy-job-history', '17 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
