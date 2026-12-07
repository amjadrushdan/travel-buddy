"use client";

import { useEffect, useState } from "react";
import { localTime, localToday } from "@/lib/format";

export type Clock = { date: string; time: string; ms: number };

/**
 * The device's date and time, updated every 30 s. Null until mounted (the server can't know
 * the phone's clock). `?at=2026-12-14T10:40` previews that local time on this device only.
 */
export function useClock(): Clock | null {
  const [now, setNow] = useState<Clock | null>(null);
  useEffect(() => {
    const at = new URLSearchParams(location.search).get("at");
    const fake = at ? new Date(at) : null;
    const offset = fake && !isNaN(fake.getTime()) ? fake.getTime() - Date.now() : 0;
    const tick = () => {
      const d = new Date(Date.now() + offset);
      setNow({ date: localToday(d), time: localTime(d), ms: d.getTime() });
    };
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
