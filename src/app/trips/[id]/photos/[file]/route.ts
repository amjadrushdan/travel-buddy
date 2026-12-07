import { createClient } from "@/lib/supabase/server";
import { PHOTO_BUCKET, parsePhotoFile } from "@/lib/photos";

// GET /trips/:id/photos/<photo id>[-t].<webp|jpg> — a stop photo from the app's own address.
// The member's own session reads the private bucket, so RLS decides who can see it.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  const f = parsePhotoFile(file);
  if (!/^[0-9a-f-]{36}$/.test(id) || !f) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).download(`${id}/${file}`);
  if (error || !data) return new Response("Not found", { status: 404 });

  return new Response(data, {
    headers: {
      "Content-Type": f.ext === "jpg" ? "image/jpeg" : "image/webp",
      // A photo never changes under its name. "private": only the member's own browser keeps it.
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
