/** City and airport names by IATA code, and the way back from a place name to its code */
export const IATA_CITY: Record<string, string> = {
  LHR: "London", LGW: "London", STN: "London", MAN: "Manchester",
  CDG: "Paris", ORY: "Paris", AMS: "Amsterdam", FRA: "Frankfurt",
  MUC: "Munich", FCO: "Rome", MXP: "Milan", NAP: "Naples",
  MAD: "Madrid", BCN: "Barcelona", LIS: "Lisbon", ZRH: "Zurich",
  GVA: "Geneva", VIE: "Vienna", PRG: "Prague", WAW: "Warsaw",
  BRU: "Brussels", CPH: "Copenhagen", OSL: "Oslo", ARN: "Stockholm",
  HEL: "Helsinki", DUB: "Dublin", EDI: "Edinburgh", ATH: "Athens",
  IST: "Istanbul", SAW: "Istanbul", AYT: "Antalya", KEF: "Reykjavik",
  JFK: "New York", EWR: "New York", LGA: "New York",
  LAX: "Los Angeles", SFO: "San Francisco", OAK: "Oakland",
  SJC: "San Jose", ORD: "Chicago", ATL: "Atlanta", MIA: "Miami",
  FLL: "Fort Lauderdale", DFW: "Dallas", IAH: "Houston",
  DEN: "Denver", SEA: "Seattle", BOS: "Boston",
  IAD: "Washington", DCA: "Washington", BWI: "Baltimore",
  PHL: "Philadelphia", CLT: "Charlotte", MSP: "Minneapolis",
  DTW: "Detroit", PHX: "Phoenix", SAN: "San Diego",
  TPA: "Tampa", MCO: "Orlando", SLC: "Salt Lake City",
  PDX: "Portland", HNL: "Honolulu", AUS: "Austin",
  RDU: "Raleigh", CHS: "Charleston", BNA: "Nashville",
  STL: "St Louis", PIT: "Pittsburgh", IND: "Indianapolis",
  MCI: "Kansas City",
  YYZ: "Toronto", YVR: "Vancouver", YUL: "Montreal",
  YOW: "Ottawa", YYC: "Calgary",
  SIN: "Singapore", HND: "Tokyo", NRT: "Tokyo", KIX: "Osaka",
  CTS: "Sapporo", NGO: "Nagoya", FUK: "Fukuoka",
  ICN: "Seoul", GMP: "Seoul", PUS: "Busan",
  HKG: "Hong Kong", BKK: "Bangkok", TPE: "Taipei",
  PEK: "Beijing", PVG: "Shanghai", KUL: "Kuala Lumpur",
  MNL: "Manila", DEL: "Delhi", BOM: "Mumbai",
  DXB: "Dubai", AUH: "Abu Dhabi", DOH: "Doha",
  RUH: "Riyadh", JED: "Jeddah", CAI: "Cairo",
  ACC: "Accra", NBO: "Nairobi", ADD: "Addis Ababa",
  JNB: "Johannesburg", CPT: "Cape Town", LOS: "Lagos",
  CMN: "Casablanca", MLE: "Male", DPS: "Bali",
  SYD: "Sydney", MEL: "Melbourne",
  MEX: "Mexico City", CUN: "Cancun", GRU: "Sao Paulo",
  GIG: "Rio de Janeiro", EZE: "Buenos Aires", BOG: "Bogota",
  LIM: "Lima", SCL: "Santiago",
  HKT: "Phuket", CNX: "Chiang Mai", DMK: "Bangkok", USM: "Koh Samui",
  KBV: "Krabi", CEI: "Chiang Rai", HAN: "Hanoi", SGN: "Ho Chi Minh City",
  REP: "Siem Reap", PNH: "Phnom Penh", CMB: "Colombo", KTM: "Kathmandu",
  AKL: "Auckland", BNE: "Brisbane", PER: "Perth", CJU: "Jeju",
  ZNZ: "Zanzibar", MRU: "Mauritius", SEZ: "Seychelles", NCE: "Nice",
  PMI: "Palma", FAO: "Faro", TFS: "Tenerife", LPA: "Gran Canaria",
  BGI: "Barbados", ANU: "Antigua", UVF: "St Lucia", MBJ: "Montego Bay",
  NAS: "Nassau", PUJ: "Punta Cana",
};

