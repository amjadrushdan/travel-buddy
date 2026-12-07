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
