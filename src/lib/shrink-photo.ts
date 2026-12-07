// Shrink a photo on the phone before upload (cover photos, stop photos). Browser only.

export type Shrunk = { blob: Blob; type: "image/webp" | "image/jpeg"; width: number; height: number };

/** Biggest photo we'll try to read from the phone, before shrinking. */
export const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024;

/** Decode a photo, honouring the phone's rotation flag. */
export async function decodePhoto(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (!file.type.startsWith("image/")) throw new Error("Pick a photo (JPEG, PNG or WebP).");
  if (file.size > MAX_ORIGINAL_BYTES) throw new Error("That photo is over 25 MB. Pick a smaller one.");
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch {
      throw new Error("Couldn't read that photo. Try a JPEG or PNG.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Shrink to `edge` px on the long side and at most `maxBytes`, as WebP (JPEG where the browser
 * can't write WebP). Re-drawing also drops EXIF data such as the photo's GPS location.
 */
export async function shrinkImage(
  src: ImageBitmap | HTMLImageElement,
  edge: number,
  maxBytes: number,
  quality = 0.82,
): Promise<Shrunk> {
  const w = "naturalWidth" in src ? src.naturalWidth : src.width;
  const h = "naturalHeight" in src ? src.naturalHeight : src.height;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = Math.min(1, edge / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);

    let blob = await toBlob(canvas, "image/webp", quality);
    let type: Shrunk["type"] = "image/webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await toBlob(canvas, "image/jpeg", quality);
      type = "image/jpeg";
    }
    if (blob && blob.size <= maxBytes) return { blob, type, width: canvas.width, height: canvas.height };
    quality = Math.max(0.5, quality - 0.1);
    edge = Math.round(edge * 0.85);
  }
  throw new Error("Couldn't make that photo small enough. Try another one.");
}

/** Decode and shrink one file. */
export async function shrinkPhoto(file: File, edge: number, maxBytes: number): Promise<Shrunk> {
  const src = await decodePhoto(file);
  try {
    return await shrinkImage(src, edge, maxBytes);
  } finally {
    if ("close" in src) src.close();
  }
}
