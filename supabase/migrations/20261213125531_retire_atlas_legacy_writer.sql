-- One atomic change for the legacy Atlas installation on PostgreSQL 17.
-- Scope by both policy names and the exact owner predicates, never by schema alone.
do $retire$
declare
  target record;
  reader uuid;
  writer uuid;
  reader_id uuid;
  writer_id uuid;
  affected integer := 0;
begin
  perform set_config('lock_timeout', '3s', true);
  for target in
    select r.tablename, c.oid, r.qual as read_rule, w.qual as write_rule
    from pg_policies r
    join pg_policies w using (schemaname, tablename)
    join pg_class c on c.relname = r.tablename and c.relnamespace = 'public'::regnamespace
    where r.schemaname = 'public' and c.relkind = 'r' and c.relrowsecurity
      and r.policyname = 'atlas_owner_read_only' and r.cmd = 'SELECT' and r.with_check is null
      and w.policyname = 'atlas_single_user_access' and w.cmd = 'ALL' and w.with_check = w.qual
      and r.roles = '{authenticated}' and w.roles = '{authenticated}'
      and r.permissive = 'PERMISSIVE' and w.permissive = 'PERMISSIVE'
    order by c.oid
  loop
    execute format('lock table public.%I in access exclusive mode', target.tablename);
    reader := substring(target.read_rule from '[0-9a-f-]{36}')::uuid;
    writer := substring(target.write_rule from '[0-9a-f-]{36}')::uuid;
    if reader is null or writer is null or reader = writer
       or target.read_rule <> format('(( SELECT auth.uid() AS uid) = %L::uuid)', reader)
       or target.write_rule <> format('(( SELECT auth.uid() AS uid) = %L::uuid)', writer)
       or (select count(*) from pg_policy where polrelid = target.oid) <> 2
       or (affected > 0 and (reader <> reader_id or writer <> writer_id)) then
      raise exception 'Unexpected Atlas policy set. No changes applied.';
    end if;
    reader_id := reader;
    writer_id := writer;
    execute format('drop policy atlas_single_user_access on public.%I', target.tablename);
    execute format('revoke all privileges on table public.%I from public, anon, authenticated', target.tablename);
    execute format('grant select on table public.%I to authenticated', target.tablename);
    if not has_table_privilege('authenticated', target.oid, 'SELECT')
       or has_table_privilege('authenticated', target.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
       or has_any_column_privilege('authenticated', target.oid, 'INSERT,UPDATE,REFERENCES')
       or has_table_privilege('anon', target.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
       or has_any_column_privilege('anon', target.oid, 'SELECT,INSERT,UPDATE,REFERENCES') then
      raise exception 'Unexpected inherited Atlas permissions. No changes applied.';
    end if;
    affected := affected + 1;
  end loop;
  if affected <> 16 or not exists (
    select 1 from auth.users where id = reader_id and is_anonymous is false
      and email_confirmed_at is not null and deleted_at is null
  ) or not exists (
    select 1 from auth.users where id = writer_id and is_anonymous is true
  ) or exists (
    select 1 from pg_policies where schemaname = 'public' and policyname = 'atlas_single_user_access'
  ) then
    raise exception 'Expected the 16 legacy Atlas tables and two known account types. No changes applied.';
  end if;
end
$retire$;
