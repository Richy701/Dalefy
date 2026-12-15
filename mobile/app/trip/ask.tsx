import {
  View, Text, ScrollView, Pressable, TextInput,
  StyleSheet, Platform, Keyboard,
} from "react-native";
import type { ScrollViewInstance } from "react-native";
import Animated, { FadeIn as EnterFade, FadeInDown, Easing, useAnimatedKeyboard, useAnimatedStyle } from "react-native-reanimated";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { ArrowUp, Copy, Check, ChatsTeardrop, CaretRight } from "phosphor-react-native";
import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { useTrips } from "@/context/TripsContext";
import { useTheme } from "@/context/ThemeContext";
import { usePreferences } from "@/context/PreferencesContext";
import { useLinkedTravelerId } from "@/hooks/useLinkedTravelerId";
import { T, R, S, type ThemeColors } from "@/constants/theme";
import { DaleEventCard, Ground } from "@/components/DaleEventCard";
import { CachedImage } from "@/components/CachedImage";
import { LinearGradient } from "expo-linear-gradient";
import * as WebBrowser from "expo-web-browser";
import { BlurView } from "expo-blur";
import { StreamedText, TypingDots } from "@/components/DaleChat";
import { IconCircleButton } from "@/components/ui/IconCircleButton";
import { PhotoBackdrop, photoPalette } from "@/components/ui/PhotoBackdrop";
import { FadeIn } from "@/components/FadeIn";
import { todayKey } from "@/shared/tripSummary";
import { askTrip, type ChatTurn } from "@/services/tripChat";
import * as Haptics from "@/services/haptics";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { Trip, TravelEvent } from "@/shared/types";

const NATIVE_EDGE = Platform.OS === "ios" && isLiquidGlassAvailable();
// Liquid Glass on iOS 26, a system blur elsewhere
const GLASS = isLiquidGlassAvailable();

// Conversations last while the app is open, so stepping into an event and back keeps the thread
const sessions = new Map<string, ChatTurn[]>();

const EASE_OUT = Easing.out(Easing.cubic);
const CARD_STAGGER = 110;

function CopyButton({ text, color }: { text: string; color: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <Pressable
      onPress={() => {
        Clipboard.setStringAsync(text).then(() => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setCopied(true);
        }).catch(() => {});
      }}
      accessibilityRole="button"
      accessibilityLabel={copied ? "Copied" : "Copy answer"}
      hitSlop={10}
      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1, alignSelf: "flex-start", paddingVertical: 2 })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        {copied ? <Check size={15} color={color} weight="bold" /> : <Copy size={15} color={color} />}
        <Text style={{ fontSize: T.sm, fontWeight: T.medium, color }}>{copied ? "Copied" : "Copy"}</Text>
      </View>
    </Pressable>
  );
}

/** Starters built from what this trip actually has */
type Starter = { title: string; sub: string; ask: string };

function suggestions(trip: Trip, events: TravelEvent[]): Starter[] {
  const today = todayKey();
  const upcoming = events.filter(e => e.date >= today);
  const out: Starter[] = [{ title: "What's next", sub: "for me on this trip", ask: "What's next for me?" }];
  if (trip.start <= today && trip.end >= today) out.push({ title: "Tomorrow", sub: "what's planned", ask: "What's on tomorrow?" });
  else out.push({ title: "The first day", sub: "how it starts", ask: "What happens on the first day?" });
  if (upcoming.some(e => e.type === "flight")) out.push({ title: "My next flight", sub: "times and terminal", ask: "When's my next flight?" });
  if (events.some(e => e.type === "hotel")) out.push({ title: "Where I'm staying", sub: "hotels and check-in", ask: "Where am I staying?" });
  if ((trip.info ?? []).length) out.push({ title: "Before I go", sub: "anything to sort", ask: "Is there anything I need to sort before I go?" });
  if (events.some(e => e.type === "dining")) out.push({ title: "Meals", sub: "which are included", ask: "Which meals are included?" });
  return out.slice(0, 5);
}

