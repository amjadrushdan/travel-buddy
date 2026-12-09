// Which way of getting there a saved leg shows, and when to leave. Pure: used by the server
// (to decide whether a train check is worth an API call) and by the app (to draw the leg).

import { englishLine } from "./lines-jp";
import { matchStay, moved, type StayPoint } from "./stay-match";
import type { SavedLeg, Step } from "./types";

/** Walks up to this long are shown as a walk without asking for trains. */
export const WALK_MAX = 12;

/** Longer than this isn't a walk (Tokyo → Fuji): shown as "Too far to walk" unless a train helps. */
export const WALK_FAR = 90;

export type Shown = "walk" | "transit" | "car" | "flight" | "hidden" | "far" | "none";

type Ends = Pick<SavedLeg, "from_place" | "to_place" | "from_lat" | "from_lng" | "to_lat" | "to_lng">;

const AIRPORT = /airport|空港/i;
/** Two airports at least this far apart are a flight, not a drive (Haneda → New Chitose). */
const FLIGHT_KM = 100;

/** Straight-line distance in km. */
export function kmApart(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export const bothAirports = (from: string | null | undefined, to: string | null | undefined) =>
  AIRPORT.test(from ?? "") && AIRPORT.test(to ?? "");

/** Airport to a far-away airport: flown, so no walk, train or drive is looked up or shown. */
export function isFlight(l: Ends): boolean {
  if (!bothAirports(l.from_place, l.to_place)) return false;
  if (l.from_lat == null || l.from_lng == null || l.to_lat == null || l.to_lng == null) return false;
  return kmApart({ lat: l.from_lat, lng: l.from_lng }, { lat: l.to_lat, lng: l.to_lng }) >= FLIGHT_KM;
}

export function shownAs(l: Pick<SavedLeg, "choice" | "walk_min" | "transit"> & Partial<Ends>): Shown {
  if (l.choice === "hidden") return "hidden";
  if (l.from_place !== undefined && isFlight(l as Ends)) return "flight";
  if (l.choice === "car") return "car";
  const w = l.walk_min;
  const t = l.transit?.minutes ?? null;
  const walk: Shown = w == null ? "none" : w > WALK_FAR ? "far" : "walk";
  if (l.choice === "transit" && l.transit) return "transit";
  if (l.choice === "walk" || l.choice === "transit") return walk;
  // auto: a short walk, else the train if it's quicker, else the walk.
  if (w != null && w <= WALK_MAX) return "walk";
  if (l.transit && (w == null || t == null || t < w)) return "transit";
  return walk;
}

/** Auto mode would like a train answer it doesn't have yet. */
export function wantsTransit(l: Pick<SavedLeg, "choice" | "walk_min" | "transit_at">): boolean {
  if (l.transit_at) return false;
  if (l.choice === "transit") return true;
  return l.choice === "auto" && l.walk_min != null && l.walk_min > WALK_MAX;
}

export function minutesShown(l: Pick<SavedLeg, "choice" | "walk_min" | "transit" | "drive_min"> & Partial<Ends>): number | null {
  const s = shownAs(l);
  if (s === "walk") return l.walk_min;
  if (s === "transit") return l.transit?.minutes ?? null;
  if (s === "car") return l.drive_min;
  return null;
}

/** "13:30" minus 22 min → "13:08". */
export function leaveBy(arrive: string | null | undefined, minutes: number | null): string | null {
  const m = arrive && /^(\d{2}):(\d{2})/.exec(arrive);
  if (!m || minutes == null) return null;
  const t = (((+m[1] * 60 + +m[2] - minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export const samePlace = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** The saved leg still joins these two stops as they are now. */
export function legMatches(
  l: Pick<SavedLeg, "from_item" | "from_place" | "to_place">,
  from: { id: string; place: string | null },
  to: { place: string | null },
): boolean {
  return l.from_item === from.id && l.from_place === from.place && l.to_place === to.place;
}

/**
 * This pair of stops needs a trip to the server: no saved leg, a leg for other stops or places,
 * or auto mode wanting a train answer it doesn't have. Car, hidden and not-found legs don't.
 */
export function needsWork(
  l: SavedLeg | undefined,
  from: { id: string; place: string | null },
  to: { place: string | null },
  stays: StayPoint[] = [],
): boolean {
  if (!l || !legMatches(l, from, to) || stayMoved(l, from, to, stays)) return true;
  return wantsTransit(l) && l.from_lat != null;
}

/** A stop is a stay whose map point has changed since this leg was worked out (stay edited). */
export function stayMoved(
  l: Pick<SavedLeg, "from_lat" | "from_lng" | "to_lat" | "to_lng">,
  from: { place: string | null },
  to: { place: string | null },
  stays: StayPoint[],
): boolean {
  const check = (place: string | null, lat: number | null, lng: number | null) => {
    const s = matchStay(place, stays);
    return !!s && lat != null && lng != null && moved({ lat, lng }, { lat: s.lat!, lng: s.lng! });
  };
  return check(from.place, l.from_lat, l.from_lng) || check(to.place, l.to_lat, l.to_lng);
}

// Trains an IC card (Suica, ICOCA, Kitaca…) can't pay for on its own: they need a ticket.
// Navitime: superexpress = Shinkansen, ultraexpress = paid limited express (JR 特急, Kintetsu…).
// Private railways' own 特急 (Keihan, Hankyu, Keisei…) run at the normal fare: Navitime marks
// them rapid_train, so "特急" in a name is not a reason on its own. Google: high_speed and
// long_distance trains. Names catch bullet trains and named paid services.
const TICKET_VEHICLES = new Set([
  "superexpress_train",
  "ultraexpress_train",
  "sleeper_ultraexpress",
  "liner",
  "high_speed_train",
  "long_distance_train",
]);
const TICKET_NAMES =
  /新幹線|shinkansen|はるか|haruka|成田エクスプレス|narita express|n'ex|スカイライナー|skyliner|ラピート|rapi:t|ロマンスカー|romancecar|しまかぜ|ひのとり|アーバンライナー|近鉄特急/i;

/** The ride needs a ticket of its own (bullet train, limited express, reserved liner). */
export function needsTicket(step: Step): boolean {
  if (step.k !== "ride") return false;
  return (!!step.vehicle && TICKET_VEHICLES.has(step.vehicle)) || TICKET_NAMES.test(`${step.line} ${step.line_local ?? ""}`);
}

export type Money = Record<string, number>;

export type DaySpend = {
  /** Per person, payable with Suica or another IC card. */
  suica: Money;
  /** Per person, journeys with a ride that needs a ticket (the whole journey's fare). */
  tickets: Money;
  /** The rides that need tickets, by name, for the label. */
  ticketRides: string[];
  /** Per car. */
  tolls: Money;
  /** Train journeys with no fare from the provider. */
  unknown: number;
};

const add = (m: Money, c: string | null, n: number) => {
  m[c ?? ""] = (m[c ?? ""] ?? 0) + n;
};

/**
 * What the day's shown routes cost: train fares per person, split into what goes on Suica and
 * journeys that need a ticket, and road tolls per car, by currency. The provider gives one
 * fare per journey, so a journey with a bullet train counts wholly as a ticket. A train
 * journey with no fare counts as unknown, so totals can say they're at least that.
 */
export function daySpend(legs: (Pick<SavedLeg, "choice" | "walk_min" | "transit" | "toll" | "toll_currency"> & Partial<Ends>)[]): DaySpend {
  const out: DaySpend = { suica: {}, tickets: {}, ticketRides: [], tolls: {}, unknown: 0 };
  for (const l of legs) {
    const s = shownAs(l);
    if (s === "transit") {
      const ticketed = (l.transit?.steps ?? []).filter(needsTicket);
      for (const r of ticketed) {
        if (r.k !== "ride") continue;
        // English name for the label, like the timeline shows.
        const name = /[぀-ヿ一-鿿]/.test(r.line) ? englishLine(r.line).en : r.line;
        if (!out.ticketRides.includes(name)) out.ticketRides.push(name);
      }
      const f = l.transit?.fare;
      if (f == null) out.unknown++;
      else if (f > 0) add(ticketed.length ? out.tickets : out.suica, l.transit?.currency ?? null, f);
    } else if (s === "car" && l.toll) {
      const c = l.toll_currency ?? "";
      out.tolls[c] = (out.tolls[c] ?? 0) + l.toll;
    }
  }
  return out;
}
