"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Caveat } from "next/font/google";
import { CARD_SIZE, drawCard, type CardInput, type CardStyle, type Shot } from "@/lib/cards/draw";
import { dayParts, formatDay, shortTime } from "@/lib/format";
import { PHOTOS_PER_TRIP, STORAGE_BYTES, photoSrc, type StopPhoto } from "@/lib/photos";
import type { PhotoUsage } from "@/lib/data/photos";

// The handwriting on the prints. Bundled at build time, like the app's other fonts.
const caveat = Caveat({ subsets: ["latin"], weight: "600", display: "swap" });
const SANS = '"Josefin Sans", system-ui, sans-serif';

type Item = { id: string; day: string; start_time: string | null; title: string };
type Trip = { id: string; name: string; destination: string | null; start_date: string | null };

const STYLES: { id: CardStyle; name: string; size: string; pick: number }[] = [
  { id: "print", name: "One print", size: "Post 4:5", pick: 1 },
  { id: "day", name: "One day", size: "Story 9:16", pick: 3 },
  { id: "stack", name: "Stack", size: "Story 9:16", pick: 3 },
];

const input = "w-full rounded-sm border border-line bg-surface p-3 text-base outline-none focus:border-ink";

/** "2026-12-16" → "16.12.26" */
const stampDate = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(2, 4)}`;

/** Spread `n` picks across the list (first, middle, last…). */
function spread<T>(list: T[], n: number): T[] {
  if (list.length <= n) return list;
  return Array.from({ length: n }, (_, k) => list[Math.round((k * (list.length - 1)) / (n - 1))]);
}

/** Photos load once; the card redraws from the same images. */
const loaded = new Map<string, Promise<HTMLImageElement>>();
function loadImage(src: string): Promise<HTMLImageElement> {
  let p = loaded.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Couldn't load a photo."));
      img.src = src;
    });
    loaded.set(src, p);
  }
  return p;
}

export function CardMaker({
  trip,
  members,
  days,
  titles,
  items,
  photos,
  usage,
}: {
  trip: Trip;
  members: number;
  days: string[];
  titles: Record<string, string>;
  items: Item[];
  photos: StopPhoto[];
  usage: PhotoUsage | null;
}) {
  const itemOf = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const order = useMemo(() => new Map(items.map((i, k) => [i.id, k])), [items]);
  // Photos in plan order (day, then stop), the ones without a stop last.
  const all = useMemo(
    () => [...photos].sort((a, b) => (order.get(a.item_id ?? "") ?? 1e9) - (order.get(b.item_id ?? "") ?? 1e9)),
    [photos, order],
  );
  const dayOfPhoto = (p: StopPhoto) => (p.item_id ? itemOf.get(p.item_id)?.day : undefined);
  const photoDays = days.filter((d) => all.some((p) => dayOfPhoto(p) === d));

  const [style, setStyle] = useState<CardStyle>("print");
  const [picked, setPicked] = useState<Record<CardStyle, string[]>>(() => ({
    print: all.length ? [all[0].id] : [],
    day: [],
    stack: spread(all, 3).map((p) => p.id),
  }));
  const [day, setDay] = useState<string>(
    () => [...photoDays].sort((a, b) => all.filter((p) => dayOfPhoto(p) === b).length - all.filter((p) => dayOfPhoto(p) === a).length)[0] ?? "",
  );
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [prepared, setPrepared] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ready = useRef<File | null>(null);

  const dayPhotos = all.filter((p) => dayOfPhoto(p) === day);
  // One day: by default the first photo of up to 3 different stops, in order.
  const dayPicked = picked.day.length
    ? picked.day.filter((id) => dayPhotos.some((p) => p.id === id))
    : spread(dayPhotos.filter((p, k, arr) => arr.findIndex((q) => q.item_id === p.item_id) === k), 3).map((p) => p.id);
  const chosen = style === "day" ? dayPicked : picked[style];
  const meta = STYLES.find((s) => s.id === style)!;
  const fileName = `${trip.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}-${style}.jpg`;

  const caption = (p: StopPhoto, withTime: boolean) => {
    const it = p.item_id ? itemOf.get(p.item_id) : undefined;
    if (!it) return "";
    return withTime && it.start_time ? `${shortTime(it.start_time)} ${it.title}` : it.title;
  };
  const field = (key: string, fallback: string) => edits[key] ?? fallback;
  const setField = (key: string, v: string) => setEdits((e) => ({ ...e, [key]: v }));

  const dayNo = days.indexOf(day) + 1;
  const start = trip.start_date ? dayParts(trip.start_date) : null;
  const firstPrint = all.find((p) => p.id === picked.print[0]);
  const printItem = firstPrint?.item_id ? itemOf.get(firstPrint.item_id) : undefined;

  // What to draw, as plain values (so the effect below only redraws when something changed).
  const spec = JSON.stringify(
    style === "print"
      ? { style, ids: chosen, caption: firstPrint ? field(`print:${firstPrint.id}`, caption(firstPrint, false)) : "", date: field("print:date", printItem ? stampDate(printItem.day) : ""), footer: field("print:footer", trip.name) }
      : style === "day"
        ? {
            style,
            ids: chosen,
            captions: chosen.map((id) => {
              const p = all.find((x) => x.id === id)!;
              return field(`day:${id}`, caption(p, true));
            }),
            title: field(`day:title:${day}`, day ? `Day ${dayNo} · ${titles[day] ?? itemOf.get(dayPhotos[0]?.item_id ?? "")?.title ?? ""}` : ""),
            footer: field("day:footer", day ? `${trip.name} · ${formatDay(day)}` : trip.name),
          }
        : {
            style,
            ids: chosen,
            caption: field("stack:caption", `${days.length} days, ${members} of us`),
            name: field("stack:name", trip.name),
            stamp: [
              field("stack:stamp1", (trip.destination ?? "Trip").split(/[\s·,]+/)[0].toUpperCase().slice(0, 10)),
              field("stack:stamp2", start ? `${start.mon.toUpperCase()} ${trip.start_date!.slice(0, 4)}` : ""),
            ],
          },
  );

  useEffect(() => {
    let stop = false;
    const s = JSON.parse(spec);
    (async () => {
      try {
        const family = caveat.style.fontFamily;
        // Load only the real fonts. next/font's fallback face is local("Arial"), which Android
        // doesn't have, so asking for the whole list fails there with "A network error occurred".
        // If a font still won't load, draw anyway with whatever the phone has.
        await Promise.allSettled([
          document.fonts.load(`600 60px ${family.split(",")[0]}`),
          document.fonts.load('600 26px "Josefin Sans"'),
        ]);
        const imgs = await Promise.all(
          (s.ids as string[]).map((id) => {
            const p = all.find((x) => x.id === id);
            return p ? loadImage(photoSrc(trip.id, p, "full")) : null;
          }),
        );
        if (stop || !canvas.current) return;
        const shots: Shot[] = imgs.flatMap((img, k) => (img ? [{ img, caption: s.captions?.[k] ?? "" }] : []));
        const input: CardInput =
          s.style === "print"
            ? { style: "print", shot: shots[0] ? { img: shots[0].img, caption: s.caption } : null, date: s.date, footer: s.footer }
            : s.style === "day"
              ? { style: "day", title: s.title, shots, footer: s.footer }
              : { style: "stack", shots, caption: s.caption, name: s.name, stamp: s.stamp };
        drawCard(canvas.current, input, family, SANS);
        setError(null);
        // Have the image file ready before the tap on Share.
        ready.current = null;
        setPrepared(false);
        canvas.current.toBlob(
          (b) => {
            if (stop || !b) return;
            ready.current = new File([b], fileName, { type: "image/jpeg" });
            setPrepared(true);
          },
          "image/jpeg",
          0.92,
        );
      } catch (e) {
        if (!stop) setError((e as Error).message);
      }
    })();
    return () => {
      stop = true;
    };
  }, [spec, all, trip.id, fileName]);

  function toggle(id: string) {
    setPicked((cur) => {
      const list = style === "day" ? dayPicked : cur[style];
      let next: string[];
      if (meta.pick === 1) next = [id];
      else if (list.includes(id)) next = list.filter((x) => x !== id);
      else next = [...list, id].slice(-meta.pick);
      return { ...cur, [style]: next };
    });
  }

  // Called straight from the tap, with the file already made, so the phone still counts it as
  // the user's own action and opens the share sheet.
  async function share() {
    const file = ready.current;
    if (!file) return;
    if (!navigator.canShare?.({ files: [file] })) return save();
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      const name = (e as Error).name;
      if (name === "AbortError") return; // closed the share sheet
      if (name === "NotAllowedError") return save();
      setError("Couldn't open sharing. Use Save image instead.");
    }
  }

  // A data: link, not a blob: one. Android's download manager reads the link after the tap,
  // and a blob: link that's already been let go fails there as "Network error".
  function save() {
    if (!canvas.current) return;
    const a = document.createElement("a");
    a.href = canvas.current.toDataURL("image/jpeg", 0.92);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const { w, h } = CARD_SIZE[style];
  const grid = style === "day" ? dayPhotos : all;

  return (
    <main className={`flex flex-col gap-4 px-5 pt-[calc(16px+env(safe-area-inset-top))] pb-10 lg:pt-0 ${caveat.className}`}>
      <div className="flex flex-col gap-1 font-sans">
        <Link href={`/trips/${trip.id}/plan`} className="self-start py-1 text-[15px] font-semibold">
          ‹ Plan
        </Link>
        <h1 className="page-title">Photo card</h1>
      </div>

      {usage && <StorageLeft usage={usage} />}

      {all.length === 0 ? (
        <Link
          href={`/trips/${trip.id}/plan`}
          className="rounded-card border-[1.5px] border-dashed border-line p-5 text-center font-sans text-sm text-muted"
        >
          No photos yet. Add some to stops in the Plan with the camera button, then come back here.
        </Link>
      ) : (
        <div className="flex flex-col gap-4 font-sans">
          <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Card style">
            {STYLES.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={style === s.id}
                onClick={() => setStyle(s.id)}
                className={`flex flex-col items-start gap-0.5 rounded-sm border px-3 py-2.5 text-left ${
                  style === s.id ? "border-ink bg-ink text-white" : "border-line bg-surface"
                }`}
              >
                <span className="text-[14px] font-semibold">{s.name}</span>
                <span className={`text-[11px] ${style === s.id ? "opacity-75" : "text-muted"}`}>{s.size}</span>
              </button>
            ))}
          </div>

          <div className="flex justify-center rounded-card bg-bg">
            <canvas
              ref={canvas}
              width={w}
              height={h}
              aria-label="Card preview"
              className="h-auto w-full max-w-[340px] rounded-sm shadow-[0_8px_24px_rgba(0,0,0,.12)]"
              style={{ aspectRatio: `${w} / ${h}` }}
            />
          </div>

          {error && (
            <p role="alert" className="text-[13px] text-bad">
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={!prepared} onClick={share} className="rounded-sm bg-ink p-[13px] text-[15px] font-semibold text-white disabled:opacity-60">
              {prepared ? "Share" : "Preparing…"}
            </button>
            <button type="button" disabled={!prepared} onClick={save} className="rounded-sm border border-line bg-surface p-[13px] text-[15px] font-semibold">
              Save image
            </button>
          </div>

          {style === "day" && (
            <div className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5" role="tablist" aria-label="Day">
              {photoDays.map((d) => {
                const p = dayParts(d);
                return (
                  <button
                    key={d}
                    type="button"
                    role="tab"
                    aria-selected={d === day}
                    onClick={() => {
                      setDay(d);
                      setPicked((cur) => ({ ...cur, day: [] }));
                    }}
                    className={`flex w-12 flex-none flex-col items-center gap-0.5 rounded-sm border py-2 ${
                      d === day ? "border-ink bg-ink text-white" : "border-line bg-surface"
                    }`}
                  >
                    <span className="text-[11px] opacity-75">{p.dow}</span>
                    <span className="font-mono text-lg font-semibold">{p.d}</span>
                  </button>
                );
              })}
            </div>
          )}

          <Fields
            spec={JSON.parse(spec)}
            style={style}
            day={day}
            chosen={chosen}
            onChange={setField}
          />

          <div className="flex flex-col gap-2">
            <span className="label">
              {meta.pick === 1 ? "Pick a photo" : `Pick up to ${meta.pick} photos`} · {chosen.length}/{meta.pick}
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {grid.map((p) => {
                const n = chosen.indexOf(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={n !== -1}
                    aria-label={caption(p, true) || "Photo"}
                    onClick={() => toggle(p.id)}
                    className={`relative aspect-square overflow-hidden rounded-sm bg-line ${n !== -1 ? "ring-[3px] ring-ink ring-offset-2 ring-offset-bg" : ""}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- private, same-origin, already sized */}
                    <img src={photoSrc(trip.id, p, "thumb")} alt="" loading="lazy" className="size-full object-cover" />
                    {n !== -1 && meta.pick > 1 && (
                      <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-ink font-mono text-[11px] font-semibold text-white">
                        {n + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

/** 1536 → "1.5 KB", 3_500_000 → "3.3 MB" */
function size(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  const n = v < 10 && u > 0 ? Number(v.toFixed(1)) : Math.round(v);
  return `${n.toLocaleString()} ${units[u]}`;
}

/** Full photo + thumbnail, about what a phone photo comes to after shrinking. */
const TYPICAL_PHOTO_BYTES = 340 * 1024;

/** Photo space left: shared by all trips, so it's the app's total, plus this trip's share. */
function StorageLeft({ usage }: { usage: PhotoUsage }) {
  const left = Math.max(0, STORAGE_BYTES - usage.usedBytes);
  const used = Math.min(1, usage.usedBytes / STORAGE_BYTES);
  // The trip's own average once there are enough photos to go by.
  const perPhoto = usage.photos >= 10 ? Math.max(usage.tripBytes / usage.photos, 50 * 1024) : TYPICAL_PHOTO_BYTES;
  const room = Math.max(0, Math.min(Math.floor(left / perPhoto), PHOTOS_PER_TRIP - usage.photos));
  const low = used > 0.9;
  return (
    <section aria-label="Photo storage" className="flex flex-col gap-2 rounded-card bg-surface p-4 font-sans">
      <div className="flex items-baseline justify-between gap-3">
        <span className="label">Storage left</span>
        <span className={`font-mono text-[15px] font-semibold ${low ? "text-bad" : ""}`}>
          {size(left)} <span className="font-sans text-[13px] font-normal text-muted">of {size(STORAGE_BYTES)}</span>
        </span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-line"
        role="meter"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(used * 100)}
      >
        <div className={`h-full rounded-full ${low ? "bg-bad" : "bg-ink"}`} style={{ width: `${Math.max(used * 100, 1)}%` }} />
      </div>
      <p className="text-[13px] text-muted">
        {usage.photos
          ? `This trip: ${usage.photos.toLocaleString()} ${usage.photos === 1 ? "photo" : "photos"}, ${size(usage.tripBytes)}. `
          : "No photos on this trip yet. "}
        Room for about {room.toLocaleString()} more.
      </p>
    </section>
  );
}

/** The words on the card, pre-filled from the plan and editable. */
function Fields({
  spec,
  style,
  day,
  chosen,
  onChange,
}: {
  spec: Record<string, unknown>;
  style: CardStyle;
  day: string;
  chosen: string[];
  onChange: (key: string, v: string) => void;
}) {
  const row = (label: string, key: string, value: string, max = 60) => (
    <label key={key} className="flex flex-col gap-1">
      <span className="text-[12px] text-muted">{label}</span>
      <input className={input} value={value} maxLength={max} onChange={(e) => onChange(key, e.target.value)} />
    </label>
  );
  if (style === "print")
    return (
      <div className="flex flex-col gap-2.5">
        {chosen[0] && row("Caption", `print:${chosen[0]}`, spec.caption as string, 40)}
        <div className="grid grid-cols-2 gap-2">
          {row("Date", "print:date", spec.date as string, 20)}
          {row("Footer", "print:footer", spec.footer as string, 40)}
        </div>
      </div>
    );
  if (style === "day")
    return (
      <div className="flex flex-col gap-2.5">
        {row("Title", `day:title:${day}`, spec.title as string, 40)}
        {chosen.map((id, k) => row(`Caption ${k + 1}`, `day:${id}`, (spec.captions as string[])[k] ?? "", 40))}
      </div>
    );
  const stamp = spec.stamp as string[];
  return (
    <div className="flex flex-col gap-2.5">
      {row("Caption", "stack:caption", spec.caption as string, 40)}
      {row("Name", "stack:name", spec.name as string, 30)}
      <div className="grid grid-cols-2 gap-2">
        {row("Stamp", "stack:stamp1", stamp[0], 10)}
        {row("Stamp date", "stack:stamp2", stamp[1], 10)}
      </div>
    </div>
  );
}
