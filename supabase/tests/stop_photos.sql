-- Stop photos check. Run as a superuser; always ends in an exception (rollback):
--   "STOP PHOTOS OK" = pass, "FAIL ..." = the assertion that broke.

do $$
declare
  o uuid := gen_random_uuid();  -- owner
  e uuid := gen_random_uuid();  -- editor
  v uuid := gen_random_uuid();  -- viewer
  s uuid := gen_random_uuid();  -- stranger
  trip uuid; other uuid; it uuid; it2 uuid; oit uuid;
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); n int; k int;
begin
  insert into auth.users (id, raw_user_meta_data, aud, role, is_anonymous) values
    (o, '{"name":"Owner"}', 'authenticated', 'authenticated', true),
    (e, '{"name":"Editor"}', 'authenticated', 'authenticated', true),
    (v, '{"name":"Viewer"}', 'authenticated', 'authenticated', true),
    (s, '{"name":"Stranger"}', 'authenticated', 'authenticated', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  other := public.create_trip('Other', null, null, null);
  insert into public.itinerary_items (trip_id, day, title) values (other, '2026-12-13', 'Other stop') returning id into oit;

  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  trip := public.create_trip('Japan 26', 'Tokyo', '2026-12-12', '2026-12-21');
  insert into public.itinerary_items (trip_id, day, title) values (trip, '2026-12-14', 'Senso-ji') returning id into it;
  insert into public.itinerary_items (trip_id, day, title) values (trip, '2026-12-14', 'Shibuya') returning id into it2;
  perform set_config('role', 'postgres', true);
  insert into public.trip_members (trip_id, user_id, role) values (trip, e, 'editor'), (trip, v, 'viewer');
  perform set_config('role', 'authenticated', true);

  -- editor adds a photo; created_by is theirs
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  insert into public.stop_photos (id, trip_id, item_id, ext, width, height) values (p1, trip, it, 'webp', 1600, 1200);
  if (select created_by from public.stop_photos where id = p1) <> e then raise exception 'FAIL created_by not the uploader'; end if;
  begin
    insert into public.stop_photos (id, trip_id, item_id, ext, created_by) values (gen_random_uuid(), trip, it, 'webp', o);
    raise exception 'FAIL created_by could be set';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.stop_photos (id, trip_id, item_id, ext) values (gen_random_uuid(), trip, oit, 'webp');
    raise exception 'FAIL photo on another trip''s stop';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.stop_photos (id, trip_id, item_id, ext) values (gen_random_uuid(), trip, it, 'png');
    raise exception 'FAIL png accepted';
  exception when check_violation then null; end;

  -- files: only for an existing row, right name and extension
  insert into storage.objects (bucket_id, name) values ('trip-photos', trip || '/' || p1 || '.webp');
  insert into storage.objects (bucket_id, name) values ('trip-photos', trip || '/' || p1 || '-t.webp');
  begin
    insert into storage.objects (bucket_id, name) values ('trip-photos', trip || '/' || gen_random_uuid() || '.webp');
    raise exception 'FAIL file without a photo row';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('trip-photos', trip || '/' || p1 || '.jpg');
    raise exception 'FAIL file with the wrong extension';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('trip-photos', trip || '/../' || p1 || '.webp');
    raise exception 'FAIL bad file name';
  exception when insufficient_privilege then null; end;

  -- viewer: sees, can't add
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  if (select count(*) from public.stop_photos where trip_id = trip) <> 1 then raise exception 'FAIL viewer can''t see photos'; end if;
  if (select count(*) from storage.objects where bucket_id = 'trip-photos' and name like trip || '/%') <> 2 then raise exception 'FAIL viewer can''t see files'; end if;
  begin
    insert into public.stop_photos (id, trip_id, item_id, ext) values (gen_random_uuid(), trip, it, 'webp');
    raise exception 'FAIL viewer added a photo';
  exception when insufficient_privilege then null; end;

  -- stranger: sees nothing
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  if (select count(*) from public.stop_photos where trip_id = trip) <> 0 then raise exception 'FAIL stranger sees photos'; end if;
  if (select count(*) from storage.objects where bucket_id = 'trip-photos' and name like trip || '/%') <> 0 then raise exception 'FAIL stranger sees files'; end if;

  -- 20 per stop
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  for k in 1..19 loop
    insert into public.stop_photos (id, trip_id, item_id, ext) values (gen_random_uuid(), trip, it, 'webp');
  end loop;
  begin
    insert into public.stop_photos (id, trip_id, item_id, ext) values (gen_random_uuid(), trip, it, 'webp');
    raise exception 'FAIL 21st photo on one stop';
  exception when insufficient_privilege then null; end;
  begin
    update public.stop_photos set item_id = it where id = (select id from public.stop_photos where item_id = it limit 1);
  exception when insufficient_privilege then raise exception 'FAIL re-saving a photo on a full stop refused'; end;

  -- owner's photo: the editor can't delete it, the owner can delete the editor's
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.stop_photos (id, trip_id, item_id, ext) values (p2, trip, it2, 'jpg');
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  delete from public.stop_photos where id = p2;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL editor deleted the owner''s photo'; end if;

  -- files can't be removed while their photo exists (Storage blocks deletes from SQL, so check
  -- the delete policy's condition: a file is removable only once its photo row is gone)
  if not private.photo_file_ok(trip || '/' || p1 || '.webp') then raise exception 'FAIL file looks removable while its photo exists'; end if;

  -- editor deletes their own photo; its files are then removable
  delete from public.stop_photos where id = p1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL editor can''t delete own photo'; end if;
  if private.photo_file_ok(trip || '/' || p1 || '-t.webp') then raise exception 'FAIL file of a deleted photo not removable'; end if;

  -- deleting a stop keeps its photos
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  delete from public.itinerary_items where id = it2;
  if (select item_id from public.stop_photos where id = p2) is not null then raise exception 'FAIL photo not kept when stop deleted'; end if;

  raise exception 'STOP PHOTOS OK';
end;
$$;
