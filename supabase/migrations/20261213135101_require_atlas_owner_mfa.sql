-- Separate rollout step. Deploy the challenge UI and verify an owner TOTP first.
do $enforce$
declare
  target record;
  reader uuid;
  owner_id uuid;
  affected integer := 0;
begin
  perform set_config('lock_timeout', '3s', true);
  for target in
    select r.tablename, c.oid, r.qual
    from pg_policies r
    join pg_class c on c.relname = r.tablename and c.relnamespace = 'public'::regnamespace
    where r.schemaname = 'public' and c.relkind = 'r' and c.relrowsecurity
      and r.policyname = 'atlas_owner_read_only' and r.cmd = 'SELECT'
      and r.roles = '{authenticated}' and r.permissive = 'PERMISSIVE'
    order by c.oid
  loop
    execute format('lock table public.%I in access exclusive mode', target.tablename);
    reader := substring(target.qual from '[0-9a-f-]{36}')::uuid;
    if reader is null or (affected > 0 and reader <> owner_id)
       or target.qual <> format('(( SELECT auth.uid() AS uid) = %L::uuid)', reader)
       or (select count(*) from pg_policy where polrelid = target.oid) <> 1
       or not has_table_privilege('authenticated', target.oid, 'SELECT')
       or has_table_privilege('authenticated', target.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then
      raise exception 'Expected only the existing Atlas read policy. No changes applied.';
    end if;
    owner_id := reader;
    execute format($policy$
      create policy atlas_require_mfa on public.%I as restrictive for all to authenticated
      using ((select auth.jwt() ->> 'aal') = 'aal2')
      with check ((select auth.jwt() ->> 'aal') = 'aal2')
    $policy$, target.tablename);
    affected := affected + 1;
  end loop;
  if affected <> 16 or not exists (
    select 1 from auth.mfa_factors f join auth.users u on u.id = f.user_id
    where u.id = owner_id and u.is_anonymous is false and u.deleted_at is null
      and f.factor_type = 'totp' and f.status = 'verified'
  ) then
    raise exception 'Verify an owner authenticator on the expected 16-table workspace before enabling MFA.';
  end if;
end
$enforce$;
