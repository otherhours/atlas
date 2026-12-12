-- Run as administrator after the seeded disposable install. Requires two Auth users.
-- CI invokes this file with ON_ERROR_STOP. All rows touched here roll back.
begin;
do $setup$
declare
  operator_id uuid;
  second_user uuid;
begin
  select owner_id into strict operator_id from public.atlas_workspace_decisions limit 1;
  select id into strict second_user from auth.users where id <> operator_id limit 1;
  perform set_config('atlas.test_owner', operator_id::text, true);
  perform set_config('atlas.test_second', second_user::text, true);
end
$setup$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('atlas.test_owner'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('atlas.test_owner'), 'role', 'authenticated')::text, true);
do $owner_checks$
declare
  source text;
  visible integer;
  contact_id uuid;
  previous uuid;
  revision uuid;
  changed integer;
begin
  foreach source in array array['weights','collaborators','work_items','decisions','morning_notes',
       'accounts','spending','subscriptions','movies','events'] loop
    execute format('select count(id) from public.%I', 'atlas_workspace_' || source) into visible;
    if visible = 0 then raise exception 'Owner cannot see seeded %', source; end if;
    if has_column_privilege(current_user, 'public.atlas_workspace_' || source, 'owner_id', 'SELECT') then
      raise exception 'Private owner column exposed for %', source;
    end if;
  end loop;
  if not exists (select 1 from public.atlas_workspace_work_items
    where status = 'Open' and (due_at at time zone 'America/New_York')::date = (now() at time zone 'America/New_York')::date)
    then raise exception 'Expected open work due today'; end if;
  if exists (select 1 from public.atlas_workspace_spending l left join public.atlas_workspace_accounts a on a.id = l.account_id
    where a.id is null or (l.direction = 'Debit' and l.amount_usd >= 0))
    then raise exception 'Invalid seeded transaction account or debit sign'; end if;
  if exists (select 1 from public.atlas_workspace_subscriptions s left join public.atlas_workspace_accounts a on a.id = s.account_id where a.id is null)
    then raise exception 'Invalid seeded subscription account'; end if;

  insert into public.atlas_workspace_weights (measured_on, weight_kg) values ('2099-08-01', 78.35);
  insert into public.atlas_workspace_decisions (decided_on, decision, reason) values (current_date, 'SQL test', 'Disposable transaction');
  insert into public.atlas_workspace_morning_notes (written_on, priority) values (current_date, 'Disposable priority');
  insert into public.atlas_workspace_movies (film, state, viewing_note) values ('Test reel', 'Watched', 'Disposable test');
  insert into public.atlas_workspace_collaborators (contact_name, discipline, last_contact)
    values ('Test contact', 'Paper', current_date) returning id, version_id into strict contact_id, previous;
  update public.atlas_workspace_collaborators set discipline = 'Bookbinding' where id = contact_id and version_id = previous
    returning version_id into strict revision;
  if previous = revision then raise exception 'Contact revision failed to advance'; end if;
  update public.atlas_workspace_collaborators set discipline = 'Stale draft' where id = contact_id and version_id = previous;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Stale write modified a contact'; end if;
  delete from public.atlas_workspace_collaborators where id = contact_id and version_id = revision;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Guarded delete did not remove one contact'; end if;

  begin
    insert into public.atlas_workspace_accounts (account, balance_usd, as_of) values ('Illegal account', 100, current_date);
    raise exception 'Owner could insert into a read-only source';
  exception when insufficient_privilege then null;
  end;
end
$owner_checks$;

select set_config('request.jwt.claim.sub', current_setting('atlas.test_second'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('atlas.test_second'), 'role', 'authenticated')::text, true);
do $second_user$
declare
  source text;
  visible integer;
begin
  foreach source in array array['weights','collaborators','work_items','decisions','morning_notes',
       'accounts','spending','subscriptions','movies','events'] loop
    execute format('select count(id) from public.%I', 'atlas_workspace_' || source) into visible;
    if visible <> 0 then raise exception 'Second account can see %', source; end if;
  end loop;
  begin
    insert into public.atlas_workspace_morning_notes (written_on, priority) values (current_date, 'Second user note');
    raise exception 'Second account could insert a note';
  exception when insufficient_privilege then null;
  end;
end
$second_user$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{}', true);
do $anonymous$
begin
  begin
    perform id from public.atlas_workspace_weights limit 1;
    raise exception 'Anonymous user could read the measurement table';
  exception when insufficient_privilege then null;
  end;
end
$anonymous$;
rollback;
