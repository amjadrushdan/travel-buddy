"use client";

import Link from "next/link";
import { MASK_BOTTOM, MASK_TOP } from "@/components/ticket-mask";
import { formatDay, shortTime } from "@/lib/format";
import { showTicket, type FlightTimes } from "@/lib/home-hero";
import { mapLink, nowIndex, type ItineraryItem } from "@/lib/itinerary";
import { useClock } from "@/lib/use-clock";

/** "in 40 min", "in 2 h 5 min" */
function inTime(fromHHMM: string, toHHMM: string): string {
  const [h, m] = toHHMM.split(":").map(Number);
  const [nh, nm] = fromHHMM.split(":").map(Number);
  const min = Math.max(0, h * 60 + m - (nh * 60 + nm));
  if (min < 60) return `in ${min} min`;
  const r = min % 60;
  return r ? `in ${Math.floor(min / 60)} h ${r} min` : `in ${Math.floor(min / 60)} h`;
}

/**
 * Home's top card. The boarding pass (rendered on the server and passed in) before the trip
 * and on flying days; otherwise what's on now and what's next, in the same ticket style.
 */
export function HomeHero({
  ticket,
  tripId,
  flights,
  days,
  items,
  titles,
}: {
  ticket: React.ReactNode;
  tripId: string;
  flights: FlightTimes[];
  days: string[];
  items: ItineraryItem[];
  titles: Record<string, string>;
}) {
  const now = useClock();
  if (!now || showTicket(flights, days, now)) return <>{ticket}</>;

  const day = now.date;
  const list = items.filter((it) => it.day === day);
  const k = nowIndex(list, now.time);
  const current = k >= 0 ? list[k] : null;
  const next = list.find((it, j) => j > k && it.start_time) ?? null;
  const tomorrow = days[days.indexOf(day) + 1];
  const first = !next && tomorrow ? (items.find((it) => it.day === tomorrow && it.start_time) ?? null) : null;
  const n = days.indexOf(day) + 1;
  const planHref = `/trips/${tripId}/plan?day=${day}`;
  const link = next ? mapLink(next) : null;

  return (
    // Same height as the boarding pass on phones, since Home lays the cover out around it.
    <div className="flex min-h-[252px] flex-col text-hero-ink lg:min-h-0">
      <Link
        href={planHref}
        className="flex flex-1 flex-col gap-2 rounded-t-card bg-hero px-[18px] pt-[18px] pb-4"
        style={{ WebkitMask: MASK_TOP, mask: MASK_TOP }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] tracking-[.1em] text-hero-muted uppercase">
            {current ? "Now" : "Today"} · Day {n} · {formatDay(day)}
          </span>
          <span className="text-[13px] font-semibold">Plan ›</span>
        </div>
        {current ? (
          <>
            <span className="text-[26px] leading-[1.15] font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">{current.title}</span>
            <span className="truncate text-[13px] text-hero-muted">
              <span className="font-mono">{shortTime(current.start_time)}</span>
              {current.place ? ` · ${current.place}` : ""}
            </span>
          </>
        ) : (
          <>
            <span className="text-[26px] leading-[1.15] font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">
              {titles[day] ?? (list.length ? "Today's plan" : "Free day")}
            </span>
            <span className="text-[13px] text-hero-muted">
              {list.length ? `${list.length} ${list.length === 1 ? "stop" : "stops"} today` : "Nothing planned today."}
            </span>
          </>
        )}
      </Link>
      <div
        className="flex flex-col gap-1.5 rounded-b-card border-t-[1.5px] border-dashed border-hero-line bg-hero px-[18px] pt-3 pb-3.5"
        style={{ WebkitMask: MASK_BOTTOM, mask: MASK_BOTTOM }}
      >
        {next ? (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[11px] text-hero-muted">Next</span>
              <span className="text-[13px] font-semibold">{inTime(now.time, next.start_time!.slice(0, 5))}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[17px] leading-snug font-semibold [overflow-wrap:anywhere]">
                  <span className="font-mono">{shortTime(next.start_time)}</span> · {next.title}
                </span>
                {next.place && <span className="truncate text-xs text-hero-muted">{next.place}</span>}
              </div>
              {link && (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-none rounded-full border border-hero-line px-3 py-1.5 text-[12px] font-semibold"
                >
                  📍 Maps
                </a>
              )}
            </div>
          </>
        ) : (
          <>
            <span className="text-[11px] text-hero-muted">{first ? `Tomorrow · ${formatDay(tomorrow)}` : "Next"}</span>
            <span className="text-[17px] leading-snug font-semibold [overflow-wrap:anywhere]">
              {first ? (
                <>
                  <span className="font-mono">{shortTime(first.start_time)}</span> · {first.title}
                </>
              ) : (
                "Nothing else planned today"
              )}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
