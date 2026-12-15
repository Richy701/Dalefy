import { PhotoBlend } from "@/components/ui/PhotoBlend";
import { heroPosition } from "@/shared/imagePosition";
import { PhotoBackdrop, PhotoDissolve, photoPalette } from "@/components/ui/PhotoBackdrop";
import { tidyTitleSeparators, tidyLocation } from "@/shared/eventTitle";
import { useBannerStretch } from "@/hooks/useBannerStretch";
import { AndroidTopBar, ANDROID_BAR_H } from "@/components/ui/AndroidTopBar";
import {
  View, Text, Pressable, Linking,
  StyleSheet, Platform, Image, useWindowDimensions,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { MaskedView } from "@/components/native/MaskedView";
import { CachedImage } from "@/components/CachedImage";
import { airlineLogo } from "@/shared/airlineLogos";
import { travellerRefRows, travellerBookingRows, terminalLabel, minutesBetween, gapText } from "@/shared/eventDisplay";
import { stayDates, stayCheckIn } from "@/shared/stays";
import { FlightRouteMap, ROUTE_MAP_AVAILABLE } from "@/components/FlightRouteMap";
import * as Haptics from "@/services/haptics";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import {
  Bed,
  Hash,
  Users, Copy, CaretRight, CaretLeft,
  Armchair, Door, AirplaneTakeoff, AirplaneLanding,
  MapPin, Phone, CalendarBlank, Clock,
} from "phosphor-react-native";
import * as Clipboard from "expo-clipboard";
import { useTrips } from "@/context/TripsContext";
import { useTheme } from "@/context/ThemeContext";
import { useTripRole } from "@/hooks/useTripRole";
import { parseEventDateTime } from "@/shared/dates";
import { useFlightLiveData } from "@/hooks/useFlightLiveData";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { T, R, S, shadow, statusTone, categoryTone, type ThemeColors } from "@/constants/theme";
import { LOCATION_COORDS, toLngLat, isSamePoint, distanceKm } from "@/shared/coordinates";
import { Fragment, useMemo, useCallback, useState, useEffect } from "react";
import Animated from "react-native-reanimated";
import type { TravelEvent } from "@/shared/types";
import type { Trip } from "@/shared/types";
import type { Icon as PhosphorIcon } from "phosphor-react-native";
import { openDocument } from "@/services/openDocument";
import { StatusIndicator } from "@/components/StatusIndicator";
import { EventLocationMap } from "@/components/EventLocationMap";
import { geocode } from "@/services/geocode";
import { OrganizerCard } from "@/components/OrganizerCard";
import { Pill } from "@/components/ui/Pill";
import { CategoryDot } from "@/components/ui/CategoryDot";
import { PlaneIcon } from "@/components/ui/PlaneIcon";
import { MicroLabel } from "@/components/ui/MicroLabel";
import { RichText } from "@/components/ui/RichText";
import { Avatar } from "@/components/ui/Avatar";
import { fetchDayForecast, type DayForecast } from "@/services/weather";
import { getDestinationTz, IATA_TZ } from "@/shared/timezones";
import { airlineAccent, airlineBrand } from "@/shared/airlines";
import { IATA_CITY, IATA_AIRPORT, routeCodes } from "@/shared/airportNames";

// Airline logo plate stays white in both themes so carrier marks render as designed
const HERO_H = 330;
const PASS_OVERLAP = 70;
const EV_HERO_H = 320;

/** Give long organiser descriptions breathing room without changing their words. */
function readableParagraphs(text: string): string {
  return text.split(/\n\s*\n/).map(paragraph => {
    if (paragraph.length < 220 || paragraph.includes("\n")) return paragraph;
    return paragraph.replace(/([.!?])\s+(?=[A-Z][a-z])/g, (gap, punctuation, offset) => {
      const before = paragraph.slice(0, offset + 1);
      return /\b(?:Dr|Mr|Mrs|Ms|St|Mt|No|etc)\.$/.test(before) ? gap : `${punctuation}\n\n`;
    });
  }).join("\n\n");
}

function eventDescriptionSections(description: string) {
  const sections = { overview: [] as string[], highlights: [] as string[], meeting: [] as string[], returning: [] as string[] };
  for (const paragraph of readableParagraphs(description).split(/\n\s*\n/).filter(Boolean)) {
    if (/^(?:please\s+)?meet\b|^meeting point\s*:/i.test(paragraph)) sections.meeting.push(paragraph);
    else if (/^(?:you(?:'ll| will) be (?:dropped|taken|transferred) back|return transfer|return to the hotel)\b/i.test(paragraph)) sections.returning.push(paragraph);
    else if (/^(?:see|visit|explore)\s/i.test(paragraph)) {
      sections.highlights.push(...paragraph.split(/,\s+(?=(?:explore|visit|and finish at)\b)/i));
    } else sections.overview.push(paragraph);
  }
  return sections;
}

function highlightCopy(text: string): { name: string; detail: string } | null {
  const named = text.match(/^(?:See|Visit|Explore|and finish at)\s+([^,]+),\s*(.+)$/i);
  if (named) return { name: named[1], detail: named[2].charAt(0).toUpperCase() + named[2].slice(1) };
  const at = text.match(/^explore\s+(.+?)\s+at\s+([^,]+)$/i);
  if (at) return { name: at[2], detail: at[1].charAt(0).toUpperCase() + at[1].slice(1) };
  return null;
}

/** "#rrggbb" plus an alpha, as an rgba() string */
function withAlpha(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return `rgba(0,0,0,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
/** White text shades on the airline-coloured ticket */
const P = {
  textPrimary: "#fff",
  textSecondary: "rgba(255,255,255,0.86)",
  textTertiary: "rgba(255,255,255,0.74)",
  border: "rgba(255,255,255,0.22)",
  elevated: "rgba(255,255,255,0.16)",
  panel: "rgba(255,255,255,0.1)",
};

function luminance(r: number, g: number, b: number): number {
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Top and bottom of the ticket gradient: the brand colour mixed toward black until 74% white on it reads at 4.5:1 */
function passFill(hex: string): [string, string] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0x2a2a33;
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const at = (k: number) => rgb.map(c => Math.round(c * (1 - k)));
  const hexOf = (c: number[]) => "#" + c.map(v => v.toString(16).padStart(2, "0")).join("");
  let k = 0;
  for (; k < 0.9; k += 0.04) {
    const bg = at(k);
    // the faintest text: P.textTertiary composited over the fill
    const txt = bg.map(c => 0.74 * 255 + 0.26 * c);
    const ratio = (luminance(txt[0], txt[1], txt[2]) + 0.05) / (luminance(bg[0], bg[1], bg[2]) + 0.05);
    if (ratio >= 4.5) break;
  }
  return [hexOf(at(k)), hexOf(at(Math.min(k + 0.22, 0.95)))];
}
const EV_PHOTO_H = 260;
// Event pages are for reading, so the blur sits darker here than on Home
const EV_SHADE = "rgba(8,8,10,0.76)";
// Organisers write whole instructions as titles: the longer it is, the quieter it gets, so it doesn't push the time away
const titleSize = (title: string) => (title.length > 60 ? { fontSize: 22, lineHeight: 28 } : title.length > 34 ? { fontSize: 24, lineHeight: 30 } : null);
// A bare number from an organiser's document means minutes
const durationText = (d?: string) => (d && /^\d+$/.test(d.trim()) ? `${d.trim()} min` : d || null);
const LOGO_PLATE = "#fff";
const LOGO_INK = "#111";

// ── Helpers ─────────────────────────────────────────────────────────────────

function openInMaps(location: string, coords?: [number, number]) {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  const q = encodeURIComponent(location);
  // The phone's own maps app: Apple Maps on iPhone, Google Maps (or the chosen maps app) on Android
  const url = coords
    ? Platform.select({
      ios: `https://maps.apple.com/?ll=${coords[1]},${coords[0]}&q=${q}`,
      android: `geo:${coords[1]},${coords[0]}?q=${coords[1]},${coords[0]}(${q})`,
      default: `https://www.google.com/maps/search/?api=1&query=${coords[1]},${coords[0]}`,
    })
    : Platform.select({
      ios: `https://maps.apple.com/?q=${q}`,
      android: `geo:0,0?q=${q}`,
      default: `https://www.google.com/maps/search/?api=1&query=${q}`,
    });
  Linking.openURL(url).catch(() => {});
}

function formatLongDate(d: string): string {
  const date = new Date(d.includes("T") ? d : d + "T12:00:00");
  if (isNaN(date.getTime())) return d;
  return date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

/** "yesterday", "3 days ago"; null unless the date is before today */
function daysAgoText(d: string): string | null {
  const date = new Date(d.includes("T") ? d : d + "T12:00:00");
  if (isNaN(date.getTime())) return null;
  const today = new Date();
  const days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
    - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86400000);
  if (days < 1) return null;
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** Sunset at [lng, lat] on a YYYY-MM-DD date as "HH:MM" in the given time zone (NOAA approximation, within a minute or two) */
function sunsetAt([lng, lat]: [number, number], date: string, timeZone?: string): string | null {
  const d = new Date(date + "T12:00:00Z");
  if (isNaN(d.getTime())) return null;
  const rad = Math.PI / 180;
  const day = Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000);
  const g = (2 * Math.PI / 365) * (day - 1);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosHa = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return null;
  const ha = Math.acos(cosHa) / rad;
  const utcMinutes = 720 - 4 * (lng - ha) - eqTime;
  const at = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + utcMinutes * 60000);
  try {
    return at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone });
  } catch {
    return null;
  }
}

/** "today", "tomorrow", "in 4 days"; null for past dates */
function daysUntilText(d: string): string | null {
  const date = new Date(d.includes("T") ? d : d + "T12:00:00");
  if (isNaN(date.getTime())) return null;
  const today = new Date();
  const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
    - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
  if (days < 0) return null;
  return days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}

function formatShortDate(d: string): string {
  const raw = d.includes("T") ? d : d + "T12:00:00";
  const date = new Date(raw);
  if (isNaN(date.getTime())) return d;
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

function formatTo24h(t: string): string {
  const m = t.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return t;
  let h = parseInt(m[1], 10);
  const min = m[2];
  const period = m[3].toUpperCase();
  if (period === "PM" && h !== 12) h += 12;
  if (period === "AM" && h === 12) h = 0;
  return `${h.toString().padStart(2, "0")}:${min}`;
}


function getTzLabel(iata: string, refDate: string): { abbr: string; offset: string } | null {
  const tz = IATA_TZ[iata];
  if (!tz) return null;
  try {
    const d = new Date(refDate + "T12:00:00Z");

    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);

    const localH = parseInt(parts.find(p => p.type === "hour")?.value || "0", 10);
    const localM = parseInt(parts.find(p => p.type === "minute")?.value || "0", 10);
    const localDay = parseInt(parts.find(p => p.type === "day")?.value || "0", 10);
    const utcDay = d.getUTCDate();

    let offsetMins = (localH * 60 + localM) - (12 * 60);
    if (localDay > utcDay) offsetMins += 1440;
    else if (localDay < utcDay) offsetMins -= 1440;

    const sign = offsetMins >= 0 ? "+" : "-";
    const absH = Math.floor(Math.abs(offsetMins) / 60);
    const absM = Math.abs(offsetMins) % 60;
    const offsetStr = offsetMins === 0 ? "GMT"
      : absM === 0 ? `GMT${sign}${absH}`
      : `GMT${sign}${absH}:${String(absM).padStart(2, "0")}`;

    let abbr = "";
    try {
      const abbrParts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" })
        .formatToParts(d);
      abbr = abbrParts.find(p => p.type === "timeZoneName")?.value || "";
    } catch {}
    if (!abbr || abbr === offsetStr || (abbr === "GMT" && offsetMins !== 0)) abbr = "";

    return { abbr, offset: offsetStr };
  } catch { return null; }
}

function toRad(d: number) { return (d * Math.PI) / 180; }

