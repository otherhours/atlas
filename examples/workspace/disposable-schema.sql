-- Run once as an administrator in a disposable Supabase project's SQL Editor.
-- Create the operator in Authentication first, then set their UUID below.
-- Everything is transactional. A name collision aborts installation.
begin;
set local search_path = pg_catalog;

select set_config('atlas.workspace_seed_owner', 'REPLACE_WITH_DISPOSABLE_OWNER_UUID', true);
-- Set the second argument to 'true' to insert fictional starter rows during installation.
select set_config('atlas.workspace_include_fixtures', 'false', true);
do $preflight$
declare
  operator_id constant uuid := current_setting('atlas.workspace_seed_owner')::uuid;
begin
  if not exists (select 1 from auth.users where id = operator_id) then
    raise exception 'Choose an existing disposable Auth account for the workspace.';
  end if;
end
$preflight$;

create table public.atlas_workspace_weights (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  measured_on date not null,
  weight_kg numeric not null check (weight_kg > 0 and weight_kg < 'Infinity'::numeric),
  unique (owner_id, measured_on)
);
create table public.atlas_workspace_collaborators (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  contact_name text not null check (length(btrim(contact_name)) > 0),
  discipline text not null,
  last_contact date not null,
  version_id uuid not null default gen_random_uuid()
);
create table public.atlas_workspace_work_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  task text not null,
  due_at timestamptz not null,
  status text not null
);
create table public.atlas_workspace_decisions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  decided_on date not null,
  decision text not null check (length(btrim(decision)) > 0),
  reason text not null
);
create table public.atlas_workspace_morning_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  written_on date not null,
  priority text not null check (length(btrim(priority)) > 0)
);
create table public.atlas_workspace_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  account text not null,
  balance_usd numeric not null,
  as_of date not null
);
create table public.atlas_workspace_spending (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  account_id uuid not null references public.atlas_workspace_accounts(id),
  direction text not null check (direction in ('Debit', 'Credit')),
  posted_on date not null,
  description text not null,
  category text not null,
  amount_usd numeric not null
);
create table public.atlas_workspace_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  account_id uuid not null references public.atlas_workspace_accounts(id),
  service text not null,
  cycle text not null,
  next_charge date not null,
  cost_usd numeric not null check (cost_usd >= 0)
);
create table public.atlas_workspace_movies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  film text not null check (length(btrim(film)) > 0),
  state text not null,
  viewing_note text not null
);
create table public.atlas_workspace_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  held_on date not null,
  event text not null,
  outcome text not null
);

-- Every successful contact edit advances its revision inside the same statement.
-- Clients use the ID and last-read revision as their update/delete condition.
create function public.atlas_workspace_rotate_version() returns trigger
language plpgsql set search_path = pg_catalog
as $version$
begin
  new.version_id := pg_catalog.gen_random_uuid();
  return new;
end
$version$;
create trigger atlas_workspace_revision before update on public.atlas_workspace_collaborators
  for each row execute function public.atlas_workspace_rotate_version();
revoke all on function public.atlas_workspace_rotate_version() from public, anon, authenticated;

do $policies$
declare
  operator_id constant uuid := current_setting('atlas.workspace_seed_owner')::uuid;
  predicate constant text := format('owner_id = (select auth.uid()) and owner_id = %L::uuid', operator_id);
  target text;
begin
  foreach target in array array[
    'atlas_workspace_weights', 'atlas_workspace_collaborators', 'atlas_workspace_work_items',
    'atlas_workspace_decisions', 'atlas_workspace_morning_notes', 'atlas_workspace_accounts',
    'atlas_workspace_spending', 'atlas_workspace_subscriptions', 'atlas_workspace_movies',
    'atlas_workspace_events'
  ] loop
    execute format('revoke all on table public.%I from public, anon, authenticated', target);
    execute format('alter table public.%I enable row level security', target);
    execute format('create policy workspace_read on public.%I for select to authenticated using (%s)', target, predicate);
    if target in ('atlas_workspace_weights', 'atlas_workspace_collaborators', 'atlas_workspace_decisions',
                  'atlas_workspace_morning_notes', 'atlas_workspace_movies') then
      execute format('create policy workspace_create on public.%I for insert to authenticated with check (%s)', target, predicate);
    end if;
    if target = 'atlas_workspace_collaborators' then
      execute format('create policy workspace_edit on public.%I for update to authenticated using (%s) with check (%s)', target, predicate, predicate);
      execute format('create policy workspace_delete on public.%I for delete to authenticated using (%s)', target, predicate);
    end if;
  end loop;
end
$policies$;

grant select (id, measured_on, weight_kg), insert (measured_on, weight_kg)
  on public.atlas_workspace_weights to authenticated;
grant select (id, contact_name, discipline, last_contact, version_id),
      insert (contact_name, discipline, last_contact), update (contact_name, discipline, last_contact), delete
  on public.atlas_workspace_collaborators to authenticated;
