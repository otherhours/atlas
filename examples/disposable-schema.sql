-- Run manually in the SQL editor of a disposable Supabase project.
-- Replace REPLACE_WITH_DISPOSABLE_OWNER_UUID with its existing Auth user's UUID.
-- Every statement is part of one transaction. Existing tables cause an error.
begin;

create table public.atlas_sample_weights (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  measured_on date not null,
  weight_kg numeric not null check (weight_kg > 0),
  unique (owner_id, measured_on)
);
create table public.atlas_sample_work_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  task text not null,
  due_at timestamptz not null,
  status text not null check (status in ('Open', 'Done'))
);
create table public.atlas_sample_decisions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  decided_on date not null,
  decision text not null,
  reason text not null
);
create table public.atlas_sample_morning_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  written_on date not null,
  priority text not null check (length(trim(priority)) > 0)
);
create table public.atlas_sample_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  ran_on date not null,
  distance_km numeric not null check (distance_km > 0),
  minutes numeric not null check (minutes > 0)
);

create table public.studio_collaborators (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  contact_name text not null check (length(trim(contact_name)) > 0),
  discipline text not null,
  last_contact date not null,
  version_id uuid not null default gen_random_uuid()
);
create function public.atlas_sample_contact_version()
returns trigger
language plpgsql
set search_path = ''
as $version$
begin
  new.version_id := pg_catalog.gen_random_uuid();
  return new;
end
$version$;
create trigger atlas_sample_bump_version before update on public.studio_collaborators
for each row execute function public.atlas_sample_contact_version();

do $setup$
declare
  operator_id constant uuid := 'REPLACE_WITH_DISPOSABLE_OWNER_UUID'::uuid;
  relation_name text;
  check_owner text := format('owner_id = (select auth.uid()) and owner_id = %L::uuid', operator_id);
begin
  if not exists (select 1 from auth.users where id = operator_id) then
    raise exception 'Create the disposable owner account and set its UUID first.';
  end if;
  foreach relation_name in array array[
    'atlas_sample_weights', 'atlas_sample_work_items', 'atlas_sample_decisions',
    'atlas_sample_morning_notes', 'atlas_sample_runs', 'studio_collaborators'
  ] loop
    execute format('alter table public.%I enable row level security', relation_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', relation_name);
    execute format('create policy read_owner on public.%I for select to authenticated using (%s)', relation_name, check_owner);
    if relation_name in ('atlas_sample_weights', 'atlas_sample_morning_notes', 'atlas_sample_runs') then
      execute format('create policy insert_owner on public.%I for insert to authenticated with check (%s)', relation_name, check_owner);
    end if;
    if relation_name = 'studio_collaborators' then
      execute format('create policy delete_owner on public.%I for delete to authenticated using (%s)', relation_name, check_owner);
      execute format('create policy update_owner on public.%I for update to authenticated using (%s) with check (%s)', relation_name, check_owner, check_owner);
    end if;
  end loop;

  insert into public.studio_collaborators (owner_id, contact_name, discipline, last_contact) values
    (operator_id, 'June Vale', 'Book design', current_date - 2);
  insert into public.atlas_sample_work_items (owner_id, task, due_at, status) values
    (operator_id, 'Review the cover proof', ((now() at time zone 'America/New_York')::date + time '09:00') at time zone 'America/New_York', 'Open'),
    (operator_id, 'Pick up the finished zines', ((now() at time zone 'America/New_York')::date + 1 + time '11:00') at time zone 'America/New_York', 'Open');
  insert into public.atlas_sample_decisions (owner_id, decided_on, decision, reason) values
    (operator_id, current_date - 1, 'Use recycled stock', 'The lighter sheet folds cleanly.');
end
$setup$;

grant select (id, measured_on, weight_kg), insert (measured_on, weight_kg)
  on public.atlas_sample_weights to authenticated;
grant select (id, task, due_at, status)
  on public.atlas_sample_work_items to authenticated;
grant select (id, decided_on, decision, reason)
  on public.atlas_sample_decisions to authenticated;
grant select (id, written_on, priority), insert (written_on, priority)
  on public.atlas_sample_morning_notes to authenticated;
grant select (id, ran_on, distance_km, minutes), insert (ran_on, distance_km, minutes)
  on public.atlas_sample_runs to authenticated;

grant select (id, contact_name, discipline, last_contact, version_id), update (contact_name, discipline, last_contact), delete
  on public.studio_collaborators to authenticated;

commit;
