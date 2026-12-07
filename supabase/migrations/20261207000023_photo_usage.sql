-- How much photo storage a trip uses, and how much the whole app uses (the free plan's 1 GB
-- is shared by every trip, cover photos and documents). For the Photo card page.
-- Members only: anyone else gets no row.

create function public.photo_usage(p_trip_id uuid)
returns table (photos int, trip_bytes bigint, used_bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::int from public.stop_photos where trip_id = p_trip_id),
    (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects
      where bucket_id = 'trip-photos' and name like p_trip_id::text || '/%'),
    (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects)
  where private.trip_role(p_trip_id) is not null;
$$;

revoke all on function public.photo_usage(uuid) from public, anon;
grant execute on function public.photo_usage(uuid) to authenticated;
