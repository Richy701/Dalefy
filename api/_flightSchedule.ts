/**
 * Decides which flights the status cron looks up on a given run, and which
 * status changes are worth a push. The cron runs every 15 minutes, so a flight
 * is checked often only around departure and landing, when things change.
 */
import { airportTz } from "./_airportTz.js";

/** Minutes from midnight for "HH:MM" or "H:MM AM/PM"; null if unparseable. */
export function timeToMins(t: string | undefined): number | null {
  if (!t) return null;
  const m = t.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ap = m[3]?.toUpperCase();
  if (ap === "PM" && h < 12) h += 12;
  if (ap === "AM" && h === 12) h = 0;
  return h * 60 + min;
}

/** UTC offset of a time zone at a given instant, in ms; null for an unknown zone. */
function tzOffsetMs(tz: string, utcMs: number): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(new Date(utcMs));
    const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
    return asUtc - Math.floor(utcMs / 60_000) * 60_000;
  } catch {
    return null;
  }
}

/**
 * Scheduled departure as a UTC timestamp. Uses the stored departure zone, or
 * the departure airport's zone; without either it assumes UTC, which is close
 * enough for the first lookup to land and backfill the real zone.
 */
export function departureMs(ev: { date?: string; time?: string; depTz?: string; depAirport?: string }): number | null {
  const date = String(ev.date ?? "").slice(0, 10);
  const mins = timeToMins(ev.time);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || mins === null) return null;
  const [y, mo, d] = date.split("-").map(Number);
  const wall = Date.UTC(y, mo - 1, d, Math.floor(mins / 60), mins % 60);
  const tz = ev.depTz || (ev.depAirport ? airportTz(ev.depAirport) : null);
  if (!tz) return wall;
  const offset = tzOffsetMs(tz, wall);
  return offset === null ? wall : wall - offset;
}

/** Collapses AeroDataBox statuses into the ones travelers care about. */
export function statusGroup(status: string | undefined): string {
  const s = (status ?? "").toLowerCase().replace(/\s+/g, "");
  if (s.startsWith("cancel")) return "cancelled";
  if (s === "departed" || s === "enroute") return "departed";
  if (s === "arrived" || s === "landed") return "arrived";
  return s;
}

/** Status changes that send a push; the rest (CheckIn, GateClosed, Approaching...) are saved quietly. */
export const NOTIFY_GROUPS = new Set(["delayed", "cancelled", "diverted", "boarding", "departed", "arrived"]);

const H = 60;

/**
 * Expected landing as a UTC timestamp, from the latest estimate or the schedule. Without a stored arrival date
 * it takes the first such time after departure. Null when there's no arrival time or zone to work from.
 */
