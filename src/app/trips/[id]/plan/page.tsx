import { getTrip } from "@/lib/data/trips";
import { listDayTitles, listItinerary, listRouteLegs } from "@/lib/data/itinerary";
import { routesEnabled } from "@/lib/routes";
import { listStays } from "@/lib/data/travel";
import { forecastForDays } from "@/lib/data/weather";
import { listStopPhotos } from "@/lib/data/photos";
import { tripDays } from "@/lib/itinerary";
import { weatherSpots } from "@/lib/weather-spot";
import { PlanView } from "./PlanView";

export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ day?: string }>;
}) {
  const { id } = await params;
  const { day } = await searchParams;
  const [{ trip, me, userId }, items, titles, stays, legs, photos] = await Promise.all([
    getTrip(id),
    listItinerary(id),
    listDayTitles(id),
    listStays(id),
    listRouteLegs(id),
    listStopPhotos(id),
  ]);
  const days = tripDays(trip.start_date, trip.end_date, items);
  const weather = await forecastForDays(days, stays, weatherSpots(days, items, legs, stays));

  return (
    <PlanView
      tripId={trip.id}
      tripName={trip.name}
      days={days}
      items={items}
      titles={titles}
      legs={legs}
      stays={stays.map((s) => ({ id: s.id, name: s.name, address: s.address, map_url: s.map_url, check_in: s.check_in, check_out: s.check_out, tz: s.tz, lat: s.lat, lng: s.lng }))}
      canRoute={me.role !== "viewer" && routesEnabled()}
      weather={weather}
      canEdit={me.role !== "viewer"}
      requestedDay={day && days.includes(day) ? day : null}
      photos={photos}
      userId={userId}
      isOwner={me.role === "owner"}
    />
  );
}
