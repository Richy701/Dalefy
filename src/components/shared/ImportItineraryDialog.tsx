import { useState, useRef, useEffect } from "react";
import { motion } from "motion/react";
import { createPortal } from "react-dom";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { pdfLinks, docxLinks, formatLinks, type DocLink } from "@/lib/documentLinks";
import { withAccommodation } from "@/lib/stays";
import { parseTimeInput } from "@/lib/timeInput";
import { Upload, FileText, CheckCircle, WarningCircle, CaretRight, X, PencilSimple } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription } from "@/components/ui/empty";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useTrips } from "@/context/TripsContext";
import { useSavedInfo } from "@/hooks/useSavedInfo";
import { withSavedInfo } from "@/services/savedInfo";
import { useDirectoryTravelers } from "@/context/directory";
import { useNotifications } from "@/context/NotificationContext";
import type { Trip, TravelEvent, User } from "@/types";
import { searchImages, searchImagesProgressive } from "@/services/imageSearch";
import { buildImageQueryCandidates } from "@/services/imageQuery";
import { STORAGE } from "@/config/storageKeys";
import { logger } from "@/lib/logger";
import { EVENT_TEXT_COLORS, EVENT_ICONS, type EventType } from "@/config/eventStyles";
import { matchOrCreateTravelers } from "@/lib/travelerSync";
import { lookupFlight } from "@/services/serpapi";
import { flightNumberOf } from "@/lib/bookingRefs";
import { toast } from "sonner";
import { geocodeMany } from "@/services/geocode";
import { firebaseAuth } from "@/services/firebase";

interface ImportItineraryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialFile?: File | null;
  /** When set, re-import updates this trip instead of creating a new one. Keeps existing media/images. */
  existingTripId?: string;
}

// ─── Text + media extraction ──────────────────────────────────────────────────

interface ExtractedMedia {
  name: string;
  type: "image" | "video";
  dataUrl: string;
  size: number;
}

interface ExtractionResult {
  text: string;
  media: ExtractedMedia[];
  /** Hyperlinks found in the file, with the words they sit under */
  links?: DocLink[];
}