export function arrivalMs(ev: { date?: string; endDate?: string; endTime?: string; revisedEndTime?: string; arrTz?: string; arrAirport?: string }, depMs: number | null): number | null {
  const mins = timeToMins(ev.revisedEndTime || ev.endTime);
  const date = String(ev.endDate || ev.date || "").slice(0, 10);
  const tz = ev.arrTz || (ev.arrAirport ? airportTz(ev.arrAirport) : null);
  if (mins === null || !tz || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [y, mo, d] = date.split("-").map(Number);
  const wall = Date.UTC(y, mo - 1, d, Math.floor(mins / 60), mins % 60);
  const offset = tzOffsetMs(tz, wall);
  if (offset === null) return null;
  let arrival = wall - offset;
  if (!ev.endDate && depMs !== null) while (arrival < depMs) arrival += 864e5;
  return arrival;
}

/** More than a day out: travellers aren't told and nothing is overwritten, an organiser decides */
export function isFarOut(ev: { date?: string; time?: string; depTz?: string; depAirport?: string }, now: Date): boolean {
  const dep = departureMs(ev);
  return dep !== null && dep - now.getTime() > 24 * 60 * 60_000;
}

/**
 * What differs between a saved flight and the feed, for the organiser's alert. A number can cover several legs,
 * so a different route counts as no answer. Null when there's nothing new, including a difference already sent.
 */
export function scheduleDifference(
  saved: { time?: string; endTime?: string; depAirport?: string; arrAirport?: string; scheduleNotified?: string },
  live: { status?: string; departTime?: string; arriveTime?: string; depAirport?: string; arrAirport?: string },
): { key: string; lines: string[] } | null {
  const differs = (a?: string, b?: string) => !!a && !!b && a.toUpperCase() !== b.toUpperCase();
  if (differs(saved.depAirport, live.depAirport) || differs(saved.arrAirport, live.arrAirport)) return null;
  const moved = (a?: string, b?: string) => { const x = timeToMins(a), y = timeToMins(b); return x !== null && y !== null && x !== y; };
  const lines: string[] = [];
  if (statusGroup(live.status) === "cancelled") lines.push("The flight now shows as cancelled");
  if (moved(saved.time, live.departTime)) lines.push(`Departure: saved as ${saved.time}, now ${live.departTime}`);
  if (moved(saved.endTime, live.arriveTime)) lines.push(`Arrival: saved as ${saved.endTime}, now ${live.arriveTime}`);
  if (!lines.length) return null;
  const key = lines.join("|");
  return key === saved.scheduleNotified ? null : { key, lines };
}

/** Minutes between cron runs */
const RUN = 15;

/** Departure as now expected: a saved delay estimate moves it later, never earlier, by up to 12 hours */
function expectedDepartureMs(ev: { time?: string; revisedTime?: string }, dep: number): number {
  const scheduled = timeToMins(ev.time), estimate = timeToMins(ev.revisedTime);
  if (scheduled === null || estimate === null) return dep;
  let delay = estimate - scheduled;
  if (delay < -12 * H) delay += 24 * H;
  return delay > 0 && delay <= 12 * H ? dep + delay * 60_000 : dep;
}

/**
 * Whether this run should look the flight up. Every lookup is paid, so a flight is only checked when something can have changed:
 * - 2 to 3 days before departure: once, at 06:00 UTC, so an organiser hears about a new schedule in time
 * - 24 hours and 6 hours before departure: once each
 * - from 3 hours before until 30 minutes after it leaves: every 30 minutes. A delay moves the end, hourly until 3 hours before the new time
 * - in the air: every 3 hours, for the landing estimate and diversions
 * - from 30 minutes before expected landing to 90 minutes after: every 30 minutes, until it shows as landed
 * - once landed, every 30 minutes for up to an hour while no baggage belt is posted
 * Flights without a usable date/time keep the old once-a-day check at 06:00 UTC.
 */
export function isDue(
  ev: { date?: string; endDate?: string; time?: string; endTime?: string; revisedTime?: string; revisedEndTime?: string; depTz?: string; depAirport?: string; arrTz?: string; arrAirport?: string; status?: string; arrivedAt?: string; baggageBelt?: string },
  now: Date,
): boolean {
  const group = statusGroup(ev.status);
  if (group === "cancelled") return false;

  // The run's time snapped to its quarter hour, so a run that fires a minute late still counts as its slot
  const runMs = Math.round(now.getTime() / (RUN * 60_000)) * RUN * 60_000;
  // Minutes since midnight UTC, so "every N minutes" means slot % N < RUN
  const slot = (runMs / 60_000) % (24 * H);
  const every = (mins: number) => slot % mins < RUN;

  if (group === "arrived") {
    // Belts are often posted after landing; arrivedAt is when a run first saw it land
    const since = now.getTime() - Date.parse(ev.arrivedAt ?? "");
    return !ev.baggageBelt && since >= 0 && since <= 65 * 60_000 && every(30);
  }

  const dep = departureMs(ev);

  if (dep === null) {
    const day = 864e5;
    const date = String(ev.date ?? "").slice(0, 10);
    const near = [-1, 0, 1].some(o => new Date(now.getTime() + o * day).toISOString().slice(0, 10) === date);
    return near && slot >= 6 * H && slot < 6 * H + RUN;
  }

  const minsToDep = (dep - runMs) / 60_000;
  // Exactly one run falls in the quarter hour leading up to a mark
  const at = (mark: number) => minsToDep <= mark && minsToDep > mark - RUN;
  if (minsToDep > 72 * H) return false;
  if (minsToDep > 48 * H) return slot === 6 * H;
  if (minsToDep > 3 * H) return at(24 * H) || at(6 * H);

  const minsToGo = (expectedDepartureMs(ev, dep) - runMs) / 60_000;
  if (minsToGo > 3 * H) return every(H);
  if (minsToGo >= -30) return every(30);
  if (minsToDep < -20 * H) return false;

  const arrival = arrivalMs(ev, dep);
  if (arrival === null) return every(H);
  const minsToLanding = (arrival - runMs) / 60_000;
  if (minsToLanding <= 30 && minsToLanding >= -90) return every(30);
  return minsToLanding > 30 && every(3 * H);
}
