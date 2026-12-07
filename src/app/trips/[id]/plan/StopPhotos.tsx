"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EscClose, useOnline } from "@/components/ui";
import { decodePhoto, shrinkImage } from "@/lib/shrink-photo";
import {
  PHOTO_BUCKET,
  PHOTO_EDGE,
  PHOTO_MAX_BYTES,
  PHOTOS_PER_STOP,
  PICK_MAX,
  THUMB_EDGE,
  THUMB_MAX_BYTES,
  extOf,
  photoError,
  photoPaths,
  photoSrc,
  type StopPhoto,
} from "@/lib/photos";

/** Shown on thumbnails before "+n". */
const SHOW = 4;

function CameraIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h3l1.5-2.5h7L17 8h3v11H4Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function GalleryIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m20.5 16-4.5-4.5-8 8" />
    </svg>
  );
}

/** Upload one picked file: shrink twice, save the row, then the two files. */
async function addOne(tripId: string, itemId: string, file: File): Promise<void> {
  const src = await decodePhoto(file);
  let full, thumb;
  try {
    full = await shrinkImage(src, PHOTO_EDGE, PHOTO_MAX_BYTES);
    thumb = await shrinkImage(src, THUMB_EDGE, THUMB_MAX_BYTES, 0.75);
  } finally {
    if ("close" in src) src.close();
  }
  if (thumb.type !== full.type) throw new Error("Couldn't prepare that photo. Try another one.");

  const supabase = createClient();
  const photo = { id: crypto.randomUUID(), ext: extOf(full.type) };
  const { error: rowErr } = await supabase.from("stop_photos").insert({
    id: photo.id,
    trip_id: tripId,
    item_id: itemId,
    ext: photo.ext,
    width: full.width,
    height: full.height,
  });
  if (rowErr) throw new Error(photoError(rowErr.message));

  const paths = photoPaths(tripId, photo);
  const opts = { contentType: full.type, upsert: false, cacheControl: "31536000" };
  const up1 = await supabase.storage.from(PHOTO_BUCKET).upload(paths.full, full.blob, opts);
  const up2 = up1.error ? null : await supabase.storage.from(PHOTO_BUCKET).upload(paths.thumb, thumb.blob, opts);
  const err = up1.error ?? up2?.error;
  if (err) {
    // Undo, so a half-saved photo doesn't show as broken.
    await supabase.from("stop_photos").delete().eq("id", photo.id);
    if (!up1.error) await supabase.storage.from(PHOTO_BUCKET).remove([paths.full]);
    throw new Error(photoError(err.message));
  }
}

/**
 * A stop's photos in the Plan: a row of thumbnails; tap one to see them full screen.
 */
export function StopPhotos({
  tripId,
  title,
  photos,
  canDelete,
  onToast,
}: {
  tripId: string;
  title: string;
  photos: StopPhoto[];
  canDelete: (p: StopPhoto) => boolean;
  onToast: (msg: string) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  const more = photos.length - SHOW;
  return (
    <>
      <div className="mt-1.5 flex gap-1.5">
        {photos.slice(0, SHOW).map((p, k) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setOpen(k)}
            aria-label={`Photo ${k + 1} of ${photos.length} at ${title}`}
            className="relative size-14 flex-none overflow-hidden rounded-sm bg-line"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- private, same-origin, already sized */}
            <img src={photoSrc(tripId, p, "thumb")} alt="" loading="lazy" className="size-full object-cover" />
            {k === SHOW - 1 && more > 0 && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-sm font-semibold text-white">+{more}</span>
            )}
          </button>
        ))}
      </div>
      {open !== null && (
        <PhotoViewer
          tripId={tripId}
          title={title}
          photos={photos}
          start={open}
          canDelete={canDelete}
          onClose={() => setOpen(null)}
          onToast={onToast}
        />
      )}
    </>
  );
}

/**
 * The camera button for a stop. Asks: take a photo now, or choose up to 10 from the phone; then
 * uploads them one by one.
 */
