// Where a day's forecast is for. Usually the stay you sleep at, but on a day out (Biei sights
// while staying in Sapporo) it's where the day's stops are. Pure: uses map points already
// saved on the plan's routes, so it costs no lookups.

import { isFlight, kmApart } from "@/lib/routes/leg";
import type { SavedLeg } from "@/lib/routes/types";
import { stayForDay } from "@/lib/stay-location";
import type { Stay } from "@/lib/travel";

export type Spot = { lat: number; lng: number; tz: string };

type Item = { id: string; day: string; start_time: string | null };
type Leg = Pick<SavedLeg, "from_item" | "to_item" | "from_place" | "to_place" | "from_lat" | "from_lng" | "to_lat" | "to_lng">;
type Located = Pick<Stay, "id" | "name" | "check_in" | "check_out" | "tz" | "lat" | "lng">;

/** Stops from this time on are the evening, not the day out. */
const EVENING = "17:00";
/** Closer than this to the stay, the stay's forecast is close enough. */
const NEAR_KM = 25;

export function weatherSpots(days: string[], items: Item[], legs: Leg[], stays: Located[]): Record<string, Spot | null> {
  // Every stop's saved map point, from the routes that start or end at it.
  const point = new Map<string, { lat: number; lng: number }>();
  for (const l of legs) {
    if (l.from_lat != null && l.from_lng != null) point.set(l.from_item, { lat: l.from_lat, lng: l.from_lng });
    if (l.to_lat != null && l.to_lng != null) point.set(l.to_item, { lat: l.to_lat, lng: l.to_lng });
  }
  const dayOf = new Map(items.map((i) => [i.id, i.day]));

  const out: Record<string, Spot | null> = {};
  for (const day of days) {
    const stay = stayForDay(stays, day);
    const home = stay && stay.lat != null && stay.lng != null ? { lat: stay.lat, lng: stay.lng, tz: stay.tz } : null;
    out[day] = home;

    // A flying day: the night's stay is what matters (and the stops are far apart anyway).
    if (legs.some((l) => dayOf.get(l.to_item) === day && isFlight(l))) continue;

    const pts = items
      .filter((i) => i.day === day && (!i.start_time || i.start_time.slice(0, 5) < EVENING))
      .map((i) => point.get(i.id))
      .filter((p): p is { lat: number; lng: number } => !!p);
    if (pts.length === 0) continue;

    // The stop closest to all the others: the middle of the day out, not one far-off detour.
    let best = pts[0];
    let bestSum = Infinity;
    for (const p of pts) {
      const sum = pts.reduce((s, q) => s + kmApart(p, q), 0);
      if (sum < bestSum) {
        best = p;
        bestSum = sum;
      }
    }
    if (home && kmApart(best, home) < NEAR_KM) continue;
    out[day] = { lat: best.lat, lng: best.lng, tz: home?.tz ?? stays[0]?.tz ?? "auto" };
  }
  return out;
}