function gcDistance(from: [number, number], to: [number, number]): number {
  const R = 6371;
  const dLat = toRad(to[0] - from[0]);
  const dLon = toRad(to[1] - from[1]);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(from[0])) * Math.cos(toRad(to[0])) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatGap(ms: number): string {
  const hrs = Math.floor(ms / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  if (hrs > 0) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  return `${Math.max(1, mins)}m`;
}

function parseDuration(dur?: string): { h: number; m: number } | null {
  if (!dur) return null;
  const match = dur.match(/(\d+)\s*h\s*(?:(\d+)\s*m)?/i);
  if (match) return { h: parseInt(match[1]), m: parseInt(match[2] || "0") };
  return null;
}

const TYPE_LABELS: Record<string, string> = {
  flight: "Flight", hotel: "Hotel", activity: "Activity", dining: "Dining", transfer: "Transfer",
};

const TRANSFER_LABELS: Record<string, string> = {
  car: "Transfer", train: "Train", bus: "Bus", ferry: "Ferry", cruise: "Cruise", other: "Transfer",
};

function cleanEventTitle(title: string, type: string, transferType?: string): string {
  const labels = [
    TRANSFER_LABELS[transferType || ""] || "",
    TYPE_LABELS[type] || "",
  ];
  for (const l of labels) {
    if (!l) continue;
    const re = new RegExp(`^${l}\\s*[-–·:]\\s*`, "i");
    title = title.replace(re, "");
  }
  return tidyTitleSeparators(title);
}

function eventStatus(status: string | undefined, C: ThemeColors, eventDate?: string) {
  const s = (status || "confirmed").toLowerCase();
  const isPast = !!eventDate && new Date(eventDate + "T23:59:59").getTime() < Date.now();
  const pick = (key: string, label: string, state: "destructive" | "warning" | "past" | "upcoming") =>
    ({ ...statusTone(key, C), label, state });
  if (s.includes("cancel")) return pick("cancelled", "Cancelled", "destructive");
  if (s.includes("delay")) return pick("delayed", "Delayed", "warning");
  if (s.includes("pend") || s.includes("hold")) return pick("pending", "Pending", "warning");
  if (s.includes("done") || s.includes("complet") || isPast) return pick("past", "Done", "past");
  return pick("confirmed", "Confirmed", "upcoming");
}

function parseDocFilename(filename: string, size: number) {
  const base = filename.replace(/\.[^.]+$/, "");
  const match = base.match(/^([A-Za-z]+)(\d+)\s+(\d{1,2})([A-Za-z]+)(\d{4})/);
  if (match) {
    const [, type, num, day, mon, year] = match;
    return { label: `${type} ${num}`, date: `${day} ${mon} ${year}`, size: formatFileSize(size) };
  }
  return { label: base, date: "", size: formatFileSize(size) };
}

/** What kind of file it is, for the tile ("PDF") and the line under the name ("PDF document") */
function docKind(name: string, url = ""): { tag: string; label: string } {
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
  if (ext === "pdf") return { tag: "PDF", label: "PDF document" };
  if (["jpg", "jpeg", "png", "heic", "webp", "gif"].includes(ext)) return { tag: ext === "jpeg" ? "JPG" : ext.toUpperCase(), label: "Photo" };
  if (["doc", "docx", "pages"].includes(ext)) return { tag: "DOC", label: "Document" };
  if (["xls", "xlsx", "csv", "numbers"].includes(ext)) return { tag: "XLS", label: "Spreadsheet" };
  return { tag: ext ? ext.slice(0, 4).toUpperCase() : "FILE", label: "File" };
}

/** "Tuesday-Italian Night - Chomtalay" reads as "Tuesday Italian Night, Chomtalay" */
function tidyDocName(name: string): string {
  // A hyphen only splits words when a new capitalised one follows, so "Check-in" and "E-ticket" survive
  return name.replace(/\s+-\s+/g, ", ").replace(/_+/g, " ").replace(/(\p{L})-(?=\p{Lu})/gu, "$1 ").replace(/\s{2,}/g, " ").trim();
}

function formatFileSize(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
}

// ── Main Screen ─────────────────────────────────────────────────────────────

export default function EventDetailScreen() {
  const { tripId, eventId } = useLocalSearchParams<{ tripId: string; eventId: string }>();
  const nowMs = useMinuteClock();
  const { trips } = useTrips();
  const router = useRouter();
  const { C: themeC, isDark: themeDark } = useTheme();
  // Every event page uses the same photo style so trips look alike: the event's own photo, or the
  // trip cover behind it when the event has none (flights keep their own map design)
  const backdropImage = (() => {
    const t = trips.find(x => x.id === tripId);
    const e = t?.events.find(x => x.id === eventId);
    if (!e || e.type === "flight") return null;
    return e.image || t?.image || null;
  })();
  const photoPage = !!backdropImage;
  const C = useMemo(() => photoPalette(themeC, themeDark, true), [photoPage, themeC, themeDark]);
  const isDark = themeDark;
  const { isLeader } = useTripRole(tripId);
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const { onScroll, stretchStyle, scrollY } = useBannerStretch(EV_HERO_H + insets.top);
  const styles = useMemo(() => makeStyles(C), [C]);

  const safeBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }, [router]);

  const trip = trips.find(t => t.id === tripId);
  const ev = trip?.events.find(e => e.id === eventId);

  // Resolve the event position as [lng, lat]. Stored coords have inconsistent order, so the
  // trip destination (or, failing that, the geocoded address) is the reference to pick the right one.
  // Nothing renders until this pass finishes, so the map never mounts at the wrong place.
  const evLocation = ev?.location;
  const tripDest = trip?.destination;
  const [resolved, setResolved] = useState<{ ref: [number, number] | null; geo: [number, number] | null } | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- nothing renders until this pass finishes, so the map never mounts at the previous event's position
    setResolved(null);
    let cancelled = false;
    (async () => {
      const dest = tripDest ? await geocode(tripDest, undefined, true) : null;
      const near = dest ?? undefined;
      const loc = evLocation ? await geocode(evLocation, near) : null;
      if (cancelled) return;
      const geo: [number, number] | null = loc ? [loc[1], loc[0]] : null;
      const ref: [number, number] | null = dest ? [dest[1], dest[0]] : geo;
      setResolved({ ref, geo });
    })();
    return () => { cancelled = true; };
  }, [evLocation, tripDest]);

  // Where the group sleeps that night: the fallback map pin and the place the forecast is for
  const nightStay = useMemo(() => {
    // Stored coordinates come in either order, so wait for the destination to say which way round they are
    if (!trip || !ev || !resolved?.ref || ev.type === "flight" || ev.type === "hotel") return null;
    const h = trip.events
      // Only a stay that covers this date: before the first hotel the group is still travelling
      .filter(e => e.type === "hotel" && e.locationCoords && e.date <= ev.date && (stayDates(e, trip.events).to || e.date) >= ev.date)
      .sort((a, b) => a.date.localeCompare(b.date))
      .pop();
    const c = h ? toLngLat(h.locationCoords, resolved.ref) : undefined;
    return h && c ? { coord: c, name: cleanEventTitle(h.title, h.type).split(" – ")[0] } : null;
  }, [trip, ev, resolved]);
  // Near the destination only, so its time zone is the right one for sunset and the forecast isn't another country's
  const weatherAt = nightStay?.coord && resolved?.ref && distanceKm(nightStay.coord, resolved.ref) < 500 ? nightStay.coord : null;
  const weatherKey = weatherAt && ev?.date && (ev.type === "activity" || ev.type === "dining") ? `${weatherAt[0].toFixed(2)},${weatherAt[1].toFixed(2)},${ev.date}` : "";
  const [forecast, setForecast] = useState<DayForecast | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the last event's forecast must not show while this one loads
    setForecast(null);
    if (!weatherKey) return;
    const [lng, lat, date] = weatherKey.split(",");
    const days = (new Date(date + "T12:00:00").getTime() - Date.now()) / 86400000;
    // The provider forecasts five days out; past days have nothing to say
    if (days < -1 || days > 5) return;
    let cancelled = false;
    fetchDayForecast([Number(lng), Number(lat)], date).then(f => { if (!cancelled) setForecast(f); });
    return () => { cancelled = true; };
  }, [weatherKey]);

  if (!trip || !ev) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.errorText}>Event not found</Text>
          <Pressable onPress={safeBack} style={styles.errorBtn} accessibilityRole="button" accessibilityLabel="Go back">
            <Text style={styles.errorBtnText}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (ev.type === "flight") {
    return <FlightDetailScreen ev={ev} trip={trip!} C={C} isDark={isDark} isLeader={isLeader} insets={insets} router={router} safeBack={safeBack} />;
  }

  // ── Non-flight unified detail ──

  const descriptionSections = eventDescriptionSections(ev.description || "");
  const title = cleanEventTitle(ev.title, ev.type, ev.transferType);
  const meetingTitle = title.match(/^(Meet\s+.+?)\s+at\s+(?:the\s+)?(.+?)(?:\s+at\s+(Terminal\s+.+))?$/i);
  const titleParts = (ev.type === "dining" || ev.type === "activity") ? title.split(" – ") : [title];
  const displayTitle = meetingTitle ? meetingTitle[1] : titleParts[0];
  const titleDetail = meetingTitle ? [meetingTitle[2], meetingTitle[3]].filter(Boolean).join("\n") : titleParts.slice(1).join(" – ");
  const isHotel = ev.type === "hotel";

  const sp = eventStatus(ev.status, C, ev.date);
  const storedLngLat = resolved ? toLngLat(ev.locationCoords, resolved.ref ?? undefined) : undefined;
  const storedIsCentroid = !!(storedLngLat && resolved?.ref && isSamePoint(storedLngLat, resolved.ref));
  // Saved coordinates sometimes have latitude and longitude swapped; when they sit far from the
  // geocoded address, trust the address instead
  const storedIsFar = !!(storedLngLat && resolved?.geo && distanceKm(storedLngLat, resolved.geo) > 50);
  const locationCoords = resolved
    ? ((storedIsCentroid || storedIsFar ? undefined : storedLngLat) ?? resolved.geo ?? undefined)
    : undefined;
  // Live timing: "Starts in" within 24h, "Ends in" while underway (needs an end time)
  // No countdown to a time nobody knows yet ("TBD" would otherwise count to midnight)
  const startAt = ev.date && ev.time && !/^tb[acd]$/i.test(ev.time) ? parseEventDateTime(ev.date, ev.time).getTime() : NaN;
  const endAt = ev.date && ev.endTime ? parseEventDateTime(ev.endDate || ev.date, ev.endTime).getTime() : NaN;
  const startsIn = !isNaN(startAt) && startAt > nowMs && startAt - nowMs < 24 * 3600000 ? formatGap(startAt - nowMs) : null;
  const endsIn = !isNaN(startAt) && !isNaN(endAt) && nowMs >= startAt && nowMs < endAt ? formatGap(endAt - nowMs) : null;

  // An overnight also lists its stay's confirmations, the traveller's hotel PDF among them
  const stayDocs = isHotel && (ev.isOvernight || ev.isCheckout) ? stayCheckIn(ev, trip.events)?.documents ?? [] : [];
  const docs = [...(ev.documents ?? []), ...stayDocs.filter(d => !(ev.documents ?? []).some(o => o.id === d.id || o.url === d.url))];
  const hasDocs = docs.length > 0;
  // Only the event's own photo earns a cover; a transfer or a borrowed trip photo just adds noise
  const showPhoto = !!ev.image && ev.type !== "transfer";
  const liveLine = endsIn ? `Ends in ${endsIn}` : startsIn ? `Starts in ${startsIn}` : null;
  const knownTime = (t?: string) => !!t && !/^tb[acd]$/i.test(t);
  const whenText = isHotel
    ? (ev.isOvernight ? ["Overnight", stayDates(ev, trip.events).range].filter(Boolean).join(", ") : ev.isCheckout ? (knownTime(ev.time) ? `Check out ${ev.time}` : "Check out") : [knownTime(ev.time) ? `Check in ${ev.time}` : null, knownTime(ev.endTime) ? `check out ${ev.endTime}` : null].filter(Boolean).join(", ") || null)
    : knownTime(ev.time) ? `${ev.time}${knownTime(ev.endTime) ? ` – ${ev.endTime}` : ""}` : null;

  const copyRef = (ref: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Clipboard.setStringAsync(ref);
  };

  const detailRows: Array<{ icon: PhosphorIcon; label: string; value: string; onPress?: () => void }> = [];
  // Transfers: where to meet and who to look for, first, as that's what travellers need on the day
  if (ev.type === "transfer" && (ev.contactName?.trim() || ev.contactPhone?.trim())) {
    const phone = ev.contactPhone?.trim() ?? "";
    detailRows.push({
      icon: Phone,
      label: "Driver or guide",
      value: [ev.contactName?.trim(), phone].filter(Boolean).join(", "),
      onPress: phone ? () => { Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`).catch(() => {}); } : undefined,
    });
  }
  if (ev.roomType) detailRows.push({ icon: Bed, label: "Room type", value: ev.roomType });
  if (ev.seatDetails) detailRows.push({ icon: Armchair, label: "Seat", value: ev.seatDetails });
  if (ev.terminal) detailRows.push({ icon: Door, label: "Terminal", value: ev.terminal });
  if (ev.gate) detailRows.push({ icon: Door, label: "Gate", value: ev.gate });
  if (ev.price) detailRows.push({ icon: Hash, label: "Price", value: ev.price });
  if (isLeader && ev.supplier) detailRows.push({ icon: Users, label: "Supplier", value: ev.supplier });
  // The server sends a traveller only their own reference; leaders also get everyone's, by name
  // An overnight is a night in a stay: the booking and confirmations are the check-in's, so they show here too
  const overnight = isHotel && !!ev.isOvernight;
  // A check-out day, like an overnight, belongs to the stay booked on its check-in
  const checkoutRow = isHotel && !!ev.isCheckout;
  const bookingEv = overnight || checkoutRow ? stayCheckIn(ev, trip.events) : ev;
  if (bookingEv?.confNumber) detailRows.push({ icon: Hash, label: isLeader ? "Group booking ref" : "Your booking ref", value: bookingEv.confNumber, onPress: () => copyRef(bookingEv.confNumber!) });
  if (isLeader && bookingEv) for (const { name, ref } of travellerRefRows(bookingEv, trip?.travelers)) detailRows.push({ icon: Hash, label: name, value: ref, onPress: () => copyRef(ref) });

  // Neighbouring events on the same day
  const dayEvents = trip.events
    .filter(e => e.date === ev.date)
    .sort((a, b) => {
      const ta = /^\d{1,2}:\d{2}/.test(a.time || "") ? parseEventDateTime(a.date, a.time).getTime() : NaN;
      const tb = /^\d{1,2}:\d{2}/.test(b.time || "") ? parseEventDateTime(b.date, b.time).getTime() : NaN;
      return isNaN(ta) || isNaN(tb) ? 0 : ta - tb;
    });
  const dayIdx = dayEvents.findIndex(e => e.id === ev.id);

  // ── Shape by type ──
  const isTransfer = ev.type === "transfer";
  // "Chiang Mai Airport to Anantara Resort" -> pickup and drop-off
  const route = isTransfer && ev.location ? (() => {
    const parts = tidyLocation(ev.location).split(/\s+to\s+/i);
    return parts.length === 2 ? { from: parts[0], to: parts[1] } : null;
  })() : null;
  // With a route, where to meet sits under the pickup; without one it leads the details
  if (isTransfer && ev.meetingPoint?.trim() && !route) detailRows.unshift({ icon: MapPin, label: "Meet at", value: ev.meetingPoint.trim() });
  // A transfer straight after a flight on the same day meets that flight
  const prevEvent = dayIdx > 0 ? dayEvents[dayIdx - 1] : null;
  const meetsFlight = isTransfer && prevEvent?.type === "flight" ? prevEvent : null;
  // Hotel name and the room details the organiser put after the dash
  const [stayName, stayDetail] = (() => {
    if (!isHotel) return [title, ""];
    const i = title.indexOf(" – ");
    return i > 0 ? [title.slice(0, i), title.slice(i + 3)] : [title, ""];
  })();
  // The stay's dates: an overnight shows the stay it is part of, and check-out falls back to the stay's check-out date
  const stay = isHotel ? stayDates(ev, trip.events) : null;
  const checkInDate = checkoutRow ? stay?.from || "" : overnight ? stay?.from || ev.date : ev.date;
  const checkOutDate = checkoutRow ? ev.date : ev.endDate || stay?.to || "";
  const nights = isHotel && checkInDate && checkOutDate ? Math.round((new Date(checkOutDate + "T12:00:00").getTime() - new Date(checkInDate + "T12:00:00").getTime()) / 86400000) : null;
  // Which night of the stay this row is, so an overnight says it is tonight's stay
  const nightNo = isHotel && nights && nights > 1 && checkInDate && ev.date ? Math.round((new Date(ev.date + "T12:00:00").getTime() - new Date(checkInDate + "T12:00:00").getTime()) / 86400000) + 1 : null;
  const nightLine = nightNo && nights && nightNo >= 1 && nightNo <= nights ? `Night ${nightNo} of ${nights}` : null;
  // Dinner or activity at the hotel you're staying in: no transfer needed
  const atYourHotel = !isHotel && !isTransfer && !!ev.location && trip.events.some(e => e.type === "hotel" && ev.location!.toLowerCase().includes(cleanEventTitle(e.title, e.type).split(" – ")[0].toLowerCase().split(" ").slice(0, 2).join(" ")));
  const neighbours = [
    { label: "Before", e: dayIdx > 0 ? dayEvents[dayIdx - 1] : null },
    { label: "Up next", e: dayIdx >= 0 && dayIdx < dayEvents.length - 1 ? dayEvents[dayIdx + 1] : null },
  ].filter((n): n is { label: string; e: TravelEvent } => !!n.e);
  // An event with only a title and a time: a shorter photo and the time as a line, so the page reads as a summary
  const thin = !isHotel && !ev.location && !ev.description && !ev.notes && !hasDocs && detailRows.length === 0;
  // Photo pages scale the photo with the screen, so a short event doesn't leave the bottom half empty
  const photoH = photoPage ? Math.min(280, Math.round(screenH * 0.30)) : Math.min(260, Math.round(EV_PHOTO_H * (thin ? 0.6 : 1)));
  // Activities and meals read as a story: what it is, when and where in one line, the description, then the day around it
  const isStory = ev.type === "activity" || ev.type === "dining";
  // Transfers share the story page's short header and Going row
  const storyHeader = isStory || isTransfer;
  // A geocoded guess at a resort venue ("Dive Centre") can land anywhere, so their map needs coordinates the organiser saved
  const venueCoords = storedLngLat && !storedIsCentroid && !storedIsFar ? storedLngLat : undefined;
  const mapCoords = isStory ? venueCoords ?? nightStay?.coord : locationCoords;
  // On the fallback the pin is the hotel, so it says so
  const mapLabel = isStory && !venueCoords && nightStay ? nightStay.name : (isHotel ? stayName : title).split(" – ")[0];
  const evening = /sunset|sundowner|dusk|evening/i.test(`${ev.title} ${ev.description ?? ""}`) || (parseInt(ev.time) >= 16 && parseInt(ev.time) <= 20);
  const sunset = isStory && evening && weatherAt ? sunsetAt(weatherAt, ev.date, getDestinationTz(trip.destination)) : null;
  const conditions = isStory ? [
    forecast ? `${Math.round(forecast.high)}°, ${forecast.description.charAt(0).toUpperCase()}${forecast.description.slice(1)}` : null,
    forecast && forecast.rainChance >= 30 ? `${Math.round(forecast.rainChance)}% chance of rain` : null,
    sunset ? `Sunset ${sunset}` : null,
  ].filter((x): x is string => !!x) : [];
  // Nobody assigned means the whole group
  const going = ev.assignedTo?.length ? (trip.travelers ?? []).filter(t => ev.assignedTo!.includes(t.id)) : trip.travelers ?? [];
  const goToEvent = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.replace({ pathname: "/trip/event", params: { tripId: trip.id, eventId: id } });
  };

  return (
    <View style={[styles.safe, photoPage && isDark && { backgroundColor: "#000" }]}>
      {photoPage && <PhotoBackdrop dark={themeDark} uri={backdropImage!} shade={isDark ? EV_SHADE : undefined} />}
      <Stack.Screen options={{
        headerShown: true,
        // The event's own title sits right under the photo, so the bar doesn't repeat a generic "Hotel" or "Activity"
        title: "",
        headerTitleStyle: { color: showPhoto ? "#fff" : C.textPrimary, fontWeight: "600" },
        headerBackTitle: " ",
        headerBackButtonDisplayMode: "minimal",
        headerTransparent: true,
        headerTintColor: showPhoto ? "#fff" : C.textPrimary,
        headerShadowVisible: false,
        ...(Platform.OS === "android" ? {
          headerStyle: { backgroundColor: "transparent" },
          headerLeft: () => (
            <Pressable
              onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)")}
              style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.06)", alignItems: "center", justifyContent: "center", marginLeft: 4 }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <CaretLeft size={20} color={showPhoto ? "#fff" : C.textPrimary} weight="bold" />
            </Pressable>
          ),
        } : {}),
      }} />

      <View style={{ flex: 1, backgroundColor: photoPage ? "transparent" : C.bg }}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, backgroundColor: photoPage ? "transparent" : C.bg }}
      >
        {/* Cover: only the event's own photo, with nothing written over it */}
        {showPhoto ? (
          <View style={{ height: photoH + insets.top }}>
            <Animated.View style={[StyleSheet.absoluteFill, { overflow: "hidden" }, stretchStyle]}>
              {photoPage ? (
                // The dissolve alone carries the photo into the blur; PhotoBlend's own fade and dark band would fight it
                <>
                  <CachedImage uri={ev.image!} style={StyleSheet.absoluteFill} contentPosition={heroPosition(ev.imagePosition)} accessible={false} />
                  <LinearGradient colors={["rgba(0,0,0,0.35)", "rgba(0,0,0,0)"]} locations={[0, 0.3]} style={StyleSheet.absoluteFill} pointerEvents="none" />
                  <PhotoDissolve dark={themeDark} uri={ev.image!} scrollY={scrollY} shade={isDark ? EV_SHADE : undefined} />
                </>
              ) : (
                <PhotoBlend>
                  <CachedImage uri={ev.image!} style={StyleSheet.absoluteFill} contentPosition={heroPosition(ev.imagePosition)} accessible={false} />
                </PhotoBlend>
              )}
            </Animated.View>
          </View>
        ) : (
          <View style={{ height: insets.top + 52 + 28 }} />
        )}

        {/* Title block: the date and a time slot first (TBC holds its place), then the title */}
        <View style={styles.titleBlock}>
          {sp.state !== "upcoming" && sp.state !== "past" && (
            <View style={styles.heroTypeRow}>
              <Pill tone="custom" bg={sp.bg} color={sp.text} size="sm" icon={<StatusIndicator state={sp.state} size={8} color={sp.color} />} label={sp.label} />
            </View>
          )}
          {/* The title leads; when it happens sits under it as one line */}
          {isStory || isHotel ? <Text style={[styles.heroFact, { color: categoryTone(ev.type, C).fg }]}>{TYPE_LABELS[ev.type]}</Text> : null}
          <Text style={[styles.heroTitle, titleSize(isHotel ? stayName : displayTitle), { color: C.textPrimary }]}>{isHotel ? stayName : displayTitle}</Text>
          {!isHotel && titleDetail ? <Text style={[styles.heroFact, { color: C.textSecondary }]}>{titleDetail}</Text> : null}
          {isHotel && stayDetail ? <Text style={[styles.heroFact, { color: C.textSecondary }]}>{stayDetail}</Text> : null}
          {nightLine ? <Text style={[styles.heroFact, { color: C.textSecondary }]}>{nightLine}</Text> : null}
          {isHotel && liveLine ? <Text style={[styles.heroFact, { color: C.tealText, fontWeight: T.semibold }]}>{liveLine}</Text> : null}
          {(!isHotel || descriptionSections.meeting.length > 0) && <View style={styles.essentialsPanel}>
            {!isHotel && <View style={styles.eventWhen}>
              {ev.date && <View style={styles.essentialColumn}>
                <View style={styles.essentialLabelRow}><CalendarBlank size={15} color={categoryTone(ev.type, C).fg} /><Text style={styles.essentialLabel}>Date</Text></View>
                <Text style={styles.essentialValue}>{formatShortDate(ev.date)}</Text>
              </View>}
              {!(isTransfer && route) && <View style={styles.essentialColumn}>
                <View style={styles.essentialLabelRow}><Clock size={15} color={categoryTone(ev.type, C).fg} /><Text style={styles.essentialLabel}>Time</Text></View>
                <Text style={[styles.essentialValue, whenText && { color: categoryTone(ev.type, C).fg }]}>{whenText || "To be confirmed"}</Text>
              </View>}
              {durationText(ev.duration) ? <View style={styles.essentialColumn}><Text style={styles.essentialLabel}>Duration</Text><Text style={styles.essentialValue}>{durationText(ev.duration)}</Text></View> : null}
            </View>}
            {descriptionSections.meeting.map((text, index) => <View key={index} style={styles.meetingLine}>
              <MapPin size={17} color={C.textSecondary} />
              <RichText text={text.replace(/^Please\s+/i, "").replace(/^meet/i, "Meet")} style={[styles.infoValue, { color: C.textPrimary, flex: 1 }]} linkColor={C.tealText} />
            </View>)}
            {liveLine && <Text style={[styles.heroFact, { color: C.tealText, padding: S.sm }]}>{liveLine}</Text>}
          </View>}
        </View>

        {/* Hotel: a ticket like the transfer's, check in and check out either side of the nights */}
        {isHotel && (() => {
          const known = (t?: string) => !!t && !/^tb[acd]$/i.test(t);
          return (
            <View style={[styles.ticket, { backgroundColor: C.elevated }]}>
              <View style={styles.ticketRoute}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.stayLabel, { color: C.textTertiary }]}>Check in</Text>
                  <Text style={[styles.ticketPlace, { color: C.textPrimary }]}>{checkInDate ? formatShortDate(checkInDate) : "TBC"}</Text>
                  {/* An overnight has no times of its own; they belong to the check-in */}
                  {!overnight && !checkoutRow ? <Text style={[styles.heroFact, { color: known(ev.time) ? C.tealText : C.textTertiary }]}>{known(ev.time) ? ev.time : "Time TBC"}</Text> : null}
                </View>
                {nights && nights > 0 ? (
                  <View style={[styles.ticketArrow, { width: 64, height: 64, borderRadius: 32, backgroundColor: categoryTone("hotel", C).bg }]}>
                    <Text style={{ fontSize: T.lg, fontWeight: T.bold, color: C.textPrimary, fontVariant: ["tabular-nums"] }}>{nights}</Text>
                    <Text style={{ fontSize: T.xs, color: C.textSecondary }}>{nights === 1 ? "night" : "nights"}</Text>
                  </View>
                ) : null}
                <View style={{ flex: 1, minWidth: 0, alignItems: "flex-end" }}>
                  <Text style={[styles.stayLabel, { color: C.textTertiary }]}>Check out</Text>
                  <Text style={[styles.ticketPlace, { color: C.textPrimary, textAlign: "right" }]}>{checkOutDate ? formatShortDate(checkOutDate) : "TBC"}</Text>
                  {!overnight ? (() => { const out = checkoutRow ? ev.time : ev.endTime; return <Text style={[styles.heroFact, { color: known(out) ? C.tealText : C.textTertiary }]}>{known(out) ? out : "Time TBC"}</Text>; })() : null}
                </View>
              </View>
            </View>
          );
        })()}

        {/* Transfer: a ticket like the flight's, pickup to drop-off with what you need at the kerb */}
        {route && (() => {
          const tone = categoryTone("transfer", C);
          const pickupTime = knownTime(ev.time) ? ev.time : null;
          const dropTime = knownTime(ev.endTime) ? ev.endTime! : null;
          const driver = [ev.contactName?.trim(), ev.contactPhone?.trim()].filter(Boolean).join(", ");
          const phone = ev.contactPhone?.trim() ?? "";
          return (
            <View style={[styles.ticket, { backgroundColor: C.elevated }]}>
              <View style={styles.transferRoute}>
                <View style={styles.transferStop}>
                  <CategoryDot palette={C} type="transfer" transferType={ev.transferType} size={28} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.stayLabel, { color: C.textTertiary }]}>From</Text>
                    <Text style={[styles.ticketPlace, { color: C.textPrimary }]}>{route.from}</Text>
                  </View>
                </View>
                <View style={styles.transferStop}>
                  <MapPin size={28} color={tone.fg} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.stayLabel, { color: C.textTertiary }]}>To</Text>
                    <Text style={[styles.ticketPlace, { color: C.textPrimary }]}>{route.to}</Text>
                  </View>
                </View>
              </View>

              <View style={[styles.ticketPanel, { backgroundColor: C.card }]}>
                <View style={{ flexDirection: "row" }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.stayLabel, { color: C.textTertiary }]}>Pickup</Text>
                    <Text style={[styles.ticketTime, { color: pickupTime ? C.textPrimary : C.textTertiary }]}>{pickupTime ?? "TBC"}</Text>
                  </View>
                  <View style={{ flex: 1, alignItems: "flex-end" }}>
                    <Text style={[styles.stayLabel, { color: C.textTertiary }]}>Drop-off</Text>
                    <Text style={[styles.ticketTime, { color: dropTime ? C.textPrimary : C.textTertiary }]}>{dropTime ?? "TBC"}</Text>
                  </View>
                </View>
                {ev.meetingPoint?.trim() || meetsFlight || driver ? (
                  <View style={[styles.ticketNotes, { borderTopColor: C.border }]}>
                    {ev.meetingPoint?.trim() ? <Text style={[styles.ticketNote, { color: C.textPrimary }]}>Meet at {ev.meetingPoint.trim()}</Text> : null}
                    {meetsFlight ? (
                      <Text style={[styles.ticketNote, { color: C.textSecondary }]}>
                        Meets {[meetsFlight.flightNum, cleanEventTitle(meetsFlight.title, meetsFlight.type).split(" – ")[0]].filter(Boolean)[0]}, lands {meetsFlight.endTime && !/^tb[acd]$/i.test(meetsFlight.endTime) ? formatTo24h(meetsFlight.endTime) : "time TBC"}
                      </Text>
                    ) : null}
                    {driver ? (
                      <Pressable
                        disabled={!phone}
                        onPress={() => { Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`).catch(() => {}); }}
                        accessibilityRole={phone ? "button" : undefined}
                        accessibilityLabel={phone ? `Call ${driver}` : `Driver or guide, ${driver}`}
                      >
                        <Text style={[styles.stayLabel, { color: C.textTertiary }]}>Driver or guide</Text>
                        {ev.contactName?.trim() ? <Text style={[styles.ticketNote, { color: C.textPrimary }]}>{ev.contactName.trim()}</Text> : null}
                        {phone ? <Text style={[styles.ticketNote, { color: C.tealText }]}>{phone}</Text> : null}
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>

              <Pressable
                onPress={() => openInMaps(ev.location, locationCoords)}
                accessibilityRole="button"
                accessibilityLabel={`Directions to ${route.to}`}
                style={({ pressed }) => [styles.ticketFoot, { opacity: pressed ? 0.6 : 1 }]}
              >
                <Text style={{ fontSize: T.sm, fontWeight: T.semibold, color: C.tealText }}>Directions</Text>
                <CaretRight size={12} color={C.tealText} weight="bold" />
              </Pressable>
            </View>
          );
        })()}

        {isStory && descriptionSections.overview.length > 0 && <View style={styles.eventIntro}>
          {descriptionSections.overview.map((text, index) => <RichText key={index} text={text} style={[styles.infoValue, { color: C.textPrimary }]} linkColor={C.tealText} />)}
        </View>}

        {/* Location card; a transfer's route already has its Directions, so only a map would be left */}
        {ev.location && (!route || locationCoords) && (
          <Animated.View>
            <Pressable
              onPress={() => openInMaps(ev.location, mapCoords)}
              // The full address copies for a taxi app or a message
              onLongPress={() => { Clipboard.setStringAsync(tidyLocation(ev.location!)).then(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)).catch(() => {}); }}
              accessibilityRole="button"
              accessibilityLabel="Open location in Maps"
              accessibilityHint="Long press to copy the address"
              style={({ pressed }) => [styles.locationCard, { opacity: pressed ? 0.85 : 1 }]}
            >
              {route ? null : (
                <>
                  <View style={styles.locationHeading}>
                    <Text style={[styles.sectionLabel, { marginBottom: 0 }]}>{isHotel ? "Address" : "Location"}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Text style={{ fontSize: T.sm, fontWeight: T.medium, color: C.tealText }}>Directions</Text>
                      <CaretRight size={13} color={C.tealText} />
                    </View>
                  </View>
                  <View style={styles.locationRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.locationValue, { color: C.textPrimary }]}>{tidyLocation(ev.location)}</Text>
                      {atYourHotel ? <Text style={[styles.heroFact, { color: C.textSecondary }]}>At your hotel, no transfer needed</Text> : null}
                    </View>
                  </View>
                </>
              )}
              {mapCoords && (
                <View style={{ borderRadius: R.md, overflow: "hidden" }}>
                  <EventLocationMap coords={mapCoords} accentColor={categoryTone(ev.type, C).fg} isDark={isDark} label={mapLabel} />
                </View>
              )}
            </Pressable>
          </Animated.View>
        )}

        {/* Details list */}
        {detailRows.some(r => !(route && r.label === "Driver or guide")) && (
          <Animated.View style={[styles.infoCard, { paddingHorizontal: 0, paddingVertical: 0 }]}>
            {detailRows.filter(r => !(route && r.label === "Driver or guide")).map((row, i, rows) => {
              const RowIcon = row.icon;
              return (
                <Pressable
                  key={i}
                  onPress={row.onPress}
                  accessibilityRole={row.onPress ? "button" : undefined}
                  accessibilityLabel={row.onPress ? `Copy ${row.label}` : undefined}
                  style={[
                    styles.detailListRow,
                    i < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
                  ]}
                >
                  <RowIcon size={16} color={C.textTertiary} weight="regular" style={{ marginTop: 2 }} />
                  <View style={{ flex: 1, minWidth: 0, gap: S.xs2 }}>
                    <Text style={[styles.detailListLabel, { color: C.textTertiary }]}>{row.label}</Text>
                    <Text style={[styles.detailListValue, { color: C.textPrimary }]}>{row.value}</Text>
                  </View>
                  {row.onPress && <Copy size={12} color={C.textTertiary} weight="regular" style={{ marginLeft: S.xs2 }} />}
                </Pressable>
              );
            })}
          </Animated.View>
        )}

        {/* Distinct reading sections keep practical instructions out of the overview. */}
        {(ev.description || ev.notes) && (() => {
          const sections = descriptionSections;
          const textBlocks = (items: string[]) => items.map((text, index) => (
            <View key={index} style={index > 0 ? styles.textBreak : undefined}>
              <RichText text={text} style={[styles.infoValue, { color: C.textPrimary }]} linkColor={C.tealText} />
            </View>
          ));
          return <View style={styles.descriptionSections}>
            {!isStory && sections.overview.length > 0 && <View style={styles.descriptionSection}>
              {!isStory && <Text accessibilityRole="header" style={styles.descriptionHeading}>Good to know</Text>}
              {textBlocks(sections.overview)}
            </View>}
            {sections.highlights.length > 0 && <View style={styles.stopsPanel}>
              {sections.highlights.map((text, index) => {
                const place = highlightCopy(text);
                return <View key={index} style={[styles.stopRow, index > 0 && styles.stopDivider]}>
                  <View style={styles.placeDetail}>
                    {place && <View style={styles.placeHeading}>
                      <View style={[styles.placeIcon, { backgroundColor: categoryTone(ev.type, C).bg }]}><MapPin size={16} color={categoryTone(ev.type, C).fg} weight="fill" /></View>
                      <Text accessibilityRole="header" style={[styles.placeName, { flex: 1 }]}>{place.name}</Text>
                    </View>}
                    <RichText text={place ? place.detail : text} style={[styles.infoValue, { color: C.textSecondary }]} linkColor={C.tealText} />
                  </View>
                </View>;
              })}
            </View>}
            {sections.returning.length > 0 && <View style={styles.textBreak}>
              {sections.returning.map((text, index) => <RichText key={index} text={text} style={[styles.infoValue, { color: C.textSecondary }]} linkColor={C.tealText} />)}
            </View>}
            {ev.notes && <View style={styles.descriptionSection}>
              <Text accessibilityRole="header" style={styles.descriptionHeading}>Notes</Text>
              {textBlocks(readableParagraphs(ev.notes).split(/\n\s*\n/))}
            </View>}
          </View>;
        })()}

        {/* On the day: the forecast where the group is staying, and sunset for evening plans */}
        {conditions.length > 0 && (
          <Animated.View style={styles.infoCard}>
            <Text style={styles.sectionLabel}>On the day</Text>
            <View style={styles.conditionsRow}>
              {conditions.map(c => (
                <View key={c} style={[styles.conditionChip, { backgroundColor: C.elevated }]}>
                  <Text style={{ fontSize: T.sm, fontWeight: T.medium, color: C.textPrimary }}>{c}</Text>
                </View>
              ))}
            </View>
          </Animated.View>
        )}

        {/* Documents */}
        {hasDocs && (
          <Animated.View style={[styles.infoCard, { paddingHorizontal: 0, paddingVertical: 0 }]}>
            <View style={{ paddingHorizontal: S.md, paddingTop: S.md, paddingBottom: S.xs }}>
              <MicroLabel color={C.textPrimary}>Documents</MicroLabel>
            </View>
            {docs.map((doc, i) => {
              const parsed = parseDocFilename(doc.name, doc.size);
              return (
                <Pressable
                  key={doc.id}
                  onPress={() => openDocument(doc.url, doc.name).catch(() => {})}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${docKind(doc.name, doc.url).label}, ${tidyDocName(parsed.label)}`}
                  style={({ pressed }) => [
                    styles.detailListRow,
                    { backgroundColor: pressed ? C.elevated : "transparent" },
                    i < docs.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
                  ]}
                >
                  {/* A tile that says what it is, like Files */}
                  <View style={[styles.docIcon, { backgroundColor: C.elevated }]}>
                    <Text style={[styles.docTag, { color: C.textSecondary }]}>{docKind(doc.name, doc.url).tag}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.docName, { color: C.textPrimary }]} numberOfLines={2}>{tidyDocName(parsed.label)}</Text>
                    <Text style={[styles.docMeta, { color: C.textTertiary }]}>
                      {docKind(doc.name, doc.url).label}{parsed.date ? `, ${parsed.date}` : ""}
                    </Text>
                  </View>
                  <CaretRight size={14} color={C.textTertiary} weight="regular" style={{ alignSelf: "center" }} />
                </Pressable>
              );
            })}
          </Animated.View>
        )}

        {/* Who's going: the group, or the people the organiser put on it */}
        {(storyHeader || isHotel) && going.length > 0 && (
          <Animated.View style={styles.infoCard}>
            <GoingRow trip={trip} ev={ev} C={C} onPress={() => router.push({ pathname: "/trip/people", params: { tripId: trip.id } })} />
          </Animated.View>
        )}

        {/* Before and next that day, side by side in the order they happen */}
        {neighbours.length > 0 && (
          <Animated.View style={styles.neighbourRow}>
            {[...neighbours].sort((x, y) => Number(x.label === "Up next") - Number(y.label === "Up next")).map(({ label, e }) => {
              const isNext = label === "Up next";
              const logo = e.type === "flight" ? airlineLogo((e.flightNum || e.title).match(/\b([A-Z0-9]{2})[\s-]?\d{1,4}\b/)?.[1]) : null;
              const gap = isNext ? minutesBetween(ev.endDate || ev.date, ev.endTime || ev.time, e.date, e.time) : null;
              const tbc = !e.time || /^tb[acd]$/i.test(e.time);
              const name = e.type === "hotel" ? cleanEventTitle(e.title, e.type, e.transferType).split(" – ")[0] : cleanEventTitle(e.title, e.type, e.transferType);
              const when = [tbc ? "Time TBC" : e.time, gap != null ? `${gapText(gap)} later` : null].filter(Boolean).join(", ");
              return (
                <Pressable
                  key={e.id}
                  onPress={() => goToEvent(e.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${isNext ? "Next" : "Before"}: ${name}, ${when}`}
                  style={({ pressed }) => [styles.neighbourTile, { backgroundColor: C.elevated, opacity: pressed ? 0.7 : 1 }]}
                >
                  <View style={styles.neighbourHead}>
                    {logo ? <Image source={logo} accessible={false} style={styles.neighbourLogo} resizeMode="cover" /> : <CategoryDot palette={C} type={e.type} transferType={e.transferType} size={22} />}
                    <Text style={{ flex: 1, fontSize: T.xs, fontWeight: T.semibold, color: C.textTertiary }}>{isNext ? "Next" : "Before"}</Text>
                    <CaretRight size={12} color={C.textTertiary} weight="regular" />
                  </View>
                  <Text style={{ fontSize: T.base, fontWeight: T.semibold, color: C.textPrimary }} numberOfLines={2}>{name}</Text>
                  <Text style={{ fontSize: T.sm, fontWeight: T.medium, color: tbc ? C.textTertiary : C.tealText, fontVariant: ["tabular-nums"] }} numberOfLines={1}>{when}</Text>
                </Pressable>
              );
            })}
            {/* A lone tile keeps its half width so it reads the same on every page */}
            {neighbours.length === 1 ? <View style={{ flex: 1 }} /> : null}
          </Animated.View>
        )}

        {/* Organiser contact; activities and meals name them in the Going row instead */}
        {trip.organizer && !((storyHeader || isHotel) && going.length > 0) && (
          <Animated.View style={{ marginTop: -S.sm, marginBottom: S.md }}>
            <OrganizerCard organizer={trip.organizer} C={C} isLeader={isLeader} compact={isHotel} onPress={() => router.push({ pathname: "/trip/organiser", params: { tripId: trip.id } })} />
          </Animated.View>
        )}
      </Animated.ScrollView>
      <AndroidTopBar scrollY={scrollY} from={showPhoto ? photoH - ANDROID_BAR_H - 24 : 0} color={C.bg} borderColor={C.border} />


      </View>
    </View>
  );
}

