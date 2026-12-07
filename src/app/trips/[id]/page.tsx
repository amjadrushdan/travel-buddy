import { Suspense } from "react";
import Link from "next/link";
import { AvatarStack } from "@/components/Avatar";
import { CoverPicker } from "@/components/CoverPicker";
import { EditTripButton } from "@/components/EditTripButton";
import { TripLinks } from "@/components/TripLinks";
import { BigCountdown, DaysChip, TripKicker } from "@/components/TripCountdown";
import { JoinedToast } from "@/components/JoinedToast";
import { NextFlightCard } from "@/components/NextFlightCard";
import { HomeHero } from "@/components/HomeHero";
import { TodayCard } from "@/components/TodayCard";
import { coverSrc } from "@/lib/cover";
import { listDayTitles, listItinerary } from "@/lib/data/itinerary";
import { listFlights, listStays } from "@/lib/data/travel";
import { listBookings, listDocuments } from "@/lib/data/bookings";
import { getFlightStatuses, liveWindowBeforeMs } from "@/lib/data/flight-status";
import { nextFlight } from "@/lib/travel";
import { getTrip } from "@/lib/data/trips";
import { tripDays } from "@/lib/itinerary";
import { daysUntil, formatDateRange } from "@/lib/format";

// Design 2a cover: darker at the top (status bar, back link) and bottom (trip name).
const SCRIM = "linear-gradient(180deg, rgba(0,0,0,.45) 0%, transparent 26%, transparent 48%, rgba(0,0,0,.62) 100%)";

// Phone: one column (flight, today, links). Desktop: today on the left; flight and links in a sticky right column.
// The right column is display:contents on phones, so its children keep their phone order via order-*.
const GRID = "flex flex-col gap-[22px] px-5 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-x-8 lg:gap-y-7";
const SIDE = "contents lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2 lg:flex lg:flex-col lg:gap-[22px]";
const MAIN = "order-2 min-w-0 lg:col-start-1 lg:row-start-2";

