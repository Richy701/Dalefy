import { useMemo, useRef, useCallback, useState } from "react";
import {
  Alert, ScrollView, Switch, View, Text, SectionList, Pressable, StyleSheet, Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Reanimated, { useAnimatedStyle, interpolate, Extrapolation, type SharedValue } from "react-native-reanimated";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import type { NativeSyntheticEvent } from "react-native";
import type { ContextMenuOnPressNativeEvent } from "react-native-context-menu-view";
import type { GlyphIcon } from "@/components/ui/CategoryDot";
import ContextMenu from "@/components/ContextMenu";
import {
  Bell, Trash, AirplaneLanding, AirplaneTakeoff,
  Warning, Bed, ForkKnife, CalendarDots, Car, Check,
  CheckCircle, SlidersHorizontal,
  CaretRight,
} from "phosphor-react-native";
import { Image as ExpoImage } from "expo-image";
import { useTheme } from "@/context/ThemeContext";
import { useTrips } from "@/context/TripsContext";
import { useNotifications } from "@/context/NotificationContext";
import { useHaptic } from "@/hooks/useHaptic";
import { T, S, SHEET_BAR_H, categoryTone, type ThemeColors } from "@/constants/theme";
import { usePreferences } from "@/context/PreferencesContext";
import { PlaneIcon } from "@/components/ui/PlaneIcon";
import type { Notification, Trip } from "@/shared/types";
import { notificationPath } from "@/services/notificationTarget";
import { airlineLogo } from "@/shared/airlineLogos";

/** Airline status words as a traveller would say them: "Expected" is on time */
function statusWords(raw: string): string {
  const k = raw.toLowerCase().replace(/[\s_-]+/g, "");
  if (/^(expected|scheduled|ontime)$/.test(k)) return "On time";
  if (k === "confirmed") return "Flight confirmed";
  const words = raw.replace(/([a-z])([A-Z])/g, "$1 $2").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * What a row shows. The text is tidied here so notifications already in the inbox read better too:
 * an itinerary change leads with the change itself, airline status words become plain ones,
 * filler is dropped and "·" separators become commas.
 */
function displayText(n: Notification): { title: string; detail: string } {
  let lines = (n.detail || "").split("\n").flatMap(l => l.split(" · ")).map(l => l.trim()).filter(Boolean)
    .filter(l => l !== "Open the trip for the latest details.")
    .map(l => l.replace(/^Status: (.+)$/, (_, st: string) => statusWords(st)));
  let title = n.message;
  if (/^your itinerary has changed$/i.test(n.message.trim()) && lines.length) {
    title = lines[0];
    lines = lines.slice(1);
    if (!lines.length) lines = ["Itinerary update"];
  }
  return { title, detail: lines.join("\n") };
}

/** A flight notice's airline logo, from the flight number in its title ("QR 110 is boarding") */
function flightLogo(n: Notification): number | null {
  if (n.type !== "flight" && n.type !== "boarding" && n.type !== "landed") return null;
  return airlineLogo(n.message.match(/\b([A-Z0-9]{2})\s?\d{1,4}\b/)?.[1]);
}

const ON_RED = "#fff";
const SWIPE_SLOT = 76;

interface Props {
  onClose: () => void;
}

/* ── Date grouping helpers ── */

function getNotifEpoch(id: string): number {
  const epoch = parseInt(id.split("-")[0], 10);
  return isNaN(epoch) || epoch < 1e12 ? Date.now() : epoch;
}

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

type Section = { label: string; data: Notification[] };

function groupNotifications(notifs: Notification[]): Section[] {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const groups = new Map<string, Section>();

  for (const n of notifs) {
    const d = new Date(getNotifEpoch(n.id));
    const label = isSameDay(d, today) ? "Today" : isSameDay(d, yesterday) ? "Yesterday"
      : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: d.getFullYear() !== today.getFullYear() ? "numeric" : undefined });
    if (!groups.has(label)) groups.set(label, { label, data: [] });
    groups.get(label)!.data.push(n);
  }
  return Array.from(groups.values());
}

/* ── Icon config by notification type ── */