/** Who's going (the group, or the people the organiser put on it), with the organiser named underneath */
function GoingRow({ trip, ev, C, onPress }: { trip: Trip; ev: TravelEvent; C: ThemeColors; onPress: () => void }) {
  const going = ev.assignedTo?.length ? (trip.travelers ?? []).filter(t => ev.assignedTo!.includes(t.id)) : trip.travelers ?? [];
  if (!going.length) return null;
  const organiser = trip.organizer?.name?.trim();
  return (
    <Pressable
      onPress={() => { Haptics.selectionAsync(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={`${going.length} going${organiser ? `, with ${organiser}, your organiser` : ""}`}
      accessibilityHint="Shows everyone on this trip"
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: S.sm, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text style={{ fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary, letterSpacing: -0.2 }}>{going.length} traveller{going.length === 1 ? "" : "s"}</Text>
        {organiser ? <Text style={{ fontSize: T.sm, color: C.textSecondary }} >Organised by {organiser}</Text> : null}
      </View>
      <View style={{ flexDirection: "row" }}>
        {[...going].sort((x, y) => Number(!!y.avatar) - Number(!!x.avatar)).slice(0, 4).map((t, i) => (
          <View key={t.id} style={[{ borderRadius: 16, borderWidth: 2, borderColor: C.bg }, i > 0 && { marginLeft: -8 }]}>
            <Avatar size={28} uri={t.avatar} initials={t.initials} />
          </View>
        ))}
        {going.length > 4 ? (
          <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 2, marginLeft: -8, alignItems: "center", justifyContent: "center", backgroundColor: C.elevated, borderColor: C.bg }}>
            <Text style={{ fontSize: T.xs, fontWeight: T.semibold, color: C.textSecondary }}>+{going.length - 4}</Text>
          </View>
        ) : null}
      </View>
      <CaretRight size={14} color={C.textTertiary} weight="regular" />
    </Pressable>
  );
}

// ── Flight Detail Screen ────────────────────────────────────────────────────

function FlightDetailScreen({
  ev, trip, C, isDark, isLeader, insets, router, safeBack,
}: {
  ev: TravelEvent;
  trip: Trip;
  C: ThemeColors;
  isDark: boolean;
  isLeader: boolean;
  insets: { bottom: number; top: number };
  router: ReturnType<typeof useRouter>;
  safeBack: () => void;
}) {
  const { onScroll, stretchStyle, scrollY } = useBannerStretch(HERO_H + insets.top);
  const { data: live } = useFlightLiveData(ev.flightNum, ev.date);

  const locMatch = (ev.location || "").match(/^([A-Z]{3})\s*(?:to|→|➜|>|–|—|-)\s*([A-Z]{3})$/i);
  const named = locMatch || (ev.depAirport && ev.arrAirport) ? null : { loc: routeCodes(ev.location), title: routeCodes(ev.title) };
  const depCode = locMatch?.[1]?.toUpperCase() || ev.depAirport?.toUpperCase() || named?.loc.from || named?.title.from || "";
  const arrCode = locMatch?.[2]?.toUpperCase() || ev.arrAirport?.toUpperCase() || named?.loc.to || named?.title.to || "";
  const depCity = IATA_CITY[depCode] || "";
  const arrCity = IATA_CITY[arrCode] || "";
  const depAirportName = IATA_AIRPORT[depCode] || "";
  const arrAirportName = IATA_AIRPORT[arrCode] || "";

  const rawDep = (LOCATION_COORDS[depCode] as [number, number] | undefined) ?? ev.depCoords;
  const rawArr = (LOCATION_COORDS[arrCode] as [number, number] | undefined) ?? ev.arrCoords;
  const isFiniteCoord = (c: unknown): c is [number, number] =>
    Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]);
  const depCoords = isFiniteCoord(rawDep) ? rawDep : undefined;
  const arrCoords = isFiniteCoord(rawArr) ? rawArr : undefined;
  const hasMap = ROUTE_MAP_AVAILABLE && !!(depCoords && arrCoords);

  // LOCATION_COORDS is [lat, lng], Mapbox needs [lng, lat]
  const mapFrom = depCoords ? [depCoords[1], depCoords[0]] as [number, number] : undefined;
  const mapTo = arrCoords ? [arrCoords[1], arrCoords[0]] as [number, number] : undefined;

  const distance = useMemo(() => {
    if (!depCoords || !arrCoords) return null;
    return Math.round(gcDistance(depCoords, arrCoords));
  }, [depCoords, arrCoords]);


  const depTime = ev.time ? formatTo24h(ev.time) : "";
  const arrTime = ev.endTime ? formatTo24h(ev.endTime) : "";
  const dur = parseDuration(ev.duration);
  // "In 22 days" / "Tomorrow" / "In 5h 20m" until the flight goes
  const now = useMinuteClock();
  const untilLabel = useMemo(() => {
    if (!ev.date) return null;
    const ms = parseEventDateTime(ev.date, ev.time || "").getTime() - now;
    if (isNaN(ms) || ms <= 0) return null;
    const days = Math.floor(ms / 86400000);
    if (days >= 2) return `In ${days} days`;
    if (days === 1) return "Tomorrow";
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
    return h > 0 ? `In ${h}h ${m}m` : `In ${m}m`;
  }, [ev.date, ev.time, now]);

  const { arrivalDate, dayOffset } = useMemo(() => {
    if (ev.endDate && ev.date && ev.endDate !== ev.date) {
      const d0 = new Date(ev.date + "T00:00:00");
      const d1 = new Date(ev.endDate + "T00:00:00");
      return { arrivalDate: ev.endDate, dayOffset: Math.round((d1.getTime() - d0.getTime()) / 86400000) };
    }
    if (ev.date && dur) {
      const dep = parseEventDateTime(ev.date, depTime);
      dep.setHours(dep.getHours() + dur.h, dep.getMinutes() + dur.m);
      const arrDateStr = dep.toISOString().slice(0, 10);
      const d0 = new Date(ev.date + "T00:00:00");
      const d1 = new Date(arrDateStr + "T00:00:00");
      return { arrivalDate: arrDateStr, dayOffset: Math.round((d1.getTime() - d0.getTime()) / 86400000) };
    }
    return { arrivalDate: ev.date, dayOffset: 0 };
  }, [ev.date, ev.endDate, dur, depTime]);

  const depTz = useMemo(() => ev.date ? getTzLabel(depCode, ev.date) : null, [depCode, ev.date]);
  const arrTz = useMemo(() => arrivalDate ? getTzLabel(arrCode, arrivalDate) : null, [arrCode, arrivalDate]);

  const airlineIata = ev.flightNum?.match(/^([A-Z0-9]{2})/)?.[1] || "";
  const logo = airlineLogo(airlineIata);

  const statusLower = (live?.status || "").toLowerCase();
  const isPast = useMemo(() => {
    if (!ev.date) return false;
    const d = new Date(ev.date + "T23:59:59");
    return d.getTime() < now;
  }, [ev.date, now]);
  const statusLabel = statusLower.includes("cancel") ? "Cancelled"
    : statusLower.includes("delay") ? "Delayed"
    : (statusLower.includes("land") || statusLower.includes("arrived") || isPast) ? "Landed" : "On Time";
  // A live status is only meaningful close to departure; weeks out, "On Time" is noise
  // eslint-disable-next-line react-hooks/purity -- recalculated every render, and it only gates showing a live status, whose arrival re-renders this screen anyway
  const departsMs = ev.date ? parseEventDateTime(ev.date, ev.time || "").getTime() - Date.now() : NaN;
  const showStatus = isPast || statusLabel === "Delayed" || statusLabel === "Cancelled"
    || (!!live?.status && !isNaN(departsMs) && departsMs < 48 * 3600000);

  const copyRef = (ref: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Clipboard.setStringAsync(ref);
  };

  const fs = useMemo(() => makeFlightStyles(C), [C]);

  // What happens either side of the flight on the same day, e.g. the airport transfers
  const neighbours = useMemo(() => {
    const day = (trip?.events ?? [] as TravelEvent[])
      .filter((e: TravelEvent) => e.date === ev.date)
      // Unknown times (TBD) keep the organiser's itinerary order instead of sinking to the end
      .sort((a: TravelEvent, b: TravelEvent) => {
        const ta = /^\d{1,2}:\d{2}/.test(a.time || "") ? parseEventDateTime(a.date, a.time).getTime() : NaN;
        const tb = /^\d{1,2}:\d{2}/.test(b.time || "") ? parseEventDateTime(b.date, b.time).getTime() : NaN;
        return isNaN(ta) || isNaN(tb) ? 0 : ta - tb;
      });
    return day as TravelEvent[];
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ev.id is not read here, it only causes a harmless extra recompute when moving between flights
  }, [trip?.events, ev.id, ev.date]);
  const terminalName = (t: string) => {
    const v = t.replace(/^T(?=\w)/i, "").trim();
    return /^i$/i.test(v) ? "International" : /^d$/i.test(v) ? "Domestic" : v;
  };
  // Ticket stub: Gate, Seat and Boarding always hold their place (TBC until known), extras only when known
  const boardingEst = useMemo(() => {
    const m = depTime.match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    const mins = (Number(m[1]) * 60 + Number(m[2]) - 40 + 1440) % 1440;
    return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  }, [depTime]);
  const depTerminal = (live?.terminal || ev.terminal) ? terminalName(live?.terminal || ev.terminal || "") : null;
  const arrTerminalRaw = (live?.arrTerminal || ev.arrTerminal) ? terminalName(live?.arrTerminal || ev.arrTerminal || "") : null;
  const arrTerminalLabel = arrTerminalRaw ? (/^\d|^[A-Z]$/.test(arrTerminalRaw) ? `Terminal ${arrTerminalRaw}` : arrTerminalRaw === "International" ? "Intl terminal" : `${arrTerminalRaw} terminal`) : null;
  const stubFields: { label: string; value: string | null }[] = [
    { label: "Gate", value: live?.gate || ev.gate || null },
    { label: "Seat", value: ev.seatDetails || null },
    { label: boardingEst ? "Boarding, est." : "Boarding", value: boardingEst },
    // Only until it leaves; after that there's nothing to find
    ...((live?.checkInDesk || ev.checkInDesk) && !(departsMs < 0) ? [{ label: "Check-in desk", value: (live?.checkInDesk || ev.checkInDesk) as string }] : []),
    ...(ev.checkin ? [{ label: "Check-in", value: ev.checkin }] : []),
    ...((live?.baggageBelt || ev.baggageBelt) ? [{ label: "Baggage belt", value: (live?.baggageBelt || ev.baggageBelt) as string }] : []),
  ];
  const personRows = isLeader ? travellerBookingRows(ev, trip?.travelers) : [];
  // The journey: what happens before the flight that day, the flight itself, and what follows
  // eslint-disable-next-line react-hooks/preserve-manual-memoization -- the list has trip?.id and the compiler wants all of trip, but only trip.id is read, inside the press handler
  const journey = useMemo(() => {
    type Step = { key: string; icon?: React.ReactNode; title: string; sub?: string; note?: string; time?: string | null; onPress?: () => void; flight?: "start" | "end" };
    const idx = neighbours.findIndex(e => e.id === ev.id);
    const before = idx > 0 ? neighbours.slice(0, idx) : [];
    const after = idx >= 0 ? neighbours.slice(idx + 1) : [];
    const known = (t?: string) => (t && !/^tb[acd]$/i.test(t) ? t : null);
    const toEvent = (e: TravelEvent): Step => ({
      key: e.id,
      icon: <CategoryDot type={e.type} transferType={e.transferType} size={28} base={C.bg} />,
      title: cleanEventTitle(e.title, e.type, e.transferType),
      sub: e.location ? tidyLocation(e.location) : undefined,
      time: known(e.time),
      onPress: () => router.replace({ pathname: "/trip/event", params: { tripId: trip.id, eventId: e.id } }),
    });
    // The next flight leaving from where this one lands: how long there is to change planes
    const onward = after[0]?.type === "flight" && (!after[0].depAirport || !arrCode || after[0].depAirport === arrCode) ? after[0] : null;
    const layover = onward ? minutesBetween(ev.endDate || ev.date, arrTime, onward.date, known(onward.time)) : null;
    const connection = layover != null && layover < 24 * 60 ? `${gapText(layover)} to change planes${arrCity ? ` in ${arrCity}` : ""}` : null;
    const flightLeg = [dur ? `${dur.h}h${dur.m > 0 ? ` ${dur.m}m` : ""} in the air` : null, distance ? `${distance.toLocaleString()} km` : null].filter(Boolean).join(" · ");
    return [
      ...before.map(toEvent),
      {
        key: "depart",
        title: depAirportName || depCity || depCode || "Departure",
        sub: [depCity !== depAirportName && depCity, depTerminal && terminalLabel(depTerminal), (live?.gate || ev.gate) && `Gate ${live?.gate || ev.gate}`].filter(Boolean).join(" · "),
        note: flightLeg || undefined,
        time: depTime || null,
        flight: "start",
      },
      {
        key: "arrive",
        title: arrAirportName || arrCity || arrCode || "Arrival",
        sub: [arrCity !== arrAirportName && arrCity, arrTerminalLabel].filter(Boolean).join(" · "),
        note: connection ?? undefined,
        time: arrTime || null,
        flight: "end",
      },
      ...after.map(toEvent),
    ] as Step[];
  }, [neighbours, ev, C.bg, dur, distance, depCity, depAirportName, depCode, depTerminal, live?.gate, depTime, arrCity, arrAirportName, arrCode, arrTerminalLabel, arrTime, router, trip?.id]);


  const flightColor = airlineAccent(airlineIata, C.card, isDark) ?? categoryTone("flight", C).fg;
  // The ticket band always uses the true brand colour; the lightened accent is only for small icons on dark cards
  const bandColor = airlineBrand(airlineIata) ?? categoryTone("flight", C).fg;
  // The ticket fill: the brand colour, deepened until the faintest white text on it still clears 4.5:1
  const passColors = useMemo(() => passFill(bandColor), [bandColor]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* A soft glow in the airline's colour behind the page, so each flight has its own feel */}
      <LinearGradient
        pointerEvents="none"
        colors={[withAlpha(bandColor, isDark ? 0.32 : 0.18), withAlpha(bandColor, isDark ? 0.24 : 0.12), withAlpha(bandColor, isDark ? 0.1 : 0.05)]}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Stack.Screen options={{
        headerShown: true,
        title: "",
        headerBackTitle: " ",
        headerBackButtonDisplayMode: "minimal",
        headerTransparent: true,
        headerBlurEffect: undefined,
        headerTintColor: isDark ? "#fff" : "#000",
        headerShadowVisible: false,
        ...(Platform.OS === "android" ? {
          headerStyle: { backgroundColor: "transparent" },
          headerLeft: () => (
            <Pressable
              onPress={safeBack}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: isDark ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.8)", alignItems: "center", justifyContent: "center", marginLeft: 4 }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <CaretLeft size={22} color={isDark ? "#fff" : "#000"} weight="regular" />
            </Pressable>
          ),
        } : {}),
      }} />

      <View style={{ flex: 1 }}>
        <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        >
          {/* Hero: the route on a map, or the trip's photo when we don't know both airports */}
          <Animated.View style={[fs.hero, { height: HERO_H + insets.top }, stretchStyle]}>
            {hasMap && mapFrom && mapTo ? (
              // The map melts away at the bottom so the airline wash shows through, not a hard page-colour fade
              <MaskedView
                style={StyleSheet.absoluteFill}
                maskElement={<LinearGradient colors={["#000", "#000", "transparent"]} locations={[0, 0.5, 0.92]} style={{ flex: 1 }} />}
              >
              <FlightRouteMap
                key={`${ev.id}:${depCode}:${arrCode}`}
                from={mapFrom}
                to={mapTo}
                fromCode={depCode}
                toCode={arrCode}
                height={HERO_H + insets.top}
                insetTop={insets.top + 44}
                insetBottom={PASS_OVERLAP + 20}
                accentColor={flightColor}
                isDark={isDark}
              />
              </MaskedView>
            ) : trip?.image ? (
              <PhotoBlend><CachedImage uri={trip.image} style={StyleSheet.absoluteFill} accessible={false} /></PhotoBlend>
            ) : (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: C.elevated }]} />
            )}
            {(hasMap || !trip?.image) && <>{isDark && <LinearGradient colors={["rgba(0,0,0,0.45)", "transparent"]} locations={[0, 0.3]} style={StyleSheet.absoluteFill} pointerEvents="none" />}
            {!hasMap && <LinearGradient colors={[`${C.bg}00`, `${C.bg}B3`, C.bg]} locations={[0.45, 0.75, 0.95]} style={StyleSheet.absoluteFill} pointerEvents="none" />}</>}
          </Animated.View>

          <View style={fs.body}>
            {/* The pass: one object with everything you need at the airport */}
            {/* Invites-style ticket: the whole card is the airline's colour, details on a frosted inner panel */}
            <Animated.View style={[fs.pass, { backgroundColor: passColors[1], borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)" }, shadow("subtle", isDark)]}>
              <LinearGradient colors={passColors} style={[StyleSheet.absoluteFill, { borderRadius: R.lg }]} pointerEvents="none" />
              <View style={fs.airlineRow}>
                <View style={fs.airlineTile}>
                  {logo ? (
                    <Image
                      source={logo}
                      accessible={false}
                      style={fs.airlineLogo}
                      resizeMode="cover"
                    />
                  ) : (
                    <Text style={fs.airlineIata}>
                      {airlineIata || (ev.airline || "--").slice(0, 2).toUpperCase()}
                    </Text>
                  )}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[fs.airlineName, { color: P.textPrimary }]} numberOfLines={1}>
                    {ev.airline || "Airline"}
                  </Text>
                  <Text style={[fs.flightNum, { color: P.textPrimary }]} numberOfLines={1}>
                    {[ev.flightNum, live?.aircraft || ev.aircraft].filter(Boolean).join(", ")}
                  </Text>
                </View>
                {showStatus ? (
                  <Text style={[fs.untilText, { color: P.textPrimary }]}>{statusLabel === "On Time" ? "On time" : statusLabel}</Text>
                ) : untilLabel ? (
                  <Text style={[fs.untilText, { color: P.textSecondary }]}>{untilLabel}</Text>
                ) : null}
              </View>

              <View style={fs.routeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[fs.code, { color: P.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{depCode || "---"}</Text>
                  <Text style={[fs.city, { color: P.textSecondary }]} numberOfLines={1}>{depCity || depAirportName || " "}</Text>
                </View>
                <View style={fs.routeMid}>
                  <View style={fs.routeLine}>
                    <View style={[fs.routeRule, { backgroundColor: P.border }]} />
                    <PlaneIcon size={18} color={P.textPrimary} />
                    <View style={[fs.routeRule, { backgroundColor: P.border }]} />
                  </View>
                  <Text style={[fs.durLabel, { color: P.textTertiary }]} numberOfLines={1}>
                    {dur ? `${dur.h}h${dur.m > 0 ? ` ${dur.m}m` : ""}` : " "}
                  </Text>
                </View>
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Text style={[fs.code, { color: P.textPrimary, textAlign: "right" }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{arrCode || "---"}</Text>
                  <Text style={[fs.city, { color: P.textSecondary, textAlign: "right" }]} numberOfLines={1}>{arrCity || arrAirportName || " "}</Text>
                </View>
              </View>

              <View style={fs.passPanel}>
              <View style={fs.timesRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[fs.timeLabel, { color: P.textTertiary }]}>Departs</Text>
                  <Text style={[fs.time, { color: P.textPrimary }]}>{depTime || "--:--"}</Text>
                  <Text style={[fs.timeMeta, { color: P.textTertiary }]} numberOfLines={2}>
                    {[ev.date ? formatShortDate(ev.date) : null, depTerminal ? (/^\d|^[A-Z]$/.test(depTerminal) ? `Terminal ${depTerminal}` : depTerminal === "International" ? "Intl terminal" : `${depTerminal} terminal`) : depTz?.abbr || depTz?.offset].filter(Boolean).join("\n")}
                  </Text>
                </View>
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Text style={[fs.timeLabel, { color: P.textTertiary }]}>Arrives</Text>
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 4 }}>
                    <Text style={[fs.time, { color: P.textPrimary }]}>{arrTime || "--:--"}</Text>
                    {dayOffset > 0 && (
                      <View style={[fs.plusOneBadge, { backgroundColor: P.elevated }]}>
                        <Text style={[fs.plusOneText, { color: P.textSecondary }]}>+{dayOffset}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[fs.timeMeta, { color: P.textTertiary, textAlign: "right" }]} numberOfLines={2}>
                    {/* Same shape as the departure side: the terminal when it's known, else the time zone */}
                    {[arrivalDate ? formatShortDate(arrivalDate) : null, arrTerminalLabel ?? (arrTz?.abbr || arrTz?.offset)].filter(Boolean).join("\n")}
                  </Text>
                </View>
              </View>

              {/* perforation */}
              <View style={fs.tear}>
                <View style={[fs.tearLine, { borderColor: P.border }]} />
              </View>

              {/* stub: fixed slots, TBC until the airline or organiser confirms */}
              {/* With no gate or seat yet, one line says so instead of a row of TBCs */}
              {!stubFields[0].value && !stubFields[1].value ? (
                <View style={fs.boardingRow}>
                  {boardingEst && <View style={{ flex: 1 }}>
                    <Text style={[fs.stubLabel, { color: P.textSecondary }]}>Est. boarding</Text>
                    <Text style={[fs.stubValue, { color: P.textPrimary }]}>{boardingEst}</Text>
                  </View>}
                  <View style={{ flex: 1, alignItems: boardingEst ? "flex-end" : "flex-start" }}>
                    <Text style={[fs.stubLabel, { color: P.textSecondary }]}>Gate & seat</Text>
                    <Text style={[fs.boardingDetail, { color: P.textPrimary }]}>At check-in</Text>
                  </View>
                </View>
              ) : null}
              {/* The note above covers gate, seat and boarding; the row only shows when something else is left */}
              {(!stubFields[0].value && !stubFields[1].value ? stubFields.slice(3) : stubFields).length > 0 ? (
              <View style={fs.stub}>
                {(!stubFields[0].value && !stubFields[1].value ? stubFields.slice(3) : stubFields).map(f => (
                  <View key={f.label} style={fs.stubField}>
                    <Text style={[fs.stubLabel, { color: P.textTertiary }]} numberOfLines={1}>{f.label}</Text>
                    <Text style={[fs.stubValue, { color: f.value ? P.textPrimary : P.textTertiary }]} numberOfLines={1}>{f.value ?? "TBC"}</Text>
                  </View>
                ))}
              </View>
              ) : null}

              {[
                ...(ev.confNumber ? [{ name: isLeader ? "Group booking reference" : "Your booking reference", ref: ev.confNumber, detail: "" }] : []),
                ...(ev.ticketNumber ? [{ name: "Your ticket number", ref: ev.ticketNumber, detail: "" }] : []),
              ].concat(personRows).map(({ name, ref, detail }, i) => (
                <Fragment key={`${name}-${ref}`}>
                  {/* Says why these names are here, and that travellers can't see them */}
                  {personRows.length > 0 && i === (ev.confNumber ? 1 : 0) + (ev.ticketNumber ? 1 : 0) ? (
                    <Text style={[fs.stubLabel, fs.refHeading, { color: P.textSecondary, borderTopColor: P.border }]}>
                      {ev.travelerSeats || ev.travelerTickets ? "Everyone's seats and tickets, only leaders see these" : "Different bookings, only leaders see these"}
                    </Text>
                  ) : null}
                <Pressable onPress={() => copyRef(ref)} accessibilityRole="button" accessibilityLabel={`Copy ${ref}, ${name}${detail ? `, ${detail}` : ""}`} style={({ pressed }) => [fs.refRow, { borderTopColor: P.border, opacity: pressed ? 0.6 : 1 }]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[fs.stubLabel, { color: P.textTertiary }]} numberOfLines={1}>{name}</Text>
                    {detail ? <Text style={[fs.stubLabel, { color: P.textTertiary }]} numberOfLines={1}>{detail}</Text> : null}
                  </View>
                  <Text style={[fs.stubValue, { color: P.textPrimary }]}>{ref}</Text>
                  <Copy size={14} color={P.textTertiary} weight="regular" style={{ marginLeft: S.xs }} />
                </Pressable>
                </Fragment>
              ))}
              </View>
            </Animated.View>

            {/* Your journey: the day around the flight as one timeline */}
            <View>
              <Text style={fs.dayTitle}>Your journey</Text>
              {journey.map((step, i) => (
                <Pressable
                  key={step.key}
                  disabled={!step.onPress}
                  onPress={step.onPress}
                  accessibilityRole={step.onPress ? "button" : undefined}
                  accessibilityLabel={[step.flight === "start" ? "Departure" : step.flight ? "Arrival" : null, step.title, step.sub, step.time, step.note].filter(Boolean).join(", ")}
                  style={({ pressed }) => [
                    fs.jRow,
                    i > 0 && !(step.flight === "end" && journey[i - 1].note) && fs.jDivider,
                    pressed && step.onPress ? { opacity: 0.6 } : null,
                  ]}
                >
                  {step.icon}
                  <View style={fs.jBody}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={fs.jDetails}>
                        {step.flight === "start" && <AirplaneTakeoff size={23} color={C.textPrimary} />}
                        {step.flight === "end" && <AirplaneLanding size={23} color={C.textPrimary} />}
                        <View style={{ flex: 1 }}>
                          <Text style={fs.jTitle}>{step.title}</Text>
                          {step.sub ? <Text style={fs.jSub}>{step.sub}</Text> : null}
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text style={fs.jTime}>{step.time ?? "TBC"}</Text>
                          {step.flight && <Text style={fs.jSub}>{step.flight === "start" ? depTz?.offset : arrTz?.offset}</Text>}
                        </View>
                      </View>
                      {step.note ? (
                        <View style={fs.jNote}>
                          <View style={fs.jRule} />
                          <Text style={{ flexShrink: 1, fontSize: T.sm, color: C.textSecondary }}>{step.note}</Text>
                          <View style={fs.jRule} />
                        </View>
                      ) : null}
                    </View>
                    {step.onPress ? <CaretRight size={14} color={C.textTertiary} weight="regular" style={{ marginTop: 3 }} /> : null}
                  </View>
                </Pressable>
              ))}
            </View>

            {/* Who's flying, with the organiser named; the card only when there's no group to show */}
            {trip && (trip.travelers?.length ?? 0) > 0 ? (
              <GoingRow trip={trip} ev={ev} C={C} onPress={() => router.push({ pathname: "/trip/people", params: { tripId: trip.id } })} />
            ) : trip?.organizer ? (
              <View style={{ marginHorizontal: -S.md }}><OrganizerCard organizer={trip.organizer} C={C} isLeader={isLeader} onPress={() => router.push({ pathname: "/trip/organiser", params: { tripId: trip.id } })} /></View>
            ) : null}

            {/* Documents */}
            {ev.documents && ev.documents.length > 0 && (
              <Animated.View>
                <MicroLabel color={C.textPrimary} style={{ marginBottom: S.xs }}>Documents</MicroLabel>
                {ev.documents.map(doc => (
                  <Pressable
                    key={doc.id}
                    onPress={() => openDocument(doc.url, doc.name).catch(() => {})}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${docKind(doc.name, doc.url).label}, ${tidyDocName(doc.name.replace(/\.[^.]+$/, ""))}`}
                    style={({ pressed }) => [fs.docRow, { opacity: pressed ? 0.8 : 1 }]}
                  >
                    <View style={[fs.docIcon, { backgroundColor: C.elevated, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderLight }]}>
                      <Text style={{ fontSize: T["2xs"], fontWeight: T.bold, letterSpacing: 0.4, color: C.textSecondary }}>{docKind(doc.name, doc.url).tag}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[{ fontSize: T.md, fontWeight: T.medium, color: C.textPrimary }]} numberOfLines={2}>{tidyDocName(doc.name.replace(/\.[^.]+$/, ""))}</Text>
                      <Text style={{ fontSize: T.sm, color: C.textTertiary }}>{docKind(doc.name, doc.url).label}</Text>
                    </View>
                    <CaretRight size={14} color={C.textTertiary} weight="regular" style={{ alignSelf: "center" }} />
                  </Pressable>
                ))}
              </Animated.View>
            )}
          </View>
        </Animated.ScrollView>
        <AndroidTopBar scrollY={scrollY} from={HERO_H - PASS_OVERLAP - ANDROID_BAR_H - 24} color={C.bg} borderColor={C.border} />

      </View>
    </View>
  );
}

// ── Flight styles ───────────────────────────────────────────────────────────

function makeFlightStyles(C: ThemeColors) {
  return StyleSheet.create({
    hero: { overflow: "hidden" },
    body: { paddingHorizontal: S.md, marginTop: -PASS_OVERLAP, gap: S.lg },
    boardingRow: { flexDirection: "row", flexWrap: "wrap", gap: S.lg, paddingHorizontal: S.md, paddingBottom: S.md, paddingTop: S.xs },
    boardingDetail: { fontSize: T.md, lineHeight: 24, fontWeight: T.medium },
    untilText: { fontSize: T.sm, fontWeight: T.medium },
    sideCard: { marginHorizontal: -S.md },
    jRow: { flexDirection: "row", gap: S.sm },
    jDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingTop: S.sm },
    jBody: { flex: 1, flexDirection: "row", gap: S.sm, paddingVertical: S.xs },
    jDetails: { flexDirection: "row", gap: S.sm, alignItems: "flex-start" },
    jTitle: { lineHeight: 23, fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary },
    jSub: { lineHeight: 20, fontSize: T.sm, marginTop: 3, color: C.textSecondary },
    jNote: { flexDirection: "row", alignItems: "center", gap: S.sm, marginTop: S.md },
    jRule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: C.border },
    jTime: { fontSize: T.lg, lineHeight: 23, fontWeight: T.semibold, fontVariant: ["tabular-nums"], color: C.textPrimary },
    dayTitle: { fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary, letterSpacing: -0.2, marginBottom: S.sm, marginTop: S.xs },
    sideRow: { flexDirection: "row", alignItems: "center", gap: S.sm, paddingHorizontal: S.md, paddingVertical: S.sm2 },

    pass: { borderRadius: R.lg, overflow: "visible" },
    airlineRow: { flexDirection: "row", alignItems: "center", gap: S.sm, paddingHorizontal: S.md, paddingVertical: S.md, borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg },
    airlineTile: {
      width: 34, height: 34, borderRadius: 17, overflow: "hidden",
      backgroundColor: LOGO_PLATE,
      alignItems: "center", justifyContent: "center",
    },
    airlineIata: { fontSize: T.xs, fontWeight: T.black, color: LOGO_INK, letterSpacing: 0.5 },
    // The logo fills the circle: carrier marks are square artwork, and a smaller square inside a circle shows its corners
    airlineLogo: { width: 34, height: 34 },
    airlineName: { fontSize: T.md, fontWeight: T.semibold },
    flightNum: { fontSize: T.sm, marginTop: 1 },

    routeRow: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: S.md, paddingTop: S.xs },
    code: { width: "100%", fontSize: 46, lineHeight: 50, fontWeight: T.bold, letterSpacing: -1.5, fontVariant: ["tabular-nums"] },
    city: { fontSize: T.sm, marginTop: 2 },
    routeMid: { alignItems: "center", justifyContent: "center", paddingHorizontal: S.xs, paddingTop: 18, width: "30%", maxWidth: 116 },
    routeLine: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "stretch" },
    routeRule: { flex: 1, height: 1 },
    durLabel: { fontSize: T.xs, fontWeight: T.medium, marginTop: 6, fontVariant: ["tabular-nums"] },

    timesRow: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: S.md, paddingTop: S.lg, paddingBottom: S.sm },
    timeLabel: { fontSize: T.sm, marginBottom: 2 },
    time: { fontSize: 30, lineHeight: 34, fontWeight: T.semibold, fontVariant: ["tabular-nums"], letterSpacing: -0.6 },
    timeMeta: { fontSize: T.sm, lineHeight: 19, marginTop: 4 },
    plusOneBadge: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, marginTop: 4 },
    plusOneText: { fontSize: T["2xs"], fontWeight: T.bold },

    passPanel: { marginHorizontal: S.sm, marginTop: S.md, marginBottom: S.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: P.border },
    tear: { height: 12, justifyContent: "center" },
    tearLine: { marginHorizontal: S.md, borderTopWidth: StyleSheet.hairlineWidth },
    stub: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: S.md, paddingTop: S.xs, paddingBottom: S.md, rowGap: S.md },
    // A cell takes a third of the row but widens when the row has room, so "International" never truncates
    stubField: { flexGrow: 1, flexBasis: "33.33%", paddingRight: S.xs },
    stubLabel: { fontSize: T.xs, marginBottom: 3 },
    stubNote: { fontSize: T.base, lineHeight: 22, paddingHorizontal: S.md, paddingTop: S.xs, paddingBottom: S.sm },
    stubValue: { fontSize: T.xl, fontWeight: T.semibold, fontVariant: ["tabular-nums"], letterSpacing: -0.3 },
    refHeading: { paddingHorizontal: S.md, paddingTop: S.sm2, paddingBottom: S.xs, borderTopWidth: StyleSheet.hairlineWidth },
    refRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: S.md, paddingVertical: S.sm2, borderTopWidth: StyleSheet.hairlineWidth },

    countRow: { alignItems: "center" },
    countText: { fontSize: T.md },

    docRow: { flexDirection: "row", alignItems: "center", gap: S.sm, padding: S.md, borderRadius: R.lg, marginBottom: S["2xs"] },
    docIcon: { width: 40, height: 40, borderRadius: R.sm, alignItems: "center", justifyContent: "center" },
  });
}

// ── Non-flight styles ───────────────────────────────────────────────────────

function makeStyles(C: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.bg },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    errorText: { color: C.textSecondary, fontSize: T.lg, marginBottom: S.md },
    errorBtn: { backgroundColor: C.teal, paddingHorizontal: S.lg, paddingVertical: S.xs, borderRadius: R.full },
    errorBtnText: { color: C.onAccent, fontWeight: T.bold, fontSize: T.base },
    px: { paddingHorizontal: S.md, marginBottom: S.md },

    heroWrap: { position: "relative", justifyContent: "flex-end", marginBottom: S.md },
    heroBody: { paddingHorizontal: S.md, paddingBottom: S.md, gap: S.xs },
    heroTypeRow: { flexDirection: "row", alignItems: "center", gap: S.xs },
    essentialsPanel: { backgroundColor: C.elevated, borderRadius: R.lg, marginTop: S.md, overflow: "hidden" },
    essentialColumn: { flexGrow: 1, flexBasis: 120, gap: 4 },
    essentialLabelRow: { flexDirection: "row", alignItems: "center", gap: S.xs2 },
    placeHeading: { flexDirection: "row", alignItems: "center", gap: S.xs },
    placeIcon: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    essentialLabel: { fontSize: T.sm, color: C.textSecondary },
    essentialValue: { fontSize: T.md, lineHeight: 23, fontWeight: T.semibold, color: C.textPrimary },
    eventWhen: { flexDirection: "row", flexWrap: "wrap", gap: S.md, padding: S.md },
    eventTime: { fontSize: T.md, lineHeight: 23, fontWeight: T.semibold, fontVariant: ["tabular-nums"] },
    transferRoute: { paddingHorizontal: S.md, paddingBottom: S.md, gap: S.md },
    transferStop: { flexDirection: "row", alignItems: "center", gap: S.sm },
    titleBlock: { paddingHorizontal: S.md, paddingBottom: S.lg, gap: 4 },
    stayLabel: { fontSize: T.sm },
    ticket: { marginHorizontal: S.md, marginBottom: S.lg, borderRadius: R.xl, paddingTop: S.md, overflow: "hidden" },
    ticketRoute: { flexDirection: "row", alignItems: "flex-start", gap: S.sm, paddingHorizontal: S.md, paddingBottom: S.md },
    ticketPlace: { lineHeight: 24, fontSize: T.lg, fontWeight: T.semibold, letterSpacing: -0.2, marginTop: 2 },
    ticketArrow: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", alignSelf: "center" },
    ticketPanel: { marginHorizontal: S.sm, borderRadius: R.lg, padding: S.md },
    ticketTime: { fontSize: 26, lineHeight: 30, fontWeight: T.semibold, fontVariant: ["tabular-nums"], letterSpacing: -0.5, marginTop: 2 },
    ticketNotes: { marginTop: S.sm2, paddingTop: S.sm2, borderTopWidth: StyleSheet.hairlineWidth, gap: S.xs },
    ticketNote: { fontSize: T.base, lineHeight: 21 },
    ticketFoot: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: S.md, paddingVertical: S.sm2 },
    sectionLabel: { fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary, letterSpacing: -0.2, marginBottom: S.xs },
    heroType: { fontSize: T.sm, fontWeight: T.medium, flex: 1 },
    heroTitle: { fontSize: 28, lineHeight: 33, fontWeight: T.semibold, letterSpacing: -0.3 },
    heroFact: { lineHeight: 23, fontSize: T.base, fontWeight: T.medium },

    locationCard: {
      marginHorizontal: S.md, marginBottom: S.lg,
    },
    locationRow: {
      alignItems: "stretch", gap: S.sm,
      paddingVertical: S.xs,
    },
    locationLabel: { fontSize: T.sm, fontWeight: T.semibold, marginTop: 4 },
    locationValue: { fontSize: T.md, fontWeight: T.medium, lineHeight: 24 },

    whenRow: { flexDirection: "row", gap: S.md },
    whenLabel: { fontSize: T.sm, marginBottom: 2 },
    whenValue: { fontSize: T.xl, fontWeight: T.semibold, fontVariant: ["tabular-nums"] },
    whenFoot: { marginTop: S.sm, paddingTop: S.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: 2 },
    whenFootText: { fontSize: T.sm },
    checkCard: {
      flexDirection: "row", alignItems: "center", gap: S.sm,
      marginBottom: S.lg, paddingHorizontal: S.md,
    },
    checkLabel: { fontSize: T["2xs"], fontWeight: T.bold, letterSpacing: 1, marginBottom: S["2xs"] },
    checkValue: { fontSize: T.base, fontWeight: T.bold },

    // Boxless: sections sit on the page at the standard 16pt gutter
    infoCard: {
      marginBottom: S.lg,
      paddingHorizontal: S.md,
    },
    nextLogo: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#fff" },
    descriptionSections: { paddingHorizontal: S.md, marginBottom: S.xl, gap: S.lg },
    descriptionSection: { gap: S.lg },
    eventIntro: { marginHorizontal: S.md, marginBottom: S.lg, gap: S.sm },
    meetingLine: { flexDirection: "row", alignItems: "center", gap: S.sm, padding: S.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    locationHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: S.sm, marginBottom: S.xs },
    stopsPanel: { backgroundColor: C.elevated, borderRadius: R.lg, overflow: "hidden" },
    stopRow: { padding: S.md },
    stopDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    placeDetail: { minWidth: 0, gap: S.xs2 },
    placeName: { fontSize: T.lg, lineHeight: 24, fontWeight: T.semibold, color: C.textPrimary },
    textBreak: { paddingTop: S.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    descriptionHeading: { fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary },
    infoValue: { fontSize: T.base, lineHeight: 23, fontWeight: T.regular },
    storyLede: { fontSize: T.md, lineHeight: 25 },
    conditionsRow: { flexDirection: "row", flexWrap: "wrap", gap: S.xs },
    conditionChip: { paddingHorizontal: S.sm2, paddingVertical: S.xs, borderRadius: R.md },
    neighbourRow: { flexDirection: "row", gap: S.sm, paddingHorizontal: S.md, marginBottom: S.lg },
    neighbourTile: { flex: 1, gap: S["2xs"], padding: S.sm2, borderRadius: R.lg },
    neighbourHead: { flexDirection: "row", alignItems: "center", gap: S.xs, marginBottom: S["2xs"] },
    neighbourLogo: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#fff" },

    detailListRow: {
      flexDirection: "row", alignItems: "flex-start", gap: S.sm,
      paddingHorizontal: S.md, paddingVertical: S.sm,
    },
    detailListLabel: { fontSize: T.sm, fontWeight: T.medium },
    detailListValue: { lineHeight: 23, fontSize: T.base, fontWeight: T.medium },

    docIcon: {
      width: 40, height: 40, borderRadius: R.sm,
      alignItems: "center", justifyContent: "center",
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: C.borderLight,
    },
    docTag: { fontSize: T["2xs"], fontWeight: T.bold, letterSpacing: 0.4 },
    docName: { fontSize: T.sm, fontWeight: T.semibold },
    docMeta: { fontSize: T.xs, fontWeight: T.medium, marginTop: 2 },

    actionBarWrap: {
      position: "absolute", bottom: 0, left: 0, right: 0,
    },
    actionBarGradient: {
      position: "absolute", top: -40, left: 0, right: 0, height: 40,
    },
    actionBarInner: {
      flexDirection: "row", gap: S.sm,
      paddingHorizontal: S.md, paddingVertical: S.md,
      backgroundColor: C.bg,
    },
    primaryBtn: {
      flexDirection: "row", alignItems: "center", justifyContent: "center",
      gap: S.xs, height: 52, borderRadius: R.xl,
    },
    primaryBtnText: { fontSize: T.md, fontWeight: T.bold, color: C.onAccent },
    secondaryBtn: {
      width: 52, height: 52, borderRadius: R.xl,
      alignItems: "center", justifyContent: "center",
    },
  });
}
