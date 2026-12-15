import {
  View, Text, ScrollView, Pressable,
  StyleSheet, TextInput, KeyboardAvoidingView, Platform,
  ActivityIndicator, AppState, Keyboard, Linking, useWindowDimensions,
} from "react-native";
import type { TextInputInstance } from "react-native";
import { handOffTrip } from "@/services/joinHandoff";
import { parseTripInvite, type TripInvite } from "@/shared/tripInvite";
import { useListedTrips } from "@/services/listedTrips";
import { daysUntil, shortDay } from "@/shared/tripSummary";
import { CachedImage } from "@/components/CachedImage";
import { ScalePress } from "@/components/ScalePress";
import { PinCell, PIN_LEN, PIN_W } from "@/components/ui/PinCell";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "@/services/haptics";
import { useRouter, Stack } from "expo-router";
import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { X,
  CaretRight, CaretLeft, Scan, ClipboardText, SuitcaseSimple,
} from "phosphor-react-native";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTrips } from "@/context/TripsContext";
import { useTheme } from "@/context/ThemeContext";
import { type ThemeColors, T, R, S, SHEET_BAR_H } from "@/constants/theme";
import type { Trip } from "@/shared/types";
import { fetchTripByShortCode, fetchTripById } from "@/services/firebaseTrips";


let CameraView: typeof import("expo-camera").CameraView | null = null;
try {
  const cam = require("expo-camera");
  CameraView = cam.CameraView;
} catch { /* native module not in this build */ }

// ── QR Scanner Pane ──────────────────────────────────────────────────────────
function QRScanPane({ C, styles, onScanned }: {
  C: ThemeColors; styles: ReturnType<typeof makeStyles>; onScanned: (data: string) => void;
}) {
  const [permission, setPermission] = useState<{ granted: boolean; canAskAgain: boolean } | null>(null);
  const scannedRef = useRef(false);

  // Read the current state first so a granted camera opens straight away
  useEffect(() => {
    if (!CameraView) return;
    const check = async () => {
      try {
        const r = await require("expo-camera").Camera.getCameraPermissionsAsync();
        setPermission({ granted: r.granted, canAskAgain: r.canAskAgain });
      } catch { setPermission({ granted: false, canAskAgain: true }); }
    };
    void check();
    const listener = AppState.addEventListener("change", state => { if (state === "active") void check(); });
    return () => listener.remove();
  }, []);

  const requestPermission = useCallback(async () => {
    Haptics.selectionAsync();
    if (permission && !permission.canAskAgain) { Linking.openSettings(); return; }
    try {
      const r = await require("expo-camera").Camera.requestCameraPermissionsAsync();
      setPermission({ granted: r.status === "granted", canAskAgain: r.canAskAgain });
    } catch {
      // The request itself failed, so asking again won't help: show the way to Settings instead of doing nothing
      setPermission({ granted: false, canAskAgain: false });
    }
  }, [permission]);

  const handleBarcode = useCallback(({ data }: { data: string }) => {
    if (scannedRef.current) return;
    scannedRef.current = true;
    onScanned(data);
  }, [onScanned]);

  const granted = !!CameraView && !!permission?.granted;
  const blocked = !!permission && !permission.granted && !permission.canAskAgain;

  return (
    <View style={{ gap: S.sm }}>
      {/* The viewfinder is always there, so granting access doesn't move anything */}
      <View style={[styles.qrFrame, !granted && { backgroundColor: C.elevated, alignItems: "center", justifyContent: "center" }]}>
        {granted && CameraView ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={handleBarcode}
          />
        ) : (
          <>
            <Scan size={36} color={C.textTertiary} weight="light" />
            <Text style={styles.qrNote}>
              {!CameraView ? "QR scanning isn't available in this version" : blocked ? "Camera is off for Dalefy" : "Allow camera access to scan your invite"}
            </Text>
          </>
        )}
        <View style={[styles.qrCorner, { top: 12, left: 12 }]} />
        <View style={[styles.qrCorner, { top: 12, right: 12, transform: [{ rotate: "90deg" }] }]} />
        <View style={[styles.qrCorner, { bottom: 12, left: 12, transform: [{ rotate: "-90deg" }] }]} />
        <View style={[styles.qrCorner, { bottom: 12, right: 12, transform: [{ rotate: "180deg" }] }]} />
      </View>
      <Text style={styles.qrHint}>Scan the QR code from your organiser</Text>
      {!!CameraView && permission && !granted && (
        <ScalePress onPress={requestPermission} accessibilityRole="button" style={[styles.codeSubmit, { backgroundColor: C.tealDim, marginTop: S.md }]}>
          <Text style={[styles.codeSubmitText, { color: C.tealText }]}>{blocked ? "Open Settings" : "Allow camera"}</Text>
        </ScalePress>
      )}
    </View>
  );
}

