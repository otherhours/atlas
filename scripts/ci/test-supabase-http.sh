#!/bin/sh
# Creates a disposable, private network namespace inside this job's Docker daemon.
set -eu
cd "$(dirname "$0")/../.."
prefix="atlas-http-$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"
db="$prefix-db"
auth="$prefix-auth"
rest="$prefix-rest"
runner="$prefix-test"
password=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
jwt=$(od -An -N48 -tx1 /dev/urandom | tr -d ' \n')

cleanup() {
  docker rm --force --volumes "$runner" "$auth" "$rest" "$db" >/dev/null 2>&1 || :
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
docker run --detach --network none --name "$db" \
  -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=atlas_rls_test \
  postgres:17.7-alpine >/dev/null

attempt=0
until docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d atlas_rls_test >/dev/null; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 45 ] || { echo 'Disposable PostgreSQL failed to start.' >&2; exit 1; }
  sleep 1
done
psql_test() {
  docker exec -i "$db" psql --no-psqlrc -q -U postgres -d atlas_rls_test -v ON_ERROR_STOP=1 "$@"
}
psql_test -v secret="$password" <<'SQL'
create role supabase_admin;
create role supabase_auth_admin noinherit createrole login password :'secret';
create schema auth authorization supabase_auth_admin;
grant create on database atlas_rls_test to supabase_auth_admin;
alter role supabase_auth_admin set search_path = auth;
create role anon;
create role authenticated;
create role authenticator login noinherit password :'secret';
grant anon, authenticated to authenticator;
grant usage on schema public, auth to authenticated, anon;
create function auth.uid() returns uuid language sql stable as $uid$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$uid$;
alter function auth.uid() owner to supabase_auth_admin;
SQL

# No published ports. Auth, REST and Node share only the database container's loopback.
docker run --detach --name "$auth" --network "container:$db" \
  -e GOTRUE_API_HOST=127.0.0.1 -e GOTRUE_API_PORT=9999 \
  -e API_EXTERNAL_URL=http://127.0.0.1:9999 -e GOTRUE_SITE_URL=http://127.0.0.1:4173 \
  -e GOTRUE_DB_DRIVER=postgres -e DB_NAMESPACE=auth \
  -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:$password@127.0.0.1:5432/atlas_rls_test?sslmode=disable" \
  -e GOTRUE_JWT_SECRET="$jwt" -e GOTRUE_JWT_AUD=authenticated \
  -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true \
  -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_DISABLE_SIGNUP=false \
  -e GOTRUE_MFA_TOTP_ENROLL_ENABLED=true -e GOTRUE_MFA_TOTP_VERIFY_ENABLED=true \
  supabase/gotrue:v2.199.0 >/dev/null

docker run --detach --name "$runner" --network "container:$db" --workdir /atlas \
  -e FIXTURE_PASSWORD="$password" node:24.15.0-bookworm-slim sleep 600 >/dev/null
for dir in src examples tests/integration; do
  docker exec "$runner" mkdir -p "/atlas/$dir"
  docker cp "$dir/." "$runner:/atlas/$dir/"
done
owner=$(docker exec "$runner" node tests/integration/supabase-http.mjs register)
# Only a well-formed synthetic Auth UUID can enter the disposable SQL template.
echo "$owner" | grep -Eq '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
sed -e "s/REPLACE_WITH_DISPOSABLE_OWNER_UUID/$owner/g" \
    -e "s/'atlas.workspace_include_fixtures', 'false'/'atlas.workspace_include_fixtures', 'true'/" \
    examples/workspace/disposable-schema.sql | psql_test

docker run --detach --name "$rest" --network "container:$db" \
  -e PGRST_DB_URI="postgres://authenticator:$password@127.0.0.1:5432/atlas_rls_test?sslmode=disable" \
  -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e PGRST_SERVER_HOST=127.0.0.1 \
  -e PGRST_JWT_SECRET="$jwt" postgrest/postgrest:v14.18 >/dev/null
docker exec -e ATLAS_OWNER_ID="$owner" "$runner" node tests/integration/supabase-http.mjs verify