function getNotifIcon(n: { type: string; message: string }) {
  const msg = n.message.toLowerCase();

  if (n.type === "warning" || msg.includes("cancelled") || msg.includes("delayed"))
    return Warning;
  if (n.type === "landed" || msg.includes("landed"))
    return AirplaneLanding;
  if (n.type === "boarding" || msg.includes("boarding"))
    return AirplaneTakeoff;
  if (n.type === "flight" || msg.includes("flight") || msg.includes("gate") || msg.includes("terminal"))
    return PlaneIcon;
  if (n.type === "hotel" || msg.includes("hotel") || msg.includes("check-in"))
    return Bed;
  if (n.type === "dining" || msg.includes("dining") || msg.includes("restaurant"))
    return ForkKnife;
  if (n.type === "transfer" || msg.includes("transfer") || msg.includes("pickup"))
    return Car;
  if (n.type === "activity")
    return CalendarDots;
  if (n.type === "success")
    return CheckCircle;
  if (/\b(?:vs|ba)\s?\d+\b|\bdepart/.test(msg))
    return PlaneIcon;
  return Bell;
}

/** Circle colours: the itinerary's category tones, red for problems, teal for everything else */
function getNotifTone(n: { type: string; message: string }, Icon: GlyphIcon, C: ThemeColors) {
  if (Icon === Warning) return { fg: C.redText, bg: C.redDim };
  if (Icon === PlaneIcon || Icon === AirplaneLanding || Icon === AirplaneTakeoff) return categoryTone("flight", C);
  if (Icon === Bed) return categoryTone("hotel", C);
  if (Icon === ForkKnife) return categoryTone("dining", C);
  if (Icon === Car) return categoryTone("transfer", C);
  if (Icon === CalendarDots) return categoryTone("activity", C);
  return { fg: C.tealText, bg: C.tealDim };
}

/** A like shows who liked it and which photo. Older inbox rows carry no avatar, so the liker is found by
 *  exact name: their profile picture saved on the like, else the trip's photo of them. */
function photoNotice(n: Notification, trips: Trip[]): { avatar?: string; thumb?: string } {
  if (!n.mediaId || !n.tripId) return {};
  const trip = trips.find(t => t.id === n.tripId);
  const photo = trip?.media?.find(m => m.id === n.mediaId);
  const likedBy = (name: string) => n.detail.startsWith(`${name} liked your photo`);
  const own = photo?.likes?.find(l => !!l.avatar && likedBy(l.name))?.avatar;
  const listed = trip?.travelers?.find(t => !!t.avatar && likedBy(t.name))?.avatar;
  return { avatar: n.avatar ?? own ?? listed, thumb: photo?.thumbUrl ?? photo?.url };
}

/* ── Main sheet ── */

function AlertPreferences({ C, styles }: { C: ThemeColors; styles: ReturnType<typeof makeStyles> }) {
  const { prefs, setPref } = usePreferences();
  const haptic = useHaptic();
  return (
    <View style={styles.preferences}>
      {([
        ["tripReminders", "Trip reminders", "Before flights, transfers and activities"],
        ["itineraryUpdates", "Itinerary updates", "When your organiser changes the plan"],
      ] as const).map(([key, title, detail]) => (
        <View key={key} style={styles.preference}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.itemMessage}>{title}</Text>
            <Text style={styles.itemDetail}>{detail}</Text>
          </View>
          <Switch accessibilityLabel={title} value={prefs[key]} trackColor={{ false: C.toggleTrack, true: C.teal }}
            onValueChange={value => { haptic.selection(); setPref(key, value); }} />
        </View>
      ))}
    </View>
  );
}

