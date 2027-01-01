-- Travelling west after a letter opens can make today earlier than the day it
-- opened. Counting from the later of the two keeps the offer a year away.
create or replace function public.next_yearly_date(p_letter_id uuid) returns date
language plpgsql stable security definer set search_path = '' as $$
declare
  person uuid := auth.uid();
  contents public.letter_contents := private.open_letter(p_letter_id, person);
begin
  if contents.letter_id is null then
    raise exception 'not_open_yet';
  end if;
  return private.next_yearly_day(
    greatest(private.today_for(person), contents.open_on),
    extract(month from contents.open_on)::integer,
    case when contents.is_leap_day then 29 else extract(day from contents.open_on)::integer end
  );
end;
$$;
