-- Step 2: looking back.

-- One page of entries, newest day first. To get the next page, pass the day,
-- time and id of the last entry already shown. Row level security still applies,
-- so each person only ever pages through their own.
create function public.list_entries(
  p_limit integer,
  p_after_date date default null,
  p_after_written_at timestamptz default null,
  p_after_id uuid default null
) returns setof public.entries
language sql stable security invoker set search_path = '' as $$
  select *
  from public.entries
  where user_id = (select auth.uid())
    and (p_after_id is null
      or (entry_date, written_at, id) < (p_after_date, p_after_written_at, p_after_id))
  order by entry_date desc, written_at desc, id desc
  limit least(p_limit, 100);
$$;

-- Entries about the same day of the year, in earlier years. In a year without
-- 29 February, entries from that day are shown on the 28th.
create function public.list_past_years(p_day date) returns setof public.entries
language sql stable security invoker set search_path = '' as $$
  select *
  from public.entries
  where user_id = (select auth.uid())
    and entry_date < date_trunc('year', p_day)
    and (to_char(entry_date, 'MM-DD') = to_char(p_day, 'MM-DD')
      or (to_char(entry_date, 'MM-DD') = '02-29'
        and to_char(p_day, 'MM-DD') = '02-28'
        and to_char(p_day + 1, 'MM-DD') = '03-01'))
  order by entry_date desc, written_at desc, id desc
  limit 100;
$$;

revoke execute on function public.list_entries, public.list_past_years from public, anon;
grant execute on function public.list_entries, public.list_past_years to authenticated;