export function NotificationList({ onClose }: Props) {
  const { C } = useTheme();
  const router = useRouter();
  const { notifications, unreadCount, markRead, markAllRead, removeNotification, clearAll } = useNotifications();
  const { trips } = useTrips();
  const styles = useMemo(() => makeStyles(C), [C]);
  const haptic = useHaptic();
  const [preferences, setPreferences] = useState(false);
  const sections = useMemo(() => groupNotifications(notifications), [notifications]);

  const handleNavigate = useCallback((n: Notification) => {
    if (!n.read) markRead(n.id);
    if (n.tripId) {
      onClose();
      setTimeout(() => router.push(notificationPath({ tripId: n.tripId!, eventId: n.eventId, date: n.date, infoId: n.infoId, mediaId: n.mediaId }) as Href), 300);
    }
  }, [markRead, onClose, router]);

  return (
      <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaView style={styles.safe} edges={["bottom"]}>
        {notifications.length === 0 ? (
          <ScrollView contentContainerStyle={styles.emptyWrap} showsVerticalScrollIndicator={false}>
            <View style={styles.emptyHero}>
              <View style={styles.bell}><Bell size={28} color={C.tealText} weight="duotone" /></View>
              <Text style={styles.emptyTitle}>You’re all caught up</Text>
              <Text style={[styles.itemDetail, { textAlign: "center" }]}>New trip alerts will appear here.</Text>
            </View>
            <AlertPreferences C={C} styles={styles} />
          </ScrollView>
        ) : (
          <SectionList
            ListHeaderComponent={
              <>
                <View style={styles.countRow}>
                  <Pressable onPress={() => setPreferences(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: preferences }}
                    style={styles.settingsButton}>
                    <SlidersHorizontal size={18} color={C.textPrimary} />
                    <Text style={styles.countText}>{preferences ? "Hide settings" : "Alert settings"}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      if (unreadCount) { haptic.light(); markAllRead(); return; }
                      Alert.alert("Clear all notifications?", "This removes every message from this inbox.", [
                        { text: "Cancel", style: "cancel" }, { text: "Clear all", style: "destructive", onPress: clearAll },
                      ]);
                    }}
                    accessibilityRole="button" style={styles.headerTextBtn}>
                    <Text style={styles.readAllLabel}>{unreadCount ? `Mark all read (${unreadCount})` : "Clear all"}</Text>
                  </Pressable>
                </View>
                {preferences && <AlertPreferences C={C} styles={styles} />}
              </>
            }
            sections={sections}
            keyExtractor={n => n.id}
            stickySectionHeadersEnabled={false}
            renderSectionHeader={({ section }) => (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle} accessibilityRole="header">{section.label}</Text>
              </View>
            )}
            renderItem={({ item }) => (
              <NotificationRow
                notification={item}
                photo={photoNotice(item, trips)}
                tripName={trips.find(t => t.id === item.tripId)?.name}
                C={C}
                styles={styles}
                onPress={() => { haptic.light(); handleNavigate(item); }}
                onMarkRead={() => { haptic.light(); markRead(item.id); }}
                onRemove={() => { haptic.medium(); removeNotification(item.id); }}
              />
            )}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
          />
        )}
      </SafeAreaView>
      </GestureHandlerRootView>
  );
}

/* ── Swipeable notification row ── */

interface RowProps {
  notification: Notification;
  tripName?: string;
  photo: { avatar?: string; thumb?: string };
  C: ThemeColors;
  styles: ReturnType<typeof makeStyles>;
  onPress: () => void;
  onMarkRead: () => void;
  onRemove: () => void;
}

