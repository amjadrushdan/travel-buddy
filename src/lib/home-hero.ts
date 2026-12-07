// What Home's top card shows: the boarding pass, or what's on now. Pure: server and app.
//
// Before the trip, and until the first flight lands, it's the ticket. Once the trip has
// started it's the plan (now and next), except on a day you fly, when the ticket is back
// until that flight lands. After the trip it's the ticket card again (which says so).

import { dateAt } from "@/lib/time";
import type { Flight } from "@/lib/travel";

export type FlightTimes = Pick<Flight, "depart_at" | "depart_tz" | "arrive_at">;

/** A flight leaving within this long shows the ticket even if it's tomorrow by the calendar. */
const SOON_MS = 12 * 3600_000;

export function showTicket(flights: FlightTimes[], days: string[], now: { ms: number; date: string }): boolean {
  if (!days.includes(now.date)) return true;
  const first = flights[0];
  if (first && now.ms < Date.parse(first.arrive_at)) return true;
  const next = flights.find((f) => Date.parse(f.arrive_at) > now.ms);
  if (!next) return false;
  return dateAt(next.depart_at, next.depart_tz) === now.date || Date.parse(next.depart_at) - now.ms < SOON_MS;
}