grant select (id, task, due_at, status)
  on public.atlas_workspace_work_items to authenticated;
grant select (id, decided_on, decision, reason), insert (decided_on, decision, reason)
  on public.atlas_workspace_decisions to authenticated;
grant select (id, written_on, priority), insert (written_on, priority)
  on public.atlas_workspace_morning_notes to authenticated;
grant select (id, account, balance_usd, as_of)
  on public.atlas_workspace_accounts to authenticated;
grant select (id, account_id, direction, posted_on, description, category, amount_usd)
  on public.atlas_workspace_spending to authenticated;
grant select (id, account_id, service, cycle, next_charge, cost_usd)
  on public.atlas_workspace_subscriptions to authenticated;
grant select (id, film, state, viewing_note), insert (film, state, viewing_note)
  on public.atlas_workspace_movies to authenticated;
grant select (id, held_on, event, outcome)
  on public.atlas_workspace_events to authenticated;

-- A small fictional studio workspace. Dates follow the workspace's local calendar.
do $seed$
declare
  owner_uuid constant uuid := current_setting('atlas.workspace_seed_owner')::uuid;
  checking_id constant uuid := gen_random_uuid();
  today constant date := (now() at time zone 'America/New_York')::date;
begin
  if not current_setting('atlas.workspace_include_fixtures')::boolean then
    return;
  end if;
  insert into public.atlas_workspace_weights (owner_id, measured_on, weight_kg)
    select owner_uuid, today - days_ago,
      round((72.3 + days_ago * 0.025 + sin(days_ago * 0.70)::numeric * 0.45)::numeric, 1)
    from generate_series(1, 88, 3) as samples(days_ago);

  insert into public.atlas_workspace_collaborators (owner_id, contact_name, discipline, last_contact) values
    (owner_uuid, 'Mira Bell', 'Bookbinding', today - 2),
    (owner_uuid, 'Ellis Reed', 'Illustration', today - 4),
    (owner_uuid, 'Pia Hart', 'Photography', today - 8);
  insert into public.atlas_workspace_work_items (owner_id, task, due_at, status) values
    (owner_uuid, 'Review the cover proof', (today + time '09:30') at time zone 'America/New_York', 'Open'),
    (owner_uuid, 'Confirm the next print run', (today + time '14:00') at time zone 'America/New_York', 'Open'),
    (owner_uuid, 'Book the press', (today + time '08:00') at time zone 'America/New_York', 'Done'),
    (owner_uuid, 'Pick up the folded sheets', (today + 1 + time '11:00') at time zone 'America/New_York', 'Open');
  insert into public.atlas_workspace_decisions (owner_id, decided_on, decision, reason) values
    (owner_uuid, today - 1, 'Use recycled stock', 'The lighter sheet folds cleanly.'),
    (owner_uuid, today - 3, 'Print two cover proofs', 'Compare the warm and cool inks before the run.'),
    (owner_uuid, today - 5, 'Move reviews to Thursday', 'The press operator can attend.'),
    (owner_uuid, today - 9, 'Use a stitched binding', 'The prototype opens flat.');
  insert into public.atlas_workspace_morning_notes (owner_id, written_on, priority) values
    (owner_uuid, today - 1, 'Make time for the second cover proof.');
  insert into public.atlas_workspace_accounts (id, owner_id, account, balance_usd, as_of) values
    (checking_id, owner_uuid, 'Studio checking', 2150.80, today - 1),
    (gen_random_uuid(), owner_uuid, 'Equipment reserve', 730.25, today - 1);
  insert into public.atlas_workspace_spending (owner_id, account_id, direction, posted_on, description, category, amount_usd) values
    (owner_uuid, checking_id, 'Debit', today - 1, 'Cover card', 'Paper', -19.75),
    (owner_uuid, checking_id, 'Debit', today - 3, 'Binding thread', 'Materials', -8.90),
    (owner_uuid, checking_id, 'Debit', today - 6, 'Flat mailers', 'Postage', -11.20),
    (owner_uuid, checking_id, 'Credit', today - 7, 'Studio fair proceeds', 'Sales', 145.50);
  insert into public.atlas_workspace_subscriptions (owner_id, account_id, service, cycle, next_charge, cost_usd) values
    (owner_uuid, checking_id, 'Studio storage', 'Monthly', today + 8, 6.50),
    (owner_uuid, checking_id, 'Print journal', 'Annual', today + 25, 24.00);
  insert into public.atlas_workspace_movies (owner_id, film, state, viewing_note) values
    (owner_uuid, 'The Paper Ferry', 'Watchlist', 'Recommended by a bookbinder.'),
    (owner_uuid, 'Window Light', 'Watched', 'The long takes give the workshop room to breathe.');
  insert into public.atlas_workspace_events (owner_id, held_on, event, outcome) values
    (owner_uuid, today - 2, 'Binding trial', 'The stitched prototype opens flat.'),
    (owner_uuid, today - 7, 'Open studio', 'Collected comments on the cover design.');
end
$seed$;

commit;