type Mode = "entry" | "qr" | "saved";

export default function JoinScreen() {
  const { C } = useTheme();
  const { trips } = useTrips();
  const listed = useListedTrips();
  const invites = listed.filter(row => !trips.some(t => t.id === row.trip.id) && daysUntil(row.trip.end) >= 0);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => makeStyles(C, width), [C, width]);
  const [mode, setMode] = useState<Mode>("entry");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Trip | null>(null);
  const [retry, setRetry] = useState<TripInvite | null>(null);
  const [focused, setFocused] = useState(false);
  const input = useRef<TextInputInstance>(null);
  const locked = useRef(false);
  const scroll = useRef<import("react-native").ScrollViewInstance>(null);
  const saved = !!preview && trips.some(t => t.id === preview.id);
  const secondary = !!preview || mode !== "entry";
  const dates = (t: Trip) => shortDay(t.start) + " – " + shortDay(t.end);
  const close = () => router.canGoBack() ? router.back() : router.replace("/(tabs)");
  const switchMode = (next: Mode) => {
    Keyboard.dismiss();
    setMode(next);
    setError("");
    setRetry(null);
    setPreview(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  const lookup = async (invite: TripInvite) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setRetry(null);
    setError("");
    try {
      const trip = invite.kind === "pin" ? await fetchTripByShortCode(invite.value) : await fetchTripById(invite.value);
      if (!trip) {
        setError(invite.kind === "pin" ? "We couldn’t find that PIN. Check it with your organiser." : "This invite is unavailable. Ask your organiser for a new link.");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        input.current?.focus();
        return;
      }
      Keyboard.dismiss();
      setPreview(trip);
      scroll.current?.scrollTo({ y: 0, animated: false });
      Haptics.selectionAsync();
    } catch {
      setRetry(invite);
      setError("We couldn’t check your invite. Check your connection and try again.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const acceptInvite = (value: string, source: "paste" | "qr") => {
    const invite = parseTripInvite(value);
    setRetry(null);
    if (!invite) {
      setError(source === "qr" ? "That QR code isn’t a trip invite." : "Copy a trip PIN or invite link, then paste it here.");
      return;
    }
    setPin(invite.kind === "pin" ? invite.value : "");
    void lookup(invite);
  };
  const paste = async () => {
    try { acceptInvite(await Clipboard.getStringAsync(), "paste"); }
    catch { setError("Couldn’t paste. Enter the PIN from your organiser."); }
  };
  const changePin = (value: string) => {
    if (locked.current) return;
    if (value.length > PIN_LEN || (value.length >= 4 && value.length - pin.length > 1)) {
      acceptInvite(value, "paste");
      return;
    }
    const next = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    setPin(next);
    setError("");
    setRetry(null);
    if (next.length === PIN_LEN) void lookup({ kind: "pin", value: next });
  };
  const openTrip = (trip: Trip) => router.replace({ pathname: "/trip/[id]", params: { id: trip.id } });
  const confirm = () => {
    if (!preview || locked.current) return;
    locked.current = true;
    if (saved) { openTrip(preview); return; }
    const traveler = invites.find(row => row.trip.id === preview.id)?.travelerId;
    handOffTrip(preview);
    router.replace({ pathname: "/shared/[tripId]", params: { tripId: preview.id, join: "1", ...(traveler ? { traveler } : {}) } });
  };
  const tripRow = (trip: Trip, action: () => void) => (
    <Pressable key={trip.id} onPress={action} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <CachedImage uri={trip.image} style={styles.thumb} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.label}>{trip.name}</Text>
        <Text style={styles.detail}>{dates(trip)}</Text>
      </View>
      <CaretRight color={C.textSecondary} size={16} />
    </Pressable>
  );
  const feedback = busy ? (
    <View style={styles.status}><ActivityIndicator color={C.tealText} /><Text style={styles.detail}>Finding your trip…</Text></View>
  ) : error ? (
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
      {retry ? <Pressable accessibilityRole="button" style={styles.link} onPress={() => lookup(retry)}>
        <Text style={styles.action}>Try again</Text>
      </Pressable> : null}
    </View>
  ) : null;
  return (
    <>
      <Stack.Screen options={{
        headerShown: true, headerTransparent: Platform.OS === "ios", headerShadowVisible: false,
        title: preview ? (saved ? "Already added" : "Your invite") : mode === "qr" ? "Scan QR code" : mode === "saved" ? "My trips" : "Add a trip",
        headerTitleStyle: { color: C.textPrimary },
        headerLeft: () => (
          <Pressable onPress={secondary ? () => switchMode("entry") : close} hitSlop={8} disabled={busy && secondary}
            accessibilityRole="button" accessibilityLabel={secondary ? "Back" : "Close"} style={styles.close}>
            {secondary ? <CaretLeft size={20} color={C.textPrimary} weight="bold" /> : <X size={20} color={C.textPrimary} weight="bold" />}
          </Pressable>
        ),
      }} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: S.lg, paddingTop: Platform.OS === "ios" ? SHEET_BAR_H + S.sm : S.md, paddingBottom: insets.bottom + S.md }}>
          {preview ? (
            <View style={{ gap: S.md }}>
              <View style={styles.cover}>
                {!!preview.image && <CachedImage uri={preview.image} style={StyleSheet.absoluteFill} />}
                <LinearGradient colors={["transparent", "rgba(0,0,0,0.85)"]} style={StyleSheet.absoluteFill} />
                <Text style={styles.name}>{preview.name}</Text>
                <Text style={{ color: "#fff", fontSize: T.base }}>{dates(preview)}</Text>
              </View>
              {!!preview.organizer?.name && <Text style={styles.detail}>Organised by {preview.organizer.name}</Text>}
              <ScalePress onPress={confirm} accessibilityRole="button" style={styles.codeSubmit}>
                <Text style={styles.codeSubmitText}>{saved ? "Open itinerary" : "Join trip"}</Text>
              </ScalePress>
              <Pressable onPress={() => { setPin(""); switchMode("entry"); }} accessibilityRole="button" style={styles.link}>
                <Text style={styles.action}>Use another invite</Text>
              </Pressable>
            </View>
          ) : mode === "saved" ? (
            [...trips].sort((a,b) => b.start.localeCompare(a.start)).map(t => tripRow(t, () => openTrip(t)))
          ) : mode === "qr" ? (
            <>
              {busy || error ? feedback : <QRScanPane C={C} styles={styles} onScanned={data => acceptInvite(data, "qr")} />}
              {!!error && <Pressable onPress={() => switchMode("qr")} style={styles.link} accessibilityRole="button"><Text style={styles.action}>Scan again</Text></Pressable>}
              <Pressable disabled={busy} onPress={() => switchMode("entry")} style={styles.link} accessibilityRole="button"><Text style={styles.action}>Use a PIN or link</Text></Pressable>
            </>
          ) : (
            <>
              {invites.length > 0 && <View style={{ marginBottom: S.md }}>
                <Text style={styles.label}>Your invitations</Text>
                {invites.map(({ trip }) => tripRow(trip, () => { Keyboard.dismiss(); setPreview(trip); }))}
              </View>}
              <View style={styles.pinHeader}>
                <Text style={[styles.label, { flex: 1 }]}>Enter your trip PIN</Text>
                {pin.length > 0 && !busy && <Pressable onPress={() => { changePin(""); input.current?.focus(); }} hitSlop={8} accessibilityRole="button"><Text style={styles.action}>Clear</Text></Pressable>}
              </View>
              <View style={styles.boxes}>
                {Array.from({ length: PIN_LEN }, (_, i) => (
                  <PinCell key={i} index={i} ch={pin[i] || ""} active={focused && !busy && pin.length === i}
                    lit={false} resolving={busy} C={C} styles={styles} onPress={() => input.current?.focus()} />
                ))}
                <TextInput ref={input} value={pin} onChangeText={changePin} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                  autoCapitalize="characters" textContentType="oneTimeCode" autoCorrect={false} editable={!busy}
                  accessibilityLabel="Trip PIN" accessibilityHint="Enter the code from your organiser" caretHidden
                  selection={{ start: pin.length, end: pin.length }} returnKeyType="go"
                  onSubmitEditing={() => pin.length >= 4 ? lookup({ kind: "pin", value: pin }) : setError("Enter the full PIN from your organiser.")}
                  style={[StyleSheet.absoluteFill, { color: "transparent", backgroundColor: "transparent" }]} />
              </View>
              {feedback ?? <Text style={styles.hint}>Use the code from your organiser.</Text>}
              {pin.length >= 4 && pin.length < PIN_LEN && !busy && !retry && (
                <Pressable style={styles.link} accessibilityRole="button" onPress={() => lookup({ kind: "pin", value: pin })}><Text style={styles.action}>Find trip</Text></Pressable>
              )}
              <Pressable onPress={paste} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.row, { opacity: busy || pressed ? 0.5 : 1 }]}>
                <ClipboardText size={22} color={C.tealText} /><Text style={styles.rowText}>Paste PIN or invite link</Text>
              </Pressable>
              <Pressable onPress={() => switchMode("qr")} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.row, { opacity: busy || pressed ? 0.5 : 1 }]}>
                <Scan size={22} color={C.tealText} /><Text style={styles.rowText}>Scan QR code</Text><CaretRight color={C.textSecondary} size={16} />
              </Pressable>
              {trips.length > 0 && <Pressable onPress={() => switchMode("saved")} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { opacity: 0.5 }]}>
                <SuitcaseSimple size={22} color={C.tealText} /><Text style={styles.rowText}>My trips</Text>
                <Text style={styles.detail}>{trips.length}</Text><CaretRight color={C.textSecondary} size={16} />
              </Pressable>}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

