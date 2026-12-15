#!/bin/sh
# Disposable PostgreSQL role/policy test. This script creates cluster roles.
set -eu

die() { echo "$*" >&2; exit 1; }
[ "${ATLAS_DISPOSABLE_DB:-}" = atlas_rls_test ] || die 'Set ATLAS_DISPOSABLE_DB=atlas_rls_test for a fresh disposable PostgreSQL cluster.'
[ "${PGUSER:-}" = atlas_test_admin ] || die 'Set PGUSER=atlas_test_admin for the disposable cluster.'
case "${PGHOST:-}" in
  127.0.0.1|localhost|::1) ;;
  atlas-rls-db) [ "${GITLAB_CI:-}" = true ] || die 'The service hostname is reserved for GitLab CI.' ;;
  *) die 'Set PGHOST explicitly to loopback or the GitLab CI service.' ;;
esac
case "${PGPORT:-}" in ''|*[!0-9]*) die 'Set PGPORT explicitly to the disposable server port.' ;; esac
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
export PGCONNECT_TIMEOUT=3

project_root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$project_root"
run_sql() {
  psql --no-psqlrc --no-password -v ON_ERROR_STOP=1 -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$ATLAS_DISPOSABLE_DB" "$@"
}

attempt=0
until pg_isready -q -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$ATLAS_DISPOSABLE_DB"; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 30 ] || die 'The disposable PostgreSQL service did not become ready.'
  sleep 1
done

run_sql <<'SQL'
begin;
do $preflight$
begin
  if current_database() <> 'atlas_rls_test' or current_user <> 'atlas_test_admin'
     or exists (select 1 from pg_database where not datistemplate and datname not in ('postgres', 'atlas_rls_test'))
     or exists (select 1 from pg_roles where rolname in ('anon', 'authenticated'))
     or exists (select 1 from pg_namespace where nspname not in ('pg_catalog', 'pg_toast', 'information_schema', 'public'))
     or exists (select 1 from pg_class where relnamespace = 'public'::regnamespace)
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace)
  then raise exception 'Expected a fresh disposable cluster and an empty atlas_rls_test database.';
  end if;
end
$preflight$;

create role anon;
create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
create function auth.uid() returns uuid language sql stable as $uid$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$uid$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
commit;
SQL

sql_input=$(mktemp)
trap 'rm -f "$sql_input"' EXIT
sed 's/REPLACE_WITH_DISPOSABLE_OWNER_UUID/00000000-0000-4000-8000-000000000001/g' examples/disposable-schema.sql > "$sql_input"
run_sql -f "$sql_input"
run_sql -f examples/check-disposable-access.sql
echo 'PostgreSQL role, grant, RLS and revision checks passed.'

sed -e 's/REPLACE_WITH_DISPOSABLE_OWNER_UUID/00000000-0000-4000-8000-000000000001/g' \
    -e "s/'atlas.workspace_include_fixtures', 'false'/'atlas.workspace_include_fixtures', 'true'/" \
    examples/workspace/disposable-schema.sql > "$sql_input"
run_sql -f "$sql_input"
run_sql -f examples/workspace/check-access.sql
echo 'Workspace sample schema, fixture, and RLS checks passed.'

run_sql -f tests/integration/legacy-rls.sql
echo 'Legacy writer retirement, verified enrollment guard and owner MFA checks passed.'
