import { BlurView } from "expo-blur";
import { IATA_CITY, routeCodes, placeToIata } from "@/shared/airportNames";
import { getDestinationTz, getAirportTz } from "@/shared/timezones";
import { LOCATION_COORDS, resolveCoords } from "@/shared/coordinates";
import { fetchCurrentWeather, type Weather } from "@/services/weather";
import { WeatherIcon } from "@/components/ui/WeatherIcon";
import { publicTripLink } from "@/shared/tripLink";
import {
  View, Text, ScrollView, Pressable, PanResponder, Modal,
  StyleSheet, RefreshControl, Platform, Share, Alert,
  Dimensions, useWindowDimensions } from "react-native";
// Native only: react-native-web (the admin's web preview) has no ActionSheetIOS export
const ActionSheetIOS: typeof import("react-native").ActionSheetIOS | null = Platform.OS === "ios" ? require("react-native").ActionSheetIOS : null;
import Animated, {
  useSharedValue, useAnimatedStyle, useAnimatedScrollHandler,
  type SharedValue, withTiming, useReducedMotion,
} from "react-native-reanimated";
import { CachedImage } from "@/components/CachedImage";
import { LinearGradient } from "expo-linear-gradient";
import { FlightCard } from "@/components/DaleEventCard";
import { ScalePress } from "@/components/ScalePress";
import { FadeIn } from "@/components/FadeIn";
import { Avatar, avatarColor } from "@/components/ui/Avatar";
import { IconCircleButton } from "@/components/ui/IconCircleButton";
import { CategoryDot } from "@/components/ui/CategoryDot";
import * as Haptics from "@/services/haptics";
import { useHiddenPhotos } from "@/services/hiddenPhotos";
import { useRouter, Link, useLocalSearchParams } from "expo-router";
import { parseTripDate } from "@/shared/dates";
import { daysUntil, destinationFlag, nextEvent as findNextEvent, inDayOrder, timeToMinutes, todayKey } from "@/shared/tripSummary";
import { useToast } from "@/context/ToastContext";
import { useState, useMemo, useCallback, useEffect } from "react";
import {
  CalendarDots,
  Bell, Plus, CaretLeft, CaretRight, CaretDown, X,
  WifiSlash,
  Info, Export, Camera, ChatsTeardrop,
} from "phosphor-react-native";
import { NoTripsHero } from "@/components/ui/JoinTripNote";
import { PhotoBackdrop, PhotoDissolve, photoPalette } from "@/components/ui/PhotoBackdrop";
import { ListSkeleton } from "@/components/Skeleton";
import { openJoinSheet, openSheet } from "@/services/openJoin";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { SymbolView } from "expo-symbols";
import { tidyTitleSeparators } from "@/shared/eventTitle";
import { rowTitle, rowSub } from "@/shared/eventDisplay";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Logo } from "@/components/Logo";
import { useTrips } from "@/context/TripsContext";
import { leaveTrip } from "@/services/firebaseTrips";
import { dismissListedTrip, useListedTrips } from "@/services/listedTrips";
import { ListedTrips } from "@/components/ListedTrips";
import { useTheme } from "@/context/ThemeContext";
import { ScrollViewMarker } from "@/components/ScrollViewMarker";
import { useNotifications } from "@/context/NotificationContext";
import { usePreferences } from "@/context/PreferencesContext";
import { useOrganiserPhoto } from "@/hooks/useOrganiserPhoto";
import { type ThemeColors, T, R, S, F, TAB_BAR_HEIGHT, shadow } from "@/constants/theme";
import type { Trip, TravelEvent } from "@/shared/types";

const HERO_H = 238;
// Keep the same photograph-to-content transition in both Home themes.
const HOME_PHOTO_FADE = [0.42, 0.64, 0.86] as const;
// iOS 26: the round actions under the cover use the real Liquid Glass material
const LIQUID_GLASS = isLiquidGlassAvailable();

const TYPE_LABELS: Record<string, string> = {
  flight: "Flight", hotel: "Hotel", activity: "Activity",
  dining: "Dining", transfer: "Transfer",
  car: "Transfer", train: "Train", bus: "Bus", ferry: "Ferry", cruise: "Cruise",
};

function cleanTitle(title: string, type: string, transferType?: string): string {
  const labels = [TYPE_LABELS[transferType || ""] || "", TYPE_LABELS[type] || ""];
  for (const l of labels) {
    if (!l) continue;
    const re = new RegExp(`^${l}\\s*[-–·:]\\s*`, "i");
    title = title.replace(re, "");
  }
  return title;
}

function normaliseTitle(title: string, type: string, transferType?: string): string {
  const t = cleanTitle(title, type, transferType);
  return tidyTitleSeparators(t);
}


function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return new Date(iso).toLocaleDateString("en-US", { weekday: "short" });
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}