export default async function TripHomePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ trip, members, me }, items, flights, titles, stays, bookings, docs] = await Promise.all([
    getTrip(id),
    listItinerary(id),
    listFlights(id),
    listDayTitles(id),
    listStays(id),
    listBookings(id),
    listDocuments(id),
  ]);
  const now = Date.now();
  const next = nextFlight(flights, now);
  const live = next ? await getFlightStatuses([next]) : {};
  const days = daysUntil(trip.start_date);
  const subtitle = [trip.destination, formatDateRange(trip.start_date, trip.end_date)].filter(Boolean).join(" · ");
  const canEdit = me.role !== "viewer";
  const cover = coverSrc(trip.id, trip.cover_url);
  const names = members.map((m) => m.profiles?.name ?? null);
  const memberLabel = `${members.length} ${members.length === 1 ? "member" : "members"} ›`;

  const tripDayList = tripDays(trip.start_date, trip.end_date, items);
  const flightTimes = flights.map((f) => ({ depart_at: f.depart_at, depart_tz: f.depart_tz, arrive_at: f.arrive_at }));
  const ticket = (
    <NextFlightCard
      tripId={trip.id}
      flight={next}
      live={next ? (live[next.id] ?? null) : null}
      liveBeforeMs={liveWindowBeforeMs()}
      nowMs={now}
    />
  );
  const flightCard = (
    <HomeHero ticket={ticket} tripId={trip.id} flights={flightTimes} days={tripDayList} items={items} titles={titles} />
  );
  const today = (
    <TodayCard tripId={trip.id} days={tripDayList} items={items} titles={titles} stays={stays} bookings={bookings} flights={flightTimes} />
  );
  const links = <TripLinks tripId={trip.id} bookings={bookings.length} documents={docs.length} />;

  if (cover) {
    // Photo Home: full-bleed cover, white text over it, boarding pass pulled up onto the photo (phone only).
    return (
      <main data-two-col className={GRID}>
        <div className="relative -mx-5 h-[430px] overflow-hidden bg-hero lg:col-span-2 lg:mx-0 lg:h-[340px] lg:rounded-[20px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- private, same-origin, already sized */}
          <img src={cover} alt="" className="absolute inset-0 size-full object-cover" />
          <div className="absolute inset-0" style={{ background: SCRIM }} />
          <div className="relative flex h-full flex-col px-5 pt-[calc(16px+env(safe-area-inset-top))] text-white lg:px-7 lg:pt-5">
            <div className="flex items-center justify-between gap-3">
              <Link href="/" className="py-1 text-[15px] font-semibold lg:invisible [text-shadow:0_1px_3px_rgba(0,0,0,.4)]">
                ‹ Trips
              </Link>
              {canEdit && (
                <div className="flex items-center gap-2">
                  <EditTripButton trip={trip} onPhoto />
                  <CoverPicker tripId={trip.id} hasCover onPhoto />
                </div>
              )}
            </div>
            <div className={`mt-auto flex items-end justify-between gap-3 ${next ? "mb-[236px] lg:mb-7" : "mb-6 lg:mb-7"}`}>
              <div className="flex min-w-0 flex-col gap-1.5 [text-shadow:0_1px_6px_rgba(0,0,0,.35)]">
                <div className="flex flex-wrap items-center gap-2">
                  <TripKicker
                    start={trip.start_date}
                    end={trip.end_date}
                    serverDays={days}
                    className="font-mono text-[11px] tracking-[.1em] uppercase opacity-90"
                  />
                  <DaysChip start={trip.start_date} serverDays={days} />
                </div>
                <h1 className="text-[40px] leading-[1.02] font-bold tracking-[-0.02em] [overflow-wrap:anywhere] lg:text-[48px]">{trip.name}</h1>
                {subtitle && <span className="text-sm opacity-90">{subtitle}</span>}
              </div>
              <Link href={`/trips/${trip.id}/members`} className="flex flex-none flex-col items-end gap-1.5 py-1">
                <AvatarStack names={names} ring="#FFFFFF" />
                <span className="text-xs [text-shadow:0_1px_3px_rgba(0,0,0,.4)]">{memberLabel}</span>
              </Link>
            </div>
          </div>
        </div>

        <div className={SIDE}>
          <div className={`order-1 ${next ? "relative z-[1] -mt-[242px] drop-shadow-[0_14px_22px_rgba(0,0,0,.3)] lg:mt-0 lg:drop-shadow-none" : ""}`}>
            {flightCard}
          </div>
          <div className="order-3">{links}</div>
        </div>
        <div className={MAIN}>{today}</div>

        <Suspense>
          <JoinedToast tripName={trip.name} />
        </Suspense>
      </main>
    );
  }

  return (
    <main data-two-col className={`${GRID} pt-[calc(16px+env(safe-area-inset-top))] lg:pt-0`}>
      <div className="flex flex-col gap-[22px] lg:col-span-2">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="py-1 text-[15px] font-semibold lg:invisible">
            ‹ Trips
          </Link>
          {canEdit && <EditTripButton trip={trip} />}
        </div>

        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <TripKicker start={trip.start_date} end={trip.end_date} serverDays={days} className="label" />
            <h1 className="text-[32px] leading-[1.05] font-bold tracking-[-0.02em] [overflow-wrap:anywhere]">{trip.name}</h1>
            <span className="text-sm text-muted">{subtitle}</span>
          </div>
          <Link href={`/trips/${trip.id}/members`} className="flex flex-none flex-col items-end gap-1.5 py-1">
            <AvatarStack names={names} />
            <span className="text-xs text-muted">{memberLabel}</span>
          </Link>
        </div>

        <BigCountdown start={trip.start_date} serverDays={days} />
      </div>

      <div className={SIDE}>
        <div className="order-1">{flightCard}</div>
        <div className="order-3">{links}</div>
      </div>
      <div className={MAIN}>{today}</div>

      {canEdit && (
        <div className="order-4 lg:col-start-1">
          <CoverPicker tripId={trip.id} hasCover={false} onPhoto={false} />
        </div>
      )}

      <Suspense>
        <JoinedToast tripName={trip.name} />
      </Suspense>
    </main>
  );
}
