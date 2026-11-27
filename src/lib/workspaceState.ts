import type { PublishedSnapshot, Trip, TravelEvent } from "@/types";
import { differenceInCalendarDays, eachDayOfInterval, format, isValid } from "date-fns";
import { parseTripDate } from "./dates";
import { sortEvents } from "./sortEvents";

/** The same projection is used for publication and dirty state, so new snapshot fields cannot drift. */
export function publishableContent(trip: Trip | PublishedSnapshot): Omit<PublishedSnapshot, "publishedAt"> {
  return {
    events: trip.events,
    info: trip.info ?? [],
    documents: trip.documents ?? [],
    organizer: trip.organizer,
    image: trip.image,
    imagePosition: trip.imagePosition,
    name: trip.name,
    destination: trip.destination ?? "",
    start: trip.start,
    end: trip.end,
    paxCount: trip.paxCount ?? "",
    travelers: (trip.travelers ?? []).map(({ id, name, initials, avatar }) => ({ id, name, initials, ...(avatar ? { avatar } : {}) })),
  };
}

/** Ignore object property order and absent optional values; preserve array order. */
export function contentKey(value: unknown): string {
  const stable = (v: unknown): unknown => Array.isArray(v) ? v.map(stable)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)])) : v;
  return JSON.stringify(stable(value));
}

export function hasUnpublishedChanges(trip: Trip): boolean {
  return !trip.publishedSnapshot || contentKey(publishableContent(trip)) !== contentKey(publishableContent(trip.publishedSnapshot));
}

export function tripDayNumber(start: string, date: string): number | undefined {
  const first = parseTripDate(start), day = parseTripDate(date);
  if (!isValid(first) || !isValid(day)) return undefined;
  const number = differenceInCalendarDays(day, first) + 1;
  return number > 0 ? number : undefined;
}

/** Include free days and retain out-of-range events so an existing booking never disappears. */
export function itineraryDays(trip: Pick<Trip, "start" | "end" | "events">, travelerId?: string | null): [string, TravelEvent[]][] {
  const groups = new Map<string, TravelEvent[]>();
  const start = parseTripDate(trip.start), end = parseTripDate(trip.end);
  if (isValid(start) && isValid(end) && end >= start && differenceInCalendarDays(end, start) <= 3660) {
    for (const day of eachDayOfInterval({ start, end })) groups.set(format(day, "yyyy-MM-dd"), []);
  }
  for (const event of sortEvents(trip.events)) {
    // Include every event date even when a traveller has nothing on that day.
    if (!groups.has(event.date)) groups.set(event.date, []);
    if (!travelerId || !event.assignedTo?.length || event.assignedTo.includes(travelerId)) groups.get(event.date)!.push(event);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

export function tripDetailsErrors(trip: Pick<Trip, "name" | "start" | "end">): { name?: string; dates?: string } {
  const errors: { name?: string; dates?: string } = {};
  if (!trip.name.trim()) errors.name = "Give this trip a name.";
  const start = parseTripDate(trip.start), end = parseTripDate(trip.end);
  if (!isValid(start) || !isValid(end)) errors.dates = "Choose a start and end date.";
  else if (end < start) errors.dates = "The end date must be on or after the start date.";
  return errors;
}

/** Restore deleted cards in their original positions without overwriting anyone's subsequent edits. */
export function restoreEvents(current: TravelEvent[], original: TravelEvent[], removed: TravelEvent[]): TravelEvent[] {
  const restored = [...current];
  for (const event of removed) {
    if (restored.some(item => item.id === event.id)) continue;
    const index = original.findIndex(item => item.id === event.id);
    const next = original.slice(index + 1).find(item => restored.some(row => row.id === item.id));
    const insertAt = next ? restored.findIndex(item => item.id === next.id) : restored.length;
    restored.splice(insertAt, 0, event);
  }
  return restored;
}
