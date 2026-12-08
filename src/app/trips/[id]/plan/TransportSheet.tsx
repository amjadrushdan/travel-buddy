"use client";

import { EscClose } from "@/components/ui";
import { formatDay } from "@/lib/format";
import type { DaySpend, Money } from "@/lib/routes/leg";
import { money } from "./LegRow";

export type DayCost = { day: string; spend: DaySpend; missing: number };

/** A Suica card holds at most this much. */
const SUICA_MAX = 20_000;

const fmt = (m: Money) =>
  Object.entries(m)
    .filter(([, n]) => n > 0)
    .map(([c, n]) => money(n, c || null))
    .join(" + ");

const sum = (list: Money[]): Money => {
  const out: Money = {};
  for (const m of list) for (const [c, n] of Object.entries(m)) out[c] = (out[c] ?? 0) + n;
  return out;
};

/** Total plus about 10%, rounded up to ¥1,000, for the fares Google doesn't know exactly. */
const loadAmount = (yen: number) => Math.ceil((yen * 1.1) / 1000) * 1000;

/**
 * The whole trip's train fares per person, kept apart: what to load on Suica, and journeys that
 * need tickets (bullet trains, limited expresses), so nobody counts one as the other.
 */
export function TransportSheet({
  costs,
  onPickDay,
  onClose,
}: {
  costs: DayCost[];
  onPickDay: (day: string) => void;
  onClose: () => void;
}) {
  const suica = sum(costs.map((c) => c.spend.suica));
  const tickets = sum(costs.map((c) => c.spend.tickets));
  const tolls = sum(costs.map((c) => c.spend.tolls));
  const unknown = costs.reduce((n, c) => n + c.spend.unknown, 0);
  const missingDays = costs.filter((c) => c.missing > 0);
  const missingStops = missingDays.reduce((n, c) => n + c.missing, 0);
  const rides = [...new Set(costs.flatMap((c) => c.spend.ticketRides))];
  const yen = suica.JPY ?? 0;
  const load = yen ? loadAmount(yen) : 0;
  const dayNo = (d: string) => costs.findIndex((c) => c.day === d) + 1;
  const shown = costs.filter((c) => fmt(c.spend.suica) || fmt(c.spend.tickets) || c.spend.ticketRides.length || c.missing);

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/35 lg:items-center lg:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Suica and tickets"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-[480px] flex-col gap-3 overflow-y-auto rounded-t-[22px] bg-bg px-5 pt-5 pb-[max(28px,env(safe-area-inset-bottom))] lg:max-w-[520px] lg:rounded-[22px] lg:pb-6 lg:shadow-[0_24px_60px_rgba(0,0,0,.25)]"
      >
        <div className="mx-auto h-1 w-10 flex-none rounded-full bg-line lg:hidden" />
        <EscClose onClose={onClose} />
        <div className="flex flex-col gap-0.5">
          <span className="text-xl font-bold">Suica & tickets</span>
          <span className="text-sm text-muted">Per person, for the routes on the plan.</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1 rounded-card bg-surface p-4">
            <span className="label">🪪 Suica</span>
            <span className="font-mono text-[22px] font-semibold tabular-nums">{fmt(suica) || "¥0"}</span>
            <span className="text-[12px] leading-snug text-muted">Trains, subways and city buses. Tap in and out.</span>
          </div>
          <div className="flex flex-col gap-1 rounded-card bg-surface p-4">
            <span className="label">🎫 Tickets</span>
            <span className="font-mono text-[22px] font-semibold tabular-nums">{fmt(tickets) || "¥0"}</span>
            <span className="text-[12px] leading-snug text-muted">Not on Suica. Buy at the station or online.</span>
          </div>
        </div>

        {load > 0 && (
          <p className="rounded-sm border border-line px-3.5 py-3 text-[14px] leading-snug">
            Load about <span className="font-mono font-semibold">{money(load, "JPY")}</span> on each Suica
            <span className="text-muted"> (total plus ~10%)</span>.
            {load > SUICA_MAX && <> A card holds up to {money(SUICA_MAX, "JPY")}, so top up again during the trip.</>}
          </p>
        )}

        {rides.length > 0 && (
          <p className="text-[13px] leading-snug text-muted">
            <span className="font-medium text-ink">Tickets for:</span> {rides.join(", ")}.
          </p>
        )}

        {fmt(tolls) && (
          <p className="text-[13px] text-muted">
            🚗 Road tolls: <span className="font-medium text-ink">{fmt(tolls)}</span> per car.
          </p>
        )}

        {(unknown > 0 || missingStops > 0) && (
          <div className="flex flex-col gap-1 rounded-sm border border-dashed border-line px-3.5 py-3 text-[13px] leading-snug text-muted">
            {unknown > 0 && (
              <span>
                {unknown} {unknown === 1 ? "journey has" : "journeys have"} no fare yet, so the totals are at least this.
              </span>
            )}
            {missingStops > 0 && (
              <span>
                No routes yet for {missingStops} {missingStops === 1 ? "stop" : "stops"} on{" "}
                {missingDays.map((c) => `Day ${dayNo(c.day)}`).join(", ")}. Add routes there for a full total.
              </span>
            )}
          </div>
        )}

        {shown.length > 0 && (
          <div className="flex flex-col">
            <span className="label pb-1">By day</span>
            {shown.map((c) => (
              <button
                key={c.day}
                type="button"
                onClick={() => onPickDay(c.day)}
                className="flex items-start justify-between gap-3 border-t border-line py-2.5 text-left first:border-t-0"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[14px] font-medium">
                    Day {dayNo(c.day)} · {formatDay(c.day)}
                  </span>
                  {c.spend.ticketRides.length > 0 && <span className="truncate text-[12px] text-muted">🎫 {c.spend.ticketRides.join(", ")}</span>}
                  {c.missing > 0 && <span className="text-[12px] text-muted">⚠︎ Routes missing</span>}
                </span>
                <span className="flex flex-none flex-col items-end gap-0.5 font-mono text-[13px] tabular-nums">
                  {fmt(c.spend.suica) && <span>🪪 {fmt(c.spend.suica)}</span>}
                  {fmt(c.spend.tickets) && <span>🎫 {fmt(c.spend.tickets)}</span>}
                </span>
              </button>
            ))}
          </div>
        )}

        <p className="text-[12px] leading-snug text-muted">
          Bullet trains and limited expresses need a ticket. Routes come with one fare per journey, so a journey with
          one of them counts wholly under Tickets, short connections included. Suica works across Japan, including
          Kansai and Sapporo.
        </p>
      </div>
    </div>
  );
}