export const IATA_AIRPORT: Record<string, string> = {
  LHR: "Heathrow", LGW: "Gatwick", STN: "Stansted", MAN: "Manchester",
  CDG: "Charles de Gaulle", ORY: "Orly", AMS: "Schiphol", FRA: "Frankfurt",
  MUC: "Munich", FCO: "Fiumicino", MXP: "Malpensa", NAP: "Capodichino",
  MAD: "Barajas", BCN: "El Prat", LIS: "Humberto Delgado", ZRH: "Zurich",
  GVA: "Geneva", VIE: "Vienna Intl", PRG: "Vaclav Havel", WAW: "Chopin",
  BRU: "Brussels", CPH: "Kastrup", OSL: "Gardermoen", ARN: "Arlanda",
  HEL: "Helsinki-Vantaa", DUB: "Dublin", EDI: "Edinburgh", ATH: "Eleftherios Venizelos",
  IST: "Istanbul", SAW: "Sabiha Gokcen", AYT: "Antalya", KEF: "Keflavik",
  JFK: "John F. Kennedy", EWR: "Newark Liberty", LGA: "LaGuardia",
  LAX: "Los Angeles Intl", SFO: "San Francisco Intl", OAK: "Oakland Intl",
  SJC: "San Jose Intl", ORD: "O'Hare", ATL: "Hartsfield-Jackson",
  MIA: "Miami Intl", FLL: "Fort Lauderdale", DFW: "Dallas/Fort Worth",
  IAH: "George Bush", DEN: "Denver Intl", SEA: "Seattle-Tacoma",
  BOS: "Logan Intl", IAD: "Dulles", DCA: "Reagan National",
  BWI: "Baltimore/Washington", PHL: "Philadelphia Intl", CLT: "Charlotte Douglas",
  MSP: "Minneapolis-St Paul", DTW: "Detroit Metro", PHX: "Sky Harbor",
  SAN: "San Diego Intl", TPA: "Tampa Intl", MCO: "Orlando Intl",
  SLC: "Salt Lake City Intl", PDX: "Portland Intl", HNL: "Honolulu",
  AUS: "Austin-Bergstrom", RDU: "Raleigh-Durham", CHS: "Charleston Intl",
  BNA: "Nashville Intl", STL: "St Louis Lambert", PIT: "Pittsburgh Intl",
  IND: "Indianapolis Intl", MCI: "Kansas City Intl",
  YYZ: "Toronto Pearson", YVR: "Vancouver Intl", YUL: "Montreal-Trudeau",
  YOW: "Ottawa Intl", YYC: "Calgary Intl",
  SIN: "Changi", HND: "Haneda", NRT: "Narita", KIX: "Kansai Intl",
  CTS: "New Chitose", NGO: "Chubu Centrair", FUK: "Fukuoka",
  ICN: "Incheon", GMP: "Gimpo", PUS: "Gimhae",
  HKG: "Hong Kong Intl", BKK: "Suvarnabhumi", TPE: "Taoyuan",
  PEK: "Beijing Capital", PVG: "Pudong", KUL: "Kuala Lumpur Intl",
  MNL: "Ninoy Aquino", DEL: "Indira Gandhi", BOM: "Chhatrapati Shivaji",
  DXB: "Dubai Intl", AUH: "Abu Dhabi", DOH: "Hamad Intl",
  RUH: "King Khalid", JED: "King Abdulaziz", CAI: "Cairo Intl",
  ACC: "Kotoka Intl", NBO: "Jomo Kenyatta", ADD: "Bole Intl",
  JNB: "O.R. Tambo", CPT: "Cape Town Intl", LOS: "Murtala Muhammed",
  CMN: "Mohammed V", MLE: "Velana Intl", DPS: "Ngurah Rai",
  SYD: "Kingsford Smith", MEL: "Tullamarine",
  MEX: "Benito Juarez", CUN: "Cancun Intl", GRU: "Guarulhos",
  GIG: "Galeao", EZE: "Ezeiza", BOG: "El Dorado",
  LIM: "Jorge Chavez", SCL: "Arturo Merino Benitez",
};


const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const hasWords = (hay: string, needle: string) => ` ${hay} `.includes(` ${needle} `);

/**
 * The airport code for a place as written in an itinerary ("London Gatwick", "Amsterdam", "LGW"). An airport's
 * own name wins; a city counts only when it has one airport listed, so plain "London" stays unknown rather than guessed.
 */
export function placeToIata(place: string | undefined): string {
  const raw = (place ?? "").trim();
  if (/^[A-Z]{3}$/.test(raw)) return raw;
  const written = raw.match(/\(([A-Z]{3})\)/)?.[1] ?? raw.match(/\s([A-Z]{3})$/)?.[1];
  if (written) return written;
  const p = norm(raw);
  if (!p) return "";
  const byAirport = Object.keys(IATA_AIRPORT).filter(code => hasWords(p, norm(IATA_AIRPORT[code])));
  if (byAirport.length === 1) return byAirport[0];
  const byCity = Object.keys(IATA_CITY).filter(code => hasWords(p, norm(IATA_CITY[code])));
  return byCity.length === 1 ? byCity[0] : "";
}

/** Both ends of a route written as "London Gatwick to Amsterdam" (or with an arrow), as codes where they can be told */
export function routeCodes(text: string | undefined): { from: string; to: string } {
  const parts = (text ?? "").split(/\s+(?:to|➜|>|–|—|-)\s+|\s*→\s*/i).map(s => s.trim());
  if (parts.length < 2) return { from: "", to: "" };
  // A title often leads with the flight number: "EZY8679 – London Gatwick to Amsterdam"
  const tail = parts.length > 2 ? parts.slice(-2) : parts;
  return { from: placeToIata(tail[0]), to: placeToIata(tail[1]) };
}
