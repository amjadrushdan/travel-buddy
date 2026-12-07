"use client";

import Link from "next/link";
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
 * and on flying days; otherwise a plain card with what's on now, the day's progress and what's next.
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

  const done = k + 1; // stops started so far
  const timed = list.length;

  return (
    // A plain card, not a ticket: the boarding pass is for flights. Same height as the pass on
    // phones, since Home lays the cover out around it.
    <div className="flex min-h-[252px] flex-col overflow-hidden rounded-card border border-line bg-surface lg:min-h-0">
      <Link href={planHref} className="flex flex-1 flex-col gap-2 px-[18px] pt-4 pb-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-mono text-[11px] tracking-[.1em] text-muted uppercase">
            {current && (
              <span className="relative flex size-2" aria-hidden>
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-now opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-now" />
              </span>
            )}
            <span className={current ? "font-semibold text-now-ink" : ""}>{current ? "Now" : "Today"}</span>
            <span>· Day {n} · {formatDay(day)}</span>
          </span>
          <span className="text-[13px] font-semibold">Plan ›</span>
        </div>
        {current ? (
          <>
            <span className="text-[26px] leading-[1.15] font-bold tracking-[-0.01em] [overflow-wrap:anywhere]">{current.title}</span>
            <span className="truncate text-[13px] text-muted">
              <span className="font-mono">{shortTime(current.start_time)}</span>
              {current.place ? ` · ${current.place}` : ""}
            </span>
          </>
        ) : (
          <>
            <span className="text-[26px] leading-[1.15] font-bold tracking-[-0.01em] [overflow-wrap:anywhere]">
              {titles[day] ?? (list.length ? "Today's plan" : "Free day")}
            </span>
            <span className="text-[13px] text-muted">
              {list.length ? `${list.length} ${list.length === 1 ? "stop" : "stops"} today` : "Nothing planned today."}
            </span>
          </>
        )}
        {timed > 1 && (
          // How far through the day: one segment per stop.
          <div className="mt-auto flex flex-col gap-1.5 pt-2" aria-label={`Stop ${Math.max(done, 0)} of ${timed}`}>
            <div className="flex gap-[3px]">
              {list.map((it, j) => (
                <span key={it.id} className={`h-1 flex-1 rounded-full ${j < k ? "bg-ink" : j === k ? "bg-now" : "bg-line"}`} />
              ))}
            </div>
            {current && (
              <span className="text-[11px] text-muted tabular-nums">
                Stop {done} of {timed}
                {titles[day] ? ` · ${titles[day]}` : ""}
              </span>
            )}
          </div>
        )}
      </Link>
      <div className="flex flex-col gap-1.5 border-t border-line bg-bg px-[18px] pt-3 pb-3.5">
        {next ? (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[11px] font-semibold tracking-[.04em] text-muted uppercase">Next</span>
              <span className="text-[13px] font-semibold">{inTime(now.time, next.start_time!.slice(0, 5))}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[17px] leading-snug font-semibold [overflow-wrap:anywhere]">
                  <span className="font-mono">{shortTime(next.start_time)}</span> · {next.title}
                </span>
                {next.place && <span className="truncate text-xs text-muted">{next.place}</span>}
              </div>
              {link && (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-none rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold"
                >
                  📍 Maps
                </a>
              )}
            </div>
          </>
        ) : (
          <>
            <span className="text-[11px] font-semibold tracking-[.04em] text-muted uppercase">
              {first ? `Tomorrow · ${formatDay(tomorrow)}` : "Next"}
            </span>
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
