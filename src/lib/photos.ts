// Photos on plan stops: limits, file names and URLs (shared by server and browser).
// The database enforces the same limits (migration 20261207000022_stop_photos.sql).

export const PHOTO_BUCKET = "trip-photos";
/** Long edge of the saved photo, big enough for a 1080px-wide card. */
export const PHOTO_EDGE = 1600;
export const PHOTO_MAX_BYTES = 1024 * 1024;
/** The small copy shown in the Plan. */
export const THUMB_EDGE = 400;
export const THUMB_MAX_BYTES = 120 * 1024;
export const PHOTOS_PER_STOP = 20;
/** Photos picked at once. */
export const PICK_MAX = 10;
/** Storage on the free Supabase plan, shared by every trip, cover photo and document. */
export const STORAGE_BYTES = 1024 ** 3;
/** Most photos one trip can have (the database checks this too). */
export const PHOTOS_PER_TRIP = 1500;

export type StopPhoto = {
  id: string;
  item_id: string | null;
  ext: "webp" | "jpg";
  width: number | null;
  height: number | null;
  caption: string | null;
  created_by: string | null;
  created_at: string;
};

export const PHOTO_COLUMNS = "id, item_id, ext, width, height, caption, created_by, created_at";

export const extOf = (type: "image/webp" | "image/jpeg"): StopPhoto["ext"] => (type === "image/webp" ? "webp" : "jpg");

/** Storage paths: "<trip>/<photo>.webp" and "<trip>/<photo>-t.webp". */
export function photoPaths(tripId: string, p: Pick<StopPhoto, "id" | "ext">) {
  return { full: `${tripId}/${p.id}.${p.ext}`, thumb: `${tripId}/${p.id}-t.${p.ext}` };
}

/** Same-origin URL (members only; the photo never changes, so it's cached for good). */
export function photoSrc(tripId: string, p: Pick<StopPhoto, "id" | "ext">, size: "thumb" | "full"): string {
  return `/trips/${tripId}/photos/${p.id}${size === "thumb" ? "-t" : ""}.${p.ext}`;
}

const FILE_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(-t)?\.(webp|jpg)$/;

/** "<photo id>[-t].<ext>" from a URL, or null. */
export function parsePhotoFile(file: string): { id: string; thumb: boolean; ext: StopPhoto["ext"] } | null {
  const m = FILE_RE.exec(file);
  return m ? { id: m[1], thumb: !!m[2], ext: m[3] as StopPhoto["ext"] } : null;
}

/** A readable message for a failed upload or save. */
export function photoError(message: string): string {
  if (/20 photos per stop/i.test(message)) return `A stop can have up to ${PHOTOS_PER_STOP} photos.`;
  if (/1500 photos per trip/i.test(message)) return "This trip has reached 1,500 photos.";
  if (/per trip per day/i.test(message)) return "That's 300 photos for this trip today. Try again tomorrow.";
  if (/row-level security|policy|unauthori[sz]ed|403/i.test(message)) return "Only owners and editors can add photos.";
  if (/payload too large|exceeded the maximum|413/i.test(message)) return "That photo is still too large.";
  if (/fetch|network|failed to/i.test(message)) return "Couldn't reach the server. Are you offline?";
  return message;
}