function makeStyles(C: ThemeColors, width: number) {
  return StyleSheet.create({
    close: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
    pinHeader: { flexDirection: "row", alignItems: "center", marginBottom: S.sm2 },
    label: { fontSize: T.lg, fontWeight: T.semibold, color: C.textPrimary, letterSpacing: -0.3 },
    boxes: { flexDirection: "row", justifyContent: "center", gap: S.xs },
    pinCell: { width: Math.min(PIN_W, Math.floor((width - 2 * S.lg - (PIN_LEN - 1) * S.xs - 20) / PIN_LEN)), aspectRatio: 0.9, borderRadius: R.md, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
    pinCellText: { fontSize: T["2xl"], fontWeight: T.bold, color: C.textPrimary },
    pinCaret: { width: 2, height: 24, backgroundColor: C.teal },
    hint: { color: C.textSecondary, fontSize: T.sm, marginTop: S.sm, marginBottom: S.lg },
    error: { color: C.redText, fontSize: T.sm, lineHeight: 19, marginVertical: S.sm },
    status: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 46 },
    row: { flexDirection: "row", alignItems: "center", gap: S.sm2, paddingVertical: 12, minHeight: 54, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border },
    rowText: { flex: 1, fontSize: T.base, fontWeight: T.medium, color: C.textPrimary },
    detail: { fontSize: T.sm, color: C.textSecondary },
    thumb: { width: 66, height: 50, borderRadius: R.sm },
    link: { minHeight: 44, alignItems: "center", justifyContent: "center" },
    action: { color: C.tealText, fontWeight: T.semibold, fontSize: T.base },
    cover: { minHeight: 176, justifyContent: "flex-end", padding: S.md, borderRadius: R.xl, overflow: "hidden", gap: 4, backgroundColor: "#163537" },
    name: { color: "#fff", fontSize: T["2xl"], fontWeight: T.bold, letterSpacing: -0.4 },
    qrFrame: { width: "75%", maxWidth: 250, aspectRatio: 1, borderRadius: R.xl, overflow: "hidden", alignSelf: "center" },
    qrCorner: { position: "absolute", width: 32, height: 32, borderTopWidth: 3, borderLeftWidth: 3, borderColor: C.teal, borderTopLeftRadius: 10 },
    qrHint: { textAlign: "center", color: C.textPrimary, fontSize: T.base },
    qrNote: { textAlign: "center", color: C.textSecondary, marginTop: S.sm, paddingHorizontal: S.md },
    codeSubmit: { backgroundColor: C.teal, minHeight: 50, borderRadius: R.full, alignItems: "center", justifyContent: "center" },
    codeSubmitText: { fontSize: T.md, color: C.onAccent, fontWeight: T.semibold },
  });
}
