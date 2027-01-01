-- Runs only on the local database, after "supabase start" or "supabase db reset".

-- Lets a letter open after 2 minutes, for testing.
insert into private.settings (name, is_on) values ('two_minute_letters', true);
