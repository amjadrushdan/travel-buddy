import { getTrip } from "@/lib/data/trips";
import { listDayTitles, listItinerary } from "@/lib/data/itinerary";
import { listStopPhotos, photoUsage } from "@/lib/data/photos";
import { tripDays } from "@/lib/itinerary";
import { CardMaker } from "./CardMaker";

export const metadata = { title: "Photo card" };

export default async function CardsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ trip, members }, items, titles, photos, usage] = await Promise.all([
    getTrip(id),
    listItinerary(id),
    listDayTitles(id),
    listStopPhotos(id),
    photoUsage(id),
  ]);
  return (
    <CardMaker
      trip={{ id: trip.id, name: trip.name, destination: trip.destination, start_date: trip.start_date }}
      members={members.length}
      days={tripDays(trip.start_date, trip.end_date, items)}
      titles={titles}
      items={items.map((i) => ({ id: i.id, day: i.day, start_time: i.start_time, title: i.title }))}
      photos={photos}
      usage={usage}
    />
  );
}
