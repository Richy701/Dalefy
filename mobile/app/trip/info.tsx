import { FormattedBody } from "@/components/ui/FormattedBody";
import { currentDocument } from "@/shared/formattedText";
import {
  View, Text, ScrollView, Pressable,
  StyleSheet, Platform, Share, Linking,
} from "react-native";
import type { ScrollViewInstance } from "react-native";
import ContextMenu from "@/components/ContextMenu";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import {
  CaretRight, Clock, Phone,
  Warning, WarningCircle, ArrowSquareOut, Paperclip, FileText,
  IdentificationCard, ShieldCheck, FirstAid, Airplane, TShirt, Users, Info, Money, Suitcase, Handshake, ListChecks, Bed, Wallet, Globe,
  type Icon,
} from "phosphor-react-native";
import { RichText } from "@/components/ui/RichText";
import { parseContacts } from "@/shared/richText";
import { useTrips } from "@/context/TripsContext";
import { useTheme } from "@/context/ThemeContext";
import { useTripRole } from "@/hooks/useTripRole";
import { T, R, S, statusTone, type ThemeColors } from "@/constants/theme";
import { EmptyState } from "@/components/ui/EmptyState";
import { useMemo, useCallback, useRef } from "react";
import type { TripInfo } from "@/shared/types";
import { openDocument } from "@/services/openDocument";
import { CachedImage } from "@/components/CachedImage";
import { CategoryDot } from "@/components/ui/CategoryDot";
import * as Haptics from "@/services/haptics";
import { PhotoBackdrop, photoPalette } from "@/components/ui/PhotoBackdrop";
import { isLiquidGlassAvailable } from "expo-glass-effect";

const NATIVE_EDGE = Platform.OS === "ios" && isLiquidGlassAvailable();
import type { TravelEvent } from "@/shared/types";
import { daysUntil } from "@/shared/tripSummary";
import { withAccommodation } from "@/shared/stays";

// Phone numbers, emails and links in organiser text are tappable; long press copies
const LinkedText = RichText;


