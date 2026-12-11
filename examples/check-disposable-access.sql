-- Run after disposable-schema.sql in the same disposable project.
-- Uses a transaction, synthetic values and role switching. Changes are rolled back.
-- This is a database policy check. Test real sign-in and HTTP separately.
begin;

do $test_setup$
declare
  operator_id uuid;
  second_id uuid;
begin
  select owner_id into strict operator_id from public.atlas_sample_decisions limit 1;
  select id into second_id from auth.users where id <> operator_id limit 1;
  if second_id is null then
    raise exception 'Create a second disposable Auth user to run the cross-user test.';
  end if;
  perform set_config('atlas_test.owner', operator_id::text, true);
  perform set_config('atlas_test.second', second_id::text, true);
end
$test_setup$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('atlas_test.owner'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('atlas_test.owner'), 'role', 'authenticated')::text, true);

do $owner_test$
declare
  new_id uuid;
  contact uuid;
  old_version uuid;
  new_version uuid;
  changed_count integer;
begin
  select id, version_id into strict contact, old_version from public.studio_collaborators limit 1;
  update public.studio_collaborators set discipline = 'Proof review'
    where id = contact and version_id = old_version returning version_id into strict new_version;
  if new_version = old_version then
    raise exception 'The database failed to advance the version.';
  end if;
  update public.studio_collaborators set discipline = 'Stale change'
    where id = contact and version_id = old_version;
  get diagnostics changed_count = row_count;
  if changed_count <> 0 then raise exception 'Stale update changed a row.'; end if;
  delete from public.studio_collaborators where id = contact and version_id = old_version;
  get diagnostics changed_count = row_count;
  if changed_count <> 0 then raise exception 'Stale delete removed a row.'; end if;
  perform set_config('atlas_test.contact', contact::text, true);
  perform set_config('atlas_test.version', new_version::text, true);

  insert into public.atlas_sample_morning_notes (written_on, priority)
  values (current_date, 'Check this transient note')
  returning id into new_id;
  perform set_config('atlas_test.note', new_id::text, true);
  if not exists (select id from public.atlas_sample_morning_notes where id = new_id) then
    raise exception 'Owner could not read their new note.';
  end if;
end
$owner_test$;

select set_config('request.jwt.claim.sub', current_setting('atlas_test.second'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('atlas_test.second'), 'role', 'authenticated')::text, true);

do $second_user_test$
declare
  changed_count integer;
begin
  update public.studio_collaborators set discipline = 'Other user edit'
    where id = current_setting('atlas_test.contact')::uuid;
  get diagnostics changed_count = row_count;
  if changed_count <> 0 then raise exception 'Second user edited an owner row.'; end if;
  delete from public.studio_collaborators where id = current_setting('atlas_test.contact')::uuid;
  get diagnostics changed_count = row_count;
  if changed_count <> 0 then raise exception 'Second user deleted an owner row.'; end if;
  if exists (select id from public.atlas_sample_morning_notes where id = current_setting('atlas_test.note')::uuid) then
    raise exception 'A different user could read the owner note.';
  end if;
  begin
    insert into public.atlas_sample_morning_notes (written_on, priority)
    values (current_date, 'A second user must be denied');
    raise exception 'Unexpected second-user write.';
  exception when insufficient_privilege then null;
  end;
end
$second_user_test$;

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $anon_test$
begin
  begin
    perform id from public.atlas_sample_morning_notes;
    raise exception 'Anonymous role unexpectedly has read access.';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.atlas_sample_morning_notes (written_on, priority) values (current_date, 'Anonymous write must fail');
    raise exception 'Unexpected anonymous write.';
  exception when insufficient_privilege then null;
  end;
end
$anon_test$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('atlas_test.owner'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('atlas_test.owner'), 'role', 'authenticated')::text, true);
do $owner_delete$
declare
  changed_count integer;
begin
  delete from public.studio_collaborators where id = current_setting('atlas_test.contact')::uuid
    and version_id = current_setting('atlas_test.version')::uuid;
  get diagnostics changed_count = row_count;
  if changed_count <> 1 then raise exception 'Owner delete did not match the current row.'; end if;
end
$owner_delete$;
rollback;
