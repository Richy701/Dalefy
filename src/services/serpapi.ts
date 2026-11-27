import { apiFetch, getIdToken } from "@/lib/api";

export interface FlightResult {
  airline: string;
  flightNum: string;
  from: string;
  fromCode: string;
  to: string;
  toCode: string;
  departTime: string;
  arriveTime: string;
  durationMins: number;
  price: number;
  stops: number;
  logo: string;
  status?: string;
  terminal?: string;
  arrTerminal?: string;
  gate?: string;
  arrGate?: string;
  baggageBelt?: string;
  aircraft?: string;
  depTz?: string;
  arrTz?: string;
  depCoords?: [number, number];
  arrCoords?: [number, number];
  /** "backup" when AeroDataBox had run out and OAG answered: schedule only, no live status or gate */
  source?: "backup";
}

export interface HotelResult {
  name: string;
  rating: number;
  reviews: number;
  pricePerNight: string;
  image: string;
  checkin: string;
  checkout: string;
  amenities: string[];
  stars: string;
}

export async function searchFlights(
  from: string,
  to: string,
  date: string,
  adults = 1
): Promise<FlightResult[]> {
  const params = new URLSearchParams({ from, to, date, adults: String(adults) });
  const data = await apiFetch<{ flights?: FlightResult[] }>(`/api/flights?${params}`, { auth: await getIdToken() });
  return data.flights ?? [];
}

/** backup: an organiser's own lookup, which may use the backup source when the main one has run out */
export async function lookupFlight(
  flightNum: string,
  date: string,
  { backup = false }: { backup?: boolean } = {}
): Promise<FlightResult[]> {
  const params = new URLSearchParams({ number: flightNum.replace(/\s+/g, ""), date, ...(backup ? { backup: "1" } : {}) });
  const data = await apiFetch<{ flights?: FlightResult[] }>(`/api/flight-number?${params}`, { auth: await getIdToken() });
  return data.flights ?? [];
}

export interface ActivityResult {
  name: string;
  rating: number;
  reviews: number;
  image: string;
  address: string;
  type: string;
}

export interface DiningResult {
  name: string;
  rating: number;
  reviews: number;
  image: string;
  address: string;
  priceTag: string;
  cuisines: string[];
}

export async function searchActivities(
  q: string
): Promise<ActivityResult[]> {
  const params = new URLSearchParams({ type: "activities", q });
  const data = await apiFetch<{ activities?: ActivityResult[] }>(`/api/places?${params}`);
  return data.activities ?? [];
}

export async function searchDining(
  q: string
): Promise<DiningResult[]> {
  const params = new URLSearchParams({ type: "dining", q });
  const data = await apiFetch<{ restaurants?: DiningResult[] }>(`/api/places?${params}`);
  return data.restaurants ?? [];
}

export async function searchHotels(
  q: string,
  check_in: string,
  check_out: string,
  _adults = 2
): Promise<HotelResult[]> {
  // Booking.com API rejects past dates - use future stand-in dates for the search
  // while preserving the original dates for the event
  let apiCheckIn = check_in;
  let apiCheckOut = check_out;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (new Date(check_in) < today) {
    const nights = Math.max(1, Math.round((new Date(check_out).getTime() - new Date(check_in).getTime()) / 86400000));
    const futureIn = new Date(today);
    futureIn.setDate(futureIn.getDate() + 7);
    const futureOut = new Date(futureIn);
    futureOut.setDate(futureOut.getDate() + nights);
    apiCheckIn = futureIn.toISOString().slice(0, 10);
    apiCheckOut = futureOut.toISOString().slice(0, 10);
  }
  const params = new URLSearchParams({ type: "hotels", q, check_in: apiCheckIn, check_out: apiCheckOut });
  const data = await apiFetch<{ hotels?: HotelResult[] }>(`/api/places?${params}`);
  return data.hotels ?? [];
}
