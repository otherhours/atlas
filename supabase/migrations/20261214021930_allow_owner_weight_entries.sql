-- Upgrade only the legacy Weight table after owner MFA enforcement.
-- Any unexpected schema, owner, policy or date aborts the entire change.
do $weight$
declare
  reader uuid;
  read_rule text;
begin
  perform set_config('lock_timeout', '3s', true);
  lock table public."Weight" in access exclusive mode;
  select qual into read_rule from pg_policies
    where schemaname = 'public' and tablename = 'Weight'
      and policyname = 'atlas_owner_read_only' and cmd = 'SELECT'
      and roles = '{authenticated}' and permissive = 'PERMISSIVE';
  reader := substring(read_rule from '[0-9a-f-]{36}')::uuid;
  if reader is null or read_rule <> format('(( SELECT auth.uid() AS uid) = %L::uuid)', reader)
     or not exists (
       select 1 from auth.users u join auth.mfa_factors f on f.user_id = u.id
       where u.id = reader and u.is_anonymous is false and u.deleted_at is null
         and f.factor_type = 'totp' and f.status = 'verified'
     ) or not exists (
       select 1 from pg_class where oid = 'public."Weight"'::regclass and relrowsecurity and relkind = 'r'
     ) or (select count(*) from pg_policy where polrelid = 'public."Weight"'::regclass) <> 2
     or not exists (
       select 1 from pg_policies where schemaname = 'public' and tablename = 'Weight'
         and policyname = 'atlas_require_mfa' and cmd = 'ALL'
         and roles = '{authenticated}' and permissive = 'RESTRICTIVE'
         and qual = '(( SELECT (auth.jwt() ->> ''aal''::text)) = ''aal2''::text)' and with_check = qual
     ) or has_any_column_privilege('authenticated','public."Weight"','INSERT,UPDATE')
       or has_table_privilege('authenticated','public."Weight"','DELETE,TRUNCATE')
       or has_any_column_privilege('anon','public."Weight"','SELECT,INSERT,UPDATE') then
    raise exception 'Expected the read-only Atlas owner and restrictive MFA policies on Weight.';
  end if;
  if not exists (
    select 1 from pg_attribute d join pg_attribute w using (attrelid)
      join pg_constraint k on k.conrelid = d.attrelid
    where d.attrelid = 'public."Weight"'::regclass
      and d.attname = 'Date' and d.atttypid = 'text'::regtype
      and w.attname = 'Weight' and w.atttypid = 'bigint'::regtype
      and k.contype = 'p' and k.conkey = array[d.attnum]
  ) or exists (
    select 1 from public."Weight"
    where "Date" !~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}|[A-Za-z]+ [0-9]{1,2}, [0-9]{4})$'
  ) then
    raise exception 'Expected the legacy Weight columns and unambiguous calendar dates.';
  end if;

  -- PostgreSQL rebuilds the primary key, rejecting duplicate calendar days.
  alter table public."Weight"
    alter column "Date" type date using "Date"::date,
    alter column "Weight" type numeric using "Weight"::numeric,
    alter column "Weight" set not null,
    add constraint weight_positive check ("Weight" > 0 and "Weight" < 'Infinity'::numeric);

  execute format($policy$
    create policy atlas_owner_log_weight on public."Weight" for insert to authenticated
    with check ((select auth.uid()) = %L::uuid)
  $policy$, reader);
  grant insert ("Date", "Weight") on public."Weight" to authenticated;
  notify pgrst, 'reload schema';
end
$weight$;