export default function AskScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const [composerH, setComposerH] = useState(0);
  const { trips } = useTrips();
  const router = useRouter();
  const { C: themeC, isDark: themeDark } = useTheme();
  const insets = useSafeAreaInsets();
  const trip = trips.find(t => t.id === tripId);
  const photoPage = !!trip?.image;
  const C = useMemo(() => (photoPage ? photoPalette(themeC, themeDark, true) : themeC), [photoPage, themeC, themeDark]);
  const isDark = themeDark;
  const styles = useMemo(() => makeStyles(C), [C]);
  // Over the dark photo the boxes are frosted; on a light page they keep the card glass
  const cardGlass = photoPage && isDark ? "frost" as const : true;
  const linkedTravelerId = useLinkedTravelerId(tripId);
  const { prefs, setPref } = usePreferences();
  // Apple requires asking before personal data goes to a third-party AI; nothing is sent until they agree
  const consented = prefs.daleConsent;
  const firstName = (prefs.name || "").trim().split(/\s+/)[0].replace(/^./, c => c.toUpperCase());

  const [turns, setTurns] = useState<ChatTurn[]>(() => sessions.get(tripId ?? "") ?? []);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  // The answer currently being written out; older answers render in full
  const [streaming, setStreaming] = useState<number | null>(null);
  // Writing done: the event cards slide in one after another, each with a click
  const endStream = useCallback((cards: number) => {
    setStreaming(null);
    for (let k = 0; k < cards; k++) setTimeout(() => Haptics.selectionAsync(), 120 + k * CARD_STAGGER);
  }, []);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewH = useRef(0);

  // The composer sits on the home indicator inset, and right on the keyboard while it is up.
  // Android's inset is the navigation bar itself, so the box needs its own gap above it.
  // The page follows the keyboard itself: Android's edge-to-edge window no longer resizes for it.
  const keyboard = useAnimatedKeyboard();
  const keyboardPad = useAnimatedStyle(() => ({ paddingBottom: keyboard.height.value }));
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboardUp(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboardUp(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => { if (tripId) sessions.set(tripId, turns); }, [tripId, turns]);

  // Same events the itinerary shows this traveller by default
  const myEvents = useMemo(() => (trip?.events ?? []).filter(e =>
    !linkedTravelerId || !e.assignedTo?.length || e.assignedTo.includes(linkedTravelerId)), [trip?.events, linkedTravelerId]);
  const byId = useMemo(() => new Map((trip?.events ?? []).map(e => [e.id, e])), [trip?.events]);
  // When each stay ends, for "7-8 Nov, 1 night": its own end date, else the next stay, else the trip's end
  const stayEnds = useMemo(() => {
    const hotels = (trip?.events ?? []).filter(e => e.type === "hotel").sort((a, b) => a.date.localeCompare(b.date));
    return new Map(hotels.map((h, i) => [h.id, h.endDate || hotels.slice(i + 1).find(n => n.date > h.date)?.date || trip?.end || ""]));
  }, [trip?.events, trip?.end]);
  const starters = useMemo(() => (trip ? suggestions(trip, myEvents) : []), [trip, myEvents]);
  // After an answer, a few of the starters not asked yet, so the next question is one tap away
  const followUps = useMemo(() => {
    const asked = new Set(turns.filter(t => t.role === "user").map(t => t.content.trim().toLowerCase()));
    return starters.filter(q => !asked.has(q.ask.toLowerCase())).slice(0, 3);
  }, [starters, turns]);

  const ask = useCallback(async (base: ChatTurn[], text: string) => {
    const question = text.trim();
    if (!question || pending || !tripId || !consented) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const history = [...base.filter(t => !t.error), { role: "user" as const, content: question }];
    setTurns(history);
    setDraft("");
    setPending(true);
    try {
      const { reply, eventIds } = await askTrip(tripId, history);
      // A soft bump as the reply arrives, felt even with the phone at your side
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
      setStreaming(history.length);
      setTurns([...history, { role: "assistant", content: reply, eventIds }]);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setTurns([...history, { role: "assistant", content: e instanceof Error ? e.message : "Something went wrong.", error: true }]);
    } finally {
      setPending(false);
    }
  }, [pending, tripId, consented]);

  const send = useCallback((text: string) => ask(turns, text), [ask, turns]);

  // Ask the failed question again in place of the failed answer
  const retry = useCallback(() => {
    const idx = turns.map(t => t.role).lastIndexOf("user");
    if (idx >= 0) ask(turns.slice(0, idx), turns[idx].content);
  }, [turns, ask]);

  const headerOptions = {
    headerShown: true,
    title: "Ask Dale",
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
  };

  if (!trip) {
    return (
      <View style={[styles.safe, styles.center]}>
        <Stack.Screen options={headerOptions} />
        <Text style={styles.sub}>This trip isn't available</Text>
      </View>
    );
  }


  const canSend = !!draft.trim() && !pending;

  return (
    <View style={styles.safe}>
      {photoPage && <PhotoBackdrop dark={themeDark} uri={trip.image} />}
      <Stack.Screen options={headerOptions} />
      <Animated.View style={[{ flex: 1 }, keyboardPad]}>
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[styles.content, turns.length === 0 && styles.contentEmpty, { paddingBottom: S.md + composerH }]}
          onLayout={e => { viewH.current = e.nativeEvent.layout.height; }}
          onContentSizeChange={(_, h) => {
            // scrollToEnd ignores the inset under the transparent bar, so a short thread would slide up behind it.
            // Only follow the newest message once the thread is taller than the space below the bar.
            const bar = Platform.OS === "ios" ? insets.top + 44 : 0;
            if (turns.length && h + bar > viewH.current) scrollRef.current?.scrollToEnd({ animated: true });
          }}
        >
          {turns.length === 0 ? (
            <FadeIn style={styles.hello}>
              <View style={styles.cover}>
                {photoPage && <CachedImage uri={trip.image} style={StyleSheet.absoluteFill} accessible={false} />}
                <LinearGradient colors={["transparent", "rgba(0,0,0,0.82)"]} style={StyleSheet.absoluteFill} />
                <Text style={styles.coverName}>{trip.name}</Text>
              </View>
              <Text style={styles.helloTitle}>{firstName ? `Hi ${firstName}, how can I help?` : "How can I help?"}</Text>
              <Text style={styles.helloSub}>I can answer questions using your itinerary and your organiser’s notes.</Text>
              {!consented && (
                <View style={styles.consent}>
                  <Text accessibilityRole="header" style={styles.privacyTitle}>Before you start</Text>
                  <Text style={styles.consentText}>
                    Dale sends your questions and trip details, including travellers’ names, to Anthropic’s Claude AI to answer you.
                  </Text>
                  <Text style={styles.consentText}>Anthropic doesn’t use this information to train Claude.</Text>
                  <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync("https://dalefy.app/privacy.html")} style={styles.policy}>
                    <Text style={styles.retry}>Privacy policy</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => { Haptics.selectionAsync(); setPref("daleConsent", true); }}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.consentButton, { backgroundColor: C.teal, opacity: pressed ? 0.8 : 1 }]}
                  >
                    <Text style={[styles.consentButtonText, { color: C.onAccent }]}>Agree and start</Text>
                  </Pressable>
                  <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, minHeight: 44, justifyContent: "center" })}>
                    <Text style={styles.consentNotNow}>Not now</Text>
                  </Pressable>
                </View>
              )}
              {/* What to ask, built from what this trip actually has */}
              {consented && starters.length > 0 ? (
                <View style={styles.starterList}>
                  <View style={styles.questions}>
                  {starters.map((q, index) => (
                    <Pressable
                      key={q.ask}
                      onPress={() => send(q.ask)}
                      accessibilityRole="button"
                      accessibilityLabel={q.ask}
                      style={({ pressed }) => [styles.starterRow, index > 0 && styles.questionDivider, { opacity: pressed ? 0.7 : 1 }]}
                    >
                      <Text style={styles.starterTitle}>{q.ask}</Text>
                      <CaretRight size={14} color={C.textTertiary} weight="regular" />
                    </Pressable>
                  ))}
                  </View>
                </View>
              ) : null}
            </FadeIn>
          ) : (
            turns.map((t, i) => t.role === "user" ? (
              <Animated.View key={i} entering={FadeInDown.duration(260).easing(EASE_OUT)} style={styles.userBubble}>
                <Text style={styles.userText} selectable>{t.content}</Text>
              </Animated.View>
            ) : (
              <Animated.View key={i} entering={EnterFade.duration(180)} style={styles.answer}>
                <View style={styles.daleTag}>
                  <View style={[styles.daleDot, { backgroundColor: C.teal }]}>
                    <ChatsTeardrop size={11} color={C.onAccent} weight="fill" />
                  </View>
                  <Text style={styles.daleName}>Dale</Text>
                </View>
                <StreamedText
                  text={t.content}
                  style={[styles.answerText, t.error && { color: C.redText }]}
                  animate={streaming === i}
                  onDone={() => endStream((t.eventIds ?? []).filter(id => byId.has(id)).length)}
                  onTick={streaming === i ? Haptics.selectionAsync : undefined}
                />
                {streaming === i ? null : (
                  <Animated.View entering={EnterFade.duration(220)} style={{ gap: S.xs }}>
                    {(t.eventIds ?? []).map(id => byId.get(id)).filter((e): e is TravelEvent => !!e).map((ev, k) => (
                      <Animated.View key={ev.id} entering={k ? FadeInDown.duration(280).easing(EASE_OUT).delay(k * CARD_STAGGER) : FadeInDown.duration(280).easing(EASE_OUT)}>
                      <DaleEventCard
                        ev={ev}
                        C={C}
                        glass={cardGlass}
                        stayEnd={stayEnds.get(ev.id)}
                        onPress={() => { Haptics.selectionAsync(); router.push(`/trip/event?tripId=${trip.id}&eventId=${ev.id}`); }}
                      />
                      </Animated.View>
                    ))}
                    {t.error ? (i === turns.length - 1 ? (
                      <Pressable onPress={retry} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, alignSelf: "flex-start" })}>
                        <Text style={styles.retry}>Try again</Text>
                      </Pressable>
                    ) : null) : (
                      <CopyButton text={t.content} color={C.textTertiary} />
                    )}
                    {!t.error && i === turns.length - 1 && !pending && followUps.length > 0 ? (
                      <View style={styles.followUps}>
                        {followUps.map(q => (
                          <Pressable
                            key={q.ask}
                            onPress={() => send(q.ask)}
                            accessibilityRole="button"
                            accessibilityLabel={q.ask}
                            style={({ pressed }) => [styles.followUp, { opacity: pressed ? 0.7 : 1 }]}
                          >
                            <Ground glass={cardGlass} C={C} />
                            <Text style={styles.followUpText} numberOfLines={1}>{q.ask}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </Animated.View>
                )}
              </Animated.View>
            ))
          )}
          {pending ? <TypingDots C={C} /> : null}
        </ScrollView>

        {/* The composer floats over the thread, like Messages: the thread scrolls on under the glass field,
            and the composer's measured height keeps the last message clear of it. It stays in the layout
            (pulled up by its own height) so the keyboard still lifts it. */}
        <View onLayout={e => setComposerH(e.nativeEvent.layout.height)} style={{ marginTop: -composerH }}>
        <View style={[styles.composer, { paddingBottom: keyboardUp ? S.xs : Platform.OS === "android" ? insets.bottom + S.md : Math.max(insets.bottom, S.sm) }, !consented && { display: "none" }]}>
          {/* One rounded glass field with the send button inside it */}
          <View style={styles.field}>
            {GLASS
              ? <GlassView glassEffectStyle="regular" style={[StyleSheet.absoluteFill, styles.fieldGlass]} />
              : Platform.OS === "android"
              ? <View style={[StyleSheet.absoluteFill, styles.fieldGlass, { backgroundColor: C.elevated }]} />
              : <BlurView tint={isDark ? "systemChromeMaterialDark" : "systemChromeMaterialLight"} intensity={90} style={[StyleSheet.absoluteFill, styles.fieldGlass]} />}
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Message Dale"
              placeholderTextColor={C.textTertiary}
              style={styles.input}
              multiline
              maxLength={1000}
              returnKeyType="send"
              submitBehavior="submit"
              onSubmitEditing={() => send(draft)}
              accessibilityLabel="Message Dale"
              keyboardAppearance={isDark ? "dark" : "light"}
            />
            <IconCircleButton
              size={34}
              variant={canSend ? "accent" : "elevated"}
              onPress={() => send(draft)}
              accessibilityLabel="Send"
              // The page palette, not the app theme: photo pages stay dark in light mode
              style={!canSend ? { backgroundColor: C.border } : undefined}
            >
              <ArrowUp size={17} weight="bold" color={canSend ? C.onAccent : C.textTertiary} />
            </IconCircleButton>
          </View>
        </View>
        </View>
      </Animated.View>
    </View>
  );
}