function NotificationRow({ notification: n, tripName, photo, C, styles, onPress, onMarkRead, onRemove }: RowProps) {
  const shown = displayText(n);
  const swipeRef = useRef<SwipeableMethods>(null);
  const Icon = getNotifIcon(n);
  const tone = getNotifTone(n, Icon, C);
  const navigable = n.tripId != null;

  const actionWidth = n.read ? SWIPE_SLOT : SWIPE_SLOT * 2;
  const renderRightActions = useCallback((progress: SharedValue<number>, translation: SharedValue<number>) => (
    <SwipeActions
      progress={progress}
      translation={translation}
      width={actionWidth}
      read={n.read}
      C={C}
      styles={styles}
      onMarkRead={() => { swipeRef.current?.close(); onMarkRead(); }}
      onRemove={() => { swipeRef.current?.close(); onRemove(); }}
    />
  ), [n.read, C, styles, onMarkRead, onRemove, actionWidth]);

  const contextActions = [
    ...(!n.read ? [{ title: "Mark read", systemIcon: "checkmark.circle" }] : []),
    ...(navigable ? [{ title: "View Trip", systemIcon: "airplane" }] : []),
    { title: "Delete", systemIcon: "trash", destructive: true },
  ];

  const handleContextAction = useCallback((e: NativeSyntheticEvent<ContextMenuOnPressNativeEvent>) => {
    const action = e.nativeEvent.name;
    if (action === "Mark read") onMarkRead();
    if (action === "View Trip") onPress();
    if (action === "Delete") onRemove();
  }, [onMarkRead, onPress, onRemove]);

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      containerStyle={styles.swipeContainer}
      renderRightActions={renderRightActions}
      overshootRight={false}
      rightThreshold={40}
      friction={2}
    >
      <View style={styles.itemOpaqueBase}>
        <ContextMenu
          actions={contextActions}
          onPress={handleContextAction}
          previewBackgroundColor="transparent"
        >
          <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={`${n.read ? "" : "Unread, "}${tripName || "Dalefy"}, ${n.time}, ${shown.detail ? `${shown.title}. ${shown.detail}` : shown.title}`}
            // Swipe and long-press have VoiceOver equivalents
            accessibilityActions={[
              ...(!n.read ? [{ name: "markRead", label: "Mark read" }] : []),
              { name: "delete", label: "Delete" },
            ]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName === "markRead") onMarkRead();
              if (e.nativeEvent.actionName === "delete") onRemove();
            }}
            style={({ pressed }) => [
              styles.item,
              pressed && styles.itemPressed,
            ]}
          >
            {/* iOS notification shape: coloured circle, title with the time on the right, detail underneath */}
            <View style={styles.itemRow}>
              {photo.avatar ? (
                <ExpoImage source={{ uri: photo.avatar }} style={[styles.iconWrap, { backgroundColor: C.elevated }]} contentFit="cover" accessibilityIgnoresInvertColors />
              ) : flightLogo(n) ? (
                // The airline's own mark on a white plate, as on the flight cards
                <ExpoImage source={flightLogo(n)!} style={[styles.iconWrap, { backgroundColor: "#fff" }, n.read && { opacity: 0.6 }]} contentFit="cover" accessibilityIgnoresInvertColors />
              ) : (
                <View style={[styles.iconWrap, { backgroundColor: tone.bg }, n.read && { opacity: 0.6 }]}>
                  {/* eslint-disable-next-line react-hooks/static-components -- Icon is an imported icon returned by getNotifIcon, not a component created in render */}
                  <Icon size={18} color={tone.fg} weight="fill" />
                </View>
              )}

              <View style={styles.itemContent}>
                <View style={styles.itemTitleRow}>
                  <Text style={styles.source} numberOfLines={1}>{tripName || (n.mediaId ? "Gallery" : "Dalefy")}</Text>
                  {!!n.time && <Text style={styles.itemTime}>{n.time}</Text>}
                </View>
                  <Text
                    style={[styles.itemMessage, n.read && styles.itemMessageRead]}
                  >
                    {shown.title}
                  </Text>
                {!!shown.detail && (
                  <Text style={styles.itemDetail}>
                    {shown.detail}
                  </Text>
                )}
              </View>
              {photo.thumb
                ? <ExpoImage source={{ uri: photo.thumb }} style={styles.photoThumb} contentFit="cover" accessibilityIgnoresInvertColors />
                : navigable ? <CaretRight size={14} color={C.textTertiary} weight="regular" /> : null}
            </View>
          </Pressable>
        </ContextMenu>
      </View>
    </ReanimatedSwipeable>
  );
}

/** Rows are see-through on the glass sheet, so the panels travel with the row's edge and only ever
 *  fill the gap it leaves, never sitting underneath the row's text */
