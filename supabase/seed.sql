-- Runs only on the local database, after "supabase start" or "supabase db reset".

-- Lets a letter open after 2 minutes, for testing.
insert into private.settings (name, is_on) values ('two_minute_letters', true);

-- Where the scheduled job finds the app on this computer. Online, you save your
-- own address and a long random secret instead. See the README.
select vault.create_secret('http://host.docker.internal:3000', 'lore_app_url');
select vault.create_secret('local-development-only', 'lore_job_secret');