/** Convert a raw binary + MIME type to a data-URL */
function toDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:${mime};base64,${btoa(binary)}`;
}

const IMAGE_MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
  bmp: "image/bmp", tiff: "image/tiff", tif: "image/tiff",
};

/** Minimum byte size for an image to be worth keeping (skip tiny logos/icons) */
const MIN_IMAGE_BYTES = 5_000;
/** Maximum images to extract per document */
const MAX_IMAGES = 20;

async function extractFromPdf(file: File): Promise<ExtractionResult> {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const buffer = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buffer }).promise;

  // ── Extract page text ──
  // pdfjs splits styled text (bold times, colored spans) into separate items
  // that may have slightly different Y offsets. We use both X and Y position
  // to reconstruct lines: items on the same Y (within tolerance) are joined
  // with a space when there's an X gap, or concatenated when contiguous.
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();

    // Collect items with position info
    interface TextItem { str: string; x: number; y: number; width: number; hasEOL: boolean }
    const items: TextItem[] = [];
    for (const item of content.items) {
      const ti = item as { str: string; hasEOL?: boolean; transform?: number[]; width?: number };
      if (!ti.str && !ti.hasEOL) continue;
      const x = ti.transform?.[4] ?? 0;
      const y = ti.transform?.[5] ?? 0;
      const width = ti.width ?? 0;
      items.push({ str: ti.str, x, y, width, hasEOL: !!ti.hasEOL });
    }

    // Group items into lines by Y-position (8px tolerance for styled text)
    const Y_TOLERANCE = 8;
    const lineGroups: TextItem[][] = [];
    let currentLine: TextItem[] = [];
    let lineY: number | null = null;

    for (const item of items) {
      if (lineY !== null && Math.abs(item.y - lineY) > Y_TOLERANCE) {
        if (currentLine.length > 0) lineGroups.push(currentLine);
        currentLine = [];
        lineY = null;
      }
      currentLine.push(item);
      lineY = lineY ?? item.y;
    }
    if (currentLine.length > 0) lineGroups.push(currentLine);

    // Build text from line groups - sort items within each line by X position
    const pageLines: string[] = [];
    for (const group of lineGroups) {
      group.sort((a, b) => a.x - b.x);
      let lineText = "";
      let lastEndX = 0;
      for (const item of group) {
        // If there's an X gap between items, add a space (avoids mid-word splits)
        if (lineText.length > 0 && item.x > lastEndX + 2 && !lineText.endsWith(" ")) {
          lineText += " ";
        }
        lineText += item.str;
        lastEndX = item.x + item.width;
      }
      const trimmed = lineText.trim();
      if (trimmed) pageLines.push(trimmed);
      // Respect explicit EOL from the last item in the group
      if (group[group.length - 1]?.hasEOL && pageLines.length > 0) {
        pageLines.push("");
      }
    }
    pages.push(pageLines.filter(l => l.length > 0).join("\n"));
  }

  // ── Hyperlinks: the URL lives in an annotation, not in the page text ──
  const links = await pdfLinks(doc).catch(() => [] as DocLink[]);

  // ── Extract embedded file attachments (booking confirmations, vouchers) ──
  let attachmentText = "";
  try {
    const attachments: Record<string, { filename: string; content: Uint8Array }> | null =
      await (doc as unknown as { getAttachments(): Promise<Record<string, { filename: string; content: Uint8Array }> | null> }).getAttachments();
    if (attachments) {
      for (const [, att] of Object.entries(attachments)) {
        const name = (att.filename ?? "").toLowerCase();
        // Only extract text-bearing attachments
        if (name.endsWith(".pdf")) {
          try {
            const subDoc = await pdfjsLib.getDocument({ data: att.content }).promise;
            for (let i = 1; i <= subDoc.numPages; i++) {
              const pg = await subDoc.getPage(i);
              const ct = await pg.getTextContent();
              attachmentText += "\n" + ct.items.map((it) => (it as { str: string; hasEOL?: boolean }).str + ((it as { hasEOL?: boolean }).hasEOL ? "\n" : "")).join("");
            }
          } catch { /* skip corrupt/unreadable attached PDFs */ }
        } else if (name.endsWith(".txt") || name.endsWith(".csv")) {
          try {
            attachmentText += "\n" + new TextDecoder().decode(att.content);
          } catch { /* skip */ }
        }
      }
    }
  } catch { /* getAttachments not supported or failed */ }

  // ── Extract embedded images from pages ──
  const media: ExtractedMedia[] = [];
  try {
    for (let i = 1; i <= doc.numPages && media.length < MAX_IMAGES; i++) {
      const page = await doc.getPage(i);
      const ops = await page.getOperatorList();
      for (let j = 0; j < ops.fnArray.length && media.length < MAX_IMAGES; j++) {
        // OPS.paintImageXObject = 85, OPS.paintJpegXObject = 82
        if (ops.fnArray[j] === 85 || ops.fnArray[j] === 82) {
          try {
            const imgName = ops.argsArray[j][0];
            const img = await (page as unknown as { objs: { get(name: string): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> } }).objs.get(imgName);
            if (!img?.data || !img.width || !img.height) continue;
            // Skip tiny images (logos, bullets, decorations)
            const rawSize = img.data.length;
            if (rawSize < MIN_IMAGE_BYTES) continue;
            if (img.width < 50 || img.height < 50) continue;

            // Render to canvas → data URL
            const canvas = document.createElement("canvas");
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext("2d")!;
            const imageData = ctx.createImageData(img.width, img.height);
            // pdfjs image data may be RGB (3 channels) or RGBA (4 channels)
            const src = img.data as Uint8ClampedArray;
            const channels = src.length / (img.width * img.height);
            if (channels === 4) {
              imageData.data.set(src);
            } else if (channels === 3) {
              for (let p = 0, d = 0; p < src.length; p += 3, d += 4) {
                imageData.data[d] = src[p];
                imageData.data[d + 1] = src[p + 1];
                imageData.data[d + 2] = src[p + 2];
                imageData.data[d + 3] = 255;
              }
            } else continue;
            ctx.putImageData(imageData, 0, 0);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
            media.push({
              name: `page-${i}-img-${j}.jpg`,
              type: "image",
              dataUrl,
              size: rawSize,
            });
          } catch { /* skip unreadable image */ }
        }
      }
    }
  } catch { /* image extraction not critical */ }

  const text = pages.join("\n") + (attachmentText ? "\n" + attachmentText : "");
  return { text, media, links };
}

async function extractFromDocx(file: File): Promise<ExtractionResult> {
  const mammoth = await import("mammoth");
  const JSZip = (await import("jszip")).default;
  const buffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });

  // ── Extract images from word/media/ ──
  const media: ExtractedMedia[] = [];
  try {
    const zip = await JSZip.loadAsync(buffer);
    const mediaFiles = Object.keys(zip.files)
      .filter(name => /^word\/media\/.+/i.test(name) && !zip.files[name].dir)
      .sort();
    for (const name of mediaFiles.slice(0, MAX_IMAGES)) {
      const ext = name.split(".").pop()?.toLowerCase() ?? "";
      const mime = IMAGE_MIME[ext];
      if (!mime) continue;
      const bytes = await zip.files[name].async("uint8array");
      if (bytes.length < MIN_IMAGE_BYTES) continue;
      media.push({
        name: name.split("/").pop() ?? name,
        type: "image",
        dataUrl: toDataUrl(bytes, mime),
        size: bytes.length,
      });
    }
  } catch { /* image extraction not critical */ }

  // ── Extract text from embedded documents in word/embeddings/ ──
  let embeddedText = "";
  let links: DocLink[] = [];
  try {
    const zip = await JSZip.loadAsync(buffer);
    const embedFiles = Object.keys(zip.files)
      .filter(name => /^word\/embeddings\/.+/i.test(name) && !zip.files[name].dir);
    for (const name of embedFiles) {
      if (name.toLowerCase().endsWith(".txt") || name.toLowerCase().endsWith(".csv")) {
        embeddedText += "\n" + await zip.files[name].async("text");
      }
    }
    const docXml = zip.files["word/document.xml"] ? await zip.files["word/document.xml"].async("text") : "";
    const relsXml = zip.files["word/_rels/document.xml.rels"] ? await zip.files["word/_rels/document.xml.rels"].async("text") : "";
    if (docXml && relsXml) links = docxLinks(docXml, relsXml);
  } catch { /* not critical */ }

  return { text: result.value + embeddedText, media, links };
}

async function extractFromPptx(file: File): Promise<ExtractionResult> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());

  // ── Extract slide text ──
  const texts: string[] = [];
  const slideFiles = Object.keys(zip.files)
    .filter(name => /ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort();
  for (const name of slideFiles) {
    const xml = await zip.files[name].async("text");
    const stripped = xml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    texts.push(stripped);
  }

  // ── Extract images from ppt/media/ ──
  const media: ExtractedMedia[] = [];
  const mediaFiles = Object.keys(zip.files)
    .filter(name => /^ppt\/media\/.+/i.test(name) && !zip.files[name].dir)
    .sort();
  for (const name of mediaFiles.slice(0, MAX_IMAGES)) {
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    const mime = IMAGE_MIME[ext];
    if (!mime) continue;
    const bytes = await zip.files[name].async("uint8array");
    if (bytes.length < MIN_IMAGE_BYTES) continue;
    media.push({
      name: name.split("/").pop() ?? name,
      type: "image",
      dataUrl: toDataUrl(bytes, mime),
      size: bytes.length,
    });
  }

  return { text: texts.join("\n"), media };
}

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);

async function extractFromImage(file: File): Promise<ExtractionResult> {
  const dataUrl = await new Promise<string>((res, rej) => {
    const reader = new FileReader();
    reader.onload = e => res(e.target?.result as string ?? "");
    reader.onerror = rej;
    reader.readAsDataURL(file);
  });
  return {
    text: "",
    media: [{ name: file.name, type: "image", dataUrl, size: file.size }],
  };
}

async function extractContent(file: File): Promise<ExtractionResult> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return extractFromPdf(file);
  if (ext === "docx") return extractFromDocx(file);
  if (ext === "pptx") return extractFromPptx(file);
  if (ext && IMAGE_EXTENSIONS.has(ext)) return extractFromImage(file);
  const text = await new Promise<string>((res, rej) => {
    const reader = new FileReader();
    reader.onload = e => res(e.target?.result as string ?? "");
    reader.onerror = rej;
    reader.readAsText(file);
  });
  return { text, media: [] };
}

// ─── IATA airport code → city name (for geocoding flight locations) ────────────
const IATA_CITIES: Record<string, string> = {
  // UK
  LHR: "London", LGW: "London", STN: "London", LTN: "London", MAN: "Manchester",
  BHX: "Birmingham", EDI: "Edinburgh", GLA: "Glasgow", BRS: "Bristol",
  // Europe
  CDG: "Paris", ORY: "Paris", AMS: "Amsterdam", FRA: "Frankfurt", MUC: "Munich",
  FCO: "Rome", MXP: "Milan", MAD: "Madrid", BCN: "Barcelona", LIS: "Lisbon",
  ATH: "Athens", IST: "Istanbul", SAW: "Istanbul", AYT: "Antalya", DLM: "Dalaman",
  ZRH: "Zurich", VIE: "Vienna", CPH: "Copenhagen", OSL: "Oslo", ARN: "Stockholm",
  HEL: "Helsinki", WAW: "Warsaw", PRG: "Prague", BUD: "Budapest", DUB: "Dublin",
  // Middle East
  DXB: "Dubai", DOH: "Doha", AUH: "Abu Dhabi", JED: "Jeddah", RUH: "Riyadh",
  BAH: "Bahrain", MCT: "Muscat", AMM: "Amman", TLV: "Tel Aviv",
  // Africa
  NBO: "Nairobi", MBA: "Mombasa", DAR: "Dar es Salaam", ZNZ: "Zanzibar",
  JRO: "Kilimanjaro", ADD: "Addis Ababa", JNB: "Johannesburg", CPT: "Cape Town",
  CAI: "Cairo", CMN: "Casablanca", LOS: "Lagos", ACC: "Accra",
  // Asia
  HND: "Tokyo", NRT: "Tokyo", KIX: "Osaka", ICN: "Seoul", PEK: "Beijing",
  PVG: "Shanghai", HKG: "Hong Kong", SIN: "Singapore", BKK: "Bangkok",
  KUL: "Kuala Lumpur", DPS: "Bali", CGK: "Jakarta", MNL: "Manila",
  DEL: "Delhi", BOM: "Mumbai", CMB: "Colombo", MLE: "Maldives",
  // Americas
  JFK: "New York", EWR: "New York", LGA: "New York", LAX: "Los Angeles",
  SFO: "San Francisco", ORD: "Chicago", MIA: "Miami", ATL: "Atlanta",
  DFW: "Dallas", IAD: "Washington", BOS: "Boston", SEA: "Seattle",
  YYZ: "Toronto", YVR: "Vancouver", MEX: "Mexico City", GRU: "Sao Paulo",
  EZE: "Buenos Aires", BOG: "Bogota", LIM: "Lima", SCL: "Santiago",
  // Oceania
  SYD: "Sydney", MEL: "Melbourne", AKL: "Auckland", PER: "Perth",
};

/** Airport / area names that should map to their parent city for geocoding */
const AIRPORT_CITIES: Record<string, string> = {
  "Stansted": "London", "Heathrow": "London", "Gatwick": "London", "Luton": "London",
  "Orly": "Paris", "Charles de Gaulle": "Paris", "Schiphol": "Amsterdam",
  "Sabiha Gokcen": "Istanbul", "Ataturk": "Istanbul",
  "Narita": "Tokyo", "Haneda": "Tokyo",
  "JFK": "New York", "Newark": "New York", "La Guardia": "New York",
  "O'Hare": "Chicago", "Midway": "Chicago",
  "Changi": "Singapore", "Suvarnabhumi": "Bangkok",
  "Kansai": "Osaka", "Incheon": "Seoul",
};

/** Resolve a location string: try IATA code first, then airport name, else return as-is */
function resolveFlightCity(raw: string): string {
  if (/^[A-Z]{3}$/.test(raw)) return IATA_CITIES[raw] ?? raw;
  return AIRPORT_CITIES[raw] ?? raw;
}

const TITLE_CASE_LOWER = new Set(["a","an","and","as","at","but","by","for","from","if","in","into","nor","of","on","or","so","the","to","up","via","with","yet"]);

function toTitleCase(str: string): string {
  if (!str) return str;
  const allUpper = str === str.toUpperCase() && str.length > 3;
  const src = allUpper ? str.toLowerCase() : str;
  return src.replace(/\S+/g, (word, idx) => {
    if (/^[A-Z]{2,4}$/.test(word)) return word;
    if (idx > 0 && TITLE_CASE_LOWER.has(word.toLowerCase())) return word.toLowerCase();
    return word.charAt(0).toUpperCase() + word.slice(1);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ─── Heuristic parser ──────────────────────────────────────────────────────────

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE_PATTERNS = [
  // "4th Nov" or "4 th Nov" (PDF extraction often inserts whitespace before the ordinal suffix)
  // Supports both 4-digit and 2-digit years: "26 Apr 26", "26 Apr 2026"
  new RegExp(`(\\d{1,2})\\s*(?:st|nd|rd|th)?\\s+${MONTH}(?:\\s+(\\d{2,4}))?`, "gi"),
  // "Nov 4" / "November 4th" - require day is NOT followed by more digits (avoids "April 2026" → "April 20")
  new RegExp(`${MONTH}\\s+(\\d{1,2})\\s*(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{2,4}))?`, "gi"),
  /(\d{4})-(\d{2})-(\d{2})/g,
  /(\d{2})\/(\d{2})\/(\d{4})/g,
];

const MONTH_CODE: Record<string, string> = {
  JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06",
  JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12",
};

// GDS / airline flight-string: "QF 002J 02NOV LHRSYD 2010 0635+2", "EK 16 20NOV LGWDXB 1335 0040",
// "LH903 24NOV LHR-FRA 09:30 -12:05", "QF 922 Y 06NOV 4 SYDCNS 0945 1150"
const GDS_FLIGHT_RE = /\b([A-Z]{2})\s*(\d{2,4})\s*([A-Z])?\s+(\d{1,2})([A-Z]{3})(?:\s+\d)?\s+([A-Z]{3})[\s-]*([A-Z]{3})\s+(\d{4}|\d{1,2}[.:]\d{2})\s*[-–—]?\s*(\d{4}|\d{1,2}[.:]\d{2})/g;

function parseDate(str: string, fallbackYear?: number): string | null {
  const iso = str.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = str.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const months: Record<string, string> = {
    jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
    jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
  };
  const m1 = str.match(/(\d{1,2})\s*(?:st|nd|rd|th)?\s+(\w{3})\w*(?:\s+(\d{2,4}))?/i);
  if (m1) {
    const mon = months[m1[2].toLowerCase().slice(0, 3)];
    let year = m1[3] ?? fallbackYear?.toString();
    // Expand 2-digit year: "26" → "2026"
    if (year && year.length === 2) year = `20${year}`;
    if (mon && year) return `${year}-${mon}-${m1[1].padStart(2, "0")}`;
  }
  const m2 = str.match(/(\w{3})\w*\s+(\d{1,2})\s*(?:st|nd|rd|th)?(?:,?\s+(\d{2,4}))?/i);
  if (m2) {
    const mon = months[m2[1].toLowerCase().slice(0, 3)];
    let year = m2[3] ?? fallbackYear?.toString();
    if (year && year.length === 2) year = `20${year}`;
    if (mon && year) return `${year}-${mon}-${m2[2].padStart(2, "0")}`;
  }
  return null;
}

// Supports: "9:50am", "9.50am", "17:30", "10.00:", "1pm", "2am",
// plus 4-digit military like "0930", "1015hrs", "1545pm", "ETD 1045hrs",
// plus Spanish "md" (noon-ish, used as an AM/PM-style suffix in LATAM itineraries).
function parseTime(str: string): string {
  const s = str.trim();

  // Bare Spanish "md" token
  if (/^md$/i.test(s)) return "12:00 PM";

  // "1pm", "9am"
  const simple = s.match(/^(\d{1,2})\s*(am|pm)$/i);
  if (simple) {
    let h = parseInt(simple[1]);
    const ampm = simple[2].toLowerCase();
    if (ampm === "pm" && h < 12) h += 12;
    if (ampm === "am" && h === 12) h = 0;
    return `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`;
  }

  // 4-digit military time - "0930", "1015hrs", "1545pm", "ETD 1045hrs", "0930 departure"
  // Use (?!\d) instead of \b so "1015hrs" (digit→letter has no word boundary) still matches.
  if (!s.includes(":") && !s.includes(".")) {
    const mil = s.match(/(?<![A-Za-z0-9])(\d{4})(?!\d)/);
    if (mil) {
      const raw = mil[1];
      const h = parseInt(raw.slice(0, 2));
      const m = raw.slice(2);
      // Suffix can be attached ("1545PM") or separated ("1045 pm") - look anywhere in string.
      const suf = s.match(/(am|pm)\b/i)?.[1]?.toLowerCase();
      let hh = h;
      if (suf === "pm" && hh < 12) hh += 12;
      if (suf === "am" && hh === 12) hh = 0;
      if (hh >= 0 && hh < 24 && /^\d{2}$/.test(m) && parseInt(m) < 60) {
        return `${hh % 12 || 12}:${m} ${hh < 12 ? "AM" : "PM"}`;
      }
    }
  }

  // "9:50am", "9.50am", "17:30", "11:30 md"
  const t = s.match(/(\d{1,2})[.:](\d{2})\s*(am|pm|md)?/i);
  if (!t) return "12:00 PM";
  let h = parseInt(t[1]);
  const m = t[2];
  const suf = t[3]?.toLowerCase();
  if (suf === "pm" && h < 12) h += 12;
  if (suf === "am" && h === 12) h = 0;
  // "md" just marks the line as around noon - no hour shift.
  return `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`;
}

// Default times for standalone meal lines with no time
const MEAL_DEFAULTS: Record<string, string> = {
  breakfast: "8:00 AM",
  lunch: "1:00 PM",
  dinner: "7:00 PM",
  brunch: "10:30 AM",
};

/** Convert "9:50 AM" / "12:00 PM" to minutes since midnight for numeric sorting.
 *  Empty/TBD times sort to end of day so confirmed times appear first. */
function timeToMinutes(t: string): number {
  if (!t || t === "TBD") return 1440;
  const m = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (m) {
    let h = parseInt(m[1]);
    const min = parseInt(m[2]);
    const pm = m[3].toUpperCase() === "PM";
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
    return h * 60 + min;
  }
  const h24 = t.match(/(\d{1,2}):(\d{2})/);
  if (h24) return parseInt(h24[1]) * 60 + parseInt(h24[2]);
  return 1440;
}

function guessEventType(line: string): EventType {
  const l = line.toLowerCase();
  // "transfer to airport" / "meet at lobby for airport" = transfer, not flight
  const isTransfer = /\b(transfer|meet|pickup|pick.?up|collect|lobby|driver|shuttle|coach)\b/.test(l);
  const isTransferToAirport = isTransfer && /\bairport\b/.test(l);
  if (!isTransferToAirport && /\b(flight|fly|depart\b|arrive\b|airline|airways|boarding|gate\s+\d|xq\d|ba\d|lh\d|ek\d|kq\d|sq\d|safarilink)\b/.test(l)) return "flight";
  if (!isTransferToAirport && /\b[A-Z]{2}\d{2,4}\b/i.test(line) && /\b(depart|arrive|airport|eta|etd)\b/.test(l)) return "flight";
  // Airport transfers/meetups are transfers
  if (isTransferToAirport) return "transfer";
  if (/\b(hotel|resort|lodge|inn|accommodation|check.?in|check.?out|room|suite|villa|stay|regnum|crown|maxx|camp|overnight|fullboard|half.?board|all.?inclusive|panafric|marjani|norfolk|mandai|shangri.?la|oasia|fullerton|copthorne|mandarin\s+oriental|banyan\s+tree)\b/.test(l)) return "hotel";
  if (/\b(dinner|lunch|breakfast|brunch|restaurant|bistro|caf[eé]|dining|meal|eat|drinks|cocktail|bbq|fish\s*market|seafood|hawker|buffet)\b/.test(l)) return "dining";
  // General transfers (not to airport)
  if (isTransfer && /\b(to|from|between)\b/.test(l)) return "transfer";
  return "activity";
}

const EVENT_TYPE_ICONS = EVENT_ICONS;
const EVENT_TYPE_COLORS = EVENT_TEXT_COLORS;

interface ParsedEvent {
  id: string;
  type: EventType;
  date: string;
  time: string;
  title: string;
  location: string;
  description?: string;
  confNumber?: string;
  notes?: string;
  endTime?: string;
  checkin?: string;
  checkout?: string;
  isOvernight?: boolean;
  meetingPoint?: string;
  contactName?: string;
  contactPhone?: string;
}

interface ParsedOrganizer {
  name: string;
  role?: string;
  company?: string;
  email?: string;
  phone?: string;
}

interface ParsedInfo {
  title: string;
  body: string;
}

interface ParsedTrip {
  name: string;
  attendees: string;
  paxCount: number;
  parsedTravelerNames: string[];
  start: string;
  end: string;
  destination: string;
  events: ParsedEvent[];
  extractedMedia: ExtractedMedia[];
  organizer?: ParsedOrganizer;
  info: ParsedInfo[];
}

function parseItinerary(text: string, extractedMedia: ExtractedMedia[] = []): ParsedTrip {
  const rawLines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);

  // ── Merge continuation lines ──────────────────────────────────────────────
  // PDF extraction preserves soft line-wraps within paragraphs. Re-join lines
  // that continue the previous sentence (lowercase start, or uppercase but
  // previous line didn't end with sentence-terminating punctuation).
  const DATE_START = new RegExp(`^\\d{1,2}\\s*(?:st|nd|rd|th)?\\s+${MONTH}`, "i");
  const SECTION_HEADER = /^(?:rooming\s+list|emergency|single\s+[A-Z]|twin\s+[A-Z]|double\s+[A-Z]|accommodation|attendees?|notes?|additional)/i;
  const lines: string[] = [];
  for (const raw of rawLines) {
    const isNewBlock =
      /^\d{1,2}\s+[A-Z]{3}\b/.test(raw) ||   // "07 NOV", "10 NOV"
      DATE_START.test(raw) ||                   // "4th November", "November 4"
      /^\d{4}\s*[-–]/.test(raw) ||             // ISO date start
      SECTION_HEADER.test(raw) ||
      /^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s/i.test(raw) || // day-of-week headers
      /^(?:breakfast|lunch|dinner|brunch|meet\b|depart\b|arrive\b|transfer\b|check.?in\b|check.?out\b|access\b|free\s+time)\b/i.test(raw) || // event-starter words
      /^\d{1,2}[.:]\d{2}\s*(?:am|pm)?/i.test(raw) || // starts with time
      /^\d{3,4}(?:hrs?|am|pm)/i.test(raw);              // starts with military time (inc. concatenated like "1930hrsPrivate")
    // Merge if clearly a continuation: starts with lowercase, OR previous line
    // ended mid-sentence (no terminating punctuation) and this isn't a new block.
    // Never merge into date-only headers like "07 NOV" or very short lines.
    const prevLine = lines[lines.length - 1] ?? "";
    const prevIsDateOnly = /^\d{1,2}\s+[A-Z]{3}\s*$/.test(prevLine.trim());
    const prevEndsMidSentence = prevLine.length > 10 && !prevIsDateOnly && !/[.!?:)\]]$/.test(prevLine.trimEnd());
    // Don't merge short lines that look like person names (2-4 capitalized words, under 40 chars)
    const looksLikeName = (s: string) => s.length < 40 && /^[A-Z][a-z]/.test(s) && s.split(/\s+/).length <= 4 && s.split(/\s+/).every(w => /^[A-Z(]/.test(w));
    const prevIsName = looksLikeName(prevLine.trim());
    const currIsName = looksLikeName(raw);
    if (!isNewBlock && lines.length > 0 && !prevIsName && !currIsName && (/^[a-z]/.test(raw) || prevEndsMidSentence)) {
      lines[lines.length - 1] += " " + raw;
    } else {
      lines.push(raw);
    }
  }

  // Pre-process: split concatenated military time + text ("1930hrsPrivate transfer" → "1930hrs Private transfer")
  // and fix 3-digit time typos ("110hrs" → "1100hrs")
  for (let i = 0; i < lines.length; i++) {
    lines[i] = lines[i]
      .replace(/^(\d{3})(hrs?)\b/i, (_m, d, s) => `${d}0${s}`)
      .replace(/(\d{3,4}hrs?)([A-Z])/g, "$1 $2")
      .replace(/\b(ETA|ETD)(\d{3,4})/gi, "$1 $2");
  }

  // Trip name: first meaningful line that looks like a title (short, not starting
  // with a common event sentence opener). If nothing fits, build from destinations.
  const SENTENCE_OPENER = /^(meet |arrive |depart|breakfast|lunch|dinner|overnight|following|wake |after |single |twin |double |emergency|rooming|accommodation|notes?|james |pollmans|leopard|kenya|tanzania|\d+\s+passengers?)/i;
  // Skip booking metadata lines - "Proposal to:", "Booking Code:", "Printed Date:", etc.
  const BOOKING_META = /^(proposal\s+to|booking\s+code|printed\s+date|invoice|quotation|ref(?:erence)?[:\s#]|passenger\s+detail|flight\s+detail|guide\s+contact|travel\s+itinerary|tour\s+costs?|rates?\s+&?\s*conditions?|terms?\s+&?\s*conditions?|our\s+services|subject|note\b|price\s+in)/i;
  let nameLine = lines.find(l =>
    l.length > 5 && l.length < 80 && !/^\d/.test(l) && !SENTENCE_OPENER.test(l) && !BOOKING_META.test(l) && !/\|/.test(l)
  ) ?? "";
  if (!nameLine) {
    // Build from destination keywords found in the text
    const places: string[] = [];
    const placeRe = /(?:to|in|at)\s+((?:Masai\s+)?Mara|Zanzibar|Nairobi|Kenya|Tanzania|Serengeti|Kilimanjaro|Amboseli|Mombasa|Dar\s+es\s+Salaam|Arusha|Ngorongoro|Diani)/gi;
    let pm; while ((pm = placeRe.exec(text)) !== null) {
      const p = pm[1]; if (!places.some(x => x.toLowerCase() === p.toLowerCase())) places.push(p);
    }
    nameLine = places.length > 0 ? `Trip to ${places.slice(0, 3).join(" & ")}` : "Imported Trip";
  }

  // Attendees: parse "Attendees:" section - collect names listed one per line below it
  let attendees = "Imported Group";
  let paxCount = 0;
  const parsedTravelerNames: string[] = [];
  const attendeesIdx = lines.findIndex(l => /^attendees?:?\s*$/i.test(l));
  // "Passenger Detail" section: "Ms Kizemaria Henry (Group Leader)", "Mr James Jones"
  const passengerIdx = lines.findIndex(l => /^passenger\s+details?\s*$/i.test(l));
  // Rooming list format: "Single David Whittaker", "Twin Jamie Foskin & Adam Fransham"
  const roomingIdx = lines.findIndex(l => /^rooming\s+list\s*$/i.test(l));
  if (attendeesIdx >= 0) {
    const SECTION_BREAK = /^(accommodation|rooms?|single|twin|double|triple|flights?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|additional|notes?|important)/i;
    for (let i = attendeesIdx + 1; i < lines.length; i++) {
      const l = lines[i];
      if (SECTION_BREAK.test(l) || /:\s*$/.test(l)) break;
      const name = l.replace(/\(.*?\)/g, "").trim();
      if (name.length > 2 && name.length < 60 && /^[A-Z]/.test(name)) parsedTravelerNames.push(name);
    }
    if (parsedTravelerNames.length > 0) {
      paxCount = parsedTravelerNames.length;
      attendees = parsedTravelerNames.slice(0, 6).join(", ") + (parsedTravelerNames.length > 6 ? ` +${parsedTravelerNames.length - 6} more` : "");
    }
  } else if (passengerIdx >= 0) {
    // Lines like "Ms Kizemaria Henry (Group Leader)", "Mr James Jones (Group Leader)"
    const TITLE_RE = /^(?:mr|mrs|ms|miss|dr|prof)\.?\s+/i;
    const SECTION_BREAK = /^(flight\s+detail|guide\s+contact|travel\s+itinerary|accommodation|notes?|important)/i;
    for (let i = passengerIdx + 1; i < lines.length; i++) {
      const l = lines[i].trim();
      if (!l || SECTION_BREAK.test(l)) break;
      if (!TITLE_RE.test(l)) continue; // only lines starting with Mr/Ms/Mrs/Dr etc.
      const name = l.replace(TITLE_RE, "").replace(/\(.*?\)/g, "").replace(/,.*$/, "").trim();
      if (name.length > 2 && name.length < 60) parsedTravelerNames.push(name);
    }
    if (parsedTravelerNames.length > 0) {
      paxCount = parsedTravelerNames.length;
      attendees = parsedTravelerNames.slice(0, 6).join(", ") + (parsedTravelerNames.length > 6 ? ` +${parsedTravelerNames.length - 6} more` : "");
    }
  } else if (roomingIdx >= 0) {
    const ROOM_LINE = /^(single|twin|double|triple|quad)\s+(.+)/i;
    for (let i = roomingIdx + 1; i < lines.length; i++) {
      const l = lines[i].trim();
      if (!l || /^(emergency|contact|notes?|important)/i.test(l)) break;
      const rm = l.match(ROOM_LINE);
      if (rm) {
        // "Twin Jamie Foskin & Adam Fransham" → ["Jamie Foskin", "Adam Fransham"]
        const people = rm[2].split(/\s*[&,]\s*/);
        people.forEach(p => { const n = p.trim(); if (n.length > 2) parsedTravelerNames.push(n); });
      }
    }
    if (parsedTravelerNames.length > 0) {
      paxCount = parsedTravelerNames.length;
      attendees = parsedTravelerNames.slice(0, 6).join(", ") + (parsedTravelerNames.length > 6 ? ` +${parsedTravelerNames.length - 6} more` : "");
    }
  } else {
    // Fallback: look for pax/traveller/client keywords
    const attendeeLine = lines.find(l => /\b(pax|guest|travell?er|client|passenger|group|team)\b/i.test(l));
    if (attendeeLine) attendees = attendeeLine.replace(/^.*?:\s*/, "").slice(0, 60);
    const paxMatch = text.match(/\b(\d+)\s*(?:pax|guests?|travell?ers?|passengers?|people|persons?)\b/i);
    if (paxMatch) paxCount = parseInt(paxMatch[1]);
  }

  // First pass: find any fully-qualified year in the doc to use as fallback
  const yearMatch = text.match(/\b(20\d{2})\b/);
  const fallbackYear = yearMatch ? parseInt(yearMatch[1]) : new Date().getFullYear();

  // GDS flight strings (e.g. "QF 002J 02NOV LHRSYD 2010 0635+2") - extract structured
  // flights up-front so they aren't mis-parsed as generic lines.
  const gdsEvents: ParsedEvent[] = [];
  GDS_FLIGHT_RE.lastIndex = 0;
  {
    let m: RegExpExecArray | null;
    while ((m = GDS_FLIGHT_RE.exec(text)) !== null) {
      const [, carrier, num, , day, monCode, orig, dest, depRaw] = m;
      const mon = MONTH_CODE[monCode.toUpperCase()];
      if (!mon) continue;
      const date = `${fallbackYear}-${mon}-${day.padStart(2, "0")}`;
      const time = parseTime(depRaw);
      gdsEvents.push({
        id: `imp-gds-${Date.now()}-${gdsEvents.length}`,
        type: "flight",
        date,
        time,
        title: `${carrier}${num} - ${orig} to ${dest}`,
        location: `${orig} → ${dest}`,
      });
    }
  }

  // Dateless flight strings: "VS208 LHRICN 13:25 10:30" - carrier+number, 6-char IATA pair, two times
  // These appear in "Flight Details" sections without dates; assign start/end dates from context.
  const DATELESS_FLIGHT_RE = /\b([A-Z]{2})\s*(\d{2,4})\s+([A-Z]{3})([A-Z]{3})\s+(\d{1,2}[.:]\d{2})\s+(\d{1,2}[.:]\d{2})/g;
  {
    let m: RegExpExecArray | null;
    DATELESS_FLIGHT_RE.lastIndex = 0;
    const seenFlights = new Set(gdsEvents.map(e => e.title));
    while ((m = DATELESS_FLIGHT_RE.exec(text)) !== null) {
      const [, carrier, num, orig, dest, depRaw] = m;
      const time = parseTime(depRaw);
      const origCity = resolveFlightCity(orig);
      const destCity = resolveFlightCity(dest);
      const title = `${carrier}${num} - ${origCity} to ${destCity}`;
      if (seenFlights.has(title)) continue; // deduplicate repeated mentions
      seenFlights.add(title);
      gdsEvents.push({
        id: `imp-gds-${Date.now()}-${gdsEvents.length}`,
        type: "flight",
        date: "__DEFER__", // will be assigned after dates are collected
        time,
        title,
        location: `${origCity} → ${destCity}`,
      });
    }
  }

  // Collect all dates (with fallback year for year-less matches)
  const allDates: string[] = [];
  for (const line of lines) {
    for (const pat of DATE_PATTERNS) {
      pat.lastIndex = 0;
      const matches = line.match(pat) ?? [];
      for (const m of matches) {
        const d = parseDate(m, fallbackYear);
        if (d) allDates.push(d);
      }
    }
  }
  for (const ev of gdsEvents) { if (ev.date !== "__DEFER__") allDates.push(ev.date); }
  const uniqueDates = [...new Set(allDates)].sort();
  const start = uniqueDates[0] ?? new Date().toISOString().split("T")[0];
  const end = uniqueDates[uniqueDates.length - 1] ?? start;

  // Assign deferred flight dates: first deferred → start date, last → end date
  const deferredFlights = gdsEvents.filter(ev => ev.date === "__DEFER__");
  if (deferredFlights.length > 0) {
    deferredFlights[0].date = start;
    if (deferredFlights.length > 1) deferredFlights[deferredFlights.length - 1].date = end;
    // Fill any middle ones sequentially
    for (let i = 1; i < deferredFlights.length - 1; i++) deferredFlights[i].date = start;
  }

  // Destination: prefer "flight to X" and "arrive in X" over "transfer to [hotel]"
  // Run regex against the merged lines (no stray newlines) rather than raw text.
  const mergedText = lines.join("\n");
  let destination = "";
  const MONTH_NAMES = /^(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/;
  const HOTEL_NAMES = /^(Sarova|Norfolk|Governors|Panafric|Marjani|Regnum|Crown|Wilson)/i;
  // Common first names that appear in attendee lists / rooming - reject as destinations
  const PERSON_NAMES = /^(Adam|Alex|Alice|Andrew|Anna|Ben|Brian|Caroline|Catherine|Charles|Chris|Claire|Colin|Daniel|David|Diana|Edward|Elizabeth|Emily|Emma|Frances|Frank|Gary|George|Grace|Hannah|Harry|Helen|Henry|Hugh|Ian|Jack|James|Jamie|Jane|Jean|Jennifer|Jessica|Jim|Joan|John|Jonathan|Joseph|Julia|Karen|Kate|Keith|Kevin|Kim|Laura|Lauren|Lee|Linda|Lisa|Louise|Lucy|Luke|Margaret|Maria|Mark|Martin|Mary|Matthew|Michael|Michelle|Mike|Nancy|Nicholas|Oliver|Owen|Patricia|Patrick|Paul|Peter|Philip|Rachel|Rebecca|Richard|Robert|Roger|Rose|Ruth|Ryan|Sam|Sandra|Sarah|Scott|Sharon|Simon|Sophie|Stephen|Steven|Stuart|Susan|Thomas|Tim|Tom|Victoria|William|Zoe)\b/i;
  // Validate: not a month, not a hotel, not a person name
  const isValidDest = (s: string) =>
    !MONTH_NAMES.test(s) && !HOTEL_NAMES.test(s) && !PERSON_NAMES.test(s.split(/\s+/)[0]);
  // Try "flight to" / "arrive in" / "head to" first (higher confidence destination)
  const flightTo = mergedText.match(/\b(?:flight\s+to|arrive[sd]?\s+in|arriving\s+in|arrival\s+in|head\s+to)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+){0,2})/);
  if (flightTo && isValidDest(flightTo[1])) destination = flightTo[1].replace(/\s+City$/i, "");
  // "Day N: ... <City> Arrival/Departure" - e.g. "Day 1: 26 Apr 26 (Sun) Seoul Arrival"
  if (!destination) {
    const dayHeaderDest = mergedText.match(/\bDay\s+\d+\s*:.*?\)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+){0,2})\s+(?:Arrival|Departure)/);
    if (dayHeaderDest && isValidDest(dayHeaderDest[1])) destination = dayHeaderDest[1];
  }
  // Fall back to "transfer to" (may be a hotel, filter those out)
  if (!destination) {
    const transferTo = mergedText.match(/\b(?:transfer\s+to)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+){0,2})/);
    if (transferTo && isValidDest(transferTo[1])) destination = transferTo[1];
  }
  if (!destination) {
    const destMatch = mergedText.match(/\b(?:in|at|visiting|destination:?\s*)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+)?)/);
    if (destMatch && isValidDest(destMatch[1])) destination = destMatch[1];
  }
  // Use the trip name as a fallback source for destination
  if (!destination) {
    const nameDestMatch = nameLine.match(/(?:to|in|–|—|-)\s*([A-Z][a-z]{2,}(?:\s+[A-Z&][a-z]+){0,3})/);
    if (nameDestMatch && isValidDest(nameDestMatch[1])) destination = nameDestMatch[1];
  }
  // Clean up: strip any embedded whitespace/newlines
  destination = destination.replace(/\s+/g, " ").trim();

  // Build events
  const events: ParsedEvent[] = [];
  let currentDate = start;
  const DAY_SECTION = /^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+\d/i;
  // "Day 1: 26 Apr 26 (Sun) Seoul Arrival" - extract date from "Day N:" headers
  const DAY_N_HEADER = /^day\s+\d+\s*[:|]\s*/i;
  const SKIP_SECTION = /^(?:accommodation|single rooms?|twin rooms?|double rooms?|attendees?|passenger\s+details?|additional activities|notes?|rooming\s+list|emergency\s+contact|single\s+[A-Z]|twin\s+[A-Z]|double\s+[A-Z]|flight\s+details?|guide\s+contact|tour\s+costs?|rates?\s+&?\s*conditions?|terms?\s+&?\s*conditions?|our\s+services|visa\s+info)/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // "Day 1: 26 Apr 26 (Sun) Seoul Arrival" - extract date, then strip prefix
    if (DAY_N_HEADER.test(line)) {
      const stripped = line.replace(DAY_N_HEADER, "");
      for (const pat of DATE_PATTERNS) {
        pat.lastIndex = 0;
        const m = stripped.match(pat)?.[0];
        if (m) { const d = parseDate(m, fallbackYear); if (d) currentDate = d; }
      }
      continue; // Day headers are section dividers, not events
    }

    // Update running date from day headers like "Tuesday 21st April:"
    for (const pat of DATE_PATTERNS) {
      pat.lastIndex = 0;
      const m = line.match(pat)?.[0];
      if (m) { const d = parseDate(m, fallbackYear); if (d) currentDate = d; }
    }

    if (DAY_SECTION.test(line) || SKIP_SECTION.test(line)) continue;

    // Skip lines already captured as GDS or dateless flight strings.
    GDS_FLIGHT_RE.lastIndex = 0;
    if (GDS_FLIGHT_RE.test(line)) continue;
    DATELESS_FLIGHT_RE.lastIndex = 0;
    if (DATELESS_FLIGHT_RE.test(line)) continue;

    // Detect time: HH:MM / HH.MM (optional am/pm/md), bare "1pm"/"9am",
    // 4-digit military ("0930", "1015hrs", "1545pm"),
    // context-prefixed 4-digit ("ETD 1045", "at 0930"),
    // or 4-digit followed by flight context ("0930 departure", "1045 flight").
    const TIME_RE = /\b\d{1,2}[.:]\d{2}\s*(?:am|pm|md)?\b|\b\d{1,2}\s*(?:am|pm)\b|\b\d{4}\s*(?:hrs?|am|pm)\b|\b(?:etd|eta|at|pickup|depart(?:ing|ure|s)?|arriv(?:ing|al|e)?)\s+\d{4}\b|\b\d{4}\s+(?:depart(?:ing|ure|s)?|arriv(?:ing|al|e)?|flight)\b/i;
    const hasTime = TIME_RE.test(line);

    const hasEventKeyword = /\b(flight|fly|depart|arrive|airport|hotel|resort|check.?in|check.?out|dinner|lunch|breakfast|brunch|restaurant|bistro|caf[eé]|tour|visit|transfer|excursion|safari|cruise|museum|drive|hike|boat|bumboat|spa|golf|meeting|welcome|drinks|cocktail|experience|beach club|aquapark|camp|lodge|overnight|balloon|snorkell?ing|diving|spice|game\s*drive|bush|sunrise|sunset|inspection|site\s+inspection|lounge|gardens|hawker|buffet|eta\b|etd\b)\b/i.test(line);

    // Standalone meal lines (e.g. just "Breakfast" on its own line)
    const mealOnly = line.match(/^(breakfast|lunch|dinner|brunch)$/i);

    if (mealOnly) {
      const meal = mealOnly[1].toLowerCase();
      events.push({
        id: `imp-${Date.now()}-${events.length}`,
        type: "dining",
        date: currentDate,
        time: MEAL_DEFAULTS[meal] ?? "12:00 PM",
        title: mealOnly[1].charAt(0).toUpperCase() + mealOnly[1].slice(1).toLowerCase(),
        location: "",
      });
      continue;
    }

    if ((hasTime || hasEventKeyword) && line.length > 4 && line.length < 250) {
      const type = guessEventType(line);

      // Extract time - same alternation as detection so we grab whichever form appeared.
      const timeMatch = line.match(TIME_RE);
      let time = "";
      if (timeMatch) time = parseTime(timeMatch[0]);

      // For flights, truncate after the arrival info - don't include trailing
      // sentences about transfers, representatives, etc.
      let titleSource = line;
      if (type === "flight") {
        // Keep "Depart X ... Arrive in Y at HH:MM" but drop everything after
        // the next sentence break following "arrive"
        const arriveEnd = titleSource.match(/\barrive[sd]?\s+(?:in\s+)?[A-Za-z\s]+(?:at\s+\d{1,2}[.:]\d{2}\s*(?:am|pm)?|\d{4})\s*\.?\s*/i);
        if (arriveEnd) {
          const cutAt = (arriveEnd.index ?? 0) + arriveEnd[0].length;
          // Only truncate if there's a sentence continuation after arrival
          if (cutAt < titleSource.length - 5) titleSource = titleSource.slice(0, cutAt);
        }
      }

      // Strip leading "17:30 –" / "10.00:" / "0930 -" / "ETD 1045hrs –" prefixes,
      // then remove any remaining time mentions from the body.
      const title = titleSource
        .replace(/^(?:\d{1,2}[.:]\d{2}\s*(?:am|pm|md)?|\d{4}\s*(?:hrs?|am|pm)?|(?:etd|eta)\s+\d{4}(?:\s*hrs?)?)\s*[-–—:.]\s*/i, "")
        .replace(/\b\d{1,2}[.:]\d{2}\s*(?:am|pm|md)?\b/gi, "")
        .replace(/\b\d{1,2}\s*(?:am|pm)\b/gi, "")
        .replace(/\b\d{4}\s*(?:hrs?|am|pm)\b/gi, "")
        .replace(/\b(?:etd|eta|pickup)\s+\d{4}\b/gi, "")
        // Clean orphan prepositions left after time removal: "at .", "at on", "at for"
        // Only strip when followed by punctuation, another preposition, or end-of-string - not place names
        .replace(/\b(at|by|from)\s*[.,–—-]\s*(?=\s|$)/gi, "")
        .replace(/\b(at|by|from)\s+(?=on\b|for\b|$)/gi, "")
        // Strip "for Name, Name, Name and Name" participant lists from titles
        // Require at least 2 names (comma/&/and separated) to avoid eating "for Check-in" etc.
        .replace(/\bfor\s+[A-Z][a-z]+(?:\s*[,&]\s*[A-Z][a-z]+|\s+and\s+[A-Z][a-z]+)+\.?\s*/g, "")
        // Strip trailing "Free" / "Free of charge" cost indicators
        .replace(/\bfree\s*(?:of\s+charge)?\s*$/i, "")
        .replace(/^[\s\-–—:·.,]+/, "")
        .replace(/[\s\-–—:]+$/, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 100) || "Event";

      const titleClean = toTitleCase(title);

      // Flight-specific location: extract "ORIGIN to DESTINATION" from depart/arrive patterns
      let location = "";
      if (type === "flight") {
        // "Depart STN ... Arrive in Antalya" or "Depart AYT ... Arrive in Stansted"
        // Note: use non-i regexes for city captures to avoid matching prepositions like "at", "on"
        const rawOrigin = line.match(/\b[Dd]epart\w*\s+([A-Z]{3})\b/)?.[1]
          ?? line.match(/\b[Ff]rom\s+([A-Z]{3})\b/)?.[1]
          ?? line.match(/\b[Dd]epart\w*\s+(?:from\s+)?([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+)?)/)?.[1];
        const rawDest = line.match(/\b[Aa]rrive[sd]?\s+(?:in\s+)?([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+)?)/)?.[1]
          ?? line.match(/\bto\s+([A-Z]{3})\b/)?.[1]
          ?? line.match(/\b([A-Z]{3})\s*(?:→|->|–)\s*([A-Z]{3})\b/)?.[2];
        // Resolve IATA codes and airport names to city names for better geocoding
        const origin = rawOrigin ? resolveFlightCity(rawOrigin) : undefined;
        const dest = rawDest ? resolveFlightCity(rawDest) : undefined;
        if (origin && dest) {
          location = `${origin} to ${dest}`;
        } else if (origin) {
          location = origin;
        } else if (dest) {
          location = dest;
        }
      }
      if (!location) {
        const locMatch = line.match(/(?:\bat\b|@|,)\s+([A-Z][^,\n]{3,40})/);
        location = locMatch ? locMatch[1].trim() : "";
      }

      if (titleClean.length > 2) {
        const noteParts: string[] = [];
        for (let j = i + 1; j < lines.length && j <= i + 4; j++) {
          const next = lines[j];
          if (TIME_RE.test(next) || DAY_N_HEADER.test(next)) break;
          if (/^(?:hosted\s+by|service\s+provided\s+by|local\s+host)/i.test(next)) noteParts.push(next);
        }
        events.push({
          id: `imp-${Date.now()}-${events.length}`,
          type, date: currentDate, time: time || "TBD", title: titleClean, location,
          ...(noteParts.length > 0 ? { notes: noteParts.join(" | ") } : {}),
        });
      }
    }
  }

  const allEvents = [...gdsEvents, ...events].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return timeToMinutes(a.time) - timeToMinutes(b.time);
  });

  // ── Extract Information & Documents ──────────────────────────────────────────
  // Pull out named sections like Accommodation, Additional Activities, Notes,
  // Emergency Contact, Important Information etc. as info cards.
  const info: ParsedInfo[] = [];
  const INFO_SECTION_RE = /^(accommodation|additional\s+activit|important\s+info|emergency\s+contact|notes?\b|special\s+requirements?|what\s+to\s+(?:bring|pack)|inclusions?|exclusions?|travel\s+(?:insurance|tips)|visa\s+(?:info|requirements?)|health\s+(?:info|requirements?)|luggage|baggage|dress\s+code|weather|currency|tips?\s+&?\s*gratuities?|our\s+services)/i;
  const DAY_HEADER_RE = /^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+\d|^day\s+\d+\s*[:|]/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sectionMatch = line.match(INFO_SECTION_RE);
    if (!sectionMatch) continue;

    // Collect all lines until next section header or day header
    const titleRaw = line.replace(/:\s*$/, "").trim();
    const bodyLines: string[] = [];
    // If the title line has content after a colon, include that too
    const afterColon = line.replace(/^[^:]+:\s*/, "");
    if (afterColon !== line && afterColon.trim()) bodyLines.push(afterColon.trim());

    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j];
      // Stop at day headers, new info sections, or date-like lines
      if (DAY_HEADER_RE.test(next) || INFO_SECTION_RE.test(next) || /^attendees?\s*:?\s*$/i.test(next) || /^rooming\s+list/i.test(next)) break;
      // Stop at date patterns that start a new day
      let isDateHeader = false;
      for (const pat of DATE_PATTERNS) {
        pat.lastIndex = 0;
        if (pat.test(next) && next.length < 40) { isDateHeader = true; break; }
      }
      if (isDateHeader) break;
      bodyLines.push(next);
    }

    if (bodyLines.length > 0) {
      info.push({ title: toTitleCase(titleRaw), body: bodyLines.join("\n") });
    }
  }

  // ── Extract Organizer ────────────────────────────────────────────────────────
  // Look for "organized by", "your consultant", "contact", agent/rep details
  let organizer: ParsedOrganizer | undefined;
  const ORG_RE = /^(?:organiz(?:er|ed\s+by)|your\s+(?:consultant|agent|representative|contact)|trip\s+(?:manager|coordinator|leader)|contact\s+(?:person|details?))\s*:?\s*/i;
  const orgIdx = lines.findIndex(l => ORG_RE.test(l));
  if (orgIdx >= 0) {
    const orgLine = lines[orgIdx].replace(ORG_RE, "").trim();
    const orgName = orgLine || (orgIdx + 1 < lines.length ? lines[orgIdx + 1].trim() : "");
    if (orgName && orgName.length < 60) {
      organizer = { name: orgName };
      // Scan next few lines for email/phone/role/company
      for (let j = orgIdx + 1; j < Math.min(orgIdx + 6, lines.length); j++) {
        const l = lines[j];
        if (DAY_HEADER_RE.test(l) || INFO_SECTION_RE.test(l)) break;
        const emailMatch = l.match(/[\w.+-]+@[\w.-]+\.\w+/);
        if (emailMatch && !organizer.email) organizer.email = emailMatch[0];
        const phoneMatch = l.match(/(?:\+?\d[\d\s()-]{7,})/);
        if (phoneMatch && !organizer.phone) organizer.phone = phoneMatch[0].trim();
      }
    }
  }

  return { name: nameLine.slice(0, 80), attendees, paxCount, parsedTravelerNames, start, end, destination, events: allEvents, extractedMedia, organizer, info };
}

// ─── AI-powered parser (Claude Haiku 4.5) ────────────────────────────────────

/** The trip as the AI writes it, for the live import screen */
interface LivePartial {
  name: string;
  destination: string;
  start: string;
  end: string;
  events: Array<{ type: string; date: string; time: string; title: string }>;
}

interface AiParsedEvent {
  type: string;
  date?: string;
  time?: string;
  endTime?: string;
  title?: string;
  location?: string;
  description?: string;
  confNumber?: string;
  notes?: string;
  checkin?: string;
  checkout?: string;
  meetingPoint?: string;
  contactName?: string;
  contactPhone?: string;
}

async function parseItineraryAI(text: string, extractedMedia: ExtractedMedia[] = [], pdfDataUrl?: string, links: DocLink[] = [], onPartial?: (partial: LivePartial) => void): Promise<ParsedTrip> {
  const images = extractedMedia
    .filter(m => m.type === "image" && m.dataUrl.startsWith("data:image/"))
    .map(m => m.dataUrl);

  const idToken = await firebaseAuth().currentUser?.getIdToken().catch(() => null);
  if (!idToken) throw new Error("Sign in to use AI import");

  // When we have the original PDF, send it alone — Claude reads the document
  // natively (layout, tables, embedded images), so the extracted text/images
  // would only duplicate tokens.
  // The link list rides along as text either way: the PDF's own words don't carry the URLs.
  const linkBlock = formatLinks(links);
  const payload = pdfDataUrl
    ? { pdf: pdfDataUrl, text: linkBlock || undefined }
    : { text: [text, linkBlock].filter(Boolean).join("\n\n") || undefined, images: images.length > 0 ? images : undefined };

  const resp = await fetch("/api/parse-itinerary-stream", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const body = await resp.json().catch(() => ({}));
    throw new Error(body.error || `AI parse failed: ${resp.status}`);
  }
  // One JSON line per update while the trip is written, then the result; a plain JSON reply still works
  let data: Awaited<ReturnType<Response["json"]>>;
  if (resp.headers.get("content-type")?.includes("ndjson") && resp.body) {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffered = "";
    const handle = (line: string) => {
      if (!line.trim()) return;
      const msg = JSON.parse(line);
      if (msg.type === "partial") onPartial?.(msg.partial);
      else if (msg.type === "done") data = msg.result;
      else if (msg.type === "error") throw new Error(msg.error || "AI parse failed");
    };
    for (;;) {
      const { done, value } = await reader.read();
      buffered += decoder.decode(value, { stream: !done });
      const lines = buffered.split("\n");
      buffered = lines.pop() ?? "";
      lines.forEach(handle);
      if (done) break;
    }
    handle(buffered);
    if (!data) throw new Error("AI parse ended without a result");
  } else {
    data = await resp.json();
  }

  // Map AI response to ParsedTrip shape
  const travelers: string[] = (data.travelers ?? []).map((t: { name: string }) => t.name);
  const events: ParsedEvent[] = (data.events ?? []).map((ev: AiParsedEvent, i: number) => {
    const isHotel = ev.type === "hotel";
    const checkin = ev.checkin ?? "";
    const checkout = ev.checkout ?? "";
    const date = ev.date ?? checkin ?? "";
    // The check-in row carries the stay and its booking; only the nights after it are overnights
    const isOvernight = !!(isHotel && checkin && checkout && checkin !== checkout && date && date !== checkin);
    return {
      id: `imp-ai-${Date.now()}-${i}`,
      type: ev.type as EventType,
      date,
      // Saved 24-hour, like times typed in the workspace; "TBD" and anything unreadable stay as written
      time: parseTimeInput(ev.time) || ev.time || "TBD",
      endTime: parseTimeInput(ev.endTime) || ev.endTime || "",
      title: toTitleCase((ev.title ?? "Event").slice(0, 100)),
      location: ev.location ?? "",
      description: ev.description ?? "",
      notes: ev.notes ?? "",
      ...(typeof ev.confNumber === "string" && ev.confNumber.trim() ? { confNumber: ev.confNumber.trim() } : {}),
      ...(isHotel ? { checkin, checkout, isOvernight } : {}),
      // Who meets them and where, for transfers, when the document says
      ...(ev.type === "transfer" ? Object.fromEntries((["meetingPoint", "contactName", "contactPhone"] as const)
        .map(k => [k, typeof ev[k] === "string" ? ev[k].trim() : ""]).filter(([, v]) => v)) : {}),
    };
  });

  const organizer: ParsedOrganizer | undefined = data.organizer?.name
    ? { name: data.organizer.name, company: data.organizer.company, email: data.organizer.email, phone: data.organizer.phone }
    : undefined;

  const info: ParsedInfo[] = (data.info ?? []).map((i: Partial<ParsedInfo>) => ({
    title: toTitleCase(i.title ?? ""),
    body: i.body ?? "",
  }));

  return {
    name: (data.name ?? "Imported Trip").slice(0, 80),
    attendees: travelers.length > 0
      ? travelers.slice(0, 6).join(", ") + (travelers.length > 6 ? ` +${travelers.length - 6} more` : "")
      : "Imported Group",
    paxCount: travelers.length,
    parsedTravelerNames: travelers,
    start: data.start ?? "",
    end: data.end ?? data.start ?? "",
    destination: data.destination ?? "",
    events,
    extractedMedia,
    organizer,
    info,
  };
}

// ─── Info review card (collapsible, inline-editable) ─────────────────────────

function InfoReviewCard({ item, onChangeTitle, onChangeBody, onRemove }: {
  item: ParsedInfo;
  onChangeTitle: (v: string) => void;
  onChangeBody: (v: string) => void;
  onRemove: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const bodyPreview = item.body.split("\n").slice(0, 2).join(" ").slice(0, 120);
  const isTruncated = item.body.length > 120 || item.body.split("\n").length > 2;

  return (
    <div className="group/info bg-card">
      {/* Header row - always visible, click to expand */}
      <button
        type="button"
        onClick={() => setExpanded(p => !p)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-secondary transition-colors"
      >
        <CaretRight className={`h-3 w-3 text-muted-foreground shrink-0 transition-transform duration-200 ${expanded ? "rotate-90" : ""}`} />
        <span className="text-[13px] font-semibold text-foreground flex-1 truncate">
          {item.title || "Untitled"}
        </span>
        <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">
          {item.body.split("\n").length} line{item.body.split("\n").length !== 1 ? "s" : ""}
        </span>
      </button>

      {/* Collapsed preview - shows first 2 lines */}
      {!expanded && bodyPreview && (
        <div className="px-4 pb-3 pl-10">
          <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
            {bodyPreview}{isTruncated ? "..." : ""}
          </p>
        </div>
      )}

      {/* Expanded: full content + edit/remove actions */}
      {expanded && (
        <div className="px-4 pb-4 pl-10 space-y-3">
          {editing ? (
            <>
              <Input
                type="text"
                value={item.title}
                onChange={(e) => onChangeTitle(e.target.value)}
                className="w-full"
                placeholder="Title"
              />
              <Textarea
                value={item.body}
                onChange={(e) => onChangeBody(e.target.value)}
                rows={Math.min(Math.max(item.body.split("\n").length, 3), 10)}
                className="w-full resize-y"
                placeholder="Details..."
              />
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-[11px] font-bold text-link hover:underline"
              >
                Done editing
              </button>
            </>
          ) : (
            <>
              <p className="text-[13px] text-foreground/80 leading-relaxed whitespace-pre-wrap">
                {item.body}
              </p>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground hover:text-brand transition-colors"
                >
                  <PencilSimple className="h-3 w-3" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={onRemove}
                  className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground hover:text-red-400 transition-colors"
                >
                  <X className="h-3 w-3" />
                  Remove
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Component ─────────────────────────────────────────────────────────────────

type Step = "upload" | "extracting" | "review" | "importing" | "done";

export function ImportItineraryDialog({ open, onOpenChange, initialFile, existingTripId }: ImportItineraryDialogProps) {
  const [step, setStep] = useState<Step>("upload");
  // What the extracting screen is doing right now, so the wait is never silent.
  const [extractStage, setExtractStage] = useState<"reading" | "parsing">("reading");
  const [extractFile, setExtractFile] = useState<{ name: string; size: number } | null>(null);
  // Time-driven so the bar keeps moving through a 10-30s AI parse instead of
  // jumping to a fixed value and sitting there. Eases toward 90, never completes
  // on its own: the review step is the real 100%.
  const [extractProgress, setExtractProgress] = useState(0);
  // What the AI has written so far, shown as it arrives
  const [livePartial, setLivePartial] = useState<LivePartial | null>(null);
  const liveListRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = liveListRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [livePartial?.events.length]);
  useEffect(() => {
    if (step !== "extracting") return;
    const startedAt = Date.now();
    // Reading a file is quick (target ~2s), parsing is the long stretch (~25s).
    const ceiling = extractStage === "reading" ? 25 : 90;
    const floor = extractStage === "reading" ? 0 : 25;
    const horizon = extractStage === "reading" ? 2000 : 25000;
    const id = window.setInterval(() => {
      const t = (Date.now() - startedAt) / horizon;
      const eased = 1 - Math.exp(-2.2 * t);
      setExtractProgress(prev => Math.max(prev, floor + (ceiling - floor) * eased));
    }, 120);
    return () => window.clearInterval(id);
  }, [step, extractStage]);
  const [importProgress, setImportProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState("");
  const [parsed, setParsed] = useState<ParsedTrip | null>(null);
  const [rawText, setRawText] = useState("");
  const [editInfo, setEditInfo] = useState<ParsedInfo[]>([]);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  // Unchecked events are skipped by the import but stay in the list, so a
  // mis-parse can be excluded without losing the chance to change your mind.
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingHeader, setEditingHeader] = useState(false);
  // Trip info cards are secondary on review, so they start folded under the events
  const [infoOpen, setInfoOpen] = useState(false);
  const [uploadTab, setUploadTab] = useState<"file" | "paste">("file");
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  // Large pastes: the textarea is uncontrolled so a 50k-character paste doesn't
  // re-render this whole dialog on every keystroke. Only a boolean tracks emptiness.
  const [hasPaste, setHasPaste] = useState(false);
  const { trips, addTrip, updateTrip } = useTrips();
  const { items: savedInfo } = useSavedInfo();
  const [directoryTravelers, setDirectoryTravelers] = useDirectoryTravelers();
  const { showToast, addNotification } = useNotifications();
  const isReimport = !!existingTripId;
  const tripBackupRef = useRef<Trip | null>(null);

  // Auto-process a file dropped from the dashboard
  useEffect(() => {
    if (open && initialFile) {
      // eslint-disable-next-line react-hooks/immutability -- called after mount, once everything is declared
      handleFile(initialFile);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile]);

  const ACCEPTED = ".pdf,.docx,.pptx,.txt,.doc,.jpg,.jpeg,.png,.webp";

  const reset = () => {
    setStep("upload");
    setError("");
    setParsed(null);
    setRawText("");
    setEditInfo([]);
    setExcludedIds(new Set());
    setEditingEventId(null);
    setEditingHeader(false);
    setUploadTab("file");
    setDragging(false);
    setImportMode("merge");
  };

  const handleClose = (v: boolean) => {
    if (!v) reset();
    onOpenChange(v);
  };

  const [parserUsed, setParserUsed] = useState<"ai" | "heuristic" | null>(null);

  const processText = async (text: string, media: ExtractedMedia[] = [], pdfDataUrl?: string, links: DocLink[] = []) => {
    setRawText(text);
    setExtractStage("parsing");
    let result: ParsedTrip;

    // Try AI parser first, fall back to heuristic
    try {
      result = await parseItineraryAI(text, media, pdfDataUrl, links, setLivePartial);
      setParserUsed("ai");
      logger.log("Import", "AI parsed:", result.events.length, "events,", result.parsedTravelerNames.length, "travelers");
    } catch (aiErr) {
      logger.log("Import", "AI parser unavailable, using heuristic:", aiErr);
      result = parseItinerary(text, media);
      setParserUsed("heuristic");
    }

    // Hotels in the itinerary but no accommodation section: write the card ourselves so the phone's
    // "Where you're staying" never depends on how the document was laid out
    result.info = withAccommodation(result.info.map(i => ({ id: "", ...i })), result.events as unknown as TravelEvent[], result.start).map(i => ({ title: i.title, body: i.body }));
    logger.log("Import", "parsed info:", result.info.length, result.info.map(i => i.title), "organizer:", result.organizer);
    setParsed(result);
    setEditInfo(result.info.map(i => ({ ...i })));
    setStep("review");
  };

  const handleFile = async (file: File) => {
    setError("");
    setExtractFile({ name: file.name, size: file.size });
    setExtractStage("reading");
    setExtractProgress(0);
    setLivePartial(null);
    setStep("extracting");
    try {
      const { text, media, links } = await extractContent(file);
      // Keep the original PDF for the AI parser — it reads documents natively.
      // 20MB cap keeps the request under the AI API's size limit.
      let pdfDataUrl: string | undefined;
      if (file.name.toLowerCase().endsWith(".pdf") && file.size <= 20 * 1024 * 1024) {
        pdfDataUrl = await new Promise<string>((res, rej) => {
          const reader = new FileReader();
          reader.onload = e => res(e.target?.result as string ?? "");
          reader.onerror = rej;
          reader.readAsDataURL(file);
        }).catch(() => undefined);
      }
      if (!text.trim() && media.length === 0 && !pdfDataUrl) throw new Error("No readable text found in this file.");
      await processText(text, media, pdfDataUrl, links);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read this file.");
      setStep("upload");
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const [importError, setImportError] = useState<string | null>(null);

  const includedEvents = (parsed?.events ?? []).filter(e => !excludedIds.has(e.id));

  // Add-or-replace only means something once the trip has events. An empty trip
  // (typed in by hand, or just created) is simply filled, with no choice to make.
  const existingTrip = existingTripId ? trips.find(t => t.id === existingTripId) : undefined;
  const existingEventCount = existingTrip?.events.length ?? 0;
  const hasExisting = isReimport && existingEventCount > 0;
  // Same date + title rule the merge uses, so what the list marks as "already here" is exactly what gets skipped.
  const eventKey = (e: { date: string; title: string }) => `${e.date}|${e.title.toLowerCase().replace(/\s+/g, " ").trim()}`;
  const existingEventKeys = new Set((existingTrip?.events ?? []).map(eventKey));
  const alreadyOnTrip = (e: { date: string; title: string }) => hasExisting && existingEventKeys.has(eventKey(e));
  const duplicateCount = (parsed?.events ?? []).filter(alreadyOnTrip).length;
  const newEventCount = (parsed?.events.length ?? 0) - duplicateCount;
  const skipsDuplicates = hasExisting && importMode === "merge";
  const eventsToApply = skipsDuplicates ? includedEvents.filter(e => !alreadyOnTrip(e)) : includedEvents;
  const plural = (n: number, word: string) => `${n} ${word}${n !== 1 ? "s" : ""}`;
  const hasOtherContent = editInfo.length > 0 || (parsed?.parsedTravelerNames.length ?? 0) > 0;

  const toggleExcluded = (id: string) => setExcludedIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const patchEvent = (id: string, patch: Partial<ParsedEvent>) =>
    setParsed(p => p ? { ...p, events: p.events.map(e => e.id === id ? { ...e, ...patch } : e) } : null);

  /** Events grouped by calendar day, in date order. Undated events land last. */
  const eventsByDay = (() => {
    const groups = new Map<string, ParsedEvent[]>();
    for (const ev of parsed?.events ?? []) {
      const key = ev.date || "";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(ev);
    }
    return [...groups.entries()].sort(([a], [b]) => {
      if (!a) return 1;
      if (!b) return -1;
      return a.localeCompare(b);
    });
  })();

  const dayLabel = (iso: string) => {
    if (!iso) return "No date";
    const d = new Date(iso + "T12:00:00");
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  };

  // The replace path is confirmed by ConfirmDialog before this runs.
  const [replaceConfirmOpen, setReplaceConfirmOpen] = useState(false);
  const handleImport = async () => {
    if (!parsed) return;
    setImportError(null);
    try {
      await runImport();
    } catch (err) {
      console.error("[Import] failed:", err);
      setImportError(err instanceof Error ? err.message : "Something went wrong while importing.");
      setStep("review");
    }
  };

  const runImport = async () => {
    if (!parsed) return;
    setStep("importing");
    setImportProgress({ done: 0, total: includedEvents.length });
    // The parser rewords on every run ("Arrival & Transfer" / "Arrival and Connection"), so a plain
    // title match let near-copies through. Same day plus either a near-identical title or the same
    // real start time and type counts as the same event.
    const words = (s: string) => new Set(
      s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
        .filter(w => w.length > 2 && !["the", "and", "for", "with", "from"].includes(w)),
    );
    const similar = (a: string, b: string) => {
      const wa = words(a), wb = words(b);
      if (!wa.size || !wb.size) return a.trim().toLowerCase() === b.trim().toLowerCase();
      let shared = 0;
      for (const w of wa) if (wb.has(w)) shared++;
      return shared / Math.min(wa.size, wb.size) >= 0.6;
    };
    // "7:45 PM" and "19:45" are the same start time
    const realTime = (t?: string) => {
      const m = (t || "").trim().match(/^(\d{1,2}):(\d{2})\s*([ap]m)?$/i);
      if (!m) return "";
      let h = Number(m[1]);
      if (m[3]) { const pm = m[3].toLowerCase() === "pm"; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
      return `${String(h).padStart(2, "0")}:${m[2]}`;
    };
    // A like title alone is not enough: "Transfer to the Bush Camp" and the stay "The Bush Camp" share
    // every word. The kind of event or the start time has to agree as well, unless one has no time.
    const sameTime = (x?: string, y?: string) => !!realTime(x) && realTime(x) === realTime(y);
    const sameEvent = (a: { date: string; title: string; time?: string; type?: string }, b: typeof a) =>
      a.date === b.date && (
        // An event with no time yet can't contradict one: then the like title is enough
        (similar(a.title, b.title) && (a.type === b.type || sameTime(a.time, b.time) || !realTime(a.time) || !realTime(b.time)))
        || (sameTime(a.time, b.time) && a.type === b.type));
    const DEFAULT_COVER = "https://images.unsplash.com/photo-1488646953014-85cb44e25828?q=80&w=1600&auto=format&fit=crop";
    let coverImage = DEFAULT_COVER;
    if (parsed.destination) {
      const candidates = buildImageQueryCandidates({ title: parsed.destination, location: parsed.destination });
      candidates.push(parsed.destination + " travel");
      const { urls } = await searchImagesProgressive(candidates, 1);
      if (urls[0]) coverImage = urls[0];
    }

    // Resolve a per-event image. Throttle to 3 concurrent to stay under rate limits.
    // Each search returns a handful of photos (still one request) and every event takes the first one not
    // already on this trip, so events that fall back to the same broad search ("Bangkok") don't share a photo.
    const CACHE_KEY = STORAGE.EVENT_IMAGE_CACHE;
    let cache: Record<string, string | string[]> = {};
    try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch { /* ignore */ }
    // Replacing keeps each event's chosen photo: a document event that matches one already on the trip takes
    // its photo and framing, so only genuinely new events get a searched one. Each old photo goes to one event.
    const replacing = isReimport && importMode === "replace";
    const oldEvents = replacing ? [...(trips.find(t => t.id === existingTripId)?.events ?? [])] : [];
    const withKeptPhotos = (includedEvents as TravelEvent[]).map(ev => {
      if (ev.image) return ev;
      const i = oldEvents.findIndex(x => x.image && sameEvent(x, ev));
      if (i < 0) return ev;
      const [old] = oldEvents.splice(i, 1);
      return { ...ev, image: old.image, ...(old.imagePosition ? { imagePosition: old.imagePosition } : {}) };
    });
    const used = new Set<string>([coverImage, ...withKeptPhotos.map(e => e.image).filter((u): u is string => !!u)]);
    const resolveEventImage = async (ev: TravelEvent): Promise<string | undefined> => {
      if (ev.image) return ev.image;
      const candidates = buildImageQueryCandidates({ title: ev.title, location: ev.location, type: ev.type });
      const cacheKey = candidates.join("|");
      const cached = cache[cacheKey];
      let options = Array.isArray(cached) ? cached : [];
      if (!options.some(u => !used.has(u))) {
        const { urls, matchedQuery } = await searchImagesProgressive(candidates, 8);
        options = [...new Set([...options, ...urls])];
        // Every result already on the trip (several events at one venue): the next pages before any repeat
        for (let page = 2; matchedQuery && page <= 3 && !options.some(u => !used.has(u)); page++) {
          const more = await searchImages(matchedQuery, page, 8);
          if (!more.urls.length) break;
          options = [...new Set([...options, ...more.urls])];
        }
        if (options.length) cache[cacheKey] = options;
      }
      const url = options.find(u => !used.has(u)) ?? options[0];
      if (url) used.add(url);
      return url;
    };
    const events: TravelEvent[] = [...withKeptPhotos];
    const CONCURRENCY = 3;
    for (let i = 0; i < events.length; i += CONCURRENCY) {
      const slice = events.slice(i, i + CONCURRENCY);
      const imgs = await Promise.all(slice.map(resolveEventImage));
      imgs.forEach((url, j) => { if (url) events[i + j] = { ...events[i + j], image: url }; });
      setImportProgress({ done: Math.min(i + CONCURRENCY, events.length), total: events.length });
    }
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* quota */ }

    // Enrich flight events with live data (times, terminals, airline). One at a time: the provider refuses
    // several per second. Whatever can't be looked up is reported, so wrong times don't pass as checked.
    const notFound: string[] = [], tooFar: string[] = [], failedLookups: string[] = [];
    const LOOKUP_DAYS_AHEAD = 180;
    const enrichFlight = async (ev: TravelEvent): Promise<boolean> => {
      const num = flightNumberOf(ev).replace(/[\s-]/g, "");
      if (!num) return false;
      // Kept even if the lookup fails: logos, matching and the delay checks all go by it
      if (!ev.flightNum?.trim()) ev.flightNum = num;
      if (new Date(`${ev.date}T00:00:00Z`).getTime() - Date.now() > LOOKUP_DAYS_AHEAD * 86_400_000) { tooFar.push(num); return false; }
      try {
        const results = await lookupFlight(num, ev.date, { backup: true });
        if (results.length > 0) {
          const f = results[0];
          if (f.departTime) ev.time = f.departTime;
          if (f.arriveTime) ev.endTime = f.arriveTime;
          if (f.airline) ev.airline = f.airline;
          if (f.flightNum) ev.flightNum = f.flightNum;
          if (f.terminal) ev.terminal = f.terminal;
          if (f.arrTerminal) ev.arrTerminal = f.arrTerminal;
          if (f.durationMins > 0) ev.duration = `${Math.floor(f.durationMins / 60)}h ${f.durationMins % 60}m`;
          if (f.fromCode && f.toCode) ev.location = `${f.from || f.fromCode} to ${f.to || f.toCode}`;
          if (f.fromCode) ev.depAirport = f.fromCode;
          if (f.toCode) ev.arrAirport = f.toCode;
          if (f.depTz) ev.depTz = f.depTz;
          if (f.arrTz) ev.arrTz = f.arrTz;
          if (f.status) ev.status = f.status;
          logger.log("Import", "enriched flight:", num, "→", f.departTime, f.terminal);
        } else notFound.push(num);
      } catch { failedLookups.push(num); }
      return true;
    };
    const flightEvents = events.filter(ev => ev.type === "flight");
    for (const ev of flightEvents) {
      if (await enrichFlight(ev)) await new Promise(resolve => setTimeout(resolve, 1100));
    }
    const unchecked = [...notFound, ...failedLookups];
    if (unchecked.length) toast.warning(`Couldn't look up ${unchecked.join(", ")}. Check ${unchecked.length === 1 ? "its times" : "their times"} against your document.`);
    if (tooFar.length) toast.info(`${tooFar.join(", ")} ${tooFar.length === 1 ? "is" : "are"} over 6 months away, too far ahead to look up. Times come from your document for now.`);

    // Enrich hotel events with Google Places data (correct name, address, image). Throttle to 3 concurrent.
    const destination = parsed.destination || "";
    const enrichHotel = async (ev: TravelEvent): Promise<void> => {
      const hotelQuery = ev.title + (destination ? ` hotel ${destination}` : " hotel");
      try {
        const params = new URLSearchParams({ type: "hotels", q: hotelQuery, check_in: parsed.start || "2026-01-01", check_out: parsed.end || "2026-01-02" });
        const resp = await fetch("/api/places?" + params);
        if (!resp.ok) return;
        const data = await resp.json();
        const match = (data.hotels ?? [])[0];
        if (match && match.name) {
          ev.supplier = match.name;
          if (match.address) ev.location = match.address;
          if (match.image && !ev.image) ev.image = match.image;
          logger.log("Import", "enriched hotel:", hotelQuery, "→", match.name);
        }
      } catch { /* hotel lookup failed, keep parsed data */ }
    };
    const hotelEvents = events.filter(ev => ev.type === "hotel");
    for (let i = 0; i < hotelEvents.length; i += CONCURRENCY) {
      await Promise.all(hotelEvents.slice(i, i + CONCURRENCY).map(enrichHotel));
    }

    // Geocode event locations and store coords (biased toward trip destination)
    const locations = events.filter(ev => ev.location && !ev.locationCoords).map(ev => ev.location);
    if (locations.length > 0) {
      const { tripArea } = await import("@/services/geocode");
      // Only places on the trip: a weak match on another continent is left without a pin
      const coordMap = await geocodeMany(locations, await tripArea(parsed.destination));
      for (const ev of events) {
        if (ev.location && !ev.locationCoords && coordMap[ev.location]) {
          ev.locationCoords = coordMap[ev.location];
        }
      }
      logger.log("Import", "geocoded", Object.keys(coordMap).length, "of", locations.length, "locations");
    }

    // Convert extracted images into TripMedia entries
    const tripMedia: Trip["media"] = (parsed.extractedMedia ?? []).map((m, idx) => ({
      id: `ext-${Date.now()}-${idx}`,
      type: m.type,
      name: m.name,
      url: m.dataUrl,
      size: m.size,
      uploadedAt: new Date().toISOString(),
      uploadedBy: "Import",
    }));

    // Use the first extracted image as the cover if no Unsplash image was found
    if (coverImage === DEFAULT_COVER && tripMedia.length > 0) {
      coverImage = tripMedia[0].url;
    }

    // Match/create travelers from parsed names
    let travelerIds: string[] | undefined;
    let tripTravelers: Trip["travelers"] | undefined;
    let finalAttendees = parsed.attendees;
    let finalPaxCount = parsed.paxCount > 0 ? String(parsed.paxCount) : undefined;

    if (parsed.parsedTravelerNames.length > 0) {
      const stored = directoryTravelers;
      // Re-importing: the trip's own travellers come first, so anyone already on it keeps their ID (and with it
      // their app link and personal plans) whatever this browser's directory holds
      const onTrip = (isReimport && existingTripId ? trips.find(t => t.id === existingTripId)?.travelers : undefined) ?? [];
      const onTripIds = new Set(onTrip.map(t => t.id));
      const candidates: User[] = [
        // Their photo comes along too: a blank here wiped every headshot on the trip when it was re-imported
        ...onTrip.map(t => ({ id: t.id, name: t.name, email: t.email ?? "", role: "Traveler" as const, avatar: t.avatar ?? "", initials: t.initials, status: "Active" as const })),
        ...stored.filter(u => !onTripIds.has(u.id)),
      ];
      const result = matchOrCreateTravelers(parsed.parsedTravelerNames, candidates, onTripIds);
      travelerIds = result.travelerIds;
      tripTravelers = result.travelers;
      finalAttendees = result.attendees;
      finalPaxCount = String(result.travelerIds.length);
      if (result.newTravelers.length > 0) {
        setDirectoryTravelers(prev => [...prev, ...result.newTravelers.filter(n => !prev.some(p => p.id === n.id))]);
      }
    }

    const cleanedInfo = editInfo.filter(i => i.title.trim() || i.body.trim());
    logger.log("Import", "editInfo:", editInfo.length, "cleanedInfo:", cleanedInfo.length, "organizer:", parsed.organizer);

    if (isReimport && existingTripId) {
      const existing = trips.find(t => t.id === existingTripId);
      // Backup before any changes so we can undo
      if (existing) tripBackupRef.current = JSON.parse(JSON.stringify(existing));

      if (importMode === "merge" && existing) {
        // Merge: add new events/travelers/info alongside existing ones
        const newEvents = events.filter(e => !existing.events.some(x => sameEvent(x, e)));
        // A copy that knows more than the event already on the trip fills its gaps: a real time for "TBD",
        // an end time, a place. Nothing the organiser wrote is overwritten.
        const mergedEvents = [
          ...existing.events.map(x => {
            const copy = events.find(e => sameEvent(x, e));
            if (!copy) return x;
            const fill: Partial<TravelEvent> = {};
            if (!realTime(x.time) && realTime(copy.time)) fill.time = copy.time;
            if (!realTime(x.endTime) && realTime(copy.endTime)) fill.endTime = copy.endTime;
            if (!x.location?.trim() && copy.location?.trim()) fill.location = copy.location;
            for (const k of ["confNumber", "meetingPoint", "contactName", "contactPhone"] as const) if (!x[k]?.trim() && copy[k]?.trim()) fill[k] = copy[k];
            return Object.keys(fill).length ? { ...x, ...fill } : x;
          }),
          ...newEvents,
        ];

        const existingTravelerKeys = new Set((existing.travelers ?? []).flatMap(t => [t.id, t.name.toLowerCase()]));
        const mergedTravelers = [...(existing.travelers ?? []), ...(tripTravelers ?? []).filter(t => !existingTravelerKeys.has(t.id) && !existingTravelerKeys.has(t.name.toLowerCase()))];
        // Every ID already on the trip stays, even one whose traveller row has gone, plus the merged list's
        const mergedTravelerIds = [...new Set([...(existing.travelerIds ?? []), ...mergedTravelers.map(t => t.id)])];

        const existingInfoTitles = new Set((existing.info ?? []).map(i => i.title.toLowerCase()));
        const newInfo = cleanedInfo.filter(i => !existingInfoTitles.has(i.title.toLowerCase()));
        const mergedInfo = [...(existing.info ?? []), ...newInfo.map((item, idx) => ({ id: `info-${Date.now()}-${idx}`, ...item }))];

        const updates: Partial<Trip> = {
          events: mergedEvents,
          travelerIds: mergedTravelerIds,
          travelers: mergedTravelers,
        };
        if (mergedTravelers.length > 0) {
          updates.attendees = mergedTravelers.slice(0, 6).map(t => t.name).join(", ") + (mergedTravelers.length > 6 ? ` +${mergedTravelers.length - 6} more` : "");
          updates.paxCount = String(mergedTravelers.length);
        }
        if (mergedInfo.length > 0) updates.info = mergedInfo;
        // Fill in missing fields from parsed data without overwriting existing
        if (!existing.destination && parsed.destination) updates.destination = parsed.destination;
        if ((!existing.start || existing.start === "TBD") && parsed.start) updates.start = parsed.start;
        if ((!existing.end || existing.end === "TBD") && parsed.end) updates.end = parsed.end;
        if (!existing.organizer && parsed.organizer) updates.organizer = parsed.organizer;
        if (tripMedia.length > 0) {
          const existingMedia = existing.media || [];
          const newUrls = new Set(tripMedia.map(m => m.url));
          updates.media = [...existingMedia.filter(m => !newUrls.has(m.url)), ...tripMedia];
        }
        updateTrip(existingTripId, updates);
        showToast(`Added ${plural(newEvents.length, "new event")} to "${existing.name}"`);
        addNotification({ message: "Itinerary updated", detail: existing.name, time: "Just now", type: "success" });
      } else {
        // Replace: events, travellers and trip details come from the document; Information is merged below
        const updates: Partial<Trip> = {
          name: parsed.name,
          attendees: finalAttendees,
          paxCount: finalPaxCount,
          start: parsed.start,
          end: parsed.end,
          destination: parsed.destination,
          events,
          travelerIds: travelerIds ?? [],
          travelers: tripTravelers ?? [],
        };
        if (parsed.organizer) {
          updates.organizer = parsed.organizer;
        }
        // Replacing the itinerary never wipes Information: a card the document also has gets the document's
        // text (keeping its attachments, deadline and leader-only setting), a new section is added, and
        // every other card, hand-written ones included, stays.
        if (cleanedInfo.length > 0) {
          const key = (title: string) => title.trim().toLowerCase();
          const incoming = new Map(cleanedInfo.map(item => [key(item.title), item]));
          const kept = (existing?.info ?? []).map(card => {
            const fresh = incoming.get(key(card.title));
            return fresh ? { ...card, body: fresh.body } : card;
          });
          const have = new Set(kept.map(card => key(card.title)));
          const added = cleanedInfo.filter(item => !have.has(key(item.title)))
            .map((item, idx) => ({ id: `info-${Date.now()}-${idx}`, ...item }));
          updates.info = [...kept, ...added];
        }
        if (tripMedia.length > 0) {
          const existingMedia = existing?.media || [];
          const newUrls = new Set(tripMedia.map(m => m.url));
          updates.media = [...existingMedia.filter(m => !newUrls.has(m.url)), ...tripMedia];
        }
        updateTrip(existingTripId, updates);
        showToast(`Replaced "${parsed.name}" - ${events.length} events`);
        addNotification({ message: "Itinerary re-imported (replaced)", detail: parsed.name, time: "Just now", type: "success" });
      }
    } else {
      const trip: Trip = {
        // eslint-disable-next-line react-hooks/purity -- runs in an event handler, not during render
        id: Date.now().toString(),
        name: parsed.name,
        attendees: finalAttendees,
        paxCount: finalPaxCount,
        start: parsed.start,
        end: parsed.end,
        status: "Draft",
        destination: parsed.destination,
        image: coverImage,
        events,
        media: tripMedia.length > 0 ? tripMedia : undefined,
        travelerIds,
        travelers: tripTravelers,
        organizer: parsed.organizer,
        info: cleanedInfo.length > 0 ? cleanedInfo.map((item, idx) => ({ id: `info-${Date.now()}-${idx}`, ...item })) : undefined,
      };
      addTrip(withSavedInfo(trip, savedInfo));
      const mediaSuffix = tripMedia.length > 0 ? ` + ${tripMedia.length} media` : "";
      showToast(`Imported "${trip.name}" - ${trip.events.length} events${mediaSuffix}`);
      addNotification({ message: "Itinerary imported", detail: trip.name, time: "Just now", type: "success" });
    }
    if (isReimport && tripBackupRef.current) {
      setStep("done");
    } else {
      handleClose(false);
    }
  };

  const handleUndo = () => {
    if (!tripBackupRef.current || !existingTripId) return;
    const backup = tripBackupRef.current;
    updateTrip(existingTripId, {
      name: backup.name,
      attendees: backup.attendees,
      paxCount: backup.paxCount,
      start: backup.start,
      end: backup.end,
      destination: backup.destination,
      events: backup.events,
      travelerIds: backup.travelerIds,
      travelers: backup.travelers,
      organizer: backup.organizer,
      info: backup.info,
      media: backup.media,
    });
    tripBackupRef.current = null;
    showToast("Reverted to previous version");
    handleClose(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-3xl w-[calc(100vw-1rem)] sm:w-[calc(100vw-2rem)] max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-4rem)] flex flex-col overflow-hidden bg-card rounded-xl border border-border p-5 sm:p-6 shadow-2xl">
        <DialogHeader className="space-y-2 mb-5 sm:mb-6 text-left">
          <DialogTitle className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
            {step === "done" ? "Import complete" : "Import itinerary"}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {step === "upload" && (
              hasExisting
                ? "Upload a document. You'll see what's new before anything on the trip changes."
                : isReimport
                  ? "Fill this trip from a document. Nothing is on it yet, so there's nothing to merge or replace."
                  : "Turn a document into a trip"
            )}
            {step === "extracting" && (livePartial?.events.length ? `${plural(livePartial.events.length, "event")} found so far` : "Reading document...")}
            {step === "review" && <>
              {hasExisting
                ? `${plural(parsed?.events.length ?? 0, "event")} found, ${duplicateCount > 0 ? `${newEventCount} new and ${duplicateCount} already on this trip` : "all new"}. Choose how they go in, then untick anything wrong.`
                : `${parsed?.events.length ?? 0} events${(parsed?.extractedMedia.length ?? 0) > 0 ? ` + ${parsed!.extractedMedia.length} media` : ""} found. Untick anything that's wrong, or click it to edit.`}
              {/* Only worth a word when the AI wasn't available */}
              {parserUsed === "heuristic" && (
                <span title="Parsed on this device (AI unavailable), double-check the details" className="ml-2 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  Basic parser, check details
                </span>
              )}
            </>}
            {step === "importing" && "Matching images to events..."}
          </DialogDescription>
        </DialogHeader>

        {/* ── STEP 1: UPLOAD ── */}
        {step === "upload" && (
          <div className="space-y-4">
            {/* The trip this document lands in, so its size is in view before the file is chosen */}
            {isReimport && existingTrip && (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-background p-3">
                {existingTrip.image ? (
                  <img src={existingTrip.image} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
                ) : (
                  <div className="h-11 w-11 shrink-0 rounded-lg bg-secondary" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Importing into</p>
                  <p className="truncate text-sm font-bold text-foreground">{existingTrip.name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {(() => {
                      const fmt = (iso?: string) => { if (!iso || iso === "TBD") return null; const d = new Date(iso + "T12:00:00"); return isNaN(d.getTime()) ? null : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }); };
                      const range = fmt(existingTrip.start) && fmt(existingTrip.end) ? `${fmt(existingTrip.start)} to ${fmt(existingTrip.end)}` : null;
                      const travellerCount = existingTrip.travelers?.length ?? 0;
                      return [hasExisting ? plural(existingEventCount, "event") : "No events yet", travellerCount > 0 ? plural(travellerCount, "traveller") : null, range].filter(Boolean).join(", ");
                    })()}
                  </p>
                </div>
              </div>
            )}

            {uploadTab === "file" ? (
              <div
                role="button"
                tabIndex={0}
                aria-label="Upload an itinerary file"
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInputRef.current?.click(); } }}
                onDrop={e => { setDragging(false); handleDrop(e); }}
                onDragOver={e => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                className={`group cursor-pointer outline-none focus-visible:border-foreground/40 flex flex-col items-center justify-center gap-4 px-6 py-10 border border-dashed rounded-xl transition-colors ${
                  dragging
                    ? "border-foreground/40 bg-secondary"
                    : "border-border bg-secondary/40 hover:bg-secondary/70 hover:border-foreground/25"
                }`}
              >
                <div className="h-12 w-12 rounded-full bg-card border border-border shadow-sm flex items-center justify-center transition-transform group-hover:-translate-y-0.5" aria-hidden="true">
                  <Upload className="h-5 w-5 text-foreground" />
                </div>
                <div className="text-center">
                  <p className="text-base font-semibold text-foreground tracking-tight">
                    {dragging ? "Drop it here" : "Drop your itinerary here"}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">or click to choose a file, up to 20MB</p>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5" aria-hidden="true">
                  {["PDF", "Word", "PowerPoint", "Text", "Image"].map(kind => (
                    <span key={kind} className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{kind}</span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <Label htmlFor="import-paste" className="sr-only">Paste itinerary text</Label>
                <Textarea
                  id="import-paste"
                  placeholder="Paste the itinerary from an email or a document. Dates, flights, hotels and activities are picked out for you."
                  className="w-full field-sizing-fixed h-[220px] sm:h-[260px] max-h-[40dvh] resize-none overflow-y-auto text-sm leading-relaxed focus-visible:ring-0 focus-visible:border-foreground/30"
                  ref={pasteRef}
                  defaultValue={rawText}
                  onChange={e => {
                    const filled = e.target.value.trim().length > 0;
                    setHasPaste(prev => (prev === filled ? prev : filled));
                  }}
                  autoFocus
                />
                <Button
                  onClick={async () => {
                    const text = pasteRef.current?.value ?? "";
                    if (!text.trim()) return;
                    setError("");
                    setExtractFile(null);
                    setExtractStage("parsing");
                    setExtractProgress(0);
                    setLivePartial(null);
                    setStep("extracting");
                    try {
                      await processText(text);
                    } catch (e) {
                      setError(e instanceof Error ? e.message : "Could not parse this text.");
                      setStep("upload");
                    }
                  }}
                  disabled={!hasPaste}
                  className="w-full h-10 rounded-xl font-semibold"
                >
                  Build itinerary <CaretRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setUploadTab(uploadTab === "file" ? "paste" : "file")}
              className="mx-auto block text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {uploadTab === "file" ? "Or paste the text instead" : "Upload a file instead"}
            </button>

            {createPortal(
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED}
                onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
                style={{ position: "fixed", top: -9999, left: -9999, width: 1, height: 1, opacity: 0 }}
              />,
              document.body
            )}

            {error && (
              <div className="flex items-center gap-3 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-xl">
                <WarningCircle className="h-4 w-4 text-red-400 shrink-0" />
                <p className="text-xs font-bold text-red-400">{error}</p>
              </div>
            )}

            {hasExisting ? (
              <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-[11px] text-muted-foreground text-center">
                <span>Next you'll review what was found, then pick</span>
                <span className="rounded-md bg-secondary px-1.5 py-0.5 font-semibold text-foreground">Add what's new</span>
                <span>or</span>
                <span className="rounded-md bg-secondary px-1.5 py-0.5 font-semibold text-foreground">Start over</span>
              </p>
            ) : (
              <p className="text-[11px] text-muted-foreground text-center">
                Everything is parsed into a draft you review before anything is saved.
              </p>
            )}
          </div>
        )}

        {/* ── STEP 2: EXTRACTING ── the trip takes shape as the AI writes it */}
        {step === "extracting" && (() => {
          const live = livePartial;
          const at = (iso: string) => new Date(iso + "T12:00:00");
          const valid = (iso?: string) => !!iso && !isNaN(at(iso).getTime());
          const dayIndex = (iso: string) => (live && valid(live.start) && valid(iso) ? Math.round((at(iso).getTime() - at(live.start).getTime()) / 86_400_000) : -1);
          const totalDays = live && valid(live.end) ? Math.max(1, dayIndex(live.end) + 1) : 0;
          const events = live?.events ?? [];
          const currentDay = totalDays && events.length ? Math.min(totalDays, Math.max(1, dayIndex(events[events.length - 1].date) + 1)) : 0;
          const progress = currentDay ? (currentDay / totalDays) * 95 : extractProgress * 0.35;
          const days: Array<[string, typeof events]> = [];
          for (const ev of events) {
            const group = days[days.length - 1];
            if (group && group[0] === ev.date) group[1].push(ev);
            else days.push([ev.date, [ev]]);
          }
          const shortDay = (iso: string) => (valid(iso) ? at(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "No date");
          const range = live && valid(live.start) && valid(live.end)
            ? `${at(live.start).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} to ${at(live.end).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
            : "";
          const status = events.length ? "Your trip is taking shape" : extractStage === "reading" ? "Opening your document" : "Reading your itinerary";
          return (
            <div className="max-w-xl mx-auto w-full py-2" role="status" aria-live="polite">
              <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{status}</p>
                {live?.name ? (
                  <p className="mt-2 text-xl font-bold tracking-tight text-foreground truncate">{live.name}</p>
                ) : (
                  <div className="mt-2.5 h-6 w-56 max-w-full rounded-md bg-secondary animate-pulse" />
                )}
                {range || live?.destination ? (
                  <p className="mt-1 text-sm text-muted-foreground truncate">{[range, live?.destination].filter(Boolean).join(", ")}</p>
                ) : (
                  <div className="mt-2 h-4 w-40 max-w-full rounded-md bg-secondary animate-pulse" />
                )}
                <div className="mt-5 flex items-center gap-3">
                  <Progress value={progress} className="h-1.5 flex-1" />
                  <span className="text-xs font-medium text-muted-foreground tabular-nums shrink-0">
                    {currentDay ? `Day ${currentDay} of ${totalDays}` : <Spinner className="size-3.5" />}
                  </span>
                </div>
              </div>

              <ol ref={liveListRef} className="mt-6 max-h-[340px] overflow-y-auto pr-1 -mr-1 pt-1 [mask-image:linear-gradient(to_bottom,transparent,black_16px)]">
                {days.map(([date, evs]) => (
                  <li key={date || "undated"} className="mb-4 last:mb-0">
                    <div className="flex items-center gap-3 mb-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{shortDay(date)}</p>
                      <div className="h-px flex-1 bg-border" />
                    </div>
                    <ul>
                      {evs.map((ev, i) => {
                        const type = (ev.type in EVENT_TYPE_ICONS ? ev.type : "activity") as EventType;
                        const Icon = EVENT_TYPE_ICONS[type];
                        return (
                          <motion.li
                            key={`${date}-${i}`}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.25, ease: "easeOut" }}
                            className="relative flex items-center gap-3 py-1.5 pl-11 min-h-[44px]"
                          >
                            {/* The timeline: a line runs through each day's icons */}
                            <span aria-hidden="true" className="absolute left-4 top-0 bottom-0 w-px bg-border" />
                            <span className="absolute left-0 h-8 w-8 rounded-full border border-border bg-card flex items-center justify-center">
                              <Icon className={`h-4 w-4 ${EVENT_TEXT_COLORS[type]}`} />
                            </span>
                            <span className="flex-1 min-w-0 truncate text-sm font-medium text-foreground">{toTitleCase(ev.title)}</span>
                            {ev.time && ev.time !== "TBD" && (
                              <span className="text-xs font-semibold text-link tabular-nums shrink-0">{ev.time}</span>
                            )}
                          </motion.li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
                {/* What comes next: skeleton rows before the first event, then the one being written */}
                {(events.length ? [0] : [0, 1, 2]).map(n => (
                  <li key={`next-${n}`} className="relative flex items-center gap-3 py-1.5 pl-11 min-h-[44px]">
                    <span className="absolute left-0 h-8 w-8 rounded-full border border-dashed border-border flex items-center justify-center">
                      {n === 0 && <Spinner className="size-3.5 text-muted-foreground" />}
                    </span>
                    {events.length ? (
                      <span className="text-sm text-muted-foreground">Reading the next part</span>
                    ) : (
                      <div className="h-4 rounded-md bg-secondary animate-pulse" style={{ width: `${[62, 48, 55][n]}%` }} />
                    )}
                  </li>
                ))}
              </ol>

              <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4 text-[11px] text-muted-foreground">
                <span className="flex min-w-0 items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{extractFile ? `${extractFile.name}, ${formatBytes(extractFile.size)}` : "Pasted text"}</span>
                </span>
                <span className="shrink-0">You'll review everything before it's saved</span>
              </div>
            </div>
          );
        })()}

        {step === "importing" && (
          <div className="flex flex-col items-center justify-center py-16 gap-4">
            <Spinner className="size-10 text-brand" />
            <p className="text-sm font-bold tracking-tight text-muted-foreground">
              Matching images {importProgress.done}/{importProgress.total}
            </p>
            <Progress
              value={importProgress.total ? (importProgress.done / importProgress.total) * 100 : 0}
              className="w-64"
            />
            <p className="text-[11px] text-muted-foreground">This can take a minute for large itineraries.</p>
            <Button variant="ghost" onClick={() => handleClose(false)} className="rounded-xl h-9 px-4 text-xs font-medium text-muted-foreground">
              Close
            </Button>
          </div>
        )}

        {/* ── STEP 3: REVIEW ── */}
        {step === "review" && parsed && (
          <div className="flex flex-col min-h-0 flex-auto">
          <div className="space-y-5 overflow-y-auto flex-auto min-h-0 pr-1 -mr-1">
            {/* Add or replace, chosen with the real counts in view. Only shown once the trip has events. */}
            {hasExisting && (
              <div role="radiogroup" aria-label="How the document goes into this trip" className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {([
                  { value: "merge", title: `Add the ${plural(newEventCount, "new event")}`, body: `Your ${plural(existingEventCount, "event")} stay as they are` },
                  { value: "replace", title: `Replace all ${existingEventCount} with these ${includedEvents.length}`, body: "Photos and trip info stay, undo available once" },
                ] as const).map(opt => {
                  const selected = importMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setImportMode(opt.value)}
                      className={`flex items-center gap-3 rounded-xl border-2 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${selected ? "border-brand bg-brand/5" : "border-border bg-card hover:border-brand/40"}`}
                    >
                      <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center ${selected ? "border-brand" : "border-muted-foreground/50"}`}>
                        {selected && <span className="h-2 w-2 rounded-full bg-brand" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-foreground leading-snug">{opt.title}</span>
                        <span className="block text-[11px] text-muted-foreground mt-0.5">{opt.body}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Trip summary: the same card the live build filled in, now complete */}
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Ready to import</p>
                <button onClick={() => { setStep("upload"); setHasPaste(rawText.trim().length > 0); }} className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
                  Start again
                </button>
              </div>
              <div className="mt-2 space-y-4">
                {/* Trip name, destination and dates — all correctable here */}
                {editingHeader ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="import-trip-name" className="text-[11px] font-medium text-muted-foreground">Trip name</Label>
                      <Input
                        id="import-trip-name"
                        value={parsed.name}
                        onChange={e => setParsed(p => p ? { ...p, name: e.target.value } : null)}
                        className="w-full font-bold"
                        autoFocus
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="import-trip-dest" className="text-[11px] font-medium text-muted-foreground">Destination</Label>
                      <Input
                        id="import-trip-dest"
                        value={parsed.destination}
                        onChange={e => setParsed(p => p ? { ...p, destination: e.target.value } : null)}
                        className="w-full"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="import-trip-start" className="text-[11px] font-medium text-muted-foreground">Start</Label>
                        <Input id="import-trip-start" type="date" value={parsed.start} onChange={e => setParsed(p => p ? { ...p, start: e.target.value } : null)} className="w-full" />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="import-trip-end" className="text-[11px] font-medium text-muted-foreground">End</Label>
                        <Input id="import-trip-end" type="date" value={parsed.end} onChange={e => setParsed(p => p ? { ...p, end: e.target.value } : null)} className="w-full" />
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setEditingHeader(false)} className="uppercase tracking-wider text-[10px] font-bold">Done</Button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-xl font-bold tracking-tight text-foreground leading-tight">
                        {parsed.name}
                      </h3>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Edit trip name, destination and dates"
                        onClick={() => setEditingHeader(true)}
                        className="shrink-0 text-muted-foreground hover:text-brand"
                      >
                        <PencilSimple className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    <p className="-mt-2 text-sm text-muted-foreground">
                      {(() => {
                        const fmt = (iso: string, year = false) => {
                          const d = new Date(iso + "T12:00:00");
                          return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
                        };
                        const range = fmt(parsed.start) && fmt(parsed.end, true) ? `${fmt(parsed.start)} to ${fmt(parsed.end, true)}` : "";
                        return [range, parsed.destination].filter(Boolean).join(", ");
                      })()}
                    </p>
                  </>
                )}

                {/* Travellers: a row of initials and the names, not a wall of chips */}
                {parsed.parsedTravelerNames.length > 0 && (
                  <div className="flex items-center gap-3 border-t border-border pt-4">
                    <div className="flex -space-x-2 shrink-0" aria-hidden="true">
                      {parsed.parsedTravelerNames.slice(0, 5).map((name, i) => (
                        <span key={i} className="h-8 w-8 rounded-full border-2 border-card bg-secondary flex items-center justify-center text-[10px] font-semibold text-foreground">
                          {name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase()}
                        </span>
                      ))}
                    </div>
                    <p className="min-w-0 text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{plural(parsed.parsedTravelerNames.length, "traveller")}</span>
                      {" "}
                      <span className="line-clamp-1">{parsed.parsedTravelerNames.join(", ")}</span>
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Events, grouped by day. Unchecked rows are skipped, not deleted. */}
            {parsed.events.length > 0 ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {skipsDuplicates
                      ? `${eventsToApply.length} of ${newEventCount} new selected${duplicateCount > 0 ? `, ${duplicateCount} already on this trip skipped` : ""}`
                      : `${includedEvents.length} of ${parsed.events.length} selected`}
                  </p>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => setExcludedIds(prev =>
                      prev.size > 0 ? new Set() : new Set(parsed.events.map(e => e.id))
                    )}
                    className="text-xs font-medium text-muted-foreground hover:text-brand"
                  >
                    {excludedIds.size > 0 ? "Select all" : "Select none"}
                  </Button>
                </div>

                {eventsByDay.map(([date, dayEvents]) => (
                  <div key={date || "undated"}>
                    <div className="flex items-center gap-3 mb-1">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                        {dayLabel(date)}
                      </p>
                      <div className="h-px flex-1 bg-border" />
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {plural(dayEvents.length, "event")}
                      </span>
                    </div>

                    {dayEvents.map(ev => {
                      const Icon = EVENT_TYPE_ICONS[ev.type];
                      const excluded = excludedIds.has(ev.id);
                      const onTrip = alreadyOnTrip(ev);
                      // In add mode a duplicate is skipped whatever its checkbox says, so the row shows it as out
                      const dup = skipsDuplicates && onTrip;
                      const editing = editingEventId === ev.id;
                      return (
                        <div
                          key={ev.id}
                          className={`rounded-xl transition-colors ${
                            editing ? "border border-border bg-card shadow-sm my-1" : "hover:bg-secondary/50"
                          } ${(excluded || dup) && !editing ? "opacity-45" : ""}`}
                        >
                          <div className="group flex items-center gap-3 px-2 py-2">
                            <Checkbox
                              checked={!excluded && !dup}
                              disabled={dup}
                              onCheckedChange={() => toggleExcluded(ev.id)}
                              aria-label={dup ? `${ev.title}, already on this trip` : `Include ${ev.title}`}
                              className="shrink-0"
                            />
                            <div className={`h-8 w-8 rounded-full bg-card border border-border flex items-center justify-center shrink-0 ${EVENT_TYPE_COLORS[ev.type]}`}>
                              <Icon className="h-4 w-4" />
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditingEventId(editing ? null : ev.id)}
                              aria-expanded={editing}
                              className="flex-1 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-md"
                            >
                              <p className={`text-sm font-medium text-foreground line-clamp-1 leading-snug ${excluded ? "line-through" : ""}`}>
                                {ev.title}
                              </p>
                              {hasExisting && duplicateCount > 0 && (
                                <span className={`mt-1 inline-block rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${onTrip ? "bg-secondary text-muted-foreground" : "bg-brand/10 text-brand"}`}>
                                  {onTrip ? "Already on this trip" : "New"}
                                </span>
                              )}
                              {ev.location && <p className="text-xs text-muted-foreground mt-0.5 truncate">{ev.location}</p>}
                            </button>
                            <span className={`text-xs font-semibold tabular-nums shrink-0 ${ev.time && ev.time !== "TBD" ? "text-link" : "text-muted-foreground"}`}>
                              {ev.time && ev.time !== "TBD" ? ev.time : "No time"}
                            </span>
                            <div className="flex items-center shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                              <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label={editing ? `Stop editing ${ev.title}` : `Edit ${ev.title}`}
                                onClick={() => setEditingEventId(editing ? null : ev.id)}
                                className={editing ? "text-brand" : "text-muted-foreground hover:text-brand"}
                              >
                                <PencilSimple className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label={`Remove ${ev.title}`}
                                onClick={() => {
                                  setParsed(p => p ? { ...p, events: p.events.filter(e => e.id !== ev.id) } : null);
                                  if (editingEventId === ev.id) setEditingEventId(null);
                                }}
                                className="text-muted-foreground hover:text-red-400"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>

                          {editing && (
                            <div className="border-t border-border p-3 space-y-3">
                              <div className="space-y-1.5">
                                <Label htmlFor={`ev-title-${ev.id}`} className="text-[11px] font-medium text-muted-foreground">Title</Label>
                                <Input id={`ev-title-${ev.id}`} value={ev.title} onChange={e => patchEvent(ev.id, { title: e.target.value })} className="w-full font-bold" autoFocus />
                              </div>
                              <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                  <Label htmlFor={`ev-date-${ev.id}`} className="text-[11px] font-medium text-muted-foreground">Date</Label>
                                  <Input id={`ev-date-${ev.id}`} type="date" value={ev.date} onChange={e => patchEvent(ev.id, { date: e.target.value })} className="w-full" />
                                </div>
                                <div className="space-y-1.5">
                                  <Label htmlFor={`ev-time-${ev.id}`} className="text-[11px] font-medium text-muted-foreground">Time</Label>
                                  <Input id={`ev-time-${ev.id}`} value={ev.time} onChange={e => patchEvent(ev.id, { time: e.target.value })} placeholder="e.g. 10:30 AM" className="w-full" />
                                </div>
                              </div>
                              <div className="space-y-1.5">
                                <Label htmlFor={`ev-loc-${ev.id}`} className="text-[11px] font-medium text-muted-foreground">Location</Label>
                                <Input id={`ev-loc-${ev.id}`} value={ev.location} onChange={e => patchEvent(ev.id, { location: e.target.value })} className="w-full" />
                              </div>
                              <Button size="sm" variant="outline" onClick={() => setEditingEventId(null)} className="uppercase tracking-wider text-[10px] font-bold">Done</Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <Empty className="border border-dashed border-border rounded-xl bg-background py-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <WarningCircle className="h-5 w-5 text-amber-400" />
                  </EmptyMedia>
                  <EmptyTitle className="text-xs font-medium text-muted-foreground">No events detected</EmptyTitle>
                  <EmptyDescription className="text-[10px] max-w-[240px]">
                    The parser couldn't find recognisable events. The trip will be created as a blank draft.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}

            {/* Trip info from the document, folded under the events */}
            {editInfo.length > 0 && (
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setInfoOpen(o => !o)}
                  aria-expanded={infoOpen}
                  className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-secondary/50 transition-colors"
                >
                  <span className="h-8 w-8 rounded-full border border-border bg-background flex items-center justify-center shrink-0">
                    <FileText className="h-4 w-4 text-foreground" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-foreground">Trip info</span>
                    <span className="block text-xs text-muted-foreground truncate">{editInfo.map(i => i.title).filter(Boolean).join(", ")}</span>
                  </span>
                  <CaretRight className={`h-4 w-4 text-muted-foreground shrink-0 transition-transform ${infoOpen ? "rotate-90" : ""}`} />
                </button>
                {infoOpen && (
                  <div className="border-t border-border divide-y divide-border">
                    {editInfo.map((item, i) => (
                      <InfoReviewCard
                        key={i}
                        item={item}
                        onChangeTitle={(v) => setEditInfo(prev => prev.map((it, j) => j === i ? { ...it, title: v } : it))}
                        onChangeBody={(v) => setEditInfo(prev => prev.map((it, j) => j === i ? { ...it, body: v } : it))}
                        onRemove={() => setEditInfo(prev => prev.filter((_, j) => j !== i))}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Extracted media preview */}
            {parsed.extractedMedia.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Extracted Media ({parsed.extractedMedia.length})
                </p>
                <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
                  {parsed.extractedMedia.map((m, i) => (
                    <div key={i} className="relative shrink-0 group">
                      <img
                        src={m.dataUrl}
                        alt={m.name}
                        className="h-16 w-24 object-cover rounded-lg border border-border"
                      />
                      <button
                        aria-label={`Remove ${m.name}`}
                        onClick={() => setParsed(p => p ? { ...p, extractedMedia: p.extractedMedia.filter((_, j) => j !== i) } : null)}
                        className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-black/70 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <X className="h-3 w-3 text-white" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
            <div className="shrink-0 bg-card border-t border-border mt-2 pt-4 space-y-3">
              {importError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-600 dark:text-red-400">
                  Import didn't finish: {importError}. Nothing was changed. You can try again.
                </div>
              )}
              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
                <Button variant="ghost" onClick={() => handleClose(false)} className="rounded-xl h-10 px-4 font-medium text-muted-foreground">Cancel</Button>
                {hasExisting && importMode === "replace" ? (
                  <>
                    <button
                      type="button"
                      disabled={includedEvents.length === 0}
                      onClick={() => setReplaceConfirmOpen(true)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl h-10 px-6 font-semibold bg-red-500 text-white hover:opacity-90 transition-opacity disabled:pointer-events-none disabled:opacity-50"
                    >
                      <CheckCircle className="h-4 w-4" />
                      Replace with {plural(includedEvents.length, "event")}
                    </button>
                    <ConfirmDialog
                      open={replaceConfirmOpen}
                      onOpenChange={setReplaceConfirmOpen}
                      title="Replace everything on this trip?"
                      description={`Every event, traveller and document currently on the trip is removed and replaced with the ${plural(includedEvents.length, "selected event")}. Trip info cards stay, and any the document also has get its latest text. You can undo this once, straight afterwards, but not later.`}
                      confirmLabel="Replace everything"
                      destructive
                      onConfirm={handleImport}
                    />
                  </>
                ) : (
                  <Button
                    onClick={handleImport}
                    disabled={isReimport
                      ? eventsToApply.length === 0 && !hasOtherContent
                      : parsed.events.length > 0 && includedEvents.length === 0}
                    className="rounded-xl h-10 px-6 font-semibold gap-2"
                  >
                    <CheckCircle className="h-4 w-4" />
                    {parsed.events.length === 0
                      ? (isReimport ? (hasOtherContent ? "Add details to trip" : "Nothing to import") : "Create Blank Trip")
                      : skipsDuplicates
                        ? (eventsToApply.length === 0 ? (hasOtherContent ? "Add details to trip" : "Nothing new to add") : `Add ${plural(eventsToApply.length, "event")} to trip`)
                        : `Import ${plural(includedEvents.length, "event")}`}
                    {eventsToApply.length > 0 && parsed.extractedMedia.length > 0 ? ` + ${parsed.extractedMedia.length} media` : ""}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── STEP 5: DONE (re-import with undo) ── */}
        {step === "done" && (
          <div className="flex flex-col items-center justify-center py-12 gap-5">
            <div className="h-12 w-12 rounded-xl bg-brand/10 flex items-center justify-center">
              <CheckCircle className="h-7 w-7 text-brand" />
            </div>
            <div className="text-center space-y-1">
              <p className="text-sm font-bold tracking-tight text-foreground">Trip Updated</p>
              <p className="text-xs text-muted-foreground">
                {importMode === "merge" ? "New items were added to the trip." : "Trip data was replaced."}
              </p>
            </div>
            <div className="flex gap-3">
              <Button variant="ghost" onClick={handleUndo} className="rounded-xl h-10 px-5 font-bold text-red-400 hover:bg-red-500/10 uppercase tracking-wider text-xs">
                Undo Changes
              </Button>
              <Button onClick={() => handleClose(false)} className="rounded-xl h-10 px-5 font-bold bg-primary hover:opacity-90 text-primary-foreground uppercase tracking-wider text-xs">
                Done
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
