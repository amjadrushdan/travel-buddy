-- Photos on plan stops, for the after-trip cards. Limits are enforced by the database:
--   * private bucket "trip-photos": only trip members can view; owners/editors add and remove
--   * 1 MB per file, WebP or JPEG only (the app shrinks to 1600px + a 400px thumbnail first)
--   * file names are "<trip id>/<photo id>.<ext>" and "<trip id>/<photo id>-t.<ext>", and a
--     file can only be added for a photo row that already exists in that trip
--   * at most 1500 photos per trip and 20 per stop
--   * at most 600 files (300 photos) uploaded per trip per rolling 24 hours
-- A deleted stop keeps its photos (item_id becomes null), so the trip's cards still have them.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-photos', 'trip-photos', false, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create table public.stop_photos (
  id          uuid primary key,  -- chosen by the app, so the file names are known before upload
  trip_id     uuid not null references public.trips (id) on delete cascade,
  item_id     uuid references public.itinerary_items (id) on delete set null,
  ext         text not null check (ext in ('webp', 'jpg')),
  width       int check (width between 1 and 4000),
  height      int check (height between 1 and 4000),
  taken_at    timestamptz,
  caption     text check (char_length(caption) <= 120),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);

create index stop_photos_trip_item_idx on public.stop_photos (trip_id, item_id);
create index stop_photos_created_by_idx on public.stop_photos (created_by);

-- Same trip as the stop, and under the per-trip and per-stop caps.
create function private.stop_photo_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.item_id is not null and not exists (
    select 1 from public.itinerary_items i where i.id = new.item_id and i.trip_id = new.trip_id
  ) then
    raise exception 'photo stop is not in this trip' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('trip-photos:' || new.trip_id::text));
    if (select count(*) from public.stop_photos where trip_id = new.trip_id) >= 1500 then
      raise exception 'photo limit: 1500 photos per trip' using errcode = '42501';
    end if;
  end if;
  if new.item_id is not null and (tg_op = 'INSERT' or new.item_id is distinct from old.item_id)
     and (select count(*) from public.stop_photos where item_id = new.item_id) >= 20 then
    raise exception 'photo limit: 20 photos per stop' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.stop_photo_check() from public, anon, authenticated;

create trigger stop_photos_check
  before insert or update on public.stop_photos
  for each row execute function private.stop_photo_check();

-- ---------------------------------------------------------------
-- RLS: members read; owners and editors add and move; owners, or the person who added it, delete
-- ---------------------------------------------------------------
alter table public.stop_photos enable row level security;

create policy stop_photos_select on public.stop_photos
  for select to authenticated
  using (private.trip_role(trip_id) is not null);

create policy stop_photos_insert on public.stop_photos
  for insert to authenticated
  with check (private.trip_role(trip_id) in ('owner', 'editor'));

create policy stop_photos_update on public.stop_photos
  for update to authenticated
  using (private.trip_role(trip_id) in ('owner', 'editor'))
  with check (private.trip_role(trip_id) in ('owner', 'editor'));

create policy stop_photos_delete on public.stop_photos
  for delete to authenticated
  using (
    private.trip_role(trip_id) = 'owner'
    or (private.trip_role(trip_id) = 'editor' and created_by = auth.uid())
  );

revoke all on public.stop_photos from anon;
revoke insert, update on public.stop_photos from authenticated;
grant insert (id, trip_id, item_id, ext, width, height, taken_at, caption) on public.stop_photos to authenticated;
grant update (item_id, caption) on public.stop_photos to authenticated;

-- ---------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------

-- "<trip uuid>/<photo uuid>[-t].<webp|jpg>" → the trip id, else null
create function private.photo_trip(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-t)?\.(webp|jpg)$'
    then split_part(p_name, '/', 1)::uuid
  end;
$$;

-- The file belongs to an existing photo row of that trip, with the same extension.
create function private.photo_file_ok(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.stop_photos p
    where p.trip_id = private.photo_trip(p_name)
      and p.id = substring(split_part(p_name, '/', 2) from 1 for 36)::uuid
      and p_name like '%.' || p.ext
  );
$$;

revoke all on function private.photo_trip(text) from public, anon;
revoke all on function private.photo_file_ok(text) from public, anon;
grant execute on function private.photo_trip(text) to authenticated;
grant execute on function private.photo_file_ok(text) to authenticated;

create table private.photo_upload_log (
  id       bigint generated always as identity primary key,
  trip_id  uuid not null,
  at       timestamptz not null default now()
);
create index photo_upload_log_trip_at on private.photo_upload_log (trip_id, at);
revoke all on private.photo_upload_log from public, anon, authenticated;

-- The daily cap, on the real insert (the Storage API checks RLS in a transaction it rolls back).
create function private.photo_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip uuid := private.photo_trip(new.name);
begin
  if v_trip is null then
    raise exception 'photo file name not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('trip-photo-files:' || v_trip::text));
  if (select count(*) from private.photo_upload_log where trip_id = v_trip and at > now() - interval '24 hours') >= 600 then
    raise exception 'photo limit: 300 photos per trip per day' using errcode = '42501';
  end if;
  insert into private.photo_upload_log (trip_id) values (v_trip);
  delete from private.photo_upload_log where at < now() - interval '2 days';
  return new;
end;
$$;

revoke all on function private.photo_before_insert() from public, anon, authenticated;

create trigger trip_photos_limits
  before insert on storage.objects
  for each row
  when (new.bucket_id = 'trip-photos')
  execute function private.photo_before_insert();

create policy trip_photos_select on storage.objects
  for select to authenticated
  using (bucket_id = 'trip-photos' and private.trip_role(private.photo_trip(name)) is not null);

create policy trip_photos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'trip-photos'
    and private.trip_role(private.photo_trip(name)) in ('owner', 'editor')
    and private.photo_file_ok(name)
  );

-- Files go after their row is deleted (the row's delete policy decides who may remove a photo).
create policy trip_photos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'trip-photos'
    and private.trip_role(private.photo_trip(name)) in ('owner', 'editor')
    and not private.photo_file_ok(name)
  );
-- No update policy: files are never overwritten.
