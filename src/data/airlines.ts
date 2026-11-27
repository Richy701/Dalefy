/** Get airline logo URL by IATA code — local 200x200 transparent PNGs */
export function airlineLogoUrl(iata: string): string {
  return iata ? `/airlines/${iata}.png` : "";
}

/** Airline brand colors keyed by IATA code — used as fallback when logo CDN fails */
export const AIRLINE_COLORS: Record<string, string> = {
  BA: "#075aaa", // British Airways
  EK: "#d71a21", // Emirates
  QR: "#5c0632", // Qatar Airways
  TK: "#c80815", // Turkish Airlines
  LH: "#05164d", // Lufthansa
  AF: "#002157", // Air France
  KL: "#00a1de", // KLM
  QF: "#e0001b", // Qantas
  SQ: "#00266b", // Singapore Airlines
  CX: "#006564", // Cathay Pacific
  NH: "#13448f", // ANA
  JL: "#c80815", // Japan Airlines
  DL: "#003a70", // Delta
  AA: "#0078d2", // American Airlines
  UA: "#002244", // United Airlines
  WN: "#304cb2", // Southwest
  FR: "#073590", // Ryanair
  U2: "#ff6600", // easyJet
  W6: "#c6007e", // Wizz Air
  KQ: "#003e1f", // Kenya Airways
  ET: "#005f3b", // Ethiopian Airlines
  SA: "#f37021", // South African Airways
  XQ: "#fdc200", // SunExpress
  PC: "#1d2671", // Pegasus
  TG: "#3e1f6e", // Thai Airways
  MH: "#004b87", // Malaysia Airlines
  EY: "#bd8b13", // Etihad Airways
  VS: "#e40028", // Virgin Atlantic
  DY: "#d81939", // Norwegian
  FI: "#003893", // Icelandair
  AY: "#0b1560", // Finnair
  SK: "#000080", // SAS
  LX: "#c80815", // Swiss
  OS: "#c80815", // Austrian
  IB: "#d7192d", // Iberia
  RJ: "#1f3d73", // Royal Jordanian
  WY: "#8e6f3e", // Oman Air
  GF: "#c0a062", // Gulf Air
  SV: "#006747", // Saudia
  AI: "#e23a28", // Air India
  UL: "#003580", // SriLankan
  PK: "#006747", // PIA
  FZ: "#f26522", // flydubai
  G9: "#ed7902", // Air Arabia
  KC: "#00b0f0", // Air Astana
  MS: "#002e6d", // EgyptAir
  AT: "#c80815", // Royal Air Maroc
  LO: "#003189", // LOT Polish
  TP: "#006747", // TAP Portugal
  AZ: "#00563f", // ITA Airways
  VN: "#00627b", // Vietnam Airlines
  CZ: "#003399", // China Southern
  MU: "#003399", // China Eastern
  CA: "#c80815", // Air China
  OZ: "#003d6b", // Asiana
  KE: "#003876", // Korean Air
  BR: "#006747", // EVA Air
  CI: "#e4007f", // China Airlines
  JQ: "#ff5400", // Jetstar
  VA: "#e10a21", // Virgin Australia
  AC: "#c80815", // Air Canada
  WS: "#00b2a9", // WestJet
  AS: "#014983", // Alaska Airlines
  B6: "#003876", // JetBlue
  HA: "#4b2069", // Hawaiian Airlines
  F9: "#01890f", // Frontier
  NK: "#ffee00", // Spirit
};

/** Airline names keyed by IATA code, for flight data that only gives the code */
export const AIRLINE_NAMES: Record<string, string> = {
  BA: "British Airways", EK: "Emirates", QR: "Qatar Airways", TK: "Turkish Airlines", LH: "Lufthansa", AF: "Air France",
  KL: "KLM", QF: "Qantas", SQ: "Singapore Airlines", CX: "Cathay Pacific", NH: "ANA", JL: "Japan Airlines", DL: "Delta",
  AA: "American Airlines", UA: "United Airlines", WN: "Southwest", FR: "Ryanair", U2: "easyJet", W6: "Wizz Air", KQ: "Kenya Airways",
  ET: "Ethiopian Airlines", SA: "South African Airways", XQ: "SunExpress", PC: "Pegasus", TG: "Thai Airways", MH: "Malaysia Airlines",
  EY: "Etihad Airways", VS: "Virgin Atlantic", DY: "Norwegian", FI: "Icelandair", AY: "Finnair", SK: "SAS", LX: "Swiss",
  OS: "Austrian", IB: "Iberia", RJ: "Royal Jordanian", WY: "Oman Air", GF: "Gulf Air", SV: "Saudia", AI: "Air India",
  UL: "SriLankan", PK: "PIA", FZ: "flydubai", G9: "Air Arabia", KC: "Air Astana", MS: "EgyptAir", AT: "Royal Air Maroc",
  LO: "LOT Polish", TP: "TAP Portugal", AZ: "ITA Airways", VN: "Vietnam Airlines", CZ: "China Southern", MU: "China Eastern",
  CA: "Air China", OZ: "Asiana", KE: "Korean Air", BR: "EVA Air", CI: "China Airlines", JQ: "Jetstar", VA: "Virgin Australia",
  AC: "Air Canada", WS: "WestJet", AS: "Alaska Airlines", B6: "JetBlue", HA: "Hawaiian Airlines", F9: "Frontier", NK: "Spirit",
};