// ── Trip Found Reveal ────────────────────────────────────────────────────────
function GreetingHero({ nextTrip, scrollY, overPhoto = !!nextTrip }: {
  nextTrip: Trip | undefined;
  isActive: boolean;
  onPress: (t: Trip) => void;
  /** Page scroll offset; the bar stays pinned to the top while the page is pulled past it */
  scrollY?: SharedValue<number>;
  /** Bar sits over a cover photo (a trip's, or the no-trips cover) rather than the page ground */
  overPhoto?: boolean;
}) {
  const { C, isDark } = useTheme();
  const { unreadCount } = useNotifications();
  const { prefs } = usePreferences();
  // The organiser's headshot when there is one, else the photo they chose
  // The headshot matched to this traveller, unless they picked their own photo instead (pencil, then My photo)
  const organiserPhoto = useOrganiserPhoto();
  const myPhoto = prefs.useOwnPhoto && prefs.avatar ? prefs.avatar : organiserPhoto || prefs.avatar;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ join?: string }>();
  useEffect(() => {
    if (params.join) openJoinSheet();
  }, [params.join]);
  const styles = useMemo(() => makeGreetingStyles(C, isDark), [C, isDark]);
  // Glass circles are dark in dark mode and white in light mode; the glyph takes the opposite.
  const barIcon = isDark ? "#fff" : C.textPrimary;

  const pinTop = useAnimatedStyle(() => {
    const y = scrollY?.value ?? 0;
    return { transform: [{ translateY: y < 0 ? y : 0 }] };
  });

  return (
    <View style={[styles.outer, { paddingTop: insets.top + S.xs }]} pointerEvents="box-none">
      {/* Top bar — avatar (left) · logo (center) · + and bell (right) */}
      <Animated.View style={[styles.topBar, pinTop]}>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => router.push("/(tabs)/profile")}
            style={({ pressed }) => [styles.avatarRing, { backgroundColor: avatarColor(prefs.name || "?", C), opacity: pressed ? 0.7 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel="Profile"
            hitSlop={6}
          >
            {/* A solid circle like the buttons beside it: their photo, or their initial on the accent */}
            {myPhoto ? (
              <Avatar size={36} uri={myPhoto} initials={(prefs.name || "").trim().charAt(0).toUpperCase() || "?"} />
            ) : (
              <Text style={[styles.avatarInitial, { color: "rgba(0,0,0,0.82)" }]}>{(prefs.name || "").trim().charAt(0).toUpperCase() || "?"}</Text>
            )}
          </Pressable>
        </View>
        <Logo size={24} color={overPhoto ? "#fff" : C.textPrimary} />
        <View style={[styles.headerActions, { justifyContent: "flex-end", gap: 16 }]}>
          <IconCircleButton variant="glass" size={36} nativeSymbol="plus"
            onPress={openJoinSheet}
            accessibilityLabel="Join a trip"
          >
            <Plus size={18} color={barIcon} weight="bold" />
          </IconCircleButton>
          <IconCircleButton variant="glass" size={36} nativeSymbol="bell.fill"
            onPress={() => openSheet("/notifications")}
            accessibilityLabel={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
            badge={unreadCount > 0 ? (
              <View pointerEvents="none" accessible={false} style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>
                  {unreadCount > 9 ? "9+" : unreadCount}
                </Text>
              </View>
            ) : undefined}
          >
            <Bell size={18} color={barIcon} weight="fill" />
          </IconCircleButton>
        </View>
      </Animated.View>


    </View>
  );
}

function makeGreetingStyles(C: ThemeColors, _isDark: boolean) {
  return StyleSheet.create({
    outer: {
      position: "absolute", top: 0, left: 0, right: 0, zIndex: 10,
      paddingHorizontal: S.md,
    },
    topBar: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between",
      height: 44,
    },
    avatarRing: {
      width: 36, height: 36, borderRadius: 18, overflow: "hidden",
      backgroundColor: C.teal,
      alignItems: "center", justifyContent: "center",
    },
    avatarInitial: { fontSize: T.base, fontWeight: T.bold },
    headerActions: {
      flex: 1, flexDirection: "row", alignItems: "center", gap: S["2xs"],
    },
    unreadBadge: {
      position: "absolute", top: -4, right: -4,
      minWidth: 18, height: 18, borderRadius: 9,
      backgroundColor: C.textPrimary,
      borderWidth: 2, borderColor: C.card,
      alignItems: "center", justifyContent: "center",
      paddingHorizontal: 3,
    },
    unreadBadgeText: {
      fontSize: T["2xs"], fontWeight: "700", color: C.bg,
      lineHeight: 12,
    },
    codeSheet: {
      backgroundColor: C.card,
      paddingHorizontal: S.lg, paddingTop: S.xs, paddingBottom: S.xl,
    },
    sheetHeader: {
      flexDirection: "row", alignItems: "center", justifyContent: "flex-end",
      marginBottom: S.xs,
    },
    // ── Native grouped form ──
    navBar: {
      flexDirection: "row", alignItems: "center", height: 44, marginBottom: S.sm,
    },
    navSide: { width: 72, justifyContent: "center" },
    navAction: { fontSize: T.lg, color: C.tealText },
    navTitle: {
      flex: 1, textAlign: "center", fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary,
    },
    backLink: { flexDirection: "row", alignItems: "center", gap: 2, alignSelf: "flex-start", marginBottom: S.md },
    pinTitle: { fontSize: T.xl, fontWeight: T.semibold, color: C.textPrimary, textAlign: "center", marginTop: S.xs, marginBottom: S.md },
    pinBoxes: { flexDirection: "row", justifyContent: "center", gap: S.xs },
    pinBox: {
      width: 46, height: 58, borderRadius: R.lg, backgroundColor: C.elevated,
      borderWidth: 1.5, borderColor: "transparent", alignItems: "center", justifyContent: "center",
    },
    pinBoxActive: { borderColor: C.teal },
    pinBoxFilled: { backgroundColor: C.card, borderColor: C.border },
    pinBoxText: { fontSize: T["2xl"], fontWeight: T.semibold, color: C.textPrimary, fontVariant: ["tabular-nums"] },
    pinHiddenInput: { position: "absolute", opacity: 0, width: 1, height: 1 },
    pinHintRow: { flexDirection: "row", alignItems: "flex-start", gap: S.sm, paddingHorizontal: S.xs, marginTop: S.sm, marginBottom: S.lg },
    pinHint: { flex: 1, paddingHorizontal: 0, marginTop: 0, marginBottom: 0 },
    altRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: S.md, marginTop: S.md, marginBottom: S.lg },
    altBtn: { flexDirection: "row", alignItems: "center", gap: S.xs2, paddingVertical: S.xs },
    altDivider: { width: StyleSheet.hairlineWidth, height: 16, backgroundColor: C.border },
    altLink: { fontSize: T.md, fontWeight: T.medium, color: C.tealText },
    group: {
      backgroundColor: C.elevated, borderRadius: R.sm, overflow: "hidden",
    },
    groupRow: {
      flexDirection: "row", alignItems: "center", minHeight: 48,
      paddingHorizontal: S.md, gap: S.sm,
    },
    rowLabel: { fontSize: T.lg, color: C.textPrimary, width: 84 },
    rowInput: {
      flex: 1, fontSize: T.lg, color: C.textPrimary, paddingVertical: S.sm,
    },
    rowInputPin: {
      letterSpacing: 3, fontVariant: ["tabular-nums"], fontWeight: T.semibold,
    },
    rowAction: { fontSize: T.lg, color: C.tealText },
    groupFooter: {
      fontSize: 13, lineHeight: 18, color: C.textTertiary,
      paddingHorizontal: S.md, marginTop: S.xs, marginBottom: S.lg,
    },
    groupHeader: {
      fontSize: 13, color: C.textTertiary, textTransform: "uppercase", letterSpacing: 0.3,
      paddingHorizontal: S.md, marginBottom: S.xs,
    },
    previewRow: {
      flexDirection: "row", alignItems: "center", gap: S.sm2, padding: S.sm2,
    },
    previewThumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: C.card },
    previewName: { fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary },
    previewSub: { fontSize: T.sm, color: C.textTertiary },
    tripRow: {
      flexDirection: "row", alignItems: "center", gap: S.sm2,
      paddingHorizontal: S.sm2, paddingVertical: S.xs2, minHeight: 56,
    },
    tripRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    tripThumb: { width: 40, height: 40, borderRadius: 8, backgroundColor: C.card },
    tripName: { fontSize: T.md, fontWeight: T.medium, color: C.textPrimary },
    modeContent: {
      alignItems: "center",
      paddingHorizontal: S.xs,
    },
    checkingText: {
      fontSize: T.xs, fontFamily: F.bold, lineHeight: 14, includeFontPadding: false, color: C.tealText,
      letterSpacing: 1, textTransform: "uppercase",
      textAlign: "center", marginTop: S.xs,
    },
    errorCallout: {
      flexDirection: "row", alignItems: "flex-start", gap: 8,
      marginTop: S.sm, padding: S.sm,
      borderRadius: R.md,
      backgroundColor: C.redDim,
      borderWidth: 1, borderColor: C.redMid,
      width: "100%",
    },
    errorCalloutText: {
      flex: 1, fontSize: T.xs, fontWeight: T.medium,
      color: C.redText, lineHeight: 17,
    },
    qrFrame: {
      width: Dimensions.get("window").width - 80,
      height: Dimensions.get("window").width - 80,
      borderRadius: R["2xl"], overflow: "hidden",
      backgroundColor: C.bg,
      alignSelf: "center",
    },
    qrCorner: {
      position: "absolute", width: 36, height: 36,
      borderTopWidth: 3, borderLeftWidth: 3,
      borderColor: C.teal, borderTopLeftRadius: 10,
    },
    codeInput: {
      height: 50, borderRadius: R.md,
      backgroundColor: C.elevated,
      paddingHorizontal: S.sm,
      fontSize: T.sm, color: C.textPrimary,
      borderWidth: 1.5, borderColor: C.border,
      marginBottom: S.xs,
    },
    linkPasteBtn: {
      position: "absolute", right: 8, top: 0, bottom: 0,
      justifyContent: "center",
      paddingHorizontal: S.sm2, paddingVertical: S.xs2,
    },
    linkPasteBtnText: {
      fontSize: T.xs, fontWeight: T.semibold,
      color: C.textSecondary,
      backgroundColor: C.bg,
      paddingHorizontal: S.sm2, paddingVertical: 5,
      borderRadius: R.sm, overflow: "hidden",
    },
    codeSubmit: {
      height: 50, borderRadius: R.sm, width: "100%",
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: S.xs,
    },
    codeSubmitText: {
      fontSize: T.md, fontWeight: T.bold,
    },
  });
}

