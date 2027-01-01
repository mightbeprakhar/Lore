-- Step 6: leaving nothing behind.

-- Deleting an account removes its rows by itself, because every table points to
-- auth.users with "on delete cascade". These two places don't: the list of files
-- to remove, and the history Supabase Auth keeps of sign-ups and logins, which
-- includes the email address. The server calls this after deleting the account.
create function public.erase_traces(p_user_id uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'account_still_exists';
  end if;
  delete from private.files_to_remove where path like p_user_id::text || '/%';
  delete from auth.audit_log_entries
  where strpos(payload::text, p_user_id::text) > 0
    or (p_email <> '' and payload ->> 'actor_username' = p_email)
    or (p_email <> '' and payload -> 'traits' ->> 'user_email' = p_email);
end;
$$;

revoke execute on function public.erase_traces from public, anon, authenticated;
grant execute on function public.erase_traces to service_role;
