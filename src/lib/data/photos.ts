import { createClient } from "@/lib/supabase/server";
import { PHOTO_COLUMNS, type StopPhoto } from "@/lib/photos";

/** The trip's stop photos, oldest first. RLS limits this to members. */
export async function listStopPhotos(tripId: string): Promise<StopPhoto[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stop_photos")
    .select(PHOTO_COLUMNS)
    .eq("trip_id", tripId)
    .order("created_at")
    .returns<StopPhoto[]>();
  if (error) throw error;
  return data ?? [];
}

export type PhotoUsage = { photos: number; tripBytes: number; usedBytes: number };

/** Photo storage: this trip's, and the whole app's (all trips share the plan's space). */
export async function photoUsage(tripId: string): Promise<PhotoUsage | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("photo_usage", { p_trip_id: tripId }).maybeSingle<{
    photos: number;
    trip_bytes: number;
    used_bytes: number;
  }>();
  return data ? { photos: data.photos, tripBytes: Number(data.trip_bytes), usedBytes: Number(data.used_bytes) } : null;
}
