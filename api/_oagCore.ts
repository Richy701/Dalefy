/**
 * OAG's Flight Info API, the backup for organisers' flight-number lookups when AeroDataBox has run out.
 * It has the schedule (route, times, terminals, aircraft) but no live status, gates or airport names,
 * so results carry source "backup" and the tracker fills in the rest nearer the day.
 */
import { airportTz } from "./_airportTz.js";
import { airportPlace } from "../src/lib/airports.js";
import { AIRLINE_NAMES } from "../src/data/airlines.js";

interface OagFlight {
  carrier?: { iata?: string };
  flightNumber?: number;
  flightType?: string;
  departure?: OagEnd;
  arrival?: OagEnd;
  elapsedTime?: number;
  aircraftType?: { iata?: string; icao?: string };
  codeshare?: { operatingFlight?: unknown };
}
interface OagEnd {
  airport?: { iata?: string };
  terminal?: string;
  date?: { local?: string };
  time?: { local?: string };
}

/** "BA433", "U2 1234", "3U8" into airline and number; null when it doesn't read as a flight number */
export function splitFlightNumber(raw: string): { carrier: string; number: string } | null {
  const m = raw.replace(/\s+/g, "").toUpperCase().match(/^([A-Z]\d|\d[A-Z]|[A-Z]{2,3})(\d{1,4})[A-Z]?$/);
  return m ? { carrier: m[1], number: String(Number(m[2])) } : null;
}

/** The flights under a number on a date, in the shape AeroDataBox lookups return. Throws when OAG can't answer. */
export async function lookupFlightNumberOag(raw: string, date: string, key: string) {
  const parts = splitFlightNumber(raw);
  if (!parts) return { flights: [], source: "backup" as const };
  const params = new URLSearchParams({
    DepartureDateTime: date,
    CarrierCode: parts.carrier,
    FlightNumber: parts.number,
    CodeType: parts.carrier.length === 3 ? "ICAO" : "IATA",
    version: "v2",
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const resp = await fetch(`https://api.oag.com/flight-instances/?${params}`, {
    headers: { "Subscription-Key": key, "Cache-Control": "no-cache" },
    signal: controller.signal,
  }).finally(() => clearTimeout(timeout));
  if (!resp.ok) throw new Error(`OAG ${resp.status}`);
  const body = await resp.json() as { data?: OagFlight[] };

  const all = (body.data ?? []).filter(f => f.flightType !== "Cancelled" && f.departure?.date?.local === date);
  // A number sold on another airline's plane comes back as a codeshare; the plane's own entry is better when both are there
  const operated = all.filter(f => !f.codeshare?.operatingFlight);
  const flights = (operated.length ? operated : all).slice(0, 8).map(f => {
    const fromCode = f.departure?.airport?.iata ?? "";
    const toCode = f.arrival?.airport?.iata ?? "";
    const carrier = f.carrier?.iata ?? parts.carrier;
    return {
      airline: AIRLINE_NAMES[carrier] ?? carrier,
      flightNum: `${carrier}${f.flightNumber ?? parts.number}`,
      from: airportPlace(fromCode)?.city ?? fromCode,
      fromCode,
      to: airportPlace(toCode)?.city ?? toCode,
      toCode,
      departTime: f.departure?.time?.local ?? "",
      arriveTime: f.arrival?.time?.local ?? "",
      revisedTime: "",
      revisedEndTime: "",
      durationMins: f.elapsedTime ?? 0,
      price: 0,
      stops: 0,
      logo: "",
      status: "",
      terminal: f.departure?.terminal ?? "",
      arrTerminal: f.arrival?.terminal ?? "",
      gate: "",
      arrGate: "",
      checkInDesk: "",
      baggageBelt: "",
      aircraft: f.aircraftType?.icao ?? f.aircraftType?.iata ?? "",
      depTz: airportTz(fromCode) ?? "",
      arrTz: airportTz(toCode) ?? "",
      depCoords: undefined,
      arrCoords: undefined,
      source: "backup" as const,
    };
  });
  return { flights, source: "backup" as const };
}
