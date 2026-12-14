-- Runs only inside scripts/test-rls.sh's disposable PostgreSQL cluster.
begin;
alter table auth.users add column is_anonymous boolean default false,
  add column email_confirmed_at timestamptz default now(), add column deleted_at timestamptz;
update auth.users set is_anonymous = true where id = '00000000-0000-4000-8000-000000000002';
create table auth.mfa_factors(user_id uuid, factor_type text, status text);
create function auth.jwt() returns jsonb language sql stable as $$
  select current_setting('request.jwt.claims', true)::jsonb
$$;
create table public.unrelated_example (n integer);
grant all on public.unrelated_example to authenticated;
do $fixture$
declare
  relation text;
begin
  for n in 1..16 loop
    relation := format('Legacy table %s', n);
    execute format('create table public.%I(value int)', relation);
    execute format('insert into public.%I values (7)', relation);
    execute format('grant all on public.%I to authenticated', relation);
    execute format('alter table public.%I enable row level security', relation);
    execute format($p$
      create policy atlas_single_user_access on public.%I for all to authenticated
      using ((select auth.uid()) = '00000000-0000-4000-8000-000000000002'::uuid)
      with check ((select auth.uid()) = '00000000-0000-4000-8000-000000000002'::uuid)
    $p$, relation);
    execute format($p$
      create policy atlas_owner_read_only on public.%I for select to authenticated
      using ((select auth.uid()) = '00000000-0000-4000-8000-000000000001'::uuid)
    $p$, relation);
  end loop;
end
$fixture$;

\ir ../../supabase/migrations/20261213125531_retire_atlas_legacy_writer.sql

do $checks$
begin
  if not has_table_privilege('authenticated','public.unrelated_example','INSERT') then
    raise exception 'Unrelated application changed';
  end if;
end
$checks$;

set local role authenticated;
set local "request.jwt.claim.sub" = '';
set local "request.jwt.claims" = '{"sub":"00000000-0000-4000-8000-000000000002","aal":"aal2"}';
do $$ begin
  if exists (select from public."Legacy table 1") then raise exception 'Retired identity still reads'; end if;
end $$;
set local "request.jwt.claims" = '{"sub":"00000000-0000-4000-8000-000000000001","aal":"aal1"}';
do $$ begin
  if (select count(*) from public."Legacy table 1") <> 1 then raise exception 'Reader locked out before enrollment'; end if;
end $$;
reset role;

-- The second migration must refuse to run before enrollment. Check the exact error.
savepoint unverified;
\set ON_ERROR_STOP off
\ir ../../supabase/migrations/20261213135101_require_atlas_owner_mfa.sql
\set failure_code :SQLSTATE
\set ON_ERROR_STOP on
rollback to savepoint unverified;
select :'failure_code' = 'P0001' as refused \gset
\if :refused
\else
  do $$ begin raise exception 'Expected a pre-enrollment refusal'; end $$;
\endif
insert into auth.mfa_factors values ('00000000-0000-4000-8000-000000000001','totp','verified');
\ir ../../supabase/migrations/20261213135101_require_atlas_owner_mfa.sql

set local role authenticated;
do $matrix$
declare
  scenario record;
  relation regclass;
  visible integer;
begin
  for scenario in select * from (values
    ('00000000-0000-4000-8000-000000000001','aal1',0),
    ('00000000-0000-4000-8000-000000000001','aal2',1),
    ('00000000-0000-4000-8000-000000000002','aal2',0),
    ('00000000-0000-4000-8000-000000000003','aal2',0)
  ) as cases(subject, assurance, expected) loop
    perform set_config('request.jwt.claims', json_build_object('sub', scenario.subject, 'aal', scenario.assurance)::text, true);
    for n in 1..16 loop
      relation := format('public.%I', 'Legacy table ' || n)::regclass;
      execute format('select count(*) from %s', relation) into visible;
      if visible <> scenario.expected or has_table_privilege(current_user, relation, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
         or has_table_privilege('anon', relation, 'SELECT,INSERT,UPDATE,DELETE') then
        raise exception 'Atlas role matrix failed';
      end if;
    end loop;
  end loop;
end
$matrix$;
reset role;

-- Use the same owner and MFA policies installed above, with both legacy date formats.
alter table public."Legacy table 1" rename to "Weight";
truncate public."Weight";
alter table public."Weight" drop column value, add column "Date" text primary key, add column "Weight" bigint;
insert into public."Weight" values ('September 2, 2026', 157), ('2026-12-09', 155);
\ir ../../supabase/migrations/20261214022728_allow_owner_weight_entries.sql

set local role authenticated;
do $entries$
declare
  scenario record;
begin
  if has_any_column_privilege('anon', 'public."Weight"', 'INSERT')
     or has_any_column_privilege(current_user, 'public."Weight"', 'UPDATE')
     or has_table_privilege(current_user, 'public."Weight"', 'DELETE,TRUNCATE')
     or has_any_column_privilege(current_user, 'public."Legacy table 2"', 'INSERT') then
    raise exception 'Weight logging changed unrelated access';
  end if;
  for scenario in select * from (values
    ('00000000-0000-4000-8000-000000000001','aal1'),
    ('00000000-0000-4000-8000-000000000002','aal2'),
    ('00000000-0000-4000-8000-000000000003','aal2')
  ) as cases(subject, assurance) loop
    perform set_config('request.jwt.claims', json_build_object('sub', scenario.subject, 'aal', scenario.assurance)::text, true);
    begin
      insert into public."Weight" ("Date","Weight") values ('2026-12-10', 154.25);
      raise exception 'Unexpected Weight insert';
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","aal":"aal2"}', true);
  insert into public."Weight" ("Date","Weight") values ('2026-12-10', 154.25);
  begin
    insert into public."Weight" values ('2026-09-02', 159);
    raise exception 'Duplicate calendar day accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public."Weight" values ('2026-12-11', 0);
    raise exception 'Invalid weight accepted';
  exception when check_violation then null;
  end;
  if (select array_agg("Weight" order by "Date" desc) from public."Weight")
     is distinct from array[154.25,155,157]::numeric[] then
    raise exception 'Expected the new decimal weight and both legacy rows';
  end if;
end
$entries$;
rollback;