export function AddPhotosButton({
  tripId,
  itemId,
  title,
  count,
  onToast,
}: {
  tripId: string;
  itemId: string;
  title: string;
  count: number;
  onToast: (msg: string) => void;
}) {
  const router = useRouter();
  const online = useOnline();
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const room = PHOTOS_PER_STOP - count;

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length === 0) return;
    const take = files.slice(0, Math.min(PICK_MAX, room));
    let done = 0;
    let failed: string | null = null;
    for (const f of take) {
      setBusy(`${done + 1}/${take.length}`);
      try {
        await addOne(tripId, itemId, f);
        done++;
      } catch (err) {
        failed = (err as Error).message;
        break;
      }
    }
    setBusy(null);
    const skipped = files.length - take.length;
    if (failed) onToast(done ? `Added ${done}. ${failed}` : failed);
    else
      onToast(
        `${done === 1 ? "Photo" : `${done} photos`} added` +
          (skipped ? ` · ${skipped} not added (up to ${Math.min(PICK_MAX, room)} at a time)` : ""),
      );
    if (done) start(() => router.refresh());
  }

  if (room <= 0) return null;
  return (
    <>
      <button
        type="button"
        disabled={!!busy || !online}
        onClick={() => setAsk(true)}
        aria-label={online ? `Add photos to ${title}` : "You're offline"}
        className="mt-1.5 flex size-8 items-center justify-center rounded-full border border-line bg-surface text-muted active:bg-bg"
      >
        {busy ? <span className="font-mono text-[10px] font-semibold text-ink">{busy}</span> : <CameraIcon />}
      </button>
      <input ref={library} type="file" accept="image/*" multiple className="hidden" onChange={onFiles} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFiles} />
      {ask && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/35 lg:items-center lg:p-6" onClick={() => setAsk(false)}>
          <div
            role="dialog"
            aria-label={`Add photos to ${title}`}
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-[480px] flex-col gap-2.5 rounded-t-[22px] bg-bg px-5 pt-5 pb-[max(28px,env(safe-area-inset-bottom))] text-ink lg:max-w-[420px] lg:rounded-[22px] lg:pb-6"
          >
            <div className="mx-auto h-1 w-10 rounded-full bg-line lg:hidden" />
            <EscClose onClose={() => setAsk(false)} />
            <div className="flex flex-col gap-0.5">
              <span className="text-xl font-bold">Add photos</span>
              <span className="truncate text-sm text-muted">{title}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setAsk(false);
                camera.current?.click();
              }}
              className="flex items-center gap-3 rounded-sm bg-ink p-[15px] text-base font-semibold text-white"
            >
              <CameraIcon size={20} />
              Take photo
            </button>
            <button
              type="button"
              onClick={() => {
                setAsk(false);
                library.current?.click();
              }}
              className="flex items-center gap-3 rounded-sm border border-line bg-surface p-[15px] text-base font-semibold"
            >
              <GalleryIcon />
              Choose from library
              <span className="ml-auto text-[13px] font-normal text-muted">up to {Math.min(PICK_MAX, room)}</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function PhotoViewer({
  tripId,
  title,
  photos,
  start,
  canDelete,
  onClose,
  onToast,
}: {
  tripId: string;
  title: string;
  photos: StopPhoto[];
  start: number;
  canDelete: (p: StopPhoto) => boolean;
  onClose: () => void;
  onToast: (msg: string) => void;
}) {
  const router = useRouter();
  const [i, setI] = useState(Math.min(start, photos.length - 1));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, startT] = useTransition();
  const x0 = useRef<number | null>(null);
  const p = photos[i];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((x) => Math.min(photos.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [photos.length]);

  useEffect(() => setConfirm(false), [i]);

  if (!p) return null;

  async function remove() {
    setBusy(true);
    const supabase = createClient();
    const { error, count } = await supabase.from("stop_photos").delete({ count: "exact" }).eq("id", p.id);
    if (error || !count) {
      setBusy(false);
      onToast(error ? photoError(error.message) : "Only the owner or the person who added it can remove this photo.");
      return;
    }
    const paths = photoPaths(tripId, p);
    await supabase.storage.from(PHOTO_BUCKET).remove([paths.full, paths.thumb]);
    onToast("Photo removed");
    onClose();
    startT(() => router.refresh());
  }

  return (
    <div
      role="dialog"
      aria-label={`Photos at ${title}`}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      onTouchStart={(e) => (x0.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (x0.current == null) return;
        const dx = e.changedTouches[0].clientX - x0.current;
        if (dx < -50) setI((x) => Math.min(photos.length - 1, x + 1));
        if (dx > 50) setI((x) => Math.max(0, x - 1));
        x0.current = null;
      }}
    >
      <EscClose onClose={onClose} />
      <div className="flex items-center justify-between gap-3 px-4 pt-[calc(12px+env(safe-area-inset-top))] pb-3">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] font-semibold">{title}</span>
          <span className="font-mono text-xs text-white/60">
            {i + 1} / {photos.length}
          </span>
        </div>
        <button type="button" onClick={onClose} className="rounded-full bg-white/15 px-3.5 py-1.5 text-[13px] font-semibold">
          Close
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- private, same-origin */}
        <img key={p.id} src={photoSrc(tripId, p, "full")} alt={`Photo ${i + 1} at ${title}`} className="max-h-full max-w-full object-contain" />
        {i > 0 && (
          <button type="button" aria-label="Previous photo" onClick={() => setI(i - 1)} className="absolute left-2 hidden size-10 items-center justify-center rounded-full bg-white/15 text-xl lg:flex">
            ‹
          </button>
        )}
        {i < photos.length - 1 && (
          <button type="button" aria-label="Next photo" onClick={() => setI(i + 1)} className="absolute right-2 hidden size-10 items-center justify-center rounded-full bg-white/15 text-xl lg:flex">
            ›
          </button>
        )}
      </div>
      <div className="flex min-h-[56px] items-center justify-center gap-3 px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
        {canDelete(p) &&
          (confirm ? (
            <>
              <span className="text-[13px] text-white/70">Remove this photo for everyone?</span>
              <button type="button" disabled={busy} onClick={remove} className="rounded-full bg-bad px-3.5 py-1.5 text-[13px] font-semibold">
                {busy ? "Removing…" : "Remove"}
              </button>
              <button type="button" disabled={busy} onClick={() => setConfirm(false)} className="rounded-full bg-white/15 px-3.5 py-1.5 text-[13px] font-semibold">
                Keep
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} className="rounded-full bg-white/15 px-3.5 py-1.5 text-[13px] font-semibold">
              Remove photo
            </button>
          ))}
      </div>
    </div>
  );
}