/** On iOS the link goes in as a URL so the share sheet (and Messages) show the trip's photo and name */
function shareTrip(name: string, link: string) {
  Share.share(Platform.OS === "ios" ? { url: link, message: name } : { message: `${name}: ${link}` }).catch(() => {});
}

// ── Trip cards ──────────────────────────────────────────────────────────────
// Single trips have room for an inset caption over the cover.
function TripCard({ trip, styles, size, wide }: { wide?: boolean; trip: Trip; styles: ReturnType<typeof makeStyles>; size: number }) {
  const { C } = useTheme();
  const { toast } = useToast();
  const { deleteTrip } = useTrips();
  const start   = parseTripDate(trip.start);
  const end     = parseTripDate(trip.end);
  const days    = daysUntil(trip.start);
  const isPast  = daysUntil(trip.end) < 0;
  const isActive = days <= 0 && !isPast;
  const flag = destinationFlag(trip.destination);
  // UK style: "11–16 May", or "19 May – 1 Jun" across months
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const dateRange = sameMonth
    ? `${start.getDate()}–${end.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
    : `${start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${end.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
  const photo = <CachedImage uri={trip.image} style={StyleSheet.absoluteFill} accessible={false} />;
  const tripLink = publicTripLink(trip.id);
  const copyLink = () => { Clipboard.setStringAsync(tripLink).then(() => toast("Link copied")).catch(() => {}); };
  const confirmLeave = () => {
    Alert.alert(`Leave ${trip.name}?`, "It comes off this phone and the organiser's list. You'll need the PIN or link to join again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: async () => {
        try {
          await leaveTrip(trip.id);
          dismissListedTrip(trip.id);
          deleteTrip(trip.id);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          toast("You've left the trip");
        } catch {
          toast("Couldn't leave the trip. Check your connection and try again.");
        }
      } },
    ]);
  };
  const openActions = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (ActionSheetIOS) {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: trip.name, options: ["Share Trip", "Copy Link", "Leave Trip", "Cancel"], destructiveButtonIndex: 2, cancelButtonIndex: 3 },
        (i) => { if (i === 0) shareTrip(trip.name, tripLink); else if (i === 1) copyLink(); else if (i === 2) confirmLeave(); },
      );
    } else {
      Alert.alert(trip.name, undefined, [
        { text: "Share Trip", onPress: () => shareTrip(trip.name, tripLink) },
        { text: "Copy Link", onPress: copyLink },
        { text: "Leave Trip", style: "destructive", onPress: confirmLeave },
        { text: "Cancel", style: "cancel" },
      ]);
    }
  };

  return (
    <Link href={`/trip/${trip.id}`} asChild>
    <ScalePress
      style={StyleSheet.flatten([styles.tripCard, { width: size }])}
      // Link owns onPress for navigation; the tick goes on press-in
      onPressIn={() => { Haptics.selectionAsync(); }}
      // A plain action sheet rather than a context menu, which always lifts and zooms the card
      onLongPress={openActions}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${trip.name}, ${trip.destination || ""}, ${dateRange}, ${isPast ? "past trip" : isActive ? "active now" : `${days} days away`}`}
    >
      <View style={[styles.tripArt, { width: size }, wide ? styles.wideTrip : { height: size }]}>
        {Platform.OS === "ios" && Link.AppleZoom ? <Link.AppleZoom>{photo}</Link.AppleZoom> : photo}
        {wide && (
          <LinearGradient pointerEvents="none" colors={["transparent", "rgba(0,0,0,0.62)", "rgba(0,0,0,0.84)"]} locations={[0, 0.5, 1]} style={styles.tripCaption}>
            <Text style={styles.wideTripName}>{trip.name}</Text>
            <Text style={styles.wideTripDates}>{dateRange}</Text>
          </LinearGradient>
        )}
        {!isPast ? (
          <View style={[styles.tripChip, isActive && { backgroundColor: C.teal }]} accessible={false}>
            <Text style={[styles.tripChipText, isActive && { color: C.onAccent }]}>
              {isActive ? "On now" : days === 1 ? "Tomorrow" : `${days} days`}
            </Text>
          </View>
        ) : null}
      </View>
      {!wide && <View style={styles.tripCardBody}>
        <Text style={styles.tripCardName} numberOfLines={1}>{trip.name}</Text>
        <Text style={styles.tripCardSub} numberOfLines={1}>
          {flag ? `${flag}  ` : ""}{isPast ? dateRange : trip.destination || dateRange}
        </Text>
      </View>}
    </ScalePress>
    </Link>
  );
}

// ── Home Screen ───────────────────────────────────────────────────────────────
function DayPicker({ dates, index, C, dark, close, select }: {
  dates: string[]; index: number; C: ThemeColors; dark: boolean;
  close: () => void; select: (by: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const weeks: number[][] = [];
  let lastMonday = "";
  dates.forEach((date, i) => {
    const d = parseTripDate(date);
    const column = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - column);
    if (d.toDateString() !== lastMonday) {
      lastMonday = d.toDateString();
      weeks.push(Array(7).fill(-1));
    }
    weeks[weeks.length - 1][column] = i;
  });
  const first = parseTripDate(dates[0]);
  const last = parseTripDate(dates[dates.length - 1]);
  const month = (date: Date) => date.toLocaleDateString("en-GB", { month: "short" });
  const range = dates[0].slice(0, 7) === dates[dates.length - 1].slice(0, 7)
    ? first.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
    : `${month(first)} ${first.getFullYear()} – ${month(last)} ${last.getFullYear()}`;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: "flex-end", paddingHorizontal: 10, paddingBottom: Math.max(insets.bottom, 12) }}>
        <Pressable accessibilityLabel="Close calendar" accessibilityRole="button" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.28)" }]} onPress={close} />
        <BlurView intensity={90} tint={dark ? "dark" : "light"} style={[calendar.sheet, {
          borderColor: C.border, backgroundColor: Platform.OS === "android" ? C.bg : dark ? "rgba(18,18,22,0.58)" : "rgba(255,255,255,0.57)",
        }]}>
          <View style={calendar.heading}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontSize: 20, fontWeight: T.bold, color: C.textPrimary }}>{range}</Text>
              <Text style={{ fontSize: T.sm, color: C.textSecondary }}>Day {index + 1} of {dates.length}</Text>
            </View>
            <Pressable hitSlop={6} accessibilityLabel="Close" accessibilityRole="button" onPress={close} style={[calendar.close, { backgroundColor: C.border }]}>
              <X size={18} weight="bold" color={C.textPrimary} />
            </Pressable>
          </View>
          <View style={calendar.week}>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(label => (
              <Text key={label} style={[calendar.weekday, { color: C.textSecondary }]}>{label}</Text>
            ))}
          </View>
          <ScrollView bounces={weeks.length > 4}>
            {weeks.map(week => (
              <View key={week.find(i => i >= 0)} style={calendar.week}>
                {week.map((i, column) => {
                  if (i < 0) return <View key={column} style={calendar.cell} />;
                  const date = parseTripDate(dates[i]);
                  const selected = i === index;
                  const start = i === 0 || dates[i - 1].slice(0, 7) !== dates[i].slice(0, 7);
                  return (
                    <Pressable key={column} accessibilityRole="button" accessibilityState={{ selected }}
                      accessibilityLabel={`Day ${i + 1}, ${date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`}
                      style={calendar.cell} onPress={() => select(i - index)}>
                      <View style={[calendar.number, selected && { backgroundColor: C.textPrimary }]}>
                        <Text style={{ fontSize: 17, fontWeight: T.semibold, color: selected ? C.bg : C.textPrimary }}>{date.getDate()}</Text>
                      </View>
                      <Text style={{ fontSize: 11, fontWeight: T.semibold, color: C.tealText }}>{start ? month(date) : " "}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </BlurView>
      </View>
    </Modal>
  );
}

const calendar = StyleSheet.create({
  sheet: { maxHeight: "75%", padding: 10, borderRadius: 32, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth },
  heading: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 10, paddingBottom: 18 },
  close: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  week: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center", fontSize: 12, fontWeight: T.medium, paddingBottom: 6 },
  cell: { flex: 1, alignItems: "center", paddingVertical: 3, gap: 2 },
  number: { minWidth: 35, minHeight: 35, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});

function TripConditions({ trip, now, offline, styles }: {
  trip: Trip; now: Date; offline: boolean; styles: ReturnType<typeof makeStyles>;
}) {
  const days = daysUntil(trip.start);
  const place = useMemo(() => {
    const destination = trip.destination || "";
    const zone = getDestinationTz(destination);
    // Match the destination rather than showing the weather at a connection.
    const arrivals = trip.events.filter(e => e.type === "flight").map(e =>
      e.arrAirport || routeCodes(e.location).to || routeCodes(e.title).to);
    const code = arrivals.find(c => IATA_CITY[c] && destination.toLowerCase().includes(IATA_CITY[c].toLowerCase()))
      || placeToIata(destination) || (zone && arrivals.find(c => getAirportTz(c) === zone));
    return {
      name: (code && IATA_CITY[code]) || destination,
      tz: (code && getAirportTz(code)) || zone,
      coords: (code && LOCATION_COORDS[code]) || resolveCoords(destination),
    };
  }, [trip]);
  const [weather, setWeather] = useState<Weather | null>(null);
  const finished = daysUntil(trip.end) < 0;
  const interval = Math.floor(now.getTime() / 900000);
  useEffect(() => {
    if (!place.coords || offline || finished) { setWeather(null); return; }
    const [lat, lng] = place.coords;
    let cancelled = false;
    fetchCurrentWeather([lng, lat]).then(w => { if (!cancelled) setWeather(w); });
    return () => { cancelled = true; };
  }, [place, offline, finished, interval]);
  if (finished) return null;
  const clock = place.tz && now.toLocaleTimeString("en-GB", { timeZone: place.tz, hour: "2-digit", minute: "2-digit" });
  const text = [styles.conditionsText, styles.heroShadow];
  if (days <= 0 && !weather && !clock) return null;
  return (
    <View style={styles.conditions}>
      {days > 0 && <Text style={text}>{days === 1 ? "Tomorrow" : `${days} days to go`}</Text>}
      {days > 0 && (clock || weather) && <Text style={text}>·</Text>}
      {(clock || weather) && <Text style={text}>{[place.name, clock].filter(Boolean).join(" ")}</Text>}
      {weather && <>
        <WeatherIcon condition={weather.condition} isDay={weather.isDay} color={styles.conditionsText.color} size={15} />
        <Text style={text}>{Math.round(weather.temp)}°C</Text>
      </>}
    </View>
  );
}

export default function HomeScreen() {
  const { C: themeC, isDark: themeDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { trips, ready, offline, reload } = useTrips();
  const router = useRouter();
  const { toast } = useToast();
  const { prefs } = usePreferences();
  const listedTrips = useListedTrips();
  const notJoined = useMemo(
    () => listedTrips.filter(l => !trips.some(t => t.id === l.trip.id) && daysUntil(l.trip.end) >= 0),
    [listedTrips, trips],
  );
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    // A light tap when the pull triggers a refresh, like Mail
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRefreshing(true);
    const ok = await reload();
    setRefreshing(false);
    toast(ok ? "You're all up to date" : "You're offline", ok ? "success" : "error");
  }, [reload, toast]);

  const sorted = useMemo(() =>
    [...trips].sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()),
    [trips]);

  // Next trip for greeting hero countdown
  const nextUpcoming = useMemo(() => {
    const active = sorted.find(t => daysUntil(t.start) <= 0 && daysUntil(t.end) >= 0);
    return active ?? sorted.find(t => daysUntil(t.start) > 0);
  }, [sorted]);

  const isNextActive = useMemo(() =>
    !!nextUpcoming && daysUntil(nextUpcoming.start) <= 0 && daysUntil(nextUpcoming.end) >= 0,
    [nextUpcoming]);

  // The trip on the cover: the next one that is not a draft, else the most recent.
  const heroTrip = useMemo(() =>
    sorted.filter(t => t.status !== "Draft").find(t => parseTripDate(t.end) >= new Date()) ??
    sorted.find(t => parseTripDate(t.end) >= new Date()) ??
    (sorted.length ? sorted[sorted.length - 1] : null),
    [sorted]);

  // Invites-style: the cover photo, blurred, carries down the whole page
  const photoPage = !!heroTrip?.image;
  const C = useMemo(() => photoPalette(themeC, themeDark, true), [photoPage, themeDark, themeC]);
  const isDark = themeDark;
  const photoShade = isDark ? "rgba(8,8,10,0.72)" : "rgba(247,247,249,0.72)";
  // In light mode the cover fades into the frost behind the title, so the title is dark text on the light page
  const styles = useMemo(() => makeStyles(C, isDark, photoPage && !isDark), [C, isDark, photoPage]);

  const otherTrips = useMemo(() => sorted.filter(t => t.id !== heroTrip?.id), [sorted, heroTrip]);
  // Upcoming first (soonest at the top), then past (most recent at the top)
  const upcomingTrips = useMemo(() => otherTrips.filter(t => parseTripDate(t.end) >= new Date()), [otherTrips]);
  const pastTrips = useMemo(() => otherTrips.filter(t => parseTripDate(t.end) < new Date()).reverse(), [otherTrips]);

  // The day the Itinerary card shows: today while travelling, otherwise the first day.
  // Finished events drop off without needing a reopen
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(tick);
  }, []);
  const heroDay = useMemo(() => {
    if (!heroTrip) return { date: null as string | null, events: [] as TravelEvent[], dayCount: 0 };
    const dates = [...new Set(heroTrip.events.map(e => e.date))].sort();
    const today = todayKey();
    const next = findNextEvent(heroTrip.events, now);
    // The day of what's next; once a trip's last event has passed, its last day stays on show
    const date = next?.date ?? (dates.includes(today) ? today : dates.find(d => d >= today) ?? dates[dates.length - 1] ?? null);
    const day = date ? inDayOrder(heroTrip.events.filter(e => e.date === date)) : [];
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const ahead = date === today ? day.filter(e => { const m = timeToMinutes(e.time); return m == null || m >= nowMins; }) : day;
    return { date, events: ahead.length ? ahead : day, dayCount: dates.length };
  }, [heroTrip, now]);
  const tripDays = useMemo(() => {
    if (!heroTrip) return [];
    const dates = new Set(heroTrip.events.map(e => e.date).filter(Boolean));
    const end = parseTripDate(heroTrip.end);
    const d = parseTripDate(heroTrip.start);
    for (let i = 0; d <= end && i < 60; i++, d.setDate(d.getDate() + 1)) {
      dates.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    }
    return [...dates].sort();
  }, [heroTrip]);
  const [pickedDay, setPickedDay] = useState<{ tripId: string; date: string } | null>(null);
  const selected = pickedDay && pickedDay.tripId === heroTrip?.id && tripDays.includes(pickedDay.date) ? pickedDay.date : null;
  const shownDate = selected || heroDay.date || tripDays[0];
  const dayIndex = tripDays.indexOf(shownDate);
  const plans = useMemo(() => selected && heroTrip
    ? inDayOrder(heroTrip.events.filter(e => e.date === selected)) : heroDay.events, [heroTrip, selected, heroDay.events]);
  const [choosingDay, setChoosingDay] = useState(false);
  const offset = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const dayMotion = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }], opacity: 1 - Math.abs(offset.value) / 40 }));
  const changeDay = useCallback((by: number) => {
    setChoosingDay(false);
    const date = tripDays[dayIndex + by];
    if (!date || !heroTrip) return;
    Haptics.selectionAsync();
    if (by && !reducedMotion) {
      offset.value = Math.sign(by) * 14;
      offset.value = withTiming(0, { duration: 190 });
    }
    setPickedDay({ tripId: heroTrip.id, date });
  }, [dayIndex, tripDays, heroTrip, offset, reducedMotion]);
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
    onPanResponderRelease: (_, g) => { if (Math.abs(g.dx) > 40) changeDay(g.dx < 0 ? 1 : -1); },
  }), [changeDay]);
  const hasTime = (ev: TravelEvent) => !!ev.time && !/^tb[acd]$/i.test(ev.time);
  const dayLabel = shownDate ? parseTripDate(shownDate).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) : "";
  const eventTitle = (ev: TravelEvent) => {
    const t = normaliseTitle(ev.title, ev.type, ev.transferType);
    return ev.type === "hotel" ? t.split(" – ")[0] : t;
  };
  // Latest photos — diversify across uploaders, then fill chronologically
  const hiddenPhotos = useHiddenPhotos();
  const latestPhotos = useMemo(() => {
    if (!heroTrip?.media?.length) return [];
    const all = [...heroTrip.media]
      .filter(m => m.type === "image" && m.url?.startsWith("https://") && !hiddenPhotos.has(m.id))
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
    const seen = new Set<string>();
    const picks: typeof all = [];
    for (const m of all) {
      const key = m.uploadedBy || m.uploaderId || "";
      if (!seen.has(key)) { seen.add(key); picks.push(m); }
      if (picks.length >= 8) break;
    }
    if (picks.length < 8) {
      for (const m of all) {
        if (!picks.includes(m)) picks.push(m);
        if (picks.length >= 8) break;
      }
    }
    return picks;
  }, [heroTrip, hiddenPhotos]);

  const { width: screenW } = useWindowDimensions();
  // One size in every section; a bit under half the screen, so a third trip peeks in and shows the row swipes
  const tripCardSize = Math.floor(((screenW - S.md * 2 - S.sm2) / 2) * 0.86);
  // Pulling past the top stretches the photo from its top edge instead of dragging it off the status bar
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(e => { scrollY.value = e.contentOffset.y; });
  const heroH = HERO_H + insets.top;
  const heroStretch = useAnimatedStyle(() => {
    const y = scrollY.value;
    if (y >= 0) return { transform: [{ translateY: 0 }, { scale: 1 }] };
    return { transform: [{ translateY: y / 2 }, { scale: 1 - y / heroH }] };
  });


  // Ground the photo fades into: the page colour, thinner in light mode so the photo keeps
  // showing through instead of washing out to white.
  const onGround = isDark ? "#fff" : C.textPrimary;
  const heroActions = heroTrip ? [
    { label: "Info", Icon: Info, symbol: "info.circle" as const, go: () => router.push(`/trip/info?tripId=${heroTrip.id}`) },
    { label: "Itinerary", Icon: CalendarDots, symbol: "calendar" as const, go: () => router.push(`/trip/${heroTrip.id}`) },
    { label: "Ask Dale", Icon: ChatsTeardrop, symbol: "bubble.left.and.bubble.right.fill" as const, go: () => router.push(`/trip/ask?tripId=${heroTrip.id}`) },
    // Today and Photos are already tabs; sharing the trip isn't anywhere else on Home
    {
      label: "Share", Icon: Export, symbol: "square.and.arrow.up" as const,
      go: () => shareTrip(heroTrip.name, publicTripLink(heroTrip.id)),
    },
  ] : [];

  return (
    <View style={styles.safe}>
      {photoPage && heroTrip && <PhotoBackdrop dark={themeDark} uri={heroTrip.image} shade={photoShade} />}
      <ScrollViewMarker style={{ flex: 1 }} scrollEdgeEffects={{ top: "hidden", bottom: "hidden", left: "hidden", right: "hidden" }}>
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: TAB_BAR_HEIGHT + insets.bottom + S.xl }]}
        keyboardShouldPersistTaps="handled"
        bounces={true}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.teal} progressBackgroundColor={C.bg} style={{ zIndex: 5 }} />}
      >
        {/* Top bar scrolls away with the cover; it also owns the join sheet */}
        <GreetingHero
          scrollY={scrollY}
          nextTrip={heroTrip ?? undefined}
          isActive={isNextActive}
          onPress={(t) => router.push(`/trip/${t.id}`)}
          overPhoto={!!heroTrip || (ready && trips.length === 0 && !offline)}
        />

        {/* ── Cover ── */}
        {!ready ? (
          <>
            <View style={[styles.hero, { height: HERO_H + insets.top, backgroundColor: C.elevated }]} />
            <ListSkeleton rows={4} />
          </>
        ) : heroTrip ? (
          <>
            <Pressable
              onPress={() => { Haptics.selectionAsync(); router.push(`/trip/${heroTrip.id}`); }}
              accessibilityRole="button"
              accessibilityHint="Opens the full itinerary"
            >
              <View style={[styles.hero, { minHeight: HERO_H + insets.top + 20, paddingTop: insets.top + 64 }]}>
                {/* The photo melts into the blurred copy of itself behind the page */}
                <Animated.View style={[StyleSheet.absoluteFill, heroStretch]}>
                  <CachedImage uri={heroTrip.image} style={StyleSheet.absoluteFill} accessible={false} />
                  <PhotoDissolve dark={themeDark} uri={heroTrip.image} scrollY={scrollY} shade={photoShade} fadeLocations={HOME_PHOTO_FADE} />
                </Animated.View>
                <View style={styles.heroBody}>
                  {heroTrip.destination ? <Text style={[styles.heroDest, styles.heroShadow]}>{heroTrip.destination}</Text> : null}
                  <Text style={[styles.heroName, styles.heroShadow]} numberOfLines={2}>{heroTrip.name}</Text>
                  <TripConditions key={heroTrip.id} trip={heroTrip} now={now} offline={offline} styles={styles} />
                </View>
              </View>
            </Pressable>

            {/* ── Actions ── */}
            <View style={styles.actions}>
              {heroActions.map(a => (
                <ScalePress
                  key={a.label}
                  activeScale={0.9}
                  onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); a.go(); }}
                  accessibilityRole="button"
                  accessibilityLabel={a.label}
                  style={styles.action}
                >
                  {LIQUID_GLASS ? (
                    // Glass that matches the page under it: dark over the photo backdrop, light on the light page
                    <GlassView glassEffectStyle="regular" colorScheme={isDark ? "dark" : "light"} style={[styles.actionCircle, styles.actionGlass]}>
                      <SymbolView name={a.symbol} size={21} tintColor={isDark ? "#fff" : C.textPrimary} weight="medium" style={{ width: 24, height: 24 }} />
                    </GlassView>
                  ) : (
                    <View style={styles.actionCircle}>
                      <a.Icon size={22} color={onGround} weight="fill" />
                    </View>
                  )}
                  <Text style={[styles.actionLabel, { color: onGround }]}>{a.label}</Text>
                </ScalePress>
              ))}
            </View>

            {/* ── Offline banner ── */}
            {offline && (
              <View style={styles.offlineBanner}>
                <WifiSlash size={14} color={C.textTertiary} weight="regular" />
                <Text style={styles.offlineText}>You're offline. Showing saved trips.</Text>
              </View>
            )}

            {notJoined.length > 0 && <ListedTrips rows={notJoined} C={C} />}

            {choosingDay && tripDays.length > 1 && (
              <DayPicker dates={tripDays} index={dayIndex} C={C} dark={isDark}
                close={() => setChoosingDay(false)} select={changeDay} />
            )}
            <View style={styles.agenda} {...swipe.panHandlers}>
              <View style={styles.agendaHeader}>
                {tripDays.length > 1 && (
                  <Pressable disabled={dayIndex <= 0} accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => changeDay(-1)}
                    hitSlop={4} style={({ pressed }) => [styles.dayArrow, { opacity: dayIndex <= 0 ? 0.35 : pressed ? 0.6 : 1 }]}>
                    <CaretLeft size={18} weight="bold" color={C.textPrimary} />
                  </Pressable>
                )}
                <Pressable style={styles.agendaDate} accessibilityRole="button" accessibilityHint="Choose a day" onPress={() => tripDays.length > 1 ? setChoosingDay(true) : router.push(`/trip/${heroTrip.id}`)}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text style={styles.agendaLabel}>{dayIndex >= 0 ? `Day ${dayIndex + 1} of ${tripDays.length}` : "Your itinerary"}</Text>
                    {tripDays.length > 1 && <CaretDown size={12} color={C.textSecondary} weight="bold" />}
                  </View>
                  {dayLabel ? <Text style={styles.agendaTitle}>{dayLabel}</Text> : null}
                </Pressable>
                {tripDays.length > 1 && (
                  <Pressable disabled={dayIndex >= tripDays.length - 1} accessibilityRole="button" accessibilityLabel="Next day" onPress={() => changeDay(1)}
                    hitSlop={4} style={({ pressed }) => [styles.dayArrow, { opacity: dayIndex >= tripDays.length - 1 ? 0.35 : pressed ? 0.6 : 1 }]}>
                    <CaretRight size={18} weight="bold" color={C.textPrimary} />
                  </Pressable>
                )}
              </View>
              <Animated.View style={dayMotion}>
              {plans.slice(0, 3).map((ev, i) => {
                const openEvent = () => router.push(`/trip/event?tripId=${heroTrip.id}&eventId=${ev.id}`);
                if (ev.type === "flight") return (
                  <View key={ev.id} style={styles.flightWrap}>
                    <FlightCard ev={ev} title={eventTitle(ev)} C={C} underDate onPress={openEvent} />
                  </View>
                );
                const location = rowSub(ev);
                const title = rowTitle(eventTitle(ev), location);
                const [venue, ...area] = location.split(", ");
                const detail = venue && title.toLowerCase().endsWith(` at ${venue.toLowerCase()}`) ? area.join(", ") : location;
                return (
                  <Pressable key={ev.id} accessibilityRole="button" onPress={openEvent}
                    style={({ pressed }) => [styles.evRow, i > 0 && plans[i - 1].type !== "flight" && styles.evRowBorder, pressed && { opacity: 0.6 }]}>
                    <CategoryDot palette={C} type={ev.type} transferType={ev.transferType} size={36} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", alignItems: "baseline", gap: S.xs }}>
                        <Text style={[styles.evTitle, { flex: 1 }]}>{title}</Text>
                        <Text style={styles.evTime}>{hasTime(ev) ? ev.time : "TBC"}</Text>
                      </View>
                      {detail ? <Text style={styles.evSub}>{detail}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
              {!plans.length && <Text style={styles.evSub}>No events scheduled.</Text>}
              </Animated.View>
              <Pressable style={styles.agendaLink} accessibilityRole="button" onPress={() => router.push(`/trip/${heroTrip.id}?date=${shownDate}`)}>
                <Text style={styles.cardLink}>View full itinerary</Text>
                <CaretRight size={14} color={C.tealText} />
              </Pressable>
            </View>

            {!!heroTrip.travelers?.length && (
              <Pressable style={styles.people} onPress={() => router.push({ pathname: "/trip/people", params: { tripId: heroTrip.id } })} accessibilityRole="button">
                <Text style={[styles.cardTitle, { paddingHorizontal: 0, flex: 1 }]}>Who's going</Text>
                {[...heroTrip.travelers].sort((a,b) => Number(!!b.avatar) - Number(!!a.avatar)).slice(0, 4).map(t => (
                  <View key={t.id} style={{ marginLeft: -7 }}>
                    <Avatar size={30} uri={t.avatar} initials={t.initials} ringColor={C.bg} />
                  </View>
                ))}
                <Text style={[styles.evSub, { marginHorizontal: 8 }]}>{heroTrip.travelers.length} {heroTrip.travelers.length === 1 ? "traveller" : "travellers"}</Text>
                <CaretRight size={14} color={C.textSecondary} />
              </Pressable>
            )}

            {/* ── Photos: hidden before the trip starts unless someone already added some ── */}
            {(latestPhotos.length > 0 || daysUntil(heroTrip.start) <= 0) && (
            <FadeIn delay={0}>
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle} accessibilityRole="header">Trip photos</Text>
                  {latestPhotos.length > 0 && (
                    <Pressable
                      onPress={() => { Haptics.selectionAsync(); router.push("/(tabs)/media"); }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="See all photos"
                    >
                      <Text style={styles.cardLink}>See all</Text>
                    </Pressable>
                  )}
                </View>
                {latestPhotos.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.photoStrip}
                  >
                    {latestPhotos.map((photo) => {
                      const firstName = (photo.uploadedBy || "").split(/\s+/)[0];
                      const initial = firstName ? firstName[0].toUpperCase() : "";
                      return (
                        <Pressable
                          key={photo.id}
                          onPress={() => { Haptics.selectionAsync(); router.push("/(tabs)/media"); }}
                          accessibilityRole="button"
                          accessibilityLabel={firstName ? `Photo by ${firstName}` : "Trip photo"}
                          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
                        >
                          <CachedImage uri={photo.thumbUrl ?? photo.url} style={styles.latestPhoto} />
                          {firstName ? (
                            <View style={styles.photoCaption}>
                              <Avatar size={16} initials={initial} uri={photo.uploaderAvatar ?? heroTrip?.travelers?.find(t => t.name === photo.uploadedBy && !!t.avatar)?.avatar} />
                              <Text style={styles.photoCaptionText} numberOfLines={1}>
                                {firstName}, {relativeTime(photo.uploadedAt)}
                              </Text>
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : (
                  // The strip's own shape, so nothing jumps when the first photo lands
                  <ScrollView horizontal scrollEnabled={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoStrip}>
                    <Pressable
                      onPress={() => { Haptics.selectionAsync(); router.push("/(tabs)/media"); }}
                      accessibilityRole="button"
                      accessibilityLabel="Add a photo"
                      style={({ pressed }) => [styles.latestPhoto, styles.addPhotoTile, pressed && { opacity: 0.7 }]}
                    >
                      <Camera size={22} color={C.textSecondary} weight="regular" />
                      <Text style={styles.addPhotoText}>Add a photo</Text>
                    </Pressable>
                    <View style={[styles.latestPhoto, styles.emptyPhotoTile]} accessible={false} />
                    <View style={[styles.latestPhoto, styles.emptyPhotoTile]} accessible={false} />
                  </ScrollView>
                )}
              </View>
            </FadeIn>
            )}
          </>
        ) : null}

        {/* ── Other trips: upcoming, then past ── */}
        {ready && [
          { key: "up", title: "Upcoming", list: upcomingTrips },
          { key: "past", title: "Past trips", list: pastTrips },
        ].filter(g => g.list.length > 0).map(g => (
          <FadeIn key={g.key} delay={80}>
            <View style={styles.section}>
              <Text style={styles.groupHeader} accessibilityRole="header">{g.title}</Text>
              <ScrollView horizontal scrollEnabled={g.list.length > 2} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tripCards}>
                {g.list.map(trip => <TripCard key={trip.id} trip={trip} styles={styles} wide={g.list.length === 1} size={g.list.length === 1 ? screenW - S.lg * 2 : tripCardSize} />)}
              </ScrollView>
            </View>
          </FadeIn>
        ))}

        {/* ── Empty state ── */}
        {ready && trips.length === 0 && (
          <NoTripsHero
            greeting={prefs.name.trim() ? `Welcome, ${prefs.name.trim().split(" ")[0].replace(/^./, c => c.toUpperCase())}` : "Welcome"}
            offline={offline}
            onRetry={onRefresh}
            retrying={refreshing}
            listed={notJoined.length > 0 ? <ListedTrips rows={notJoined} C={themeC} inset /> : undefined}
          />
        )}
      </Animated.ScrollView>
      </ScrollViewMarker>
      {Platform.OS === "ios" && (
        <LinearGradient
          pointerEvents="none"
          accessible={false}
          colors={[`${themeC.bg}00`, `${themeC.bg}E0`]}
          locations={[0.15, 1]}
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: TAB_BAR_HEIGHT + insets.bottom }}
        />
      )}
    </View>
  );
}

function makeStyles(C: ThemeColors, isDark: boolean, lightOnPhoto = false) {
  return StyleSheet.create({
    safe:   { flex: 1, backgroundColor: C.bg },
    scroll: {},

    section: { marginTop: S.lg },

    // ── Cover ──
    hero: { justifyContent: "flex-end" },
    heroBody: { paddingHorizontal: S.lg, paddingBottom: S.sm2, gap: 4, alignItems: "center" },
    // White over the photo in dark mode; on the light frost the title is plain dark text
    heroShadow: lightOnPhoto ? {} : {
      textShadowColor: "rgba(0,0,0,0.6)",
      textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6,
    },
    conditions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 5 },
    conditionsText: { fontSize: T.sm, color: lightOnPhoto ? C.textPrimary : "#fff", fontWeight: T.medium, fontVariant: ["tabular-nums"] },
    people: { marginHorizontal: S.lg, flexDirection: "row", alignItems: "center", minHeight: 54, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    heroDest: {
      fontSize: T.xs, lineHeight: 16, fontWeight: T.semibold,
      textTransform: "uppercase", letterSpacing: 1.2, textAlign: "center",
      color: lightOnPhoto ? C.textPrimary : "#fff",
    },
    heroName: {
      fontSize: T["4xl"], lineHeight: 36, fontWeight: T.bold, color: lightOnPhoto ? C.textPrimary : "#fff", letterSpacing: -0.8, textAlign: "center",
    },
    itineraryDates: { fontSize: T.sm, fontWeight: T.medium, color: C.tealText },

    // ── Actions ──
    actions: {
      flexDirection: "row", justifyContent: "space-between",
      marginHorizontal: S.lg, paddingTop: 4,
    },
    action: { flex: 1, alignItems: "center", gap: S.xs, minHeight: 72 },
    actionCircle: {
      width: 48, height: 48, borderRadius: 24,
      backgroundColor: isDark ? "rgba(255,255,255,0.16)" : C.card,
      alignItems: "center", justifyContent: "center",
      ...shadow("subtle", isDark),
    },
    actionGlass: { backgroundColor: "transparent", overflow: "hidden", shadowOpacity: 0, elevation: 0 },
    actionLabel: { fontSize: T.sm, fontWeight: T.medium, color: C.textPrimary },

    // ── Inset cards ──
    // Boxless: sections sit on the page under a small grey label, rows split by hairlines
    card: { marginTop: S.md },
    cardHeader: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between",
      paddingHorizontal: S.lg, paddingBottom: S.sm,
    },
    cardTitle: { fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary, letterSpacing: -0.2 },
    cardMeta: { fontSize: T.sm, color: C.textTertiary },
    cardFooter: { paddingHorizontal: S.md, paddingVertical: S.sm2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    cardLink: { fontSize: T.sm, fontWeight: T.semibold, color: C.tealText },
    sectionLink: { flexDirection: "row", alignItems: "center", gap: S["2xs"], minHeight: 44, marginVertical: -S.sm },
    agenda: { marginHorizontal: S.lg, marginTop: S.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    agendaHeader: { flexDirection: "row", alignItems: "center", paddingVertical: 14 },
    agendaDate: { flex: 1, alignItems: "center", paddingHorizontal: S.xs, gap: 3 },
    agendaLabel: { color: C.textSecondary, fontSize: T.xs, fontWeight: T.semibold, letterSpacing: 0.4 },
    agendaTitle: { color: C.textPrimary, fontSize: 19, fontWeight: T.semibold, textAlign: "center", letterSpacing: -0.4 },
    dayArrow: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.borderLight, alignItems: "center", justifyContent: "center" },
    flightWrap: { marginBottom: 4, borderRadius: R.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderLight },
    agendaLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, minHeight: 44, marginTop: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    groupHeader: {
      fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary, letterSpacing: -0.2,
      paddingHorizontal: S.lg, marginBottom: S.xs,
    },

    // ── Itinerary rows ──
    evRow: { flexDirection: "row", alignItems: "center", gap: S.sm, paddingHorizontal: S.md, paddingVertical: S.sm2, minHeight: 48 },
    evRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
    evTitle: { fontSize: T.md, fontWeight: T.semibold, color: C.textPrimary },
    evSub: { fontSize: T.sm, color: C.textSecondary, marginTop: 3 },
    evTime: { fontSize: T.base, fontWeight: T.semibold, color: C.tealText, fontVariant: ["tabular-nums"] },


    // ── Trip cards ──
    tripCards: { gap: S.sm2, paddingHorizontal: S.lg },
    tripCard: { gap: S.xs },
    tripArt: { borderRadius: R.sm, overflow: "hidden", backgroundColor: C.elevated },
    wideTrip: { minHeight: 158, justifyContent: "flex-end", borderRadius: R.lg, paddingTop: 44 },
    tripCaption: { paddingHorizontal: S.md, paddingTop: 54, paddingBottom: S.md, gap: 4 },
    wideTripName: { fontSize: T.xl, fontWeight: T.bold, letterSpacing: -0.4, color: "#fff" },
    wideTripDates: { fontSize: T.sm, fontWeight: T.medium, color: "rgba(255,255,255,0.9)" },
    tripCardBody: { gap: 1 },
    tripCardName: { fontSize: T.sm, fontWeight: T.semibold, color: C.textPrimary, lineHeight: 17 },
    tripCardSub: { fontSize: T.xs, color: C.textSecondary },
    // Dark enough that white text holds over a bright photo
    tripChip: {
      position: "absolute", top: S.xs, left: S.xs,
      paddingHorizontal: S.xs2, paddingVertical: 4, borderRadius: R.sm,
      backgroundColor: "rgba(0,0,0,0.62)",
    },
    tripChipText: { fontSize: T.xs, fontWeight: T.semibold, color: "#fff" },
    photoStrip: { gap: S.sm, paddingHorizontal: S.lg, paddingBottom: S.md },
    latestPhoto: {
      width: 132, height: 164, borderRadius: R.md,
      backgroundColor: C.elevated,
    },
    addPhotoTile: {
      backgroundColor: "transparent", borderWidth: 1.5, borderStyle: "dashed", borderColor: C.border,
      alignItems: "center", justifyContent: "center", gap: S.xs,
    },
    addPhotoText: { fontSize: T.xs, fontWeight: T.medium, color: C.textSecondary },
    emptyPhotoTile: { opacity: 0.45 },
    photoCaption: {
      flexDirection: "row", alignItems: "center", gap: S["2xs"], marginTop: S.xs2,
    },
    photoCaptionText: {
      fontSize: T.xs, color: C.textTertiary, maxWidth: 112,
    },

    // ── Offline banner ──
    offlineBanner: {
      flexDirection: "row", alignItems: "center", justifyContent: "center",
      gap: S.xs, paddingVertical: S.sm2, paddingHorizontal: S.md,
      backgroundColor: C.elevated, borderRadius: R.lg,
      marginHorizontal: S.md, marginTop: S.sm,
    },
    offlineText: {
      fontSize: T.sm, fontWeight: T.medium, color: C.textTertiary,
    },
  });
}