function SwipeActions({ progress, translation, width, read, C, styles, onMarkRead, onRemove }: {
  progress: SharedValue<number>;
  translation: SharedValue<number>;
  width: number;
  read: boolean;
  C: ThemeColors;
  styles: ReturnType<typeof makeStyles>;
  onMarkRead: () => void;
  onRemove: () => void;
}) {
  const animated = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.02, 1], [0, 1, 1]),
    transform: [{ translateX: interpolate(translation.value, [-width, 0], [0, width], Extrapolation.CLAMP) }],
  }));
  return (
    <Reanimated.View style={[styles.swipeActions, { width }, animated]}>
      {!read && (
        <Pressable
          style={({ pressed }) => [styles.swipeSlot, { backgroundColor: C.teal, opacity: pressed ? 0.8 : 1 }]}
          onPress={onMarkRead}
          accessibilityRole="button"
          accessibilityLabel="Mark read"
        >
          <Check size={22} color={C.onAccent} weight="bold" />
        </Pressable>
      )}
      <Pressable
        style={({ pressed }) => [styles.swipeSlot, { backgroundColor: C.red, opacity: pressed ? 0.8 : 1 }]}
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel="Delete notification"
      >
        <Trash size={22} color={ON_RED} weight="bold" />
      </Pressable>
    </Reanimated.View>
  );
}

function makeStyles(C: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: "transparent", overflow: "hidden" as const },

    headerTextBtn: { minHeight: 44, justifyContent: "center" },
    readAllLabel: { fontSize: T.sm, fontWeight: T.semibold, color: C.tealText },
    countRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" },
    settingsButton: { minHeight: 44, flexDirection: "row", gap: 6, alignItems: "center" },
    countText: { fontSize: T.sm, fontWeight: T.medium, color: C.textPrimary },
    source: { flex: 1, fontSize: T.sm, fontWeight: T.medium, color: C.textSecondary },
    preferences: { marginTop: S.sm },
    preference: { flexDirection: "row", alignItems: "center", gap: S.sm, paddingVertical: S.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border },

    // Section headers
    sectionTitle: { fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary, letterSpacing: -0.2 },
    sectionHeader: {
      paddingHorizontal: 0,
      paddingTop: S.md,
      paddingBottom: S.xs2,
    },

    // List
    list: { paddingTop: Platform.OS === "ios" ? SHEET_BAR_H : 0, paddingHorizontal: S.lg, paddingBottom: S["2xl"] },

    // Swipe container
    swipeContainer: {
      overflow: "hidden" as const,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: C.border,
    },

    // Row base, see-through on the glass sheet
    itemOpaqueBase: {
      overflow: "hidden" as const,
    },

    // Notification item
    item: {
      position: "relative" as const,
      paddingHorizontal: 0,
      paddingVertical: S.md,
    },
    itemPressed: {
      backgroundColor: C.elevated,
    },
    itemRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: S.sm2,
    },
    iconWrap: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center" as const,
      justifyContent: "center" as const,
    },
    photoThumb: { width: 44, height: 44, borderRadius: 8, backgroundColor: C.elevated },
    itemContent: { flex: 1, minWidth: 0, gap: 3 },
    itemTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: S.sm,
    },
    itemMessage: {
      fontSize: T.base,
      lineHeight: 21,
      fontWeight: T.semibold,
      color: C.textPrimary,
    },
    itemMessageRead: {
      fontWeight: T.medium,
      color: C.textPrimary,
    },
    itemDetail: {
      fontSize: 14,
      color: C.textPrimary,
      opacity: 0.78,
      lineHeight: 20,
    },

    itemTime: {
      fontSize: T.sm,
      fontWeight: T.medium,
      color: C.textTertiary,
    },

    // Swipe actions
    // Mail-style: flush full-height panels, icon only, no gaps
    swipeActions: {
      flexDirection: "row",
      alignItems: "stretch",
    },
    swipeSlot: {
      width: SWIPE_SLOT,
      alignItems: "center",
      justifyContent: "center",
    },

    // Empty state
    emptyWrap: { paddingTop: Platform.OS === "ios" ? SHEET_BAR_H : 0, paddingHorizontal: S.lg, paddingBottom: S.md },
    emptyHero: { alignItems: "center", gap: 5, paddingVertical: S.sm },
    bell: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center", backgroundColor: C.tealDim, marginBottom: 5 },
    emptyTitle: { fontSize: T.xl, fontWeight: T.bold, letterSpacing: -0.4, color: C.textPrimary, textAlign: "center" },
  });
}