function makeStyles(C: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.bg },
    center: { alignItems: "center", justifyContent: "center" },
    content: { paddingHorizontal: S.md, paddingTop: S.sm, paddingBottom: S.md, gap: S.md },

    contentEmpty: { flexGrow: 1, paddingTop: S.lg },
    hello: { gap: S.xs },
    cover: { minHeight: 144, justifyContent: "flex-end", padding: S.md, borderRadius: R.xl, overflow: "hidden", backgroundColor: C.tealDim, marginBottom: S.md },
    coverName: { fontSize: T.xl, fontWeight: T.bold, color: "#fff", letterSpacing: -0.4 },
    helloTitle: { fontSize: 25, lineHeight: 31, fontWeight: T.bold, color: C.textPrimary, letterSpacing: -0.6 },
    consent: { marginTop: S.md, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border, paddingTop: S.lg, gap: S.xs },
    privacyTitle: { fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary },
    policy: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", marginBottom: S.xs },
    consentText: { fontSize: T.base, lineHeight: 22, color: C.textSecondary },
    consentButton: { minHeight: 48, paddingHorizontal: S.xl, borderRadius: R.lg, alignItems: "center", justifyContent: "center", alignSelf: "stretch" },
    consentButtonText: { fontSize: T.md, fontWeight: T.semibold },
    consentNotNow: { textAlign: "center", fontSize: T.base, fontWeight: T.medium, color: C.textSecondary },
    helloSub: { fontSize: T.base, lineHeight: 21, color: C.textSecondary },
    sub: { fontSize: T.base, color: C.textSecondary, lineHeight: 21 },

    starterList: { marginTop: S.sm },
    questions: { backgroundColor: C.elevated, borderRadius: R.lg, paddingHorizontal: S.md, overflow: "hidden" },
    questionDivider: { borderTopColor: C.border, borderTopWidth: StyleSheet.hairlineWidth },
    starterRow: { flexDirection: "row", alignItems: "center", gap: S.sm, minHeight: 54, paddingVertical: S.sm },
    daleTag: { flexDirection: "row", alignItems: "center", gap: S.xs, marginBottom: 2 },
    daleDot: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    daleName: { fontSize: T.sm, fontWeight: T.semibold, color: C.textSecondary },
    followUps: { flexDirection: "row", flexWrap: "wrap", gap: S.xs, marginTop: S.sm },
    followUp: { paddingHorizontal: S.sm2, paddingVertical: S.xs + 2, borderRadius: R.lg, overflow: "hidden" },
    followUpText: { fontSize: T.sm, fontWeight: T.medium, color: C.textPrimary },
    starterTitle: { flex: 1, lineHeight: 22, fontSize: T.base, fontWeight: T.medium, color: C.textPrimary },
    starterSub: { fontSize: T.sm, color: C.textSecondary, marginTop: 2 },

    userBubble: {
      alignSelf: "flex-end", maxWidth: "82%",
      backgroundColor: C.elevated, borderRadius: R.lg,
      paddingHorizontal: S.sm2 + 4, paddingVertical: S.sm2,
    },
    userText: { fontSize: T.md, lineHeight: 22, color: C.textPrimary },

    answer: { gap: S.xs, paddingRight: S.lg },
    answerText: { fontSize: T.md, lineHeight: 24, color: C.textPrimary },
    retry: { fontSize: T.base, fontWeight: T.semibold, color: C.tealText },

    composer: { paddingHorizontal: S.md, paddingTop: S.xs },
    field: {
      flexDirection: "row", alignItems: "flex-end", gap: S.xs,
      minHeight: 50, borderRadius: 25, overflow: "hidden",
      borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
      paddingLeft: S.md, paddingRight: 8, paddingVertical: 8,
    },
    fieldGlass: { borderRadius: 25 },
    input: {
      flex: 1, maxHeight: 120, minHeight: 34,
      paddingTop: 7, paddingBottom: 7, paddingHorizontal: 0,
      fontSize: T.md, color: C.textPrimary,
    },
  });
}