const FACT_RE = /([A-Za-z][^.,:;()\n]{2,48}?)\s*[:(]\s*((?:£|\$|€)\s?[\d,]+(?:\.\d{2})?)/g;

/** Money amounts with the words that label them, so a cost paragraph gets a scannable row. */
function extractFacts(body: string): { label: string; amount: string }[] {
  const out: { label: string; amount: string }[] = [];
  const seen = new Set<string>();
  for (const m of body.matchAll(FACT_RE)) {
    let label = m[1].replace(/^(and|or|plus|the|a|an|includes?)\s+/i, "").trim();
    label = label.charAt(0).toUpperCase() + label.slice(1);
    const amount = m[2].replace(/\s+/g, "");
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    out.push({ label, amount });
    if (out.length === 12) break;
  }
  return out;
}

/** Sentences that carry no amount, so a cost receipt isn't repeated as prose underneath it. */
function nonMoneySentences(body: string): string {
  return body.split(/(?<=[.!?])\s+/).filter(sn => !/(?:£|\$|€)\s?\d/.test(sn)).join(" ").trim();
}

type TopicKind = "costs" | "stay" | "todo" | "contacts" | "text";

/** What a topic is about decides how it is laid out. */
function topicKind(title: string): TopicKind {
  const t = title.toLowerCase();
  if (/cost|price|budget|payment|invoice|deposit|balance/.test(t)) return "costs";
  // People and offices to ring: one row per number, a call away
  if (/contact|emergency|24\/7|24-hour|24 hour|helpline|hotline|assistance|\bteam\b/.test(t)) return "contacts";
  // A rooming note is about people, not a place to stay
  if (/rooming|things to do/.test(t)) return "text";
  if (/hotel|accommodation|room|resort|stay|lodg|camp/.test(t)) return "stay";
  if (/outstanding|to do|todo|pending|action|checklist|remaining|to sort|tbc|tba/.test(t)) return "todo";
  return "text";
}

/** The itinerary category a cost line belongs to, so it carries the same icon as on the itinerary. */
function costCategory(label: string): TravelEvent["type"] | null {
  const l = label.toLowerCase();
  if (/accommodation|hotel|resort|lodge|camp|stay|room/.test(l)) return "hotel";
  if (/flight|airfare|airline/.test(l)) return "flight";
  if (/transfer|transport|coach|car|taxi/.test(l)) return "transfer";
  if (/dinner|lunch|breakfast|meal|dining|restaurant/.test(l)) return "dining";
  if (/tour|activity|excursion|experience|ticket/.test(l)) return "activity";
  return null;
}

/** The hotel event a stay line talks about, for its photo. */
function matchHotel(name: string, events: TravelEvent[]): TravelEvent | undefined {
  const key = name.toLowerCase().split(/\s+/).slice(0, 2).join(" ");
  return events.find(e => e.type === "hotel" && e.image && (e.title.toLowerCase().includes(key) || (e.location ?? "").toLowerCase().includes(key)));
}

/** The icon already says what kind of cost it is, so the label doesn't need to. */
function shortCostLabel(label: string): string {
  return label.replace(/\s+(accommodation|hotel stay|stay|hotel)$/i, "").trim() || label;
}

/** Shorthand in brackets that the sentence already spells out: (comp), (TBA), (TBC). */
function dropShorthand(text: string): string {
  return text.replace(/\s*\((?:comp|tba|tbc|tbd|n\/a)\)/gi, "").replace(/\s{2,}/g, " ").trim();
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** "…, 8–10 Nov (2 nights, …)" -> the date range, a night count, and the details without them. */
function stayDates(detail: string): { range: string; nights: number | null; rest: string } {
  const m = detail.match(/(\d{1,2})\s*[–-]\s*(\d{1,2})\s+([A-Za-z]{3})[a-z]*/);
  if (!m) return { range: "", nights: null, rest: detail };
  const from = Number(m[1]), to = Number(m[2]);
  const nights = MONTHS[m[3].toLowerCase()] !== undefined && to > from ? to - from : null;
  // The night count is shown with the dates, so it comes out of the detail wherever it was written
  const rest = detail.replace(m[0], "").replace(/\(\s*\d+\s+nights?,?\s*/i, "(").replace(/,?\s*\b\d+\s+nights?\b/i, "").replace(/\(\s*\)/g, "")
    .replace(/,\s*,/g, ",").replace(/,\s*\(/g, " (").replace(/\s{2,}/g, " ").replace(/[,\s]+$/, "").replace(/^[,\s]+/, "").trim();
  return { range: `${m[1]}–${m[2]} ${m[3]}`, nights, rest };
}

/** The itinerary event a line talks about ("Phuket entertainment…" -> "Phuket Entertainment – Details TBC"). */
function matchEvent(line: string, events: TravelEvent[], type?: TravelEvent["type"]): TravelEvent | undefined {
  const l = line.toLowerCase();
  return events.find(e => {
    if (type && e.type !== type) return false;
    const key = e.title.toLowerCase().replace(/^[a-z]{2}\d+\s*[–—-]\s*/, "").split(/\s+/).slice(0, 2).join(" ");
    return key.length > 4 && l.includes(key);
  });
}

const TOPIC_HEADING: Record<TopicKind, string | null> = { costs: "Costs", stay: "Where you're staying", todo: "Still to sort", contacts: null, text: null };

/** Lines the organiser wrote, or failing that, sentences. */
function splitLines(body: string): string[] {
  const lines = body.split(/\n+/).map(l => l.trim()).filter(Boolean);
  // "Hotel A (7 Nov); Hotel B (8–10 Nov); Hotel C" on one line is a list too
  const semi = lines.length === 1 && (body.match(/;/g) ?? []).length >= 1 ? body.split(/;\s*/) : null;
  const parts = lines.length > 1 ? lines : semi ?? body.split(/(?<=[.!?])\s+(?=[A-Z])/);
  return parts.map(l => l.replace(/[.\s]+$/, "").trim()).filter(Boolean);
}

/** "Anantara Resort: 14 rooms, 7–8 Nov" -> name and details */
function splitNamed(line: string): { name: string; detail: string } {
  // The colon in "https://" is part of a link and the one in "08:35" is part of a time, not a label
  const i = line.search(/:(?!\/\/)(?!\d{2}\b)/);
  return i > 0 && i < 70 ? { name: line.slice(0, i).trim(), detail: line.slice(i + 1).trim() } : { name: line, detail: "" };
}

/** "UK passport holders: British citizens… Visa: British passport holders…" is two short notes written
 * as one paragraph. Two or more labels mid-text split it into a labelled paragraph each. */
function splitInlineLabels(text: string): { label: string; body: string }[] | null {
  // A label is a few words at the start or straight after a sentence, ending in a colon that is
  // not part of a time (08:35) or a link (https://)
  const re = /(?:^|(?<=[.!?])\s+)([A-Z][^.!?:\n]{1,40}?):(?!\/\/)(?!\d{2}\b)\s+/g;
  const hits = [...text.matchAll(re)];
  if (hits.length < 2) return null;
  const out: { label: string; body: string }[] = [];
  const lead = text.slice(0, hits[0].index).trim();
  if (lead) out.push({ label: "", body: lead });
  hits.forEach((h, i) => {
    const end = i + 1 < hits.length ? hits[i + 1].index : text.length;
    const body = text.slice((h.index ?? 0) + h[0].length, end).trim();
    if (body) out.push({ label: h[1].trim(), body });
  });
  return out.length >= 2 ? out : null;
}

/** The icon at the head of a topic's card: by layout first, then by what the title is about */
function topicIcon(title: string, kind: TopicKind): { Icon: Icon; warn: boolean } {
  const t = title.toLowerCase();
  if (/important|please note|warning|notice/.test(t)) return { Icon: WarningCircle, warn: true };
  // Insurance names a 24-hour assistance line but is about cover, not a list of people to call
  if (/insurance|medical|health|vaccin/.test(t)) return { Icon: FirstAid, warn: false };
  if (kind === "todo") return { Icon: ListChecks, warn: false };
  if (kind === "stay") return { Icon: Bed, warn: false };
  // Each contact row already carries a phone, so the heading names the people
  if (kind === "contacts") return { Icon: Users, warn: false };
  if (kind === "costs") return { Icon: Wallet, warn: false };
  if (/passport|visa|document|\bid\b/.test(t)) return { Icon: IdentificationCard, warn: false };
  if (/insurance|medical|health|vaccin/.test(t)) return { Icon: FirstAid, warn: false };
  if (/fcdo|advice|safety|security/.test(t)) return { Icon: ShieldCheck, warn: false };
  if (/flight|airport|airline|\bfly(?:ing)?\b/.test(t)) return { Icon: Airplane, warn: false };
  if (/dress|clothing|attire/.test(t)) return { Icon: TShirt, warn: false };
  if (/rooming|group|guest/.test(t)) return { Icon: Users, warn: false };
  if (/behaviour|behavior|etiquette|guideline|conduct|custom/.test(t)) return { Icon: Handshake, warn: false };
  if (/money|currency|cash|tipping/.test(t)) return { Icon: Money, warn: false };
  if (/packing|luggage|baggage/.test(t)) return { Icon: Suitcase, warn: false };
  if (/country|local|destination|culture/.test(t)) return { Icon: Globe, warn: false };
  return { Icon: Info, warn: false };
}

const ABBREVIATION = /\b(?:Dr|Mr|Mrs|Ms|Mx|St|Mt|No|Nos|Tel|approx|incl|excl|vs|etc|e\.g|i\.e|a\.m|p\.m)\.$/i;

/** Sentences as the organiser wrote them, so each fact gets its own row; "Dr. Smith" stays whole */
function sentences(text: string): string[] {
  const out: string[] = [];
  for (const piece of text.split(/(?<=[.!?])\s+(?=[A-Z(])/)) {
    const last = out[out.length - 1];
    if (last && ABBREVIATION.test(last)) out[out.length - 1] = `${last} ${piece}`;
    else out.push(piece);
  }
  return out.map(sn => sn.trim()).filter(Boolean);
}

function formatDeadlineShort(d: string): string {
  const date = new Date(d + "T12:00:00");
  if (isNaN(date.getTime())) return d;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function statusConfig(item: TripInfo, C: ThemeColors) {
  if (item.completed) return { label: "Completed", tone: statusTone("done", C) };
  if (!item.deadline) return null;
  const days = daysUntil(item.deadline);
  const date = formatDeadlineShort(item.deadline);
  if (days < 0) return { label: `Overdue · ${date}`, tone: statusTone("expired", C) };
  const label = days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due ${date}`;
  return { label, tone: statusTone(days <= 3 ? "expiring" : "upcoming", C) };
}

function hostname(url: string): string {
  try { return new URL(url).hostname; } catch { return url; }
}

export default function InfoScreen() {
  // itemId: a message from the organiser pointed here, so open on that item
  const { tripId, itemId } = useLocalSearchParams<{ tripId: string; itemId?: string }>();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const contentY = useRef(0);
  const topicPositions = useRef<Record<string, number>>({});
  const jumped = useRef(false);
  const { trips } = useTrips();
  const router = useRouter();
  const { C: themeC, isDark: themeDark } = useTheme();
  const insets = useSafeAreaInsets();
  // Like the trip page: the trip's photo, blurred, behind everything
  const coverImage = trips.find(t => t.id === tripId)?.image;
  const photoPage = !!coverImage;
  const C = useMemo(() => photoPalette(themeC, themeDark, true), [photoPage, themeC, themeDark]);
  const isDark = themeDark;
  const styles = useMemo(() => makeStyles(C, photoPage), [C, photoPage]);

  const safeBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }, [router]);

  const { isLeader } = useTripRole(tripId);
  const trip = trips.find(t => t.id === tripId);
  const infoItems = useMemo(() => {
    // No accommodation card from the document: build "Where you're staying" from the hotel events instead
    const all = withAccommodation(trip?.info ?? [], trip?.events ?? [], trip?.start ?? "");
    return isLeader ? all : all.filter(i => !i.leaderOnly);
  }, [trip?.info, trip?.events, trip?.start, isLeader]);

  // The organiser's order, as on the web page and in the email link; deadlines show on their cards
  const ordered = infoItems;
  const shortcuts = [
    { label: "Contacts", Icon: Phone, item: ordered.find(item => topicKind(item.title || "") === "contacts") },
    { label: "Documents", Icon: FileText, item: ordered.find(item => /passport|visa|document/i.test(item.title || "") || !!item.documents?.length) },
    { label: "Stays", Icon: Bed, item: ordered.find(item => topicKind(item.title || "") === "stay") },
  ].filter(shortcut => shortcut.item);
  const jumpToTopic = (id: string) => {
    const position = topicPositions.current[id];
    if (position === undefined) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, contentY.current + position - (insets.top + 56)), animated: true });
  };

  const headerOptions = (title: string) => ({
    headerShown: true,
    title,
    headerBackTitle: " ",
    headerBackButtonDisplayMode: "minimal" as const,
    headerTransparent: Platform.OS === "ios",
    ...(photoPage && NATIVE_EDGE
      ? { scrollEdgeEffects: { top: "soft" as const, bottom: "hidden" as const, left: "hidden" as const, right: "hidden" as const } }
      : { headerBlurEffect: isDark ? "systemChromeMaterialDark" as const : "systemChromeMaterialLight" as const }),
    headerTintColor: C.textPrimary,
    headerTitleStyle: { color: C.textPrimary, fontWeight: "600" as const },
    headerShadowVisible: false,
    ...(Platform.OS === "android" ? { headerStyle: { backgroundColor: C.bg } } : {}),
  });

  const shareMenu = (item: TripInfo) => ({
    actions: [
      { title: "Share", systemIcon: "square.and.arrow.up" },
      { title: "Copy Text", systemIcon: "doc.on.doc" },
    ],
    onPress: (e: { nativeEvent: { index: number } }) => {
      const text = `${item.title}\n\n${item.body ?? ""}`;
      if (e.nativeEvent.index === 0) { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); Share.share({ message: text }); }
      else if (e.nativeEvent.index === 1) {
        import("expo-clipboard").then(Clipboard => Clipboard.setStringAsync(text))
          .then(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)).catch(() => {});
      }
    },
  });

  if (!trip) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <EmptyState
            symbol="exclamationmark.circle"
            icon={<WarningCircle size={30} color={C.textSecondary} weight="duotone" />}
            tone="neutral"
            title="Trip not found"
            secondary={{ label: "Go back", onPress: safeBack }}
          />
        </View>
      </SafeAreaView>
    );
  }

  const renderTopic = (item: TripInfo) => {
    const kind = topicKind(item.title || "");
    const heading = item.title?.trim() || TOPIC_HEADING[kind] || "Information";
    const headingParts = heading.split(/\s+—\s+/);
    const headingTitle = headingParts.length === 2 ? headingParts[0] : heading;
    const headingDetail = headingParts.length === 2 ? headingParts[1] : null;
    const { Icon: TopicIcon, warn } = topicIcon(item.title || "", kind);
    const sc = statusConfig(item, C);
    const richDoc = currentDocument(item.body ?? "", item.bodyRich);
    const body = richDoc ? "" : item.body ?? "";
    const facts = kind === "costs" && body ? extractFacts(body) : [];
    const totalIdx = facts.findIndex(f => /total/i.test(f.label));
    const receipt = totalIdx >= 0 ? [...facts.filter((_, i) => i !== totalIdx), facts[totalIdx]] : facts;
    const lines = (kind === "stay" || kind === "todo") && body ? splitLines(body) : [];
    // Numbers to ring, one row each; anything else in the topic stays as text underneath
    const contacts = kind === "contacts" && body ? parseContacts(body, item.title || "Contact") : null;
    // Essentials: "Currency: Thai baht" lines become label/value rows; several separate lines become rows.
    // A single line of "QR10 LHR-DOH …; QR830 …; PG223 …" is a list written with semicolons.
    const rawLines = (kind === "text" || (kind === "contacts" && !contacts?.rows.length)) && body
      ? body.split(/\n+/).map(l => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean) : [];
    const textLines = rawLines.length === 1 && (body.match(/;/g) ?? []).length >= 2
      ? body.split(/;\s*/).map(l => l.replace(/[.\s]+$/, "").trim()).filter(Boolean) : rawLines;
    const pairs = textLines.length >= 2 && textLines.filter(l => { const n = splitNamed(l); return !!n.detail && n.name.length <= 32; }).length >= Math.ceil(textLines.length * 0.6)
      ? textLines.map(splitNamed) : [];
    const textRows = pairs.length === 0 && textLines.length >= 2 ? textLines : [];
    const prose = kind === "costs" && facts.length > 0 ? dropShorthand(nonMoneySentences(body))
      : (kind === "stay" || kind === "todo") && lines.length > 0 ? ""
      : contacts?.rows.length ? ""
      : pairs.length > 0 || textRows.length > 0 ? ""
      : body;

    return (
      <View key={item.id} onLayout={e => {
        topicPositions.current[item.id] = e.nativeEvent.layout.y;
        if (item.id === itemId && !jumped.current) {
          jumped.current = true;
          setTimeout(() => jumpToTopic(item.id), 80);
        }
      }}>
      <ContextMenu {...shareMenu(item)}>
        <View style={styles.topic}>
          <View style={styles.topicHeader}>
            <View style={[styles.topicIcon, warn && { backgroundColor: C.amberDim }]}>
              <TopicIcon size={17} color={warn ? C.amberText : C.textPrimary} weight="fill" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.headingLine}>
                <Text
                  style={styles.groupTitle}
                  accessibilityRole="header"
                  // Long-press Share and Copy, reachable from VoiceOver too
                  accessibilityActions={[{ name: "share", label: "Share" }, { name: "copy", label: "Copy text" }]}
                  onAccessibilityAction={(e) => shareMenu(item).onPress({ nativeEvent: { index: e.nativeEvent.actionName === "share" ? 0 : 1 } })}
                >{headingTitle}</Text>
                {sc ? <Text style={[styles.metaText, { color: sc.tone.text }]}>{sc.label}</Text> : null}
              </View>
              {headingDetail ? <Text style={styles.headingDetail}>{headingDetail}</Text> : null}
            </View>
          </View>

          <View style={styles.topicBody}>
          {richDoc && <View style={styles.cardText}><FormattedBody doc={richDoc} color={C.textPrimary} linkColor={C.tealText} /></View>}

          {receipt.length > 0 && (
            <View style={styles.card}>
              {totalIdx >= 0 && (
                <View style={styles.totalHero}>
                  <Text style={styles.totalLabel}>Total</Text>
                  <Text style={styles.totalValue}>{facts[totalIdx].amount}</Text>
                </View>
              )}
              {receipt.filter((_, i) => !(totalIdx >= 0 && i === receipt.length - 1)).map((f, i) => {
                const cat = costCategory(f.label);
                return (
                  <View key={f.label} style={[styles.receiptRow, (i > 0 || totalIdx >= 0) && styles.rowBorder]}>
                    {cat ? <CategoryDot palette={C} type={cat} size={28} /> : null}
                    <Text style={styles.receiptLabel} numberOfLines={2}>{cat ? shortCostLabel(f.label) : f.label}</Text>
                    <Text style={styles.receiptAmount}>{f.amount}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {lines.length > 0 && (
            <View style={styles.card}>
              {lines.map((line, i) => {
                const named = kind === "stay" ? splitNamed(line) : { name: line, detail: "" };
                // "Anantara Chiang Mai Resort (7 Nov, 1 night)": the bracket is the detail
                if (kind === "stay" && !named.detail) {
                  const m = named.name.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
                  if (m) { named.name = m[1]; named.detail = m[2]; }
                }
                const dates = kind === "stay" ? stayDates(named.detail) : null;
                const name = named.name;
                const detail = dates ? dates.rest : named.detail;
                const hotel = kind === "stay" ? matchHotel(name, trip.events) : undefined;
                // Rows open the itinerary event they describe, when there is one
                const linked = kind === "stay" ? (hotel ?? matchEvent(name, trip.events, "hotel")) : matchEvent(name, trip.events);
                return (
                  <Pressable
                    key={i}
                    disabled={!linked}
                    onPress={() => { if (!linked) return; Haptics.selectionAsync(); router.push({ pathname: "/trip/event", params: { tripId: trip.id, eventId: linked.id } }); }}
                    accessibilityRole={linked ? "button" : undefined}
                    style={({ pressed }) => [styles.listRow, kind === "todo" && { alignItems: "flex-start" }, i > 0 && styles.rowBorder, pressed && linked ? { backgroundColor: C.elevated } : null]}
                  >
                    {kind === "stay" ? (
                      hotel?.image ? <CachedImage uri={hotel.image} style={styles.stayThumb} /> : <CategoryDot palette={C} type="hotel" size={28} />
                    ) : (
                      <Clock size={18} color={C.amberText} weight="regular" style={{ marginTop: 2 }} />
                    )}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={kind === "todo" ? styles.todoText : styles.rowTitle}>{name}</Text>
                      {dates?.range ? (
                        <Text style={styles.stayRange}>{dates.range}{dates.nights ? `, ${dates.nights} night${dates.nights === 1 ? "" : "s"}` : ""}</Text>
                      ) : null}
                      {detail ? <Text style={styles.rowSub}>{detail}</Text> : null}
                    </View>
                    {linked ? <CaretRight size={14} color={C.textTertiary} weight="regular" style={{ alignSelf: "center" }} /> : null}
                  </Pressable>
                );
              })}
            </View>
          )}

          {contacts && contacts.rows.length > 0 && (
            <View style={styles.card}>
              {contacts.rows.map((row, i) => (
                <Pressable
                  key={i}
                  onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); Linking.openURL(row.phones[0].href).catch(() => {}); }}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${row.name}, ${row.phones[0].value}`}
                  style={({ pressed }) => [styles.listRow, i > 0 && styles.rowBorder, pressed && { backgroundColor: C.elevated }]}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    {/* A number with no name of its own (the topic is the name) leads with the number */}
                    {row.name !== (item.title || "Contact") ? <Text style={styles.rowTitle}>{row.name}</Text> : null}
                    <RichText text={row.phones.map(p => p.value).join(", ")} style={row.name !== (item.title || "Contact") ? styles.contactNumber : styles.contactLead} linkColor={C.tealText} selectable={false} />
                    {row.note ? <Text style={styles.rowSub}>{row.note}</Text> : null}
                  </View>
                  <View style={styles.callIcon}>
                    <Phone size={18} color={C.tealText} weight="fill" />
                  </View>
                </Pressable>
              ))}
            </View>
          )}
          {contacts && contacts.notes.length > 0 && (
            <View style={styles.contactNotes}>
              {contacts.notes.flatMap(note => sentences(note)).map((paragraph, index) => (
                <LinkedText key={index} text={paragraph} style={styles.bodyText} linkColor={C.tealText} />
              ))}
            </View>
          )}

          {pairs.length > 0 && (
            <View style={styles.card}>
              {pairs.map((pr, i) => {
                // A sentence among the "label: value" lines runs full width instead of being squeezed into the value column
                if (!pr.detail) {
                  return (
                    <View key={i} style={[styles.listRow, i > 0 && styles.rowBorder]}>
                      <LinkedText text={pr.name} style={[styles.todoText, { flex: 1 }]} linkColor={C.tealText} />
                    </View>
                  );
                }
                const stacked = /rooming/i.test(item.title || "") || pr.detail.length > 45 || pr.name.length > 22;
                const phone = /^\+?[\d\s()-]{6,}$/.test(pr.detail) ? pr.detail.replace(/[^\d+]/g, "") : null;
                return (
                  <Pressable
                    key={i}
                    disabled={!phone}
                    onPress={() => { if (!phone) return; Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); Linking.openURL(`tel:${phone}`); }}
                    accessibilityRole={phone ? "button" : undefined}
                    accessibilityLabel={phone ? `Call ${pr.name}, ${pr.detail}` : undefined}
                    style={({ pressed }) => [styles.pairRow, stacked && styles.pairRowStacked, i > 0 && styles.rowBorder, pressed && { backgroundColor: C.elevated }]}
                  >
                    <Text style={[styles.pairLabel, stacked && styles.pairLabelStacked]}>{pr.detail ? pr.name : " "}</Text>
                    {!phone && /https?:\/\//.test(pr.detail || pr.name) ? (
                      <LinkedText text={pr.detail || pr.name} style={[styles.pairValue, stacked && styles.pairValueStacked]} linkColor={C.tealText} />
                    ) : (
                      <Text style={[styles.pairValue, stacked && styles.pairValueStacked, phone && { color: C.tealText }]} selectable={!phone}>{/rooming/i.test(item.title || "") ? (pr.detail || pr.name).replace(/,\s*/g, ",\n") : pr.detail || pr.name}</Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}

          {textRows.length > 0 && (
            <View style={styles.card}>
              {textRows.map((row, i) => (
                <View key={i} style={[styles.listRow, i > 0 && styles.rowBorder]}>
                  <LinkedText text={row} style={[styles.todoText, { flex: 1 }]} linkColor={C.tealText} />
                </View>
              ))}
            </View>
          )}

          {prose && kind === "text" ? (
            // One fact per row: every sentence gets its own, and a labelled note's label sits on its first
            <View style={styles.card}>
              {(splitInlineLabels(prose) ?? [{ label: "", body: prose }])
                .flatMap(para => sentences(para.body).map((body, j) => ({ label: j === 0 ? para.label : "", body })))
                .map((row, i) => (
                  <View key={i} style={[styles.factRow, i > 0 && styles.rowBorder]}>
                    {row.label ? <Text style={styles.proseLabel}>{row.label}</Text> : null}
                    <LinkedText
                      text={row.body}
                      style={styles.factText}
                      linkColor={C.tealText}
                      stripUrls={item.actionUrl ? [item.actionUrl] : undefined}
                    />
                  </View>
                ))}
            </View>
          ) : prose ? (
            <View style={styles.cardText}>
              <LinkedText
                text={prose}
                style={styles.caption}
                linkColor={C.tealText}
                stripUrls={item.actionUrl ? [item.actionUrl] : undefined}
              />
            </View>
          ) : null}

          {item.notes?.map((note, i) => (
            <View key={i} style={[styles.noteCallout, { margin: S.sm, marginTop: i > 0 ? 0 : S.sm }]}>
              <Warning size={14} color={C.amberText} weight="fill" style={{ marginTop: 3 }} />
              <Text style={styles.noteCalloutText}>{note}</Text>
            </View>
          ))}

          {(item.actionUrl || (item.documents?.length ?? 0) > 0) && (
            <View style={styles.card}>
              {item.actionUrl && (
                <Pressable
                  onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); Linking.openURL(item.actionUrl!); }}
                  accessibilityRole="button"
                  accessibilityLabel={item.actionLabel ?? "Open link"}
                  style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: C.elevated }]}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.rowTitle, { color: C.tealText }]}>{item.actionLabel ?? "Open link"}</Text>
                    <Text style={styles.rowSub} numberOfLines={1}>{hostname(item.actionUrl)}</Text>
                  </View>
                  <ArrowSquareOut size={16} color={C.textTertiary} weight="regular" />
                </Pressable>
              )}
              {item.documents?.map((d, i) => (
                <Pressable
                  key={d.id}
                  onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openDocument(d.url, d.name).catch(() => {}); }}
                  accessibilityRole="button"
                  accessibilityLabel={`Open attachment ${d.name}`}
                  style={({ pressed }) => [styles.listRow, (i > 0 || !!item.actionUrl) && styles.rowBorder, pressed && { backgroundColor: C.elevated }]}
                >
                  <Paperclip size={16} color={C.textTertiary} weight="regular" />
                  <Text style={[styles.rowTitle, { flex: 1 }]} numberOfLines={1}>{d.name}</Text>
                  <CaretRight size={14} color={C.textTertiary} weight="regular" />
                </Pressable>
              ))}
            </View>
          )}

          {item.source ? <Text style={[styles.sourceText, styles.cardText]}>From {item.source}</Text> : null}
          </View>
        </View>
      </ContextMenu>
      </View>
    );
  };

  return (
    <View style={styles.safe}>
      {photoPage && <PhotoBackdrop dark={themeDark} uri={coverImage!} shade={themeDark ? "rgba(8,8,10,0.72)" : "rgba(247,247,249,0.72)"} />}
      <Stack.Screen options={headerOptions("Essential info")} />
      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} contentInsetAdjustmentBehavior="automatic">
        {ordered.length === 0 ? (
          <View style={{ paddingTop: S.xl }}>
            <EmptyState
              compact
              symbol="doc.text"
              icon={<FileText size={30} color={C.tealText} weight="duotone" />}
              title="Nothing here yet"
              message="Visas, money, packing and contacts appear here as soon as your organiser adds them."
            />
          </View>
        ) : (
          <View style={styles.content} onLayout={e => { contentY.current = e.nativeEvent.layout.y; }}>
            <View style={styles.intro}>
              <Text style={styles.introName} numberOfLines={2}>{trip.name}</Text>
              <Text style={styles.introSub}>Your trip essentials, all in one place</Text>
              {shortcuts.length > 0 && <View style={styles.shortcuts}>
                {shortcuts.map(({ label, Icon: ShortcutIcon, item }) => (
                  <Pressable key={label} accessibilityRole="button" accessibilityLabel={`Jump to ${label.toLowerCase()}`}
                    onPress={() => jumpToTopic(item!.id)}
                    style={({ pressed }) => [styles.shortcut, pressed && { opacity: 0.65 }]}>
                    <ShortcutIcon size={17} color={C.tealText} />
                    <Text style={styles.shortcutLabel}>{label}</Text>
                  </Pressable>
                ))}
              </View>}
            </View>
            {ordered.map(renderTopic)}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function makeStyles(C: ThemeColors, photoPage: boolean) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.bg },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },

    content: { marginTop: S.md, paddingHorizontal: S.lg, gap: S.xl },
    intro: { gap: S.xs2 },
    introName: { fontSize: T["2xl"], lineHeight: 30, fontWeight: T.bold, color: C.textPrimary, letterSpacing: -0.4 },
    introSub: { fontSize: T.sm, lineHeight: 20, color: C.textSecondary },
    shortcuts: { flexDirection: "row", gap: S.xs, marginTop: S.sm },
    shortcut: { flex: 1, minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: S.xs2, paddingHorizontal: S.xs, paddingVertical: S.sm, backgroundColor: C.elevated, borderRadius: R.md, borderWidth: 1, borderColor: C.borderLight },
    shortcutLabel: { flexShrink: 1, textAlign: "center", fontSize: T.sm, fontWeight: T.semibold, color: C.tealText },
    // Headings sit above the surfaces so long pages are easier to scan.
    topic: { gap: S.sm2 },
    topicBody: { borderRadius: R.xl, overflow: "hidden", backgroundColor: photoPage ? C.elevated : C.card, borderWidth: 1, borderColor: C.borderLight },
    headingLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: S.sm, rowGap: 4, minHeight: 26 },
    topicHeader: { flexDirection: "row", alignItems: "flex-start", gap: S.xs, paddingHorizontal: 2 },
    topicIcon: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    headingDetail: { fontSize: T.base, lineHeight: 22, color: C.textSecondary, marginTop: 2 },
    contactNotes: { paddingHorizontal: S.md, paddingTop: S.xs, paddingBottom: S.md, gap: S.sm },
    groupTitle: { flexGrow: 1, maxWidth: "100%", lineHeight: 24, fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary, letterSpacing: -0.2 },
    caption: { fontSize: T.base, color: C.textSecondary, lineHeight: 22 },

    // A group of rows inside the topic card, set off from the heading by a hairline
    card: {},
    cardText: { paddingHorizontal: S.md, paddingVertical: S.md },
    factRow: { paddingHorizontal: S.md, paddingVertical: S.sm2, gap: 2 },
    factText: { fontSize: T.base, color: C.textPrimary, lineHeight: 22 },
    listRow: {
      flexDirection: "row", alignItems: "center", gap: S.sm,
      paddingHorizontal: S.md, paddingVertical: S.sm2, minHeight: 56,
    },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    rowTitle: { fontSize: T.md, fontWeight: T.medium, color: C.textPrimary },
    rowSub: { fontSize: T.sm, lineHeight: 19, color: C.textTertiary, marginTop: 2 },
    todoText: { fontSize: T.base, color: C.textPrimary, lineHeight: 22 },
    pairRow: { flexDirection: "row", alignItems: "flex-start", gap: S.md, paddingHorizontal: S.md, paddingVertical: S.sm2 },
    pairRowStacked: { flexDirection: "column", alignItems: "stretch", gap: S.xs2, paddingVertical: S.md },
    pairLabelStacked: { width: "auto", fontSize: T.sm, fontWeight: T.semibold },
    pairValueStacked: { flex: 0, width: "100%" },
    pairLabel: { width: 112, fontSize: T.base, color: C.textTertiary, lineHeight: 22 },
    pairValue: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: T.base, color: C.textPrimary, lineHeight: 22 },

    detail: { paddingHorizontal: S.md, paddingTop: S.xs, gap: S.md },
    sourceText: { fontSize: T.sm, color: C.textTertiary },
    metaText: { maxWidth: "100%", fontSize: T.sm, fontWeight: T.medium, lineHeight: 20 },

    totalHero: { paddingHorizontal: S.md, paddingTop: S.md, paddingBottom: S.sm2 },
    totalLabel: { fontSize: T.sm, color: C.textTertiary },
    totalValue: { fontSize: T["2xl"], fontWeight: T.bold, color: C.textPrimary, fontVariant: ["tabular-nums"], letterSpacing: -0.5, marginTop: 2 },
    stayThumb: { width: 48, height: 48, borderRadius: R.sm },
    callIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.tealDim, alignItems: "center", justifyContent: "center", marginTop: 2 },
    contactNumber: { fontSize: T.base, color: C.tealText, fontVariant: ["tabular-nums"], marginTop: 2, lineHeight: 22 },
    contactLead: { fontSize: T.md, fontWeight: T.medium, color: C.tealText, fontVariant: ["tabular-nums"], lineHeight: 22 },
    stayRange: { fontSize: T.sm, fontWeight: T.medium, color: C.textSecondary, marginTop: 2 },
    receiptRow: {
      flexDirection: "row", alignItems: "center", gap: S.sm,
      paddingHorizontal: S.md, paddingVertical: S.sm2,
    },
    receiptLabel: { flex: 1, fontSize: T.base, color: C.textPrimary, lineHeight: 21 },
    receiptAmount: { fontSize: T.base, color: C.textPrimary, fontVariant: ["tabular-nums"], lineHeight: 21 },
    receiptTotal: { fontWeight: T.semibold },

    noteCallout: {
      flexDirection: "row", alignItems: "flex-start", gap: S.xs,
      padding: S.sm, borderRadius: R.lg,
      backgroundColor: C.amberDim,
    },
    noteCalloutText: { flex: 1, fontSize: T.sm, color: C.amberText, lineHeight: 20 },

    // Quiet running text: the heading leads, links and numbers carry the teal
    bodyText: { fontSize: T.base, color: C.textSecondary, lineHeight: 22 },
    proseLabel: { fontSize: T.base, fontWeight: T.medium, color: C.textPrimary, lineHeight: 22 },
  });
}
