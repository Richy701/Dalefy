import { RichTextEditor } from "@/components/shared/RichTextEditor";
import { FormattedText } from "@/components/shared/FormattedText";
import { useSavePerson } from "@/hooks/useSavePerson";
import { combinePeople } from "@/lib/peopleDirectory";
import { OrganizerPersonSelect } from "@/components/workspace/OrganizerPersonSelect";
import { useBulkPeopleImport } from "@/hooks/useBulkPeopleImport";
import { parseTimeInput, formatTimeInput, isValidTimeInput, TIME_INPUT_ERROR } from "@/lib/timeInput";
import { useState, useMemo, useRef, useEffect, useCallback, lazy, Suspense } from "react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, arrayMove, useSortable, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  Ticket, Headset, ChatCircleText, Megaphone, CaretLeft, Files, Moon, Sun, CircleHalf, MapTrifold as MapIcon, SpinnerGap, Plus, AirplaneTilt, Bed, Compass, ForkKnife, Car, Camera, CalendarDots, Users, MapPin, MagicWand, TextAa, MagnifyingGlass, X, Upload, CaretRight, Video, Image as ImageIcon2, Trash, Pencil, PaperPlaneTilt, ShareNetwork, Check, FileText, Paperclip, Phone, Envelope, Eye, EyeSlash, EnvelopeOpen, DotsThreeVertical, DotsSixVertical, ListChecks, DeviceMobileCamera, Train, Bus, Boat, Anchor, UserPlus, DeviceMobile, LinkSimple, Archive, ArrowCounterClockwise, Wallet, ClockCounterClockwise, ImageSquare, LockSimple, UsersThree,
} from "@phosphor-icons/react";
import { lifecycleLabel } from "@/lib/tripLifecycle";
import { Button, buttonVariants } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { MobilePreview } from "@/components/workspace/MobilePreview";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EventPhonePreview } from "@/components/shared/PhoneTripView";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { TripHistorySheet } from "@/components/workspace/TripHistorySheet";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import { objectPosition } from "@/lib/imagePosition";
import { FocalPointPicker } from "@/components/shared/FocalPointPicker";
import { CoverPhotoPicker, ImagePager } from "@/components/shared/CoverPhotoPicker";
import { useSavedInfo } from "@/hooks/useSavedInfo";
import { hasSavedInfo, infoFromSaved } from "@/services/savedInfo";
import type { EventDocument, TravelEvent, TravellerGroup, Trip, TripCoordinator, TripOrganizer, User as UserType } from "@/types";
import { useTrips } from "@/context/TripsContext";
import { useDirectoryTravelers } from "@/context/directory";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useNotifications } from "@/context/NotificationContext";
import { MOCK_USERS } from "@/data/mock-users";
import { SortableEventCard } from "@/components/workspace/SortableEventCard";
import { DaySection } from "@/components/workspace/DaySection";
import { EventPhotosDialog } from "@/components/workspace/EventPhotosDialog";
import { DockBar } from "@/components/workspace/DockBar";
const TripMap = lazy(() => import("@/components/workspace/TripMap").then(module => ({ default: module.TripMap })));
import { TaskChecklist } from "@/components/workspace/TaskChecklist";
import { CostSummary } from "@/components/workspace/CostSummary";
import { ItineraryAssistant } from "@/components/workspace/ItineraryAssistant";
import { TripMediaGallery } from "@/components/workspace/TripMediaGallery";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { ShareTripDialog } from "@/components/shared/ShareTripDialog";
import { ItineraryPreviewDialog } from "@/components/shared/ItineraryPreviewDialog";
import { NotificationPanel } from "@/components/shared/NotificationPanel";
import { FlightSearch } from "@/components/workspace/FlightSearch";
import { HotelSearch } from "@/components/workspace/HotelSearch";
import { ActivitySearch } from "@/components/workspace/ActivitySearch";
import { DiningSearch } from "@/components/workspace/DiningSearch";
import { LocationAutocomplete } from "@/components/shared/LocationAutocomplete";
import { searchImages } from "@/services/imageSearch";
import { FlightTimeWarnings } from "@/components/workspace/FlightTimeWarnings";
import { TripCoordinatorsPicker, useTeamMembers } from "@/components/workspace/TripCoordinatorsPicker";
import { usePermissions } from "@/hooks/usePermissions";
import { useDemo } from "@/hooks/useDemo";
import { DemoUpgradeDialog } from "@/components/shared/DemoUpgradeDialog";
import { notifyTripUpdate } from "@/services/pushNotify";
import { contentKey, publishableContent, hasUnpublishedChanges, itineraryDays, tripDayNumber, tripDetailsErrors, restoreEvents } from "@/lib/workspaceState";
import { publishedChanges } from "@/lib/tripChanges";
import { fetchTripMembers, APP_MEMBERS_ERROR, setMemberTraveler, unlinkTraveler, removeUserFromTrip, updateTripMemberRole, type TripMember } from "@/services/firebaseTrips";
import { Checkbox } from "@/components/ui/checkbox";
import { isFirebaseConfigured, firebaseStorage, firebaseAuth } from "@/services/firebase";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { shrinkImage } from "@/lib/shrinkImage";
import { ImportItineraryDialog } from "@/components/shared/ImportItineraryDialog";
import { BulkAddPeopleDialog } from "@/components/shared/BulkAddPeopleDialog";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { TravelerRefsFields } from "@/components/workspace/TravelerRefsFields";
import { BookingRefsDialog, type BookingRefChanges } from "@/components/workspace/BookingRefsDialog";
import { bookableEvents, cleanTravelerRefs, hasBookingRef, refForTraveller } from "@/lib/bookingRefs";
import { tripTravelerOf } from "@/lib/travelerSync";
import { timeAgo } from "@/lib/timeAgo";
import { SendInviteModal } from "@/components/workspace/SendInviteModal";
import { MessageDialog } from "@/components/shared/MessageDialog";
import { withoutTravelers } from "@/lib/removeTravelers";
import { useBrand } from "@/context/BrandContext";
import { destinationTz } from "@/lib/timezone";
import { parseTripDate } from "@/lib/dates";
import { tripFactLine, shortDay } from "@/lib/tripSummary";
import { CATEGORY_CLASS } from "@/components/ui/category-dot";
import { usePresence } from "@/hooks/usePresence";
import { inDayOrder, hasClockTime } from "@/lib/sortEvents";
import { IMAGE_BANK, getEventImageCategory, generateEventImage } from "@/data/images";
// The PDF builder and jsPDF are lazy-loaded in handleExportPdf to keep them off the critical path

// ─────────────────────────────────────────────────────────────────────────────


type EventErrors = Partial<Record<"title" | "date" | "time" | "endTime" | "checkout", string>>;

function validateEvent(ev: TravelEvent): EventErrors {
  const errors: EventErrors = {};
  if (!ev.title?.trim()) errors.title = "Give this event a title";
  if (!ev.date) errors.date = "Pick a date";
  if (!isValidTimeInput(ev.time)) errors.time = TIME_INPUT_ERROR;
  if (!isValidTimeInput(ev.endTime)) errors.endTime = TIME_INPUT_ERROR;
  if (ev.type === "hotel" && !ev.isCheckout && ev.checkin && ev.checkout && ev.checkout < ev.checkin) {
    errors.checkout = "Check-out must be after check-in";
  }
  return errors;
}

type StayMode = "checkin" | "overnight" | "checkout";
const stayModeOf = (ev: TravelEvent): StayMode => ev.isOvernight ? "overnight" : ev.isCheckout ? "checkout" : "checkin";

/** A hotel row switched between check-in, overnight and check-out. Only a check-in holds references and confirmations. */
function withStayMode(prev: TravelEvent, mode: StayMode): TravelEvent {
  const { travelerRefs: _refs, travelerDocs: _docs, isOvernight: _night, isCheckout: _out, checkoutFor: _for, ...rest } = prev;
  if (mode === "overnight") return { ...rest, isOvernight: true, time: "", endTime: "", confNumber: "", checkin: "", checkout: "" };
  if (mode === "checkout") {
    // The check-out day: its date is the stay's check-out, its time the check-out time
    const date = prev.isOvernight ? prev.date : prev.checkout || prev.date;
    return { ...rest, isCheckout: true, ...(prev.checkoutFor ? { checkoutFor: prev.checkoutFor } : {}), date, time: prev.isOvernight ? "" : prev.endTime || "", endTime: "", confNumber: "", checkin: prev.isOvernight ? "" : prev.checkin || "", checkout: date };
  }
  if (prev.isCheckout) return { ...rest, time: "", endTime: prev.time, checkin: prev.date, checkout: "" };
  const { isOvernight: _n, isCheckout: _o, ...keep } = prev;
  return keep;
}

const hotelName = (title: string) => title.toLowerCase().replace(/^\s*check[\s-]?out\s+(at|from|of)\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * A check-in with a later check-out date gets its own Check-out row on that day, kept in step each time the
 * check-in is saved. One already on that day for the same hotel (added by hand or imported) is left as it is.
 */
function withCheckoutRow(events: TravelEvent[], ev: TravelEvent): { events: TravelEvent[]; added?: string; removed?: boolean } {
  const linked = events.find(e => e.isCheckout && e.checkoutFor === ev.id);
  const from = ev.checkin || ev.date;
  const wanted = ev.type === "hotel" && !ev.isOvernight && !ev.isCheckout && !!ev.checkout && ev.checkout > from;
  if (!wanted) return linked ? { events: events.filter(e => e !== linked), removed: true } : { events };
  // Firestore rejects undefined, so what the check-in doesn't have is left off rather than copied empty
  const copied: Partial<TravelEvent> = { location: ev.location, locationCoords: ev.locationCoords, image: ev.image, imagePosition: ev.imagePosition, roomType: ev.roomType, assignedTo: ev.assignedTo };
  const synced = {
    date: ev.checkout!, time: ev.endTime || linked?.time || "", checkin: from, checkout: ev.checkout!, title: ev.title,
    ...Object.fromEntries(Object.entries(copied).filter(([, v]) => v !== undefined)),
  };
  if (linked) {
    const kept = Object.fromEntries(Object.entries(linked).filter(([k]) => !(k in copied))) as TravelEvent;
    return { events: events.map(e => e === linked ? { ...kept, ...synced } : e) };
  }
  const name = hotelName(ev.title);
  const existing = events.some(e => e.id !== ev.id && e.type === "hotel" && e.date === ev.checkout && hotelName(e.title) === name && (e.isCheckout || /^\s*check[\s-]?out\b/i.test(e.title)));
  if (existing) return { events };
  const row: TravelEvent = { id: crypto.randomUUID(), type: "hotel", isCheckout: true, checkoutFor: ev.id, location: ev.location, ...(ev.status ? { status: ev.status } : {}), ...synced };
  return { events: [...events, row], added: ev.checkout };
}

function SortableItem({ id, children, handleClass }: { id: string; children: React.ReactNode; handleClass?: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: React.CSSProperties = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, zIndex: isDragging ? 50 : undefined, position: "relative" };
  return (
    <div ref={setNodeRef} style={style} className="group/sort">
      {handleClass ? (
        <>
          <div {...attributes} {...listeners} className={handleClass}>
            <DotsSixVertical className="h-3.5 w-3.5" />
          </div>
          {children}
        </>
      ) : (
        <div {...attributes} {...listeners}>{children}</div>
      )}
    </div>
  );
}

export function WorkspacePage() {
  const saveBulkPeople = useBulkPeopleImport();
  const { tripId } = useParams<{ tripId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { trips, ready, updateTrip, saveTrip, updateEvent, deleteTrip } = useTrips();
  const { user } = useAuth();
  const { items: savedInfo } = useSavedInfo();
  const { theme, toggleTheme } = useTheme();
  const { addNotification } = useNotifications();
  const { canDeleteTrip, isOrgMember, isViewer } = usePermissions();
  const { isDemo, demoGate, upgradeOpen, setUpgradeOpen } = useDemo();
  const { brand } = useBrand();
  const { others: presenceUsers, updateActivity } = usePresence(tripId);

  const trip = useMemo(() => trips.find(t => t.id === tripId) || null, [trips, tripId]);
  // Notification wording is separate from whether the complete saved snapshot needs publishing.
  const pendingList = useMemo(() => {
    const snap = trip?.publishedSnapshot;
    if (!trip || !snap) return { notified: [], quiet: [] };
    const notified = publishedChanges(snap, { events: trip.events, start: trip.start, end: trip.end, info: trip.info });
    // The organiser counts when it's a different person: directory syncs rewrite the published copy's contact fields on their own
    const organiserWas = snap.organizer?.name?.trim() ?? "", organiserNow = trip.organizer?.name?.trim() ?? "";
    const wasIds = new Set((snap.travelers ?? []).map(t => t.id)), nowIds = new Set((trip.travelers ?? []).map(t => t.id));
    const travellerLines = !snap.travelers ? [] : [
      ...(trip.travelers ?? []).filter(t => !wasIds.has(t.id)).map(t => `${t.name} added`),
      ...snap.travelers.filter(t => !nowIds.has(t.id)).map(t => `${t.name} removed`),
    ];
    const quiet = [
      ...travellerLines,
      snap.name !== trip.name ? `Trip name now ${trip.name}` : "",
      snap.image !== trip.image ? "Cover photo changed" : "",
      organiserWas.toLowerCase() !== organiserNow.toLowerCase()
        ? (organiserNow ? `Organiser now ${organiserNow}${organiserWas ? `, was ${organiserWas}` : ""}` : `Organiser ${organiserWas} removed`)
        : "",
    ].filter(Boolean);
    if (hasUnpublishedChanges(trip) && !notified.length && !quiet.length) quiet.push("Saved itinerary details, documents or traveller information updated");
    return { notified, quiet };
  }, [trip]);
  const pendingChanges = !trip ? 0 : trip.status !== "Published" || !trip.publishedSnapshot ? -1 : hasUnpublishedChanges(trip) ? 1 : 0;
  const tripTz = useMemo(() => destinationTz(trip?.destination), [trip?.destination]);

  // Auto-open event from ?event= query param (e.g. from Dashboard event cards)
  useEffect(() => {
    const eventId = searchParams.get("event");
    if (!eventId || !trip) return;
    const ev = trip.events.find(e => e.id === eventId);
    if (ev) {
      // eslint-disable-next-line react-hooks/immutability -- called after mount, once everything is declared
      if (isViewer) { setReadOnlyEvent(ev); } else { setEditingEvent(ev);
      // eslint-disable-next-line react-hooks/immutability -- called after mount, once everything is declared
      setIsEditPanelOpen(true); }
      searchParams.delete("event");
      setSearchParams(searchParams, { replace: true });
    }
  }, [trip, searchParams, setSearchParams, isViewer]);

  const latestTripRef = useRef(trip);
  useEffect(() => { latestTripRef.current = trip; }, [trip]);

  const [showMap, setShowMap] = useState(false);
  const [showTasks, setShowTasks] = useState(() => searchParams.get("panel") === "tasks");
  const [showCosts, setShowCosts] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);
  const [showMobilePreview, setShowMobilePreview] = useState(false);
  // The phone preview panel is dragged wider or narrower from its left edge; the phone scales to fit
  const [previewWidth, setPreviewWidth] = useState<number | null>(() => {
    try { const v = Number(localStorage.getItem("daf-preview-width")); return v >= 300 ? v : null; } catch { return null; }
  });
  const startPreviewResize = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    const right = handle.parentElement!.getBoundingClientRect().right;
    handle.setPointerCapture(e.pointerId);
    let latest = 0;
    const move = (ev: PointerEvent) => {
      latest = Math.round(Math.min(Math.max(right - ev.clientX, 300), window.innerWidth * 0.65));
      setPreviewWidth(latest);
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      if (latest) { try { localStorage.setItem("daf-preview-width", String(latest)); } catch { /* private mode */ } }
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  }, []);
  const [showAssistant, setShowAssistant] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [isEditPanelOpen, setIsEditPanelOpen] = useState(false);
  const [uploadingDocs, setUploadingDocs] = useState<{ id: string; name: string }[]>([]);
  const [editingEvent, setEditingEvent] = useState<TravelEvent | null>(null);
  const [eventErrors, setEventErrors] = useState<EventErrors>({});
  const editBaseline = useRef<Trip | undefined>(undefined);
  // A save that would empty Information & Documents waits here for a yes
  const [confirmClearInfo, setConfirmClearInfo] = useState<(() => Promise<void>) | null>(null);
  /** What the waiting save would remove, in words: "all 17 Information & Documents cards", "the organiser (Laura Davies)" */
  const [clearing, setClearing] = useState<string[]>([]);
  const saveBusy = useRef(false);
  const [savingChanges, setSavingChanges] = useState(false);
  const bookingUploadBusy = useRef(false);
  const editingOriginalRef = useRef<string | null>(null);
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false);
  const [imageSeed, setImageSeed] = useState(0);
  const [imageIsAuto, setImageIsAuto] = useState(false);
  const [imageSearch, setImageSearch] = useState("");
  const [imageResults, setImageResults] = useState<string[]>([]);
  const [isSearchingImages, setIsSearchingImages] = useState(false);
  const [imageSearchSource, setImageSearchSource] = useState<"google" | "unsplash" | "pexels" | "local" | null>(null);
  const [imagePage, setImagePage] = useState(1);
  const [imageLastQuery, setImageLastQuery] = useState("");
  const [preferredImageSource, setPreferredImageSource] = useState<"auto" | "google" | "unsplash" | "pexels">("auto");
  const [aiAssistLoading, setAiAssistLoading] = useState(false);
  const [proofreading, setProofreading] = useState<"description" | "notes" | null>(null);
  const [activeTab, setActiveTab] = useState<"itinerary" | "media" | "people">("itinerary");
  const savePerson = useSavePerson();
  const [emailSaving, setEmailSaving] = useState(false);
  const [customTravelers, setCustomTravelers] = useDirectoryTravelers();
  const allTravelers = useMemo(() => {
    const seen = new Set<string>();
    if (isDemo) {
      return [...MOCK_USERS, ...customTravelers].filter(u => {
        if (seen.has(u.id)) return false;
        seen.add(u.id);
        return true;
      });
    }
    const fromTrips: UserType[] = [];
    for (const t of trips) {
      if (!t.travelers) continue;
      for (const tv of t.travelers) {
        fromTrips.push({
          id: tv.id,
          name: tv.name,
          email: tv.email || "",
          role: "Traveler",
          avatar: tv.avatar || "",
          initials: tv.initials,
          status: "Active",
        });
      }
    }
    return combinePeople([...fromTrips, ...customTravelers]);
  }, [customTravelers, trips, isDemo]);

  const tripTravelers = useMemo(() => {
    if (!trip) return [];
    const ids = new Set([...(trip.travelerIds || []), ...(trip.travelers || []).map(person => person.id)]);
    return allTravelers.filter(person => ids.has(person.id));
  }, [trip, allTravelers]);
  const availableTravelers = useMemo(() => {
    if (!trip) return allTravelers;
    const linkedIds = new Set(tripTravelers.map(t => t.id));
    return allTravelers.filter(u => !linkedIds.has(u.id));
  }, [trip, allTravelers, tripTravelers]);
  // Who on this trip has joined in the app, and which traveller each one picked
  const [tripMembers, setTripMembers] = useState<TripMember[]>([]);
  const [membersLoadedFor, setMembersLoadedFor] = useState<string | null>(null);
  const [membersReload, setMembersReload] = useState(0);
  const [membersErrorFor, setMembersErrorFor] = useState<string | null>(null);
  useEffect(() => {
    if (!tripId || isDemo || !isFirebaseConfigured()) return;
    let cancelled = false;
    fetchTripMembers([tripId]).then(list => {
      if (cancelled) return;
      setTripMembers(list);
      setMembersLoadedFor(tripId);
      setMembersErrorFor(null);
    }).catch(() => { if (!cancelled) setMembersErrorFor(tripId); });
    return () => { cancelled = true; };
  }, [tripId, isDemo, membersReload]);
  const membersLoaded = !!tripId && membersLoadedFor === tripId;
  const membersHere = useMemo(() => (membersLoaded ? tripMembers.filter(m => m.trip_id === tripId) : []), [membersLoaded, tripMembers, tripId]);
  // Suppliers typed on any trip, so the same hotel or coach company is spelled the same way next time
  const knownSuppliers = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of trips) for (const e of t.events) { const s = e.supplier?.trim(); if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s); }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [trips]);

  const memberByTraveler = useMemo(
    () => new Map(membersHere.filter(m => m.linked_traveler_id).map(m => [m.linked_traveler_id!, m])),
    [membersHere],
  );
  // Joined with "I'm not listed", or picked someone who has since come off the list
  // One row per person: the same account on two phones (or a reinstall) joins twice, and both records
  // must be linked or removed together
  const unlistedMembers = useMemo(() => {
    const unlinked = membersHere.filter(m => !m.linked_traveler_id || !tripTravelers.some(t => t.id === m.linked_traveler_id));
    const byPerson = new Map<string, TripMember & { deviceIds: string[]; keys: string[] }>();
    for (const m of unlinked) {
      const person = m.uid || m.email?.trim().toLowerCase() || m.device_id;
      const row = byPerson.get(person);
      if (row) {
        if (!row.deviceIds.includes(m.device_id)) row.deviceIds.push(m.device_id);
        const key = m.uid || m.device_id;
        if (!row.keys.includes(key)) row.keys.push(key);
        if (m.joined_at > row.joined_at) Object.assign(row, { name: m.name || row.name, email: m.email || row.email, joined_at: m.joined_at });
      } else {
        byPerson.set(person, { ...m, deviceIds: [m.device_id], keys: [m.uid || m.device_id] });
      }
    }
    return [...byPerson.values()];
  }, [membersHere, tripTravelers]);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string } | null>(null);
  const [removeMemberTarget, setRemoveMemberTarget] = useState<{ keys: string[]; name: string } | null>(null);
  const [peopleSearch, setPeopleSearch] = useState("");
  const [editingEmailId, setEditingEmailId] = useState<string | null>(null);
  // The group being edited on the People tab, saved to the trip on Done
  const [groupDraft, setGroupDraft] = useState<TravellerGroup | null>(null);
  // Naming the people ticked in Who's going as a new group, from inside the event editor
  const [newGroupName, setNewGroupName] = useState<string | null>(null);
  // Turning Overnight on for a row that holds booking references or PDFs asks first, as it removes them
  const [overnightAsk, setOvernightAsk] = useState<null | "overnight" | "checkout">(null);
  // A half-typed group name, or a pending question, belongs to the event it was started on
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when a different event opens
  useEffect(() => { setNewGroupName(null); setOvernightAsk(null); }, [editingEvent?.id, isEditPanelOpen]);
  const [editingEmailValue, setEditingEmailValue] = useState("");
  const [bulkEmailMode, setBulkEmailMode] = useState(false);
  const [bulkEmails, setBulkEmails] = useState<Record<string, string>>({});
  const saveTravelerEmail = async (travelerId: string, email: string) => {
    const original = allTravelers.find(person => person.id === travelerId);
    if (!original) return false;
    setEmailSaving(true);
    try { await savePerson(original, { email: email.trim().toLowerCase() }); return true; }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save email. Please retry.'); return false; }
    finally { setEmailSaving(false); }
  };

  const [viewAsId, setViewAsId] = useState<string | null>(null);
  const viewAsTraveler = useMemo(() => viewAsId ? allTravelers.find(u => u.id === viewAsId) ?? null : null, [viewAsId, allTravelers]);
  const [activeDayIdx, setActiveDayIdx] = useState(0);
  const printRef = useRef<HTMLDivElement>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [tripErrors, setTripErrors] = useState<{ name?: string; dates?: string }>({});
  const [readOnlyEvent, setReadOnlyEvent] = useState<TravelEvent | null>(null);
  const [coverExpanded, setCoverExpanded] = useState(false);
  const [infoExpanded, setInfoExpanded] = useState(false);
  const [editTripOpen, setEditTripOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Partial<Trip>>({});
  const [shareOpen, setShareOpen] = useState(false);
  const [sendInviteOpen, setSendInviteOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [reimportOpen, setReimportOpen] = useState(false);
  const [invitePreselect, setInvitePreselect] = useState<string[]>();
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);

  // Dashboard "needs you" buttons land on the job itself. Publishing asks first, because it notifies travellers
  const job = trip ? searchParams.get("do") : null;
  const [lastJob, setLastJob] = useState<string | null>(null);
  if (job !== lastJob) {
    setLastJob(job);
    if (trip && !isViewer) {
      if (job === "publish") setPublishConfirmOpen(true);
      if (job === "email") {
        setInvitePreselect((trip.travelers ?? []).filter(t => !t.invitedAt && t.email).map(t => t.id));
        setSendInviteOpen(true);
      }
      if (job === "add-emails") {
        setBulkEmails(Object.fromEntries(tripTravelers.map(t => [t.id, t.email || ""])));
        setBulkEmailMode(true);
        setActiveTab("people");
      }
    }
  }
  useEffect(() => {
    if (!job) return;
    searchParams.delete("do");
    setSearchParams(searchParams, { replace: true });
  }, [job, searchParams, setSearchParams]);
  const [bulkAddOpen, setBulkAddOpen] = useState(false);
  const [addPeopleOpen, setAddPeopleOpen] = useState(false);
  const [bookingRefsOpen, setBookingRefsOpen] = useState(false);
  const [bookingRefsImport, setBookingRefsImport] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editCoordinators, setEditCoordinators] = useState<TripCoordinator[]>([]);
  const [editOrgOpen, setEditOrgOpen] = useState(false);
  const { members: teamMembers, failed: teamFailed } = useTeamMembers(trip?.organizationId, editOrgOpen);
  // The team on the People tab: who can be added from it, and whose row offers Trip leader
  const { members: peopleTeam } = useTeamMembers(trip?.organizationId, activeTab === "people" && !isViewer);
  const sameEmail = (a?: string, b?: string) => !!a?.trim() && a.trim().toLowerCase() === b?.trim().toLowerCase();
  const teamToAdd = useMemo(() => (peopleTeam ?? []).filter(member => !!member.email && ![...tripTravelers, ...availableTravelers].some(person => sameEmail(person.email, member.email))),
    [peopleTeam, tripTravelers, availableTravelers]);
  const canBeTripLeader = (email?: string) => !trip?.private && !isViewer && !!peopleTeam?.some(member => sameEmail(member.email, email));
  // Ticking works before they join: the server gives them the role once they do, and only while they're on the team
  const setTripLeader = async (t: UserType, on: boolean) => {
    if (!trip) return;
    // Older trips can hold someone by id alone, with no entry to tick yet
    const listed = trip.travelers?.find(p => p.id === t.id);
    const { tripLeader: _was, ...rest } = listed ?? tripTravelerOf(t) as NonNullable<Trip["travelers"]>[number];
    const next = on ? { ...rest, email: rest.email || t.email, tripLeader: true } : rest;
    const travelers = trip.travelers ?? [];
    updateTrip(trip.id, { travelers: listed ? travelers.map(p => (p.id === t.id ? next : p)) : [...travelers, next] });
    const member = memberByTraveler.get(t.id);
    if (member) {
      await updateTripMemberRole(member.uid || member.device_id, trip.id, on ? "leader" : "traveler").catch(() => toast.error("Saved, but couldn't update their app yet"));
      setMembersReload(n => n + 1);
    }
    toast.success(on ? "Made trip leader" : "Now a traveller");
  };
  const [editOrgData, setEditOrgData] = useState<Partial<NonNullable<Trip["organizer"]>>>({});
  const [editInfoOpen, setEditInfoOpen] = useState(false);
  const [editInfoData, setEditInfoData] = useState<NonNullable<Trip["info"]>>([]);
  const editorOriginal = useRef<Record<string, string>>({});
  const [discardEditor, setDiscardEditor] = useState<"trip" | "org" | "info" | null>(null);
  const [infoUploads, setInfoUploads] = useState(0);
  const closeEditor = (editor: "trip" | "org" | "info") => {
    ({ trip: setEditTripOpen, org: setEditOrgOpen, info: setEditInfoOpen })[editor](false);
  };
  const requestEditorClose = (editor: "trip" | "org" | "info", open = false) => {
    if (open) return;
    if (savingChanges || infoUploads) { toast("Wait for the current save or upload to finish."); return; }
    const value = editor === "trip" ? editingTrip : editor === "info" ? editInfoData : { organizer: editOrgData, coordinators: editCoordinators };
    if (contentKey(value) !== editorOriginal.current[editor]) { setDiscardEditor(editor); return; }
    closeEditor(editor);
  };
  const [expandedInfoIds, setExpandedInfoIds] = useState<Set<string>>(new Set());
  const [tripDocDragOver, setTripDocDragOver] = useState(false);
  const [, setTripDocUploading] = useState(false);
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const tripDocInputRef = useRef<HTMLInputElement>(null);
  const tripDocInputRef2 = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (isViewer || !over || active.id === over.id || !trip) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    const activeEvent = trip.events.find(e => e.id === activeId);
    const overEvent = trip.events.find(e => e.id === overId);
    if (!activeEvent || !overEvent) return;

    const rest = trip.events.filter(e => e.id !== activeId);
    const overIdx = rest.findIndex(e => e.id === overId);
    const sameDay = activeEvent.date === overEvent.date;
    const shown = inDayOrder(trip.events.filter(e => e.date === activeEvent.date));
    const movingDown = sameDay && shown.findIndex(e => e.id === activeId) < shown.findIndex(e => e.id === overId);
    const untimed = !hasClockTime(activeEvent.time);
    // An event keeps its own time and only takes the day it was dropped on. Days list by time, so a timed event
    // can't be reordered within its day by dragging: say so rather than quietly change a time someone typed.
    if (!untimed && sameDay) {
      toast("Days run in time order. Change its time to move it.");
      return;
    }
    const moved = { ...activeEvent, date: overEvent.date };
    if (untimed) {
      const dayStored = rest.filter(e => e.date === overEvent.date);
      const dayShown = inDayOrder(dayStored);
      const k = dayShown.findIndex(e => e.id === overId) + (movingDown ? 1 : 0);
      const anchor = dayStored[k];
      const at = anchor ? rest.findIndex(e => e.id === anchor.id) : rest.findIndex(e => e.id === dayStored[dayStored.length - 1].id) + 1;
      rest.splice(at, 0, moved);
    } else {
      rest.splice(movingDown ? overIdx + 1 : overIdx, 0, moved);
    }

    updateTrip(trip.id, { events: rest });
    const when = [!sameDay && parseTripDate(overEvent.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }), moved.time !== activeEvent.time && (moved.time || "no time")].filter(Boolean).join(", ");
    // Undo puts back only the moved event's day, time and place, so anything edited since stays
    const origIdx = trip.events.findIndex(e => e.id === activeId);
    const beforeId = trip.events[origIdx - 1]?.id;
    const afterId = trip.events[origIdx + 1]?.id;
    const undo = () => {
      const latest = latestTripRef.current;
      const current = latest?.events.find(e => e.id === activeId);
      if (!latest || !current) return;
      const others = latest.events.filter(e => e.id !== activeId);
      const afterIdx = others.findIndex(e => e.id === afterId);
      const beforeIdx = others.findIndex(e => e.id === beforeId);
      const at = afterIdx >= 0 ? afterIdx : beforeIdx >= 0 ? beforeIdx + 1 : Math.min(origIdx, others.length);
      others.splice(at, 0, { ...current, date: activeEvent.date, time: activeEvent.time });
      updateTrip(latest.id, { events: others });
    };
    toast.success(when ? `Moved ${activeEvent.title || "event"} to ${when}` : "Events reordered", { duration: 8000, action: { label: "Undo", onClick: undo }, actionButtonStyle: { background: "hsl(var(--primary))", color: "hsl(var(--primary-foreground))" } });
  }, [trip, updateTrip, isViewer]);

  const runImageSearch = async (query: string, page = 1, sourceOverride?: "auto" | "google" | "unsplash" | "pexels") => {
    if (!query.trim()) return;
    setIsSearchingImages(true);
    setImageLastQuery(query);
    setImagePage(page);
    try {
      const src = sourceOverride ?? preferredImageSource;
      const srcParam = src === "auto" ? undefined : src;
      const { urls, source } = await searchImages(query, page, 9, srcParam);
      if (urls.length) {
        setImageResults(urls);
        setImageSearchSource(source as "google" | "unsplash" | "pexels" | "local");
        return;
      }
      const cat = getEventImageCategory(query, editingEvent?.type || "activity");
      const bank = IMAGE_BANK[cat] ?? IMAGE_BANK.activity;
      setImageResults([...bank, ...IMAGE_BANK.activity].slice(0, 9));
      setImageSearchSource("local");
    } finally {
      setIsSearchingImages(false);
    }
  };

  // The viewer's own calendar day, in the same YYYY-MM-DD shape as event dates, to mark "Today" in the day list
  const todayIso = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const groupedEvents = useMemo(() => trip ? itineraryDays(trip, viewAsId) : [], [trip, viewAsId]);

  // Generate placeholder image when title changes (no API calls)
  useEffect(() => {
    if (!editingEvent || !isEditPanelOpen) return;
    const { title, type } = editingEvent;
    if (title.length < 3 || type === "flight") return;
    if (imageIsAuto) {
      const img = generateEventImage(title, type, imageSeed);
      setEditingEvent(prev => prev ? { ...prev, image: img } : null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingEvent?.title, editingEvent?.type, imageSeed, imageIsAuto, isEditPanelOpen]);

  /** Build a Mapbox Static Images URL with route pins for the trip */
  const buildStaticMapUrl = useCallback(async (): Promise<string | null> => {
    const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN as string;
    if (!MAPBOX_TOKEN || !trip) return null;
    const { resolveCoords } = await import("@/data/coordinates");
    const { geocode } = await import("@/services/geocode");
    const resolve = async (loc: string): Promise<[number, number] | null> =>
      resolveCoords(loc) ?? (await geocode(loc));

    const coords: [number, number][] = [];
    for (const ev of trip.events.filter(e => e.type === "flight")) {
      const match = ev.location.match(/^(.+?)\s+to\s+(.+)$/);
      if (!match) continue;
      const from = await resolve(match[1].trim());
      const to = await resolve(match[2].trim());
      if (from) coords.push(from);
      if (to) coords.push(to);
    }
    if (coords.length === 0) return null;

    // Mapbox Static Images: pin markers + auto-fit
    const markers = coords
      .map(([lat, lng]) => `pin-s+0bd2b5(${lng},${lat})`)
      .join(",");
    return `https://api.mapbox.com/styles/v1/mapbox/light-v11/static/${markers}/auto/800x300@2x?padding=60&logo=false&attribution=false&access_token=${MAPBOX_TOKEN}`;
  }, [trip]);

  // The command palette's trip actions (Publish, Share, Email itinerary) arrive as a window event.
  // Hooks stay above the early return below, so the hook order never changes between renders.
  const paletteActions = useRef<Record<"publish" | "share" | "email", () => void>>({ publish: () => {}, share: () => {}, email: () => {} });
  useEffect(() => {
    const onAction = (e: Event) => {
      const action = (e as CustomEvent<{ action?: string }>).detail?.action;
      if (action === "publish" || action === "share" || action === "email") paletteActions.current[action]();
    };
    window.addEventListener("dalefy:trip-action", onAction);
    return () => window.removeEventListener("dalefy:trip-action", onAction);
  }, []);

  if (!trip) {
    if (!ready) {
      return (
        <div className="h-screen flex items-center justify-center bg-background">
          <div className="h-10 w-10 rounded-full border-2 border-border border-t-brand animate-spin" />
        </div>
      );
    }
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-4">
          <p className="text-xl font-semibold tracking-tight text-foreground">Trip not found</p>
          <Button onClick={() => navigate("/dashboard")} className="bg-primary text-primary-foreground font-bold rounded-xl">Back to Dashboard</Button>
        </div>
      </div>
    );
  }

  // Off the list, off their events, and unlinked from anyone who picked them in the app
  const removeTravelerFromTrip = async (t: { id: string; name: string }) => {
    const { updates, events } = withoutTravelers(trip, new Set([t.id]));
    updateTrip(trip.id, updates);
    events.forEach(ev => updateEvent(trip.id, ev));
    if (memberByTraveler.has(t.id)) {
      const member = memberByTraveler.get(t.id)!;
      if (trip.travelers?.find(p => p.id === t.id)?.tripLeader) await updateTripMemberRole(member.uid || member.device_id, trip.id, "traveler").catch(() => {});
      await unlinkTraveler(trip.id, t.id).catch(() => toast.error("Removed, but couldn't unlink their app account"));
      setMembersReload(n => n + 1);
    }
    toast.success(`Removed ${t.name} from trip`);
  };

  const handleGeocodeAll = async () => {
    if (isViewer || demoGate()) return;
    if (geocoding || !trip) return;
    setGeocoding(true);
    try {
      const { geocodeMany, tripArea } = await import("@/services/geocode");
      const withLocation = trip.events.filter(ev => ev.location);
      if (withLocation.length === 0) {
        toast.success("No event locations to geocode");
        setGeocoding(false);
        return;
      }
      // The trip's cities and countries, so lookups stay on the trip (a bare coordinate here broke every lookup)
      const area = await tripArea(trip.destination);
      const coordMap = await geocodeMany(withLocation.map(ev => ev.location), area);
      const updated = trip.events.map(ev => {
        if (ev.location && coordMap[ev.location]) {
          return { ...ev, locationCoords: coordMap[ev.location] };
        }
        return ev;
      });
      const resolved = Object.keys(coordMap).length;
      updateTrip(trip.id, { events: updated });
      toast.success(`Geocoded ${resolved} of ${withLocation.length} locations`);
    } catch {
      toast.error("Geocoding failed");
    }
    setGeocoding(false);
  };

  const commitChanges = async (updates: Partial<Trip>, before?: Trip, opts?: { allowClearInfo?: boolean }) => {
    if (isViewer || saveBusy.current) return false;
    saveBusy.current = true; setSavingChanges(true);
    const message = toast.loading('Saving changes…');
    try { await saveTrip(trip.id, updates, before, opts); toast.success("Draft saved", { id: message, duration: 2500 }); return true; }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save. Your changes are still here.', { id: message }); return false; }
    finally { saveBusy.current = false; setSavingChanges(false); }
  };

  const handlePublish = async () => {
    if (isViewer || demoGate() || publishing) return;
    // The latest trip, not this render's: the assistant publishes right after applying its other changes
    const latest = latestTripRef.current ?? trip;
    setPublishing(true);
    const snapshot = { ...publishableContent(latest), publishedAt: new Date().toISOString() };
    const wasPublished = latest.status === "Published";
    // Travellers only see published versions, so publishing is the one moment they hear about changes
    const changes = wasPublished && latest.publishedSnapshot ? publishedChanges(latest.publishedSnapshot, snapshot) : ["Trip published"];
    try {
      await saveTrip(latest.id, { status: "Published", publishedSnapshot: snapshot }, latest);
    } catch {
      setPublishing(false);
      toast.error("Couldn't publish. Check your connection and review the trip before retrying.");
      return;
    }
    setPublishing(false);
    toast.success(wasPublished ? "Changes published" : "Trip published");
    addNotification({ message: wasPublished ? "Changes published" : "Trip published", detail: latest.name, time: "Just now", type: "success" });
    if (changes.length) notifyTripUpdate(latest.id, latest.name, changes);
    setShareOpen(true);
  };

  const handleAddEvent = (type: TravelEvent["type"] = "activity", onDate?: string) => {
    if (isViewer) return;
    if (demoGate()) return;
    setImageSeed(0);
    setImageIsAuto(true);
    setImageSearch("");
    setImageResults([]);
    setImageSearchSource(null);
    const activeDate = onDate || groupedEvents[activeDayIdx]?.[0] || trip.start || new Date().toISOString().split("T")[0];
    editBaseline.current = trip;
    setEditingEvent({
      id: crypto.randomUUID(),
      type,
      date: activeDate,
      title: "",
      time: "",
      location: "",
      status: "Proposed",
    });
    setEventErrors({});
    editingOriginalRef.current = null; // new event: dirty as soon as anything is typed
    setIsEditPanelOpen(true);
  };

  const handleEditEvent = (event: TravelEvent) => {
    if (isViewer || demoGate()) return;
    setImageSeed(0);
    setImageIsAuto(!event.image);
    setImageSearch("");
    setImageResults([]);
    setImageSearchSource(null);
    editBaseline.current = trip;
    setEditingEvent({ ...event });
    setEventErrors({});
    editingOriginalRef.current = JSON.stringify(event);
    setIsEditPanelOpen(true);
    if (event.date) updateActivity(event.date, event.id);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (demoGate()) return;
    if (!editingEvent) return;
    if (uploadingDocs.length) { toast("Wait a moment, still uploading your documents"); return; }
    const errors = validateEvent(editingEvent);
    if (Object.keys(errors).length > 0) {
      setEventErrors(errors);
      toast.error(Object.values(errors)[0]);
      return;
    }
    // Normalise times so sorting and the traveler view get HH:MM
    const normalised: TravelEvent = {
      ...editingEvent,
      title: editingEvent.title.trim(),
      time: editingEvent.time ? formatTimeInput(editingEvent.time) : editingEvent.time,
      endTime: editingEvent.endTime ? formatTimeInput(editingEvent.endTime) : editingEvent.endTime,
    };
    const refs = cleanTravelerRefs(editingEvent, tripTravelers);
    if (refs) normalised.travelerRefs = refs; else delete normalised.travelerRefs;
    // A check-out row's date is the check-out; a check-in date after it is left over from before a move
    if (normalised.type === "hotel" && normalised.isCheckout) {
      normalised.checkout = normalised.date;
      if (normalised.checkin && normalised.checkin > normalised.date) normalised.checkin = "";
    }
    const isNew = !trip.events.some(ev => ev.id === normalised.id);
    const baseline = editBaseline.current || trip;
    const saved = baseline.events.some(ev => ev.id === normalised.id) ? baseline.events.map(ev => ev.id === normalised.id ? normalised : ev) : [...baseline.events, normalised];
    const { events, added, removed } = withCheckoutRow(saved, normalised);
    if (!await commitChanges({ events }, baseline)) return;
    setEventErrors({});
    editingOriginalRef.current = null;
    setIsEditPanelOpen(false);
    setEditingEvent(null);
    const done = isNew ? "Event added" : "Event saved";
    toast.success(added ? `${done}, with its check-out on ${format(parseISO(added), "d MMM")}` : removed ? `${done}. Its check-out item was removed` : done);
  };

  const openBookingRefs = (startWithImport = false) => {
    if (isViewer || demoGate()) return;
    editBaseline.current = trip;
    setBookingRefsImport(startWithImport);
    setBookingRefsOpen(true);
  };

  // The assistant adding someone: the existing directory person when it found one, otherwise a new one, like Quick add
  const addTravellerFromAssistant = (name: string, email: string, directoryId: string) => {
    const known = directoryId ? allTravelers.find(p => p.id === directoryId) : undefined;
    const id = known?.id ?? `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if ((trip.travelerIds ?? []).includes(id)) return;
    const initials = known?.initials ?? name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
    if (!known) setCustomTravelers(prev => [...prev, { id, name, email, role: "Traveler", avatar: "", initials, status: "Active" }]);
    const mail = email || known?.email || "";
    updateTrip(trip.id, {
      travelerIds: [...(trip.travelerIds ?? []), id],
      travelers: [...(trip.travelers ?? []), { id, name: known?.name ?? name, initials, ...(mail ? { email: mail } : {}), ...(known?.avatar ? { avatar: known.avatar } : {}) }],
    });
    toast.success(`Added ${known?.name ?? name} to trip`);
  };

  const saveBookingRefs = async (changes: BookingRefChanges) => {
    if (bookingUploadBusy.current) return false;
    const baseline = editBaseline.current || trip;
    // New confirmation PDFs upload first, so nothing is saved pointing at a file that isn't there
    const uploaded = new Map<File, EventDocument>();
    const toUpload = Object.values(changes).flatMap(change => Object.values(change.travelerDocs ?? {})).filter(doc => doc instanceof File).length;
    // Uploading takes a few seconds with many PDFs: say so straight away, and keep Save from running twice
    const progress = toUpload ? toast.loading(`Uploading ${toUpload} PDF${toUpload === 1 ? "" : "s"}…`) : undefined;
    let done = 0;
    bookingUploadBusy.current = true; setSavingChanges(true);
    try {
      await Promise.all(Object.entries(changes).flatMap(([eventId, change]) => Object.entries(change.travelerDocs ?? {}).map(async ([personId, doc]) => {
        if (!(doc instanceof File)) return;
        const stamp = Date.now();
        const sRef = storageRef(firebaseStorage(), `trips/${tripId}/booking-${eventId}-${personId}-${stamp}.pdf`);
        await uploadBytes(sRef, doc, { contentType: "application/pdf" });
        const url = await getDownloadURL(sRef);
        uploaded.set(doc, { id: `booking-${personId}-${stamp}`, name: "Booking confirmation.pdf", mimeType: "application/pdf", url, size: doc.size, uploadedAt: new Date(stamp).toISOString() });
        done++;
        if (progress !== undefined) toast.loading(`Uploading PDFs, ${done} of ${toUpload}…`, { id: progress });
      })));
    } catch {
      toast.error("Couldn't upload the confirmation PDFs. Nothing was saved, try again.", progress !== undefined ? { id: progress } : undefined);
      return false;
    } finally {
      bookingUploadBusy.current = false; setSavingChanges(false);
    }
    if (progress !== undefined) toast.dismiss(progress);
    const events = baseline.events.map(ev => {
      if (!(ev.id in changes)) return ev;
      const next = { ...ev };
      for (const field of ["travelerRefs", "travelerSeats", "travelerTickets"] as const) {
        const value = changes[ev.id][field];
        if (value) next[field] = value; else delete next[field];
      }
      const docs = changes[ev.id].travelerDocs;
      if (docs) next.travelerDocs = Object.fromEntries(Object.entries(docs).map(([id, doc]) => [id, doc instanceof File ? uploaded.get(doc)! : doc]));
      else delete next.travelerDocs;
      // A first night marked Overnight that now holds bookings is the stay's check-in, so it stops being an overnight
      if (next.type === "hotel" && next.isOvernight && (next.travelerRefs || next.travelerDocs)) {
        next.isOvernight = false;
        if (!next.checkin) next.checkin = next.date;
      }
      return next;
    });
    if (!await commitChanges({ events }, baseline)) return false;
    toast.success(trip.status === "Published" ? "Saved. Publish to send them to travellers" : "Saved");
    return true;
  };

  const isEventDirty = () => {
    if (!editingEvent) return false;
    if (editingOriginalRef.current === null) {
      // New event: dirty if the user typed anything meaningful
      return !!(editingEvent.title?.trim() || editingEvent.location?.trim() || editingEvent.description?.trim() || editingEvent.time);
    }
    return JSON.stringify(editingEvent) !== editingOriginalRef.current;
  };

  const handleEventDialogOpenChange = (open: boolean) => {
    if (open) { setIsEditPanelOpen(true); return; }
    if (savingChanges || uploadingDocs.length) { toast("Wait for the current save or upload to finish."); return; }
    if (isEventDirty()) { setDiscardPromptOpen(true); return; }
    setIsEditPanelOpen(false);
    setEventErrors({});
  };

  const discardEventChanges = () => {
    setDiscardPromptOpen(false);
    setIsEditPanelOpen(false);
    setEditingEvent(null);
    setEventErrors({});
    editingOriginalRef.current = null;
  };

  // From inside an event: the list saves the whole trip, so this event's own edits have to be saved first
  const openBookingRefsFromEvent = () => {
    if (!editingEvent) return;
    const current = { ...editingEvent };
    if (current.travelerRefs && !Object.keys(current.travelerRefs).length) delete current.travelerRefs;
    if (editingOriginalRef.current === null || JSON.stringify(current) !== editingOriginalRef.current) {
      toast.error("Save this event first, then open everyone's references");
      return;
    }
    discardEventChanges();
    openBookingRefs();
  };

  const handleAiAssist = async () => {
    if (!editingEvent || aiAssistLoading) return;
    if (!editingEvent.title && !editingEvent.location) {
      toast.error("Add a title or location first");
      return;
    }
    setAiAssistLoading(true);
    try {
      const idToken = await firebaseAuth().currentUser?.getIdToken().catch(() => null);
      if (!idToken) {
        toast.error("Sign in to use AI assist");
        return;
      }
      const resp = await fetch("/api/parse-itinerary?mode=assist", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          type: editingEvent.type,
          title: editingEvent.title,
          location: editingEvent.location,
          date: editingEvent.date,
          time: editingEvent.time,
          destination: trip.destination,
        }),
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body.error || "AI assist failed");
      }
      const data = await resp.json();
      setEditingEvent(prev => prev ? {
        ...prev,
        description: data.description || prev.description,
        notes: data.notes || prev.notes,
      } : null);
      toast.success("AI filled in description and notes");
    } catch (err) {
      toast.error((err instanceof Error && err.message) || "AI assist unavailable");
    } finally {
      setAiAssistLoading(false);
    }
  };

  const handleFixSpelling = async (field: "description" | "notes") => {
    const original = editingEvent?.[field] || "";
    if (!original.trim() || proofreading) return;
    setProofreading(field);
    try {
      const idToken = await firebaseAuth().currentUser?.getIdToken().catch(() => null);
      if (!idToken) {
        toast.error("Sign in to fix spelling");
        return;
      }
      const resp = await fetch("/api/parse-itinerary?mode=proofread", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ text: original }),
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body.error || "Couldn't check spelling");
      }
      const { text } = await resp.json() as { text?: string };
      if (!text || text === original) {
        toast.success("No spelling mistakes found");
        return;
      }
      setEditingEvent(prev => prev && (prev[field] || "") === original ? { ...prev, [field]: text } : prev);
      const undo = () => setEditingEvent(prev => prev && prev[field] === text ? { ...prev, [field]: original } : prev);
      toast.success("Spelling fixed", { duration: 8000, action: { label: "Undo", onClick: undo }, actionButtonStyle: { background: "hsl(var(--primary))", color: "hsl(var(--primary-foreground))" } });
    } catch (err) {
      toast.error((err instanceof Error && err.message) || "Couldn't check spelling");
    } finally {
      setProofreading(null);
    }
  };

  const handleDuplicateEvent = (eventId: string) => {
    if (isViewer || demoGate()) return;
    const source = trip.events.find(ev => ev.id === eventId);
    if (!source) return;
    const { id, checkoutFor: _for, ...rest } = source;
    // eslint-disable-next-line react-hooks/purity -- runs in an event handler, not during render
    const duplicate: TravelEvent = { ...rest, id: Date.now().toString(), title: `${source.title} (copy)` };
    updateEvent(trip.id, duplicate);
    toast.success("Event duplicated");
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (isViewer || demoGate()) return;
    const baseline = latestTripRef.current ?? trip;
    const removed = baseline.events.filter(event => event.id === eventId || event.checkoutFor === eventId);
    if (!removed.length) return;
    const removedIds = new Set(removed.map(event => event.id));
    if (!await commitChanges({ events: baseline.events.filter(event => !removedIds.has(event.id)) }, baseline)) return;
    toast.success(removed.length > 1 ? "Stay and linked check-out deleted" : "Event deleted", {
      duration: 10000,
      action: { label: "Undo", onClick: async () => {
        const current = latestTripRef.current;
        if (!current || current.id !== baseline.id) return;
        if (await commitChanges({ events: restoreEvents(current.events, baseline.events, removed) }, current)) toast.success("Event restored");
      } },
    });
  };

  const uploadToStorage = async (file: File, path: string): Promise<string> => {
    if (isFirebaseConfigured() && user?.id !== "demo") {
      const sRef = storageRef(firebaseStorage(), path);
      await uploadBytes(sRef, file, { contentType: file.type });
      return getDownloadURL(sRef);
    }
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve(ev.target?.result as string);
      reader.readAsDataURL(file);
    });
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const image = await shrinkImage(file);
      const ext = image === file ? file.name.split(".").pop() : "jpg";
      const path = `trips/${tripId}/cover-${Date.now()}.${ext}`;
      const url = await uploadToStorage(image === file ? file : new File([image], `cover.${ext}`, { type: image.type }), path);
      setEditingTrip(prev => ({ ...prev, image: url, imagePosition: undefined }));
    } catch { toast.error("Cover upload failed"); }
    e.target.value = "";
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !editingEvent) return;
    const uploads = files.map(async (file) => {
      const ext = file.name.split(".").pop();
      const path = `trips/${tripId}/events/${editingEvent.id}/media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
      const url = await uploadToStorage(file, path);
      return { type: (file.type.startsWith("video/") ? "video" : "image") as "image" | "video", url, name: file.name };
    });
    try {
      const newMedia = await Promise.all(uploads);
      setEditingEvent(prev => prev ? { ...prev, media: [...(prev.media || []), ...newMedia] } : null);
    } catch { toast.error("Media upload failed"); }
    e.target.value = "";
  };

  const handleRemoveMedia = (index: number) => {
    setEditingEvent(prev => prev ? { ...prev, media: (prev.media || []).filter((_, i) => i !== index) } : null);
  };

  const MAX_DOC_BYTES = 8 * 1024 * 1024; // 8MB per doc - keeps localStorage viable

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !editingEvent) return;
    // A row per file straight away, so the few seconds of uploading are visible and the editor stays open
    const pending = files.map(file => ({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: file.name }));
    setUploadingDocs(prev => [...prev, ...pending]);
    const MAX_SIZE = isFirebaseConfigured() && user?.id !== "demo" ? 50 * 1024 * 1024 : MAX_DOC_BYTES;
    const oversized = files.filter(f => f.size > MAX_SIZE);
    if (oversized.length) {
      toast.error(`${oversized.length} file(s) over ${MAX_SIZE >= 50 * 1024 * 1024 ? "50MB" : "8MB"} were skipped`);
    }
    const accepted = files.filter(f => f.size <= MAX_SIZE);
    const uploads = accepted.map(async (file) => {
      const ext = file.name.split(".").pop();
      const path = `trips/${tripId}/docs-${editingEvent.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
      const url = await uploadToStorage(file, path);
      return {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        url,
        size: file.size,
        uploadedAt: new Date().toISOString(),
      };
    });
    try {
      const newDocs = await Promise.all(uploads);
      setEditingEvent(prev => prev ? { ...prev, documents: [...(prev.documents || []), ...newDocs] } : null);
    } catch { toast.error("Document upload failed"); }
    finally { setUploadingDocs(prev => prev.filter(doc => !pending.some(p => p.id === doc.id))); }
    e.target.value = "";
  };

  const handleRemoveDocument = (index: number) => {
    setEditingEvent(prev => prev ? { ...prev, documents: (prev.documents || []).filter((_, i) => i !== index) } : null);
  };

  const handleOpenDocument = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const { buildItineraryPdf, loadImage, loadLogo, loadPdfFonts, loadAirlineLogos, COVER_RATIO } = await import("@/lib/itineraryPdf");
      const [mapUrl, coverDataUrl, logo, fonts, airlineLogos] = await Promise.all([
        Promise.race([buildStaticMapUrl(), new Promise<null>(r => setTimeout(() => r(null), 5000))]),
        trip.image ? loadImage(trip.image, COVER_RATIO) : Promise.resolve(null),
        brand.logoUrl ? loadLogo(brand.logoUrl) : Promise.resolve(null),
        loadPdfFonts(),
        loadAirlineLogos(trip.events),
      ]);
      const mapDataUrl = mapUrl ? await loadImage(mapUrl, 800 / 300) : null;
      const pdf = await buildItineraryPdf({
        trip,
        brand: { name: brand.name, platformName: brand.platformName, accentColor: brand.accentColor, logo },
        coverDataUrl,
        mapDataUrl,
        includeReferences: true,
        fonts,
        airlineLogos,
      });
      pdf.save(`${trip.name.toLowerCase().replace(/\s+/g, "-")}-itinerary.pdf`);
      toast.success("PDF exported");
    } catch (err) {
      console.error("PDF export failed:", err);
      toast.error("PDF export failed");
    } finally {
      setExporting(false);
    }
  };

  const canPickCoordinators = !!trip?.organizationId && !trip?.private;
  const handleOpenEditOrg = () => {
    if (isViewer || demoGate()) return;
    editBaseline.current = trip;
    editorOriginal.current.org = contentKey({ organizer: trip.organizer ?? {}, coordinators: trip.coordinators ?? [] });
    setEditOrgData({ ...(trip.organizer ?? {}) });
    setEditCoordinators(trip.coordinators ?? []);
    setEditOrgOpen(true);
  };
  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewer || demoGate()) return;
    const org = editOrgData.name?.trim() ? editOrgData as Trip["organizer"] : undefined;
    // Left alone unless the team loaded, so a failed lookup can't clear the list; a private trip can't have any
    const coordinators = canPickCoordinators && teamMembers ? { coordinators: editCoordinators } : {};
    if (!await commitChanges({ organizer: org, ...coordinators }, editBaseline.current)) return;
    setEditOrgOpen(false);
    toast.success("Saved");
  };

  const unusedSavedInfo = savedInfo.filter(item => !hasSavedInfo(editInfoData, item));

  const handleOpenEditInfo = () => {
    if (isViewer || demoGate()) return;
    editBaseline.current = trip;
    editorOriginal.current.info = contentKey(trip.info ?? []);
    setEditInfoData(trip.info ? trip.info.map(i => ({ ...i, documents: i.documents ? [...i.documents] : undefined })) : []);
    setEditInfoOpen(true);
  };
  // A card's own pencil: the editor opens on that page with the cursor in its text
  const openInfoPage = (id: string) => {
    handleOpenEditInfo();
    window.setTimeout(() => {
      const page = document.querySelector<HTMLElement>(`[data-info-page="${window.CSS.escape(id)}"]`);
      page?.scrollIntoView({ block: "start", behavior: "smooth" });
      page?.querySelector<HTMLElement>('[role="textbox"]')?.focus({ preventScroll: true });
    }, 250);
  };
  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (infoUploads) { toast("Wait for your attachments to finish uploading."); return; }
    if (isViewer || demoGate()) return;
    const cleaned = editInfoData.filter(i => i.title.trim() || i.body.trim() || (i.documents && i.documents.length > 0));
    const save = async () => {
      if (!await commitChanges({ info: cleaned.length > 0 ? cleaned : undefined }, editBaseline.current, { allowClearInfo: true })) return;
      setEditInfoOpen(false);
      toast.success("Information updated");
    };
    // Emptying the section can't be undone, so it is asked for, never assumed
    const had = editBaseline.current?.info?.length ?? 0;
    if (cleaned.length === 0 && had > 0) { setClearing([`all ${had} Trip info cards`]); setConfirmClearInfo(() => save); return; }
    await save();
  };

  const TRIP_DOC_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.txt,.rtf,.csv,.ppt,.pptx,image/*";

  const handleTripDocFiles = async (files: File[]) => {
    if (isViewer || !files.length || !trip) return;
    if (demoGate()) return;
    const MAX_SIZE = isFirebaseConfigured() && user?.id !== "demo" ? 50 * 1024 * 1024 : MAX_DOC_BYTES;
    const oversized = files.filter(f => f.size > MAX_SIZE);
    if (oversized.length) {
      toast.error(`${oversized.length} file(s) over ${MAX_SIZE >= 50 * 1024 * 1024 ? "50MB" : "8MB"} were skipped`);
    }
    const accepted = files.filter(f => f.size <= MAX_SIZE);
    if (!accepted.length) return;
    setTripDocUploading(true);
    const toastId = toast.loading(`Uploading ${accepted.length} file${accepted.length > 1 ? "s" : ""}...`);
    const uploads = accepted.map(async (file) => {
      const ext = file.name.split(".").pop();
      const path = `trips/${tripId}/docs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
      const url = await uploadToStorage(file, path);
      return {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        url,
        size: file.size,
        uploadedAt: new Date().toISOString(),
      };
    });
    try {
      const newDocs = await Promise.all(uploads);
      updateTrip(trip.id, { documents: [...(trip.documents || []), ...newDocs] });
      toast.success(`${newDocs.length} document${newDocs.length > 1 ? "s" : ""} uploaded`, { id: toastId });
    } catch {
      toast.error("Document upload failed", { id: toastId });
    } finally {
      setTripDocUploading(false);
    }
  };

  const handleTripDocDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setTripDocDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    handleTripDocFiles(files);
  };

  const handleTripDocInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    handleTripDocFiles(files);
    e.target.value = "";
  };

  const handleRemoveTripDoc = (docId: string) => {
    if (!trip || demoGate()) return;
    updateTrip(trip.id, { documents: (trip.documents || []).filter(d => d.id !== docId) });
  };

  const handleRenameTripDoc = (docId: string, newName: string) => {
    if (!trip || demoGate() || !newName.trim()) return;
    updateTrip(trip.id, { documents: (trip.documents || []).map(d => d.id === docId ? { ...d, name: newName.trim() } : d) });
  };

  const handleInfoPageDocFiles = async (files: File[], pageIdx: number) => {
    if (isViewer || !files.length || !trip) return;
    if (demoGate()) return;
    const pageId = editInfoData[pageIdx]?.id;
    if (!pageId) return;
    const MAX_SIZE = isFirebaseConfigured() && user?.id !== "demo" ? 50 * 1024 * 1024 : MAX_DOC_BYTES;
    const accepted = files.filter(f => f.size <= MAX_SIZE);
    if (files.length > accepted.length) toast.error(`${files.length - accepted.length} file(s) too large, skipped`);
    if (!accepted.length) return;
    const toastId = toast.loading(`Uploading ${accepted.length} file${accepted.length > 1 ? "s" : ""}...`);
    const uploads = accepted.map(async (file) => {
      const ext = file.name.split(".").pop();
      const path = `trips/${tripId}/docs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
      const url = await uploadToStorage(file, path);
      return {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        url,
        size: file.size,
        uploadedAt: new Date().toISOString(),
      };
    });
    setInfoUploads(n => n + 1);
    try {
      const newDocs = await Promise.all(uploads);
      setEditInfoData(prev => {
        return prev.map(page => page.id === pageId ? { ...page, documents: [...(page.documents || []), ...newDocs] } : page);
      });
      toast.success(`${newDocs.length} file${newDocs.length > 1 ? "s" : ""} attached`, { id: toastId });
    } catch { toast.error("Upload failed", { id: toastId }); }
    finally { setInfoUploads(n => n - 1); }
  };

  const lifecycle = lifecycleLabel(trip);
  /** Put a finished trip away, or bring it back. Travellers keep it on their phones either way. */
  const toggleArchived = () => {
    if (isViewer || demoGate()) return;
    if (trip.archivedAt) {
      updateTrip(trip.id, { archivedAt: undefined });
      toast.success(`${trip.name} is back on the dashboard`);
    } else {
      updateTrip(trip.id, { archivedAt: new Date().toISOString() });
      toast.success(`${trip.name} archived. Find it under Archived on the dashboard.`);
    }
  };

  /** Hide a trip from everyone else on the team, owners and admins included, or share it again. Only its creator can. */
  const canSetPrivate = isOrgMember && trip.ownerId === user?.id;
  const togglePrivate = () => {
    if (isViewer || demoGate()) return;
    updateTrip(trip.id, { private: !trip.private });
    toast.success(trip.private
      ? `${trip.name} is shared with your team again`
      : `${trip.name} is private. Only you can see it.`);
  };

  const handleOpenEditTrip = () => {
    if (isViewer || demoGate()) return;
    editBaseline.current = trip;
    const details: Partial<Trip> = {
      name: trip.name,
      destination: trip.destination ?? "",
      attendees: trip.attendees,
      start: trip.start,
      end: trip.end,
      image: trip.image,
      imagePosition: trip.imagePosition,
      currency: trip.currency ?? "USD",
      ...(trip.status !== "Published" ? { status: trip.status } : {}),
      organizer: trip.organizer ?? undefined,
      info: trip.info ? trip.info.map(i => ({ ...i })) : [],
    };
    editorOriginal.current.trip = contentKey(details);
    setEditingTrip(details);
    setTripErrors({});
    setEditTripOpen(true);
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewer || demoGate()) return;
    // Clean up organizer: null out if name is empty
    const { status, ...details } = editingTrip;
    const errors = tripDetailsErrors({ name: details.name ?? "", start: details.start ?? "", end: details.end ?? "" });
    setTripErrors(errors);
    if (Object.keys(errors).length) return;
    const cleaned: Partial<Trip> = { ...details, name: details.name!.trim(), ...(editBaseline.current?.status !== "Published" && status && status !== "Published" ? { status } : {}) };
    if (cleaned.organizer && !cleaned.organizer.name?.trim()) {
      cleaned.organizer = undefined;
    }
    // Filter out empty info entries
    if (cleaned.info) {
      cleaned.info = cleaned.info.filter(i => i.title.trim() || i.body.trim() || (i.documents && i.documents.length > 0));
      if (cleaned.info.length === 0) cleaned.info = undefined;
    }
    const save = async () => {
      if (!await commitChanges(cleaned, editBaseline.current, { allowClearInfo: true })) return;
      setEditTripOpen(false);
      toast.success("Trip updated");
    };
    // Emptying a section, or the organiser's name, can't be undone, so it is asked for, never assumed
    const base = editBaseline.current;
    const losing = [
      !cleaned.info && (base?.info?.length ?? 0) > 0 ? `all ${base!.info!.length} Trip info cards` : "",
      !cleaned.organizer && base?.organizer?.name?.trim() ? `the organiser (${base.organizer.name.trim()})` : "",
    ].filter(Boolean);
    if (losing.length) { setClearing(losing); setConfirmClearInfo(() => save); return; }
    await save();
  };

  const handleDeleteTrip = () => {
    if (isViewer || demoGate()) return;
    deleteTrip(trip.id);
    navigate("/dashboard");
    toast.success("Trip deleted");
  };

  const handleShareTrip = () => setShareOpen(true);

  const handleSendEmail = () => setSendInviteOpen(true);

  // Latest handlers for the command palette's trip actions; the listener is set up above the early return
  // eslint-disable-next-line react-hooks/refs -- latest-value ref, read or written on purpose; reviewed
  paletteActions.current = { publish: () => { if (!isViewer) setPublishConfirmOpen(true); }, share: handleShareTrip, email: () => { if (!isViewer) handleSendEmail(); } };

  return (
    <div className="flex flex-col h-screen bg-background w-full relative overflow-hidden">
      {/* Header */}
      <header className="h-14 bg-card border-b border-border px-3 sm:px-4 lg:px-6 flex items-center gap-3 sticky top-0 z-50">
          <Button variant="ghost" size="icon" aria-label="Go back to dashboard" onClick={() => navigate("/dashboard")} className="h-9 w-9 rounded-lg hover:bg-secondary text-foreground shrink-0"><CaretLeft className="h-5 w-5" /></Button>
          <div className="min-w-0 hidden sm:block">
            <h2 className="text-sm font-semibold text-foreground leading-tight truncate flex items-center gap-1.5">
              <span className="truncate">{trip.name}</span>
              {trip.private && <span className="inline-flex items-center gap-1 shrink-0 text-[11px] font-medium text-muted-foreground"><LockSimple className="h-3 w-3" weight="bold" /> Private</span>}
            </h2>
            <p className="text-xs text-muted-foreground leading-tight truncate">{tripFactLine(trip)}</p>
          </div>

        {/* Presence avatars */}
        {presenceUsers.length > 0 && (
          <div className="hidden sm:flex items-center -space-x-2 mr-2">
            {presenceUsers.slice(0, 5).map((p) => (
              <Tooltip key={p.userId}>
                <TooltipTrigger render={<div className="relative" />}>
                    {/* A photo that fails to load falls back to initials instead of an empty circle */}
                    <Avatar className="ring-2 ring-card">
                      {p.avatar && <AvatarImage src={p.avatar} alt={p.name} className="bg-secondary" />}
                      <AvatarFallback className="text-[10px] font-semibold uppercase">{p.initials}</AvatarFallback>
                    </Avatar>
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-green-400 border-2 border-white dark:border-card" />
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs">
                  <span className="font-bold">{p.name || "Team member"}</span>
                  {p.activeDay && (
                    <span className="text-muted-foreground ml-1">
                      · Day {tripDayNumber(trip.start, p.activeDay) ?? "?"}
                    </span>
                  )}
                </TooltipContent>
              </Tooltip>
            ))}
            {presenceUsers.length > 5 && (
              <div className="h-8 w-8 rounded-full border-2 border-white dark:border-card bg-secondary flex items-center justify-center text-[9px] font-bold text-muted-foreground">
                +{presenceUsers.length - 5}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
          {/* View As dropdown */}
          {tripTravelers.length > 0 && (
            <Popover>
              <PopoverTrigger className={`hidden sm:flex h-10 items-center gap-2 px-3 rounded-xl border transition-all text-xs font-medium shadow-sm cursor-pointer ${
                viewAsId
                  ? "bg-brand/10 border-brand/30 text-brand"
                  : "bg-card border-border text-muted-foreground hover:text-brand"
              }`}>
                <Users className="h-3.5 w-3.5" />
                <span className={viewAsTraveler ? "" : "hidden xl:inline"}>{viewAsTraveler ? `Viewing as ${viewAsTraveler.name.split(" ")[0]}` : "View as"}</span>
              </PopoverTrigger>
              <PopoverContent align="end" initialFocus={type => type === "keyboard"} className="w-56 p-2 gap-0 bg-card border border-border shadow-2xl rounded-xl max-h-[min(26rem,var(--available-height))] overflow-y-auto">
                <button
                  onClick={() => setViewAsId(null)}
                  className={`w-full flex items-center gap-2.5 p-2 rounded-lg text-xs font-bold transition-colors text-left outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                    !viewAsId ? "bg-brand/10 text-brand" : "text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  <div className="h-7 w-7 rounded-full bg-secondary flex items-center justify-center text-muted-foreground"><Users className="h-3.5 w-3.5" /></div>
                  <span>Everyone</span>
                  {!viewAsId && <Check className="h-3 w-3 ml-auto" />}
                </button>
                <div className="h-px bg-secondary my-1" />
                {tripTravelers.map(t => (
                  <button
                    key={t.id}
                    onClick={() => setViewAsId(t.id)}
                    className={`w-full flex items-center gap-2.5 p-2 rounded-lg text-xs font-bold transition-colors text-left outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                      viewAsId === t.id ? "bg-brand/10 text-brand" : "text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    <PersonAvatar avatar={t.avatar} initials={t.initials} name={t.name} className="h-7 w-7" fallbackClassName="bg-brand/10 text-brand text-[9px] font-black" />
                    <span className="truncate">{t.name}</span>
                    {viewAsId === t.id && <Check className="h-3 w-3 ml-auto shrink-0" />}
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          )}
          {/* Desktop toolbar: View (segmented) · Share · Trip · Notifications · Publish */}
          {(() => {
            const panelBtn = (active: boolean) =>
              `h-8 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors ${
                active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`;
            const menuBtn = "hidden sm:flex h-9 px-3 rounded-lg border border-border bg-card text-foreground hover:bg-secondary transition-colors text-sm font-medium items-center gap-1.5 cursor-pointer";
            const item = "flex items-center gap-2.5 text-sm rounded-lg cursor-pointer";
            return (
              <>
                <div role="group" aria-label="Side panels" className="hidden sm:flex items-center p-0.5 rounded-lg bg-secondary">
                  <button type="button" aria-pressed={showTasks} title="Tasks" onClick={() => { setShowTasks(!showTasks); if (!showTasks) { setShowMap(false); setShowMobilePreview(false); setShowAssistant(false); setShowCosts(false); } }} className={panelBtn(showTasks)}>
                    <ListChecks className="h-4 w-4" /> <span className="hidden lg:inline">Tasks</span>
                  </button>
                  <button type="button" aria-pressed={showCosts} title="Costs" onClick={() => { setShowCosts(!showCosts); if (!showCosts) { setShowMap(false); setShowTasks(false); setShowMobilePreview(false); setShowAssistant(false); } }} className={panelBtn(showCosts)}>
                    <Wallet className="h-4 w-4" /> <span className="hidden lg:inline">Costs</span>
                  </button>
                  <button type="button" aria-pressed={showMap} title="Map" onClick={() => { setShowMap(!showMap); if (!showMap) { setShowTasks(false); setShowMobilePreview(false); setShowAssistant(false); setShowCosts(false); } }} className={panelBtn(showMap)}>
                    <MapIcon className="h-4 w-4" /> <span className="hidden lg:inline">Map</span>
                  </button>
                  <button type="button" aria-pressed={showMobilePreview} title="Phone preview" onClick={() => { setShowMobilePreview(!showMobilePreview); if (!showMobilePreview) { setShowMap(false); setShowTasks(false); setShowAssistant(false); setShowCosts(false); } }} className={panelBtn(showMobilePreview)}>
                    <DeviceMobileCamera className="h-4 w-4" /> <span className="hidden lg:inline">Phone</span>
                  </button>
                  {!isViewer && (
                    <button type="button" aria-pressed={showAssistant} title="Trip assistant" onClick={() => { setShowAssistant(!showAssistant); if (!showAssistant) { setShowMap(false); setShowTasks(false); setShowMobilePreview(false); setShowCosts(false); } }} className={panelBtn(showAssistant)}>
                      <ChatCircleText className="h-4 w-4" /> <span className="hidden lg:inline">Assistant</span>
                    </button>
                  )}
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger className={menuBtn} aria-label="Share and export">
                    <ShareNetwork className="h-4 w-4" /> <span className="hidden lg:inline">Share</span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56 bg-card border border-border shadow-2xl rounded-xl p-1">
                    <DropdownMenuItem disabled={isViewer} onClick={handleSendEmail} className={item}><EnvelopeOpen className="h-4 w-4 text-muted-foreground" /> Email itinerary</DropdownMenuItem>
                    <DropdownMenuItem disabled={isViewer} onClick={() => setMessageOpen(true)} className={item}><Megaphone className="h-4 w-4 text-muted-foreground" /> Send a message</DropdownMenuItem>
                    <DropdownMenuItem onClick={handleShareTrip} className={item}><ShareNetwork className="h-4 w-4 text-muted-foreground" /> Link and PIN</DropdownMenuItem>
                    <DropdownMenuSeparator className="bg-secondary" />
                    <DropdownMenuItem onClick={() => setPreviewOpen(true)} className={item}><Eye className="h-4 w-4" /> Preview itinerary</DropdownMenuItem>
                    <DropdownMenuItem onClick={handleExportPdf} disabled={exporting} className={item}>{exporting ? <SpinnerGap className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} {exporting ? "Exporting..." : "Export PDF"}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <DropdownMenu>
                  <DropdownMenuTrigger className={menuBtn} aria-label="Trip settings">
                    <DotsThreeVertical className="h-4 w-4" weight="bold" /><span className="sr-only">More</span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56 bg-card border border-border shadow-2xl rounded-xl p-1">
                    {!isViewer && <DropdownMenuItem onClick={handleOpenEditTrip} className={item}><Pencil className="h-4 w-4" /> Edit details</DropdownMenuItem>}
                    <DropdownMenuItem disabled={isViewer} onClick={() => setReimportOpen(true)} className={item}><Upload className="h-4 w-4" /> Import from document</DropdownMenuItem>
                    {!isViewer && <DropdownMenuItem onClick={handleGeocodeAll} disabled={geocoding} className={item}>{geocoding ? <SpinnerGap className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />} {geocoding ? "Geocoding..." : "Geocode locations"}</DropdownMenuItem>}
                    <DropdownMenuItem disabled={isViewer} onClick={() => setPhotosOpen(true)} className={item}><ImageSquare className="h-4 w-4" /> Event photos</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setHistoryOpen(true)} className={item}><ClockCounterClockwise className="h-4 w-4" /> History</DropdownMenuItem>
                    {canSetPrivate && !isViewer && (
                      <DropdownMenuItem onClick={togglePrivate} className={item}>{trip.private ? <UsersThree className="h-4 w-4" /> : <LockSimple className="h-4 w-4" />} {trip.private ? "Share with team" : "Make private"}</DropdownMenuItem>
                    )}
                    {!isViewer && <DropdownMenuItem onClick={handleOpenEditOrg} className={item}><UsersThree className="h-4 w-4" /> Who's responsible</DropdownMenuItem>}
                    {!isViewer && trip.status === "Published" && <DropdownMenuItem onClick={() => setUnpublishOpen(true)} className="min-h-11 gap-2 text-sm"><EyeSlash className="h-4 w-4" /> Unpublish trip</DropdownMenuItem>}
                    {!isViewer && <DropdownMenuItem onClick={toggleArchived} className={item}>{trip.archivedAt ? <ArrowCounterClockwise className="h-4 w-4" /> : <Archive className="h-4 w-4" />} {trip.archivedAt ? "Unarchive trip" : "Archive trip"}</DropdownMenuItem>}
                    {(!isViewer && (!isOrgMember || canDeleteTrip)) && (
                      <>
                        <DropdownMenuSeparator className="bg-secondary" />
                        <DropdownMenuItem onClick={() => setDeleteConfirmOpen(true)} className={`${item} text-red-500 focus:text-red-500`}><Trash className="h-4 w-4" /> Delete trip</DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Same light and dark switch as every other page's header */}
                <button
                  type="button"
                  aria-label={`Switch to ${theme === "light" ? "Dim" : theme === "dim" ? "Dark" : "Light"} mode`}
                  onClick={toggleTheme}
                  className="hidden sm:flex h-10 w-10 shrink-0 rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors items-center justify-center"
                >
                  {theme === "light" ? <Sun className="h-4 w-4" /> : theme === "dim" ? <CircleHalf className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                <NotificationPanel />
              </>
            );
          })()}

          {/* Mobile overflow menu */}
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="More actions" className="sm:hidden h-10 w-10 rounded-xl bg-card hover:bg-secondary text-muted-foreground hover:text-brand transition-all border border-border flex items-center justify-center cursor-pointer shadow-sm">
                <DotsThreeVertical className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 bg-card border border-border shadow-2xl rounded-xl p-1">
              <DropdownMenuItem onClick={toggleTheme} className="min-h-11 gap-2 text-sm"><CircleHalf className="h-4 w-4" /> Switch to {theme === "light" ? "Dim" : theme === "dim" ? "Dark" : "Light"} mode</DropdownMenuItem>
              <DropdownMenuSeparator />
              <p className="px-3 py-2 text-xs font-semibold text-muted-foreground">Review</p>
              <DropdownMenuItem onClick={() => { setShowTasks(!showTasks); if (!showTasks) { setShowMap(false); setShowMobilePreview(false); setShowAssistant(false); setShowCosts(false); } }} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <ListChecks className="h-4 w-4 text-brand" /> {showTasks ? "Hide Tasks" : "Tasks"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setShowCosts(!showCosts); if (!showCosts) { setShowMap(false); setShowTasks(false); setShowMobilePreview(false); setShowAssistant(false); } }} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <Wallet className="h-4 w-4 text-brand" /> {showCosts ? "Hide Costs" : "Costs"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setShowMap(!showMap); if (!showMap) { setShowTasks(false); setShowMobilePreview(false); setShowAssistant(false); setShowCosts(false); } }} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <MapIcon className="h-4 w-4 text-brand" /> {showMap ? "Hide Map" : "Show Map"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setShowMobilePreview(!showMobilePreview); if (!showMobilePreview) { setShowMap(false); setShowTasks(false); setShowAssistant(false); setShowCosts(false); } }} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <DeviceMobileCamera className="h-4 w-4 text-brand" /> {showMobilePreview ? "Hide Mobile" : "Mobile Preview"}
              </DropdownMenuItem>
              {!isViewer && (
                <DropdownMenuItem onClick={() => { setShowAssistant(!showAssistant); if (!showAssistant) { setShowMap(false); setShowTasks(false); setShowMobilePreview(false); setShowCosts(false); } }} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                  <ChatCircleText className="h-4 w-4 text-brand" /> {showAssistant ? "Hide Assistant" : "Trip Assistant"}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setPreviewOpen(true)} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <Eye className="h-4 w-4" /> Preview
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {!isViewer && <p className="px-3 py-2 text-xs font-semibold text-muted-foreground">Manage trip</p>}
              <DropdownMenuItem disabled={isViewer} onClick={handleOpenEditTrip} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <Pencil className="h-4 w-4" /> Edit Trip
              </DropdownMenuItem>
              <DropdownMenuItem disabled={isViewer} onClick={() => setReimportOpen(true)} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <Upload className="h-4 w-4" /> Import from document
              </DropdownMenuItem>
              <DropdownMenuItem disabled={isViewer} onClick={() => setPhotosOpen(true)} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <ImageSquare className="h-4 w-4" /> Event photos
              </DropdownMenuItem>
              {!isViewer && trip.status === "Published" && <DropdownMenuItem onClick={() => setUnpublishOpen(true)} className="min-h-11 gap-2 text-sm"><EyeSlash className="h-4 w-4" /> Unpublish trip</DropdownMenuItem>}
              <DropdownMenuItem onClick={() => setHistoryOpen(true)} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <ClockCounterClockwise className="h-4 w-4" /> History
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleGeocodeAll} disabled={isViewer || geocoding} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                {geocoding ? <SpinnerGap className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />} {geocoding ? "Geocoding..." : "Geocode Locations"}
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-secondary" />
              <p className="px-3 py-2 text-xs font-semibold text-muted-foreground">Share and export</p>
              <DropdownMenuItem onClick={handleShareTrip} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <ShareNetwork className="h-4 w-4" /> Link and PIN
              </DropdownMenuItem>
              <DropdownMenuItem disabled={isViewer} onClick={handleSendEmail} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <EnvelopeOpen className="h-4 w-4" /> Email itinerary
              </DropdownMenuItem>
              <DropdownMenuItem disabled={isViewer} onClick={() => setMessageOpen(true)} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <Megaphone className="h-4 w-4" /> Send a message
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportPdf} disabled={exporting} className="min-h-11 flex items-center gap-2.5 text-sm font-medium rounded-lg cursor-pointer">
                <FileText className="h-4 w-4" /> Export PDF
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-secondary" />
              {(!isViewer && (!isOrgMember || canDeleteTrip)) && (
                <>
                  <DropdownMenuSeparator className="bg-secondary" />
                  <DropdownMenuItem onClick={() => setDeleteConfirmOpen(true)} className="flex items-center gap-2.5 text-xs font-medium rounded-lg cursor-pointer text-red-500 focus:text-red-500">
                    <Trash className="h-4 w-4" /> Delete Trip
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Publishing always shows what travellers will see change first */}
          {!isViewer && <Button
            onClick={() => setPublishConfirmOpen(true)}
            disabled={publishing}
            variant={pendingChanges === 0 ? "outline" : "default"}
            aria-label={pendingChanges === 0 ? "Published and up to date. Publish again" : pendingChanges > 0 ? "Publish saved changes" : "Publish trip"}
            title={pendingChanges === 0 ? "Travellers see the latest version" : pendingChanges > 0 ? "Travellers don't see these changes until you publish" : "Travellers can't see this trip until it's published"}
            className="relative font-semibold min-h-11 px-3 sm:px-4 rounded-lg gap-1.5"
          >
            {publishing ? <SpinnerGap className="h-4 w-4 animate-spin" /> : (
              <>
                {pendingChanges === 0 ? <Check className="h-4 w-4" /> : <PaperPlaneTilt className="h-4 w-4 sm:hidden" />}
                <span className="hidden sm:inline">
                  {pendingChanges === 0 ? "Up to date" : pendingChanges > 0 ? "Publish changes" : "Publish"}
                </span>
                <span className="sm:hidden">{pendingChanges === 0 ? "Published" : "Publish"}</span>
              </>
            )}
          </Button>}
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Day sidebar */}
        <aside className="w-72 shrink-0 border-r border-border bg-card flex flex-col hidden lg:flex relative z-30">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <div><h2 className="text-sm font-semibold text-foreground">Itinerary</h2><p className="mt-0.5 text-xs text-muted-foreground">{groupedEvents.length} days · {trip.events.length} events</p></div>
            {!isViewer && <Button variant="ghost" aria-label="Add event" onClick={() => handleAddEvent()} className="min-h-11 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground"><Plus className="size-3.5" /> Add</Button>}
          </div>
          <ScrollArea className="flex-1">
            <nav aria-label="Itinerary days" className="p-3 space-y-1">
              {groupedEvents.map(([date, dayEvents], i) => {
                const flights = dayEvents.filter(e => e.type === "flight");
                const hotels = dayEvents.filter(e => e.type === "hotel");
                const highlight = (flights[0]?.title || hotels[0]?.title || dayEvents[0]?.title || "").replace(/\s*[—–]\s*/g, " - ");
                const isActive = i === activeDayIdx;
                const dayPeers = presenceUsers.filter(p => p.activeDay === date);
                return (
                  <button
                    key={date}
                    type="button"
                    title={highlight || "No events planned"}
                    aria-label={`Day ${tripDayNumber(trip.start, date)}, ${parseTripDate(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, ${dayEvents.length} events${highlight ? `, ${highlight}` : ""}`}
                    onClick={() => {
                      setActiveTab("itinerary");
                      setActiveDayIdx(i);
                      updateActivity(date);
                      requestAnimationFrame(() => document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" }));
                    }}
                    aria-current={isActive ? "true" : undefined}
                    className={`w-full text-left p-3 rounded-lg border group relative transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${isActive ? "bg-secondary border-border" : "border-transparent hover:bg-secondary/60"}`}
                  >
                    <div className="flex items-start gap-3 relative z-10">
                      <div className="relative shrink-0">
                        <div className={`h-11 w-9 rounded-md flex flex-col items-center justify-center transition-colors ${isActive ? "bg-foreground text-background" : "text-muted-foreground"}`}>
                          <span className="text-[10px] font-medium uppercase leading-none tracking-wide">{parseTripDate(date).toLocaleDateString("en-GB", { month: "short" })}</span>
                          <span className="text-[15px] font-bold leading-none mt-0.5 tabular-nums">{parseTripDate(date).getDate()}</span>
                        </div>
                        {dayPeers.length > 0 && (
                          <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-emerald-500 border-2 border-card flex items-center justify-center text-[8px] font-bold text-white">
                            {dayPeers.length}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-col min-w-0 flex-1 gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-muted-foreground">Day {tripDayNumber(trip.start, date) ?? "—"}, {parseTripDate(date).toLocaleDateString("en-GB", { weekday: "short" })}</span>
                          {date === todayIso && <span className="rounded-md bg-primary/10 px-1.5 text-[10px] font-semibold text-foreground">Today</span>}
                          {isActive && <CaretRight className="ml-auto h-3.5 w-3.5 text-foreground" />}
                        </div>
                        <span className={`text-[13px] line-clamp-2 leading-snug ${isActive ? "font-semibold text-foreground" : "font-medium text-foreground/85"}`}>{highlight || "Free day"}</span>
                        <span className="mt-0.5 text-[11px] text-muted-foreground">{dayEvents.length ? `${dayEvents.length} ${dayEvents.length === 1 ? "event" : "events"}` : "No events planned"}</span>
                        {dayPeers.length > 0 && (
                          <div className="flex -space-x-1 mt-1">
                            {dayPeers.slice(0, 3).map(p => (
                              <div key={p.userId} className="h-4 w-4 rounded-full bg-secondary border border-card flex items-center justify-center text-[7px] font-bold text-foreground uppercase">{p.initials.slice(0, 1)}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </ScrollArea>
        </aside>

        <div className="flex-1 flex flex-row overflow-hidden relative">
          <main ref={printRef} className={`flex-1 min-w-0 flex flex-col relative bg-background overflow-y-auto transition-all duration-500 ${showMobilePreview && previewWidth ? "" : showMap || showTasks || showCosts || showMobilePreview || showAssistant ? "lg:w-[60%]" : "w-full"}`}>
            {/* Trip banner */}
            <section data-workspace-hero className={`relative flex w-full flex-col group overflow-hidden shrink-0 ${coverExpanded ? "min-h-[340px] lg:min-h-[400px]" : "min-h-[240px]"}`}>
              <img src={trip.image} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: objectPosition(trip.imagePosition) }} alt={trip.name} />
              {/* Multi-layer gradient for depth */}
              <div className="absolute inset-0 bg-linear-to-t from-black/90 via-black/40 to-black/5" />
              <div className="absolute inset-0 bg-linear-to-r from-black/30 to-transparent" />

              {/* Top row: status */}
              <div className="relative z-20 flex items-start justify-between gap-4 px-4 pt-4 sm:px-6 lg:px-10">
                <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
                <Badge className={`rounded-md px-2.5 py-1 text-xs font-medium border-none ${lifecycle === "Published" || lifecycle === "Active" ? "bg-primary text-primary-foreground" : "bg-white/20 text-white"}`}>
                  {lifecycle}
                </Badge>
                <span role="status" className="rounded-md bg-black/50 px-2 py-1 text-xs text-white/90">{isViewer ? "Read-only" : pendingChanges < 0 ? "Not yet published" : pendingChanges > 0 ? "Unpublished changes" : "Up to date"}</span>
                </div>
                <button type="button" aria-expanded={coverExpanded} onClick={() => setCoverExpanded(value => !value)} className="shrink-0 min-h-11 rounded-lg bg-black/40 px-3 text-xs font-medium text-white hover:bg-black/60 focus-visible:ring-2 focus-visible:ring-white">{coverExpanded ? "Compact view" : "Expand cover"}</button>
              </div>

              {/* Bottom: trip identity */}
              <div className="relative z-20 mt-auto px-4 pb-5 pt-4 sm:px-6 sm:pb-6 lg:px-10">
                {trip.destination && (
                  <p className="mb-2 text-xs font-medium uppercase tracking-widest text-white/90">{trip.destination}</p>
                )}
                <h3 className="max-w-4xl text-2xl sm:text-3xl font-semibold tracking-tight leading-tight text-white">{trip.name}</h3>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-white/90">
                  <span className="inline-flex items-center gap-2"><CalendarDots className="h-4 w-4 shrink-0" />{shortDay(trip.start)} – {shortDay(trip.end)}</span>
                  <span aria-hidden="true" className="text-white/50">·</span>
                  <span>{tripFactLine(trip)}</span>
                </div>
                {(trip.attendees || trip.coordinators?.length) && (
                  <p className="mt-2 text-xs leading-relaxed text-white/90">{[trip.attendees, trip.coordinators?.length ? `Coordinator: ${trip.coordinators.map(c => c.name).join(", ")}` : ""].filter(Boolean).join(" · ")}</p>
                )}
              </div>
            </section>

            {/* View As banner */}
            {viewAsTraveler && (
              <div className="mx-3 sm:mx-4 lg:mx-10 mt-4 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-brand/10 border border-brand/20">
                <Users className="h-4 w-4 text-brand shrink-0" />
                <p className="text-xs font-medium text-brand flex-1">
                  Viewing as {viewAsTraveler.name} - showing {groupedEvents.reduce((n, [, evs]) => n + evs.length, 0)} events
                </p>
                <button onClick={() => setViewAsId(null)} className="text-xs font-medium text-brand/70 hover:text-brand transition-colors flex items-center gap-1">
                  <X className="h-3 w-3" /> Clear
                </button>
              </div>
            )}

            {/* Tab bar */}
            <div className="px-3 sm:px-4 lg:px-10 pt-6 shrink-0">
              <div className="flex gap-1">
                {(["itinerary", "media", "people"] as const).map(t => {
                  const active = activeTab === t;
                  const count = t === "media" ? (trip.media?.length ?? 0) : t === "people" ? (trip.travelerIds?.length ?? 0) : 0;
                  return (
                    <button
                      key={t}
                      onClick={() => setActiveTab(t)}
                      className={`flex-none h-9 px-4 rounded-lg text-sm font-medium border transition-colors flex items-center gap-2 ${
                        active
                          ? "bg-foreground text-background border-transparent"
                          : "bg-card text-muted-foreground border-border hover:text-foreground"
                      }`}
                    >
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                      {count > 0 && (
                        <span className={`text-[10px] font-semibold rounded-md px-1.5 py-0.5 leading-none tabular-nums ${active ? "bg-background/20" : "bg-secondary text-muted-foreground"}`}>
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Itinerary tab */}
            {activeTab === "itinerary" && (
              <>
                <div className="px-3 sm:px-4 lg:px-10 pt-5 sm:pt-6 pb-28 w-full relative">

                  {/* ── Organizer & Info strip (Travefy-inspired) ── */}
                  {(trip.organizer?.name || (trip.info && trip.info.length > 0) || (trip.documents && trip.documents.length > 0) || !isViewer) && (
                    <div className="mb-2 space-y-3 sm:ml-8">
                      {/* Organizer contact card */}
                      {trip.organizer?.name && (
                        <div className="group/org rounded-xl bg-card border border-border overflow-hidden hover:border-brand/30 transition-colors">
                          <div className="flex items-center gap-4 p-5">
                            {/* Avatar */}
                            <div className="shrink-0 w-12 h-12 rounded-xl bg-brand/10 border border-brand/20 flex items-center justify-center overflow-hidden">
                              {trip.organizer.avatar ? (
                                <img src={trip.organizer.avatar} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <span className="text-lg font-bold text-brand tracking-tight">
                                  {trip.organizer.name.split(" ").slice(0, 2).map(w => w[0]).join("")}
                                </span>
                              )}
                            </div>
                            {/* Name + meta */}
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium text-muted-foreground mb-1">Organizer</p>
                              <p className="text-base font-extrabold text-foreground truncate">{trip.organizer.name}</p>
                              {(trip.organizer.role || trip.organizer.company) && (
                                <p className="text-xs text-muted-foreground font-medium truncate mt-0.5">
                                  {[trip.organizer.role, trip.organizer.company].filter(Boolean).join(" · ")}
                                </p>
                              )}
                            </div>
                            {/* Action buttons */}
                            <div className="flex items-center gap-2 shrink-0">
                              {trip.organizer.email && (
                                <a href={`mailto:${trip.organizer.email}`} className="h-10 px-4 rounded-xl bg-brand/10 border border-brand/20 flex items-center gap-2 text-brand hover:bg-brand/20 transition-colors">
                                  <Envelope className="h-3.5 w-3.5" />
                                  <span className="text-xs font-medium hidden sm:inline">Email</span>
                                </a>
                              )}
                              {trip.organizer.phone && (
                                <a href={`tel:${trip.organizer.phone}`} className="h-10 px-4 rounded-xl bg-brand/10 border border-brand/20 flex items-center gap-2 text-brand hover:bg-brand/20 transition-colors">
                                  <Phone className="h-3.5 w-3.5" />
                                  <span className="text-xs font-medium hidden sm:inline">Call</span>
                                </a>
                              )}
                              {!isViewer && <button onClick={handleOpenEditOrg} aria-label="Edit organiser" className="h-10 w-10 rounded-xl bg-secondary border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-foreground/20 transition-colors">
                                <Pencil className="h-3.5 w-3.5" />
                              </button>}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Information & Documents card */}
                      {((trip.info && trip.info.length > 0) || (trip.documents && trip.documents.length > 0) || !isViewer) && (
                        <div
                          className={`group/info border-b overflow-hidden transition-colors ${tripDocDragOver ? "border-brand bg-brand/5" : "border-border"}`}
                          onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setTripDocDragOver(true); }}
                          onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setTripDocDragOver(false); }}
                          onDrop={handleTripDocDrop}
                        >
                          <div className="py-1">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <h3 className="min-w-0 flex-1 text-sm font-semibold text-foreground">
                                <button type="button" disabled={!(trip.info?.length || trip.documents?.length)} aria-expanded={infoExpanded || !(trip.info?.length || trip.documents?.length)} aria-controls="workspace-trip-information" onClick={() => setInfoExpanded(value => !value)} className="flex min-h-11 w-full items-center gap-2.5 rounded-md text-left hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors disabled:hover:text-foreground">
                                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                                  <span>Trip information</span>
                                  <span className="text-xs font-medium text-muted-foreground tabular-nums">{(trip.info?.length || 0) + (trip.documents?.length || 0)}</span>
                                  {!!(trip.info?.length || trip.documents?.length) && <CaretRight className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${infoExpanded ? "rotate-90" : ""}`} />}
                                </button>
                              </h3>
                              {!isViewer && <Button type="button" variant="ghost" onClick={handleOpenEditInfo} className="min-h-11 gap-2 rounded-lg px-2.5 text-xs text-muted-foreground">
                                <Pencil className="size-3.5" />
                                <span>{trip.info?.length ? "Edit pages" : "Add page"}</span>
                              </Button>}
                            </div>

                            <div id="workspace-trip-information" className="pt-2 pb-4" hidden={!infoExpanded && !!(trip.info?.length || trip.documents?.length)}>
                            {!trip.info?.length && <p className="mb-3 text-sm text-muted-foreground">Add meeting points, travel advice or emergency contacts for your travellers.</p>}

                            {/* Info emptied here while travellers still see the published pages: offer them back for review */}
                            {!isViewer && !trip.info?.length && (trip.publishedSnapshot?.info?.length ?? 0) > 0 && (
                              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary px-4 py-3">
                                <p className="text-sm text-foreground">Travellers still see {trip.publishedSnapshot!.info!.length} info {trip.publishedSnapshot!.info!.length === 1 ? "page" : "pages"} from the published version, but none are here.</p>
                                <button
                                  type="button"
                                  onClick={() => { handleOpenEditInfo(); setEditInfoData(trip.publishedSnapshot!.info!.map(i => ({ ...i, documents: i.documents ? [...i.documents] : undefined }))); }}
                                  className="h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity shrink-0"
                                >
                                  Review and restore
                                </button>
                              </div>
                            )}

                            {/* Info pages */}
                            {trip.info && trip.info.length > 0 && (
                            <div className="space-y-2">
                              {trip.info.map(item => {
                                // Only a card with more than its two-line preview (or attachments) opens; the rest show in full
                                const hasMore = (item.body?.split("\n").length ?? 0) > 2 || (item.body?.length ?? 0) > 160 || (item.documents?.length ?? 0) > 0;
                                const isExpanded = hasMore && expandedInfoIds.has(item.id);
                                return (
                                <div key={item.id} className="group/card relative rounded-xl bg-background border border-border overflow-hidden hover:border-brand/30 transition-colors">
                                  {!isViewer && (
                                    <button
                                      type="button"
                                      aria-label={`Edit ${item.title || "page"}`}
                                      onClick={() => openInfoPage(item.id)}
                                      className={`absolute top-2.5 ${hasMore ? "right-10" : "right-3"} z-10 h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary sm:opacity-0 sm:group-hover/card:opacity-100 focus-visible:opacity-100 transition-all`}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  <button type="button" disabled={!hasMore} aria-expanded={hasMore ? isExpanded : undefined} onClick={() => setExpandedInfoIds(prev => { const next = new Set(prev); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })} className="w-full text-left cursor-pointer disabled:cursor-default">
                                    <div className="flex items-start gap-3 p-3.5">
                                      <div className="shrink-0 w-8 h-8 rounded-lg bg-brand/10 border border-brand/20 flex items-center justify-center mt-0.5">
                                        <FileText className="h-3.5 w-3.5 text-brand" />
                                      </div>
                                      <div className="min-w-0 flex-1">
                                        <p className="text-sm font-bold text-foreground">
                                          {item.title || "Untitled"}
                                          {item.leaderOnly && (
                                            <span className="inline-flex items-center gap-1 ml-2 text-[11px] font-medium text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded align-middle">
                                              <EyeSlash className="h-2.5 w-2.5" /> Leader only
                                            </span>
                                          )}
                                        </p>
                                        {item.body && (isExpanded || !hasMore
                                          ? <FormattedText body={item.body} rich={item.bodyRich} className="mt-2 text-sm text-muted-foreground" />
                                          : <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{item.body.replace(/\s+/g, " ").trim()}</p>
                                        )}
                                        {hasMore && <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-foreground">{isExpanded ? "Show less" : "Read more"}<CaretRight className={`h-3 w-3 transition-transform motion-reduce:transition-none ${isExpanded ? "-rotate-90" : "rotate-90"}`} /></span>}
                                        {item.documents && item.documents.length > 0 && !isExpanded && (
                                          <p className="text-[10px] text-brand font-bold mt-1">{item.documents.length} attachment{item.documents.length > 1 ? "s" : ""}</p>
                                        )}
                                      </div>
                                      {hasMore && <CaretRight className={`h-4 w-4 text-muted-foreground shrink-0 mt-1 transition-transform duration-200 ${isExpanded ? "rotate-90" : ""}`} />}
                                    </div>
                                  </button>
                                  {isExpanded && item.documents && item.documents.length > 0 && (
                                    <div className="px-3.5 pb-3 space-y-1">
                                      {item.documents.map(doc => (
                                        <a key={doc.id} href={doc.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-3 py-2 rounded-lg bg-card border border-border hover:border-brand/30 transition-colors">
                                          <Paperclip className="h-3 w-3 text-brand shrink-0" />
                                          <span className="text-xs font-bold text-foreground truncate flex-1">{doc.name}</span>
                                          <span className="text-[9px] text-muted-foreground font-medium shrink-0">{formatFileSize(doc.size)}</span>
                                        </a>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                );
                              })}
                            </div>
                            )}

                            {/* Trip-level documents */}
                            {trip.documents && trip.documents.length > 0 && (
                              <div className={trip.info && trip.info.length > 0 ? "mt-4" : ""}>
                                {trip.info && trip.info.length > 0 && (
                                  <div className="flex items-center gap-3 mb-3">
                                    <div className="h-px flex-1 bg-secondary" />
                                    <span className="text-[11px] font-medium text-muted-foreground">Documents</span>
                                    <div className="h-px flex-1 bg-secondary" />
                                  </div>
                                )}
                                <div className="space-y-1.5">
                                  {trip.documents.map(doc => (
                                    <div key={doc.id} className="group/doc flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-background border border-border hover:border-brand/30 transition-colors">
                                      <div className="shrink-0 w-8 h-8 rounded-lg bg-brand/10 border border-brand/20 flex items-center justify-center">
                                        <Paperclip className="h-3.5 w-3.5 text-brand" />
                                      </div>
                                      <div className="min-w-0 flex-1">
                                        {renamingDocId === doc.id ? (
                                          <Input
                                            autoFocus
                                            value={renameValue}
                                            onChange={e => setRenameValue(e.target.value)}
                                            onBlur={() => { handleRenameTripDoc(doc.id, renameValue); setRenamingDocId(null); }}
                                            onKeyDown={e => { if (e.key === "Enter") { handleRenameTripDoc(doc.id, renameValue); setRenamingDocId(null); } if (e.key === "Escape") setRenamingDocId(null); }}
                                            className="w-full font-bold"
                                          />
                                        ) : (
                                          <button type="button" onClick={() => handleOpenDocument(doc.url)} onDoubleClick={(e) => { if (isViewer) return; e.stopPropagation(); setRenamingDocId(doc.id); setRenameValue(doc.name); }} className="text-left w-full">
                                            <p className="text-sm font-bold text-foreground truncate">{doc.name}</p>
                                          </button>
                                        )}
                                        <p className="text-[10px] text-muted-foreground font-medium">{formatFileSize(doc.size)}</p>
                                      </div>
                                      {!isViewer && (
                                        <button type="button" onClick={() => handleRemoveTripDoc(doc.id)} className="shrink-0 h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-red-500 hover:bg-red-500/10 opacity-0 group-hover/doc:opacity-100 transition-all">
                                          <Trash className="h-3 w-3" />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Drop zone */}
                            {!isViewer && (
                              <div className={`${(trip.info?.length || trip.documents?.length) ? "mt-4" : ""}`}>
                                <input ref={tripDocInputRef} type="file" multiple accept={TRIP_DOC_ACCEPT} onChange={handleTripDocInput} className="hidden" />
                                <button
                                  type="button"
                                  onClick={() => tripDocInputRef.current?.click()}
                                  className={`min-h-11 px-3 rounded-lg border border-dashed transition-colors inline-flex items-center gap-2 ${tripDocDragOver ? "border-brand bg-brand/10 dark:bg-brand/10" : "border-border hover:border-brand/40 bg-slate-50/50 dark:bg-[#080808]"}`}
                                >
                                  <Upload className={`h-5 w-5 ${tripDocDragOver ? "text-brand" : "text-muted-foreground"}`} />
                                  <span className="text-xs font-medium text-muted-foreground">
                                    {tripDocDragOver ? "Drop to upload" : "Attach documents"}
                                  </span>
                                </button>
                              </div>
                            )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Repeated or missing event photos: one place to sort them all */}
                  {!isViewer && (() => {
                    const seen = new Map<string, number>();
                    for (const e of trip.events) if (e.image) seen.set(e.image, (seen.get(e.image) ?? 0) + 1);
                    const needs = trip.events.filter(e => !e.image || (seen.get(e.image) ?? 0) > 1).length;
                    return needs > 0 && (
                      <div className="mb-5 sm:ml-8 flex flex-wrap items-center gap-x-3 gap-y-0">
                        <div className="flex min-h-11 items-center gap-2.5 text-muted-foreground">
                          <ImageSquare className="h-4 w-4 shrink-0" />
                          <p className="text-xs">{needs} {needs === 1 ? "event has" : "events have"} missing or repeated photos</p>
                        </div>
                        <Button type="button" variant="ghost" className="min-h-11 gap-1.5 rounded-lg px-2 text-xs underline underline-offset-4 decoration-border hover:decoration-current" onClick={() => setPhotosOpen(true)}>Review photos <CaretRight className="size-3.5" /></Button>
                      </div>
                    );
                  })()}

                  {!isViewer && !isDemo && (
                    <FlightTimeWarnings
                      events={trip.events}
                      onUseLive={(ev, times) => {
                        const latest = latestTripRef.current?.events.find(e => e.id === ev.id) ?? ev;
                        updateEvent(trip.id, { ...latest, ...(times.time ? { time: times.time } : {}), ...(times.endTime ? { endTime: times.endTime } : {}) });
                        toast.success(`${ev.flightNum} updated. Publish to show travellers.`);
                      }}
                    />
                  )}

                  <div data-compact-days className="space-y-8">
                    {groupedEvents.length > 0 ? (
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                      {groupedEvents.map(([date, events]) => (
                        <div key={date} id={`day-${date}`} className="scroll-mt-6">
                          <DaySection dayNumber={tripDayNumber(trip.start, date)} count={events.length} date={parseTripDate(date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }).toUpperCase()} onAddEvent={isViewer ? undefined : () => handleAddEvent("activity", date)}>
                            <SortableContext items={events.map(e => e.id)} strategy={verticalListSortingStrategy}>
                              <div className={`ml-0 sm:ml-8 ${events.length ? "rounded-xl border border-border bg-card shadow-sm divide-y divide-border [&>*:first-child>:last-child]:rounded-t-xl [&>*:last-child>:last-child]:rounded-b-xl [&>*:first-child_.group]:rounded-t-xl [&>*:last-child_.group]:rounded-b-xl" : "border-b border-border"}`}>
                                {events.length === 0 && <p className="pb-4 text-sm text-muted-foreground">{viewAsId ? "No events for this traveller." : "No events planned."}</p>}
                                {events.map(event => (
                                  <SortableEventCard
                                    key={event.id}
                                    event={event}
                                    readOnly={isViewer}
                                    onClick={() => isViewer ? setReadOnlyEvent(event) : handleEditEvent(event)}
                                    onDuplicate={() => handleDuplicateEvent(event.id)}
                                    onDelete={() => handleDeleteEvent(event.id)}
                                    assignedPeople={
                                      event.assignedTo?.length
                                        ? event.assignedTo.map(id => {
                                            const t = allTravelers.find(u => u.id === id);
                                            return t ? { initials: t.initials, name: t.name, avatar: t.avatar } : { initials: "?", name: "Unknown" };
                                          })
                                        : undefined
                                    }
                                    tripTz={tripTz}
                                    tripEvents={trip.events}
                                  />
                                ))}
                              </div>
                            </SortableContext>
                          </DaySection>
                        </div>
                      ))}
                    </DndContext>
                  ) : (
                      <div className={`flex flex-col items-center justify-center py-32 bg-card border-2 border-dashed border-border rounded-xl text-muted-foreground transition-colors ${isViewer ? "" : "hover:border-brand cursor-pointer group"}`} onClick={isViewer ? undefined : () => handleAddEvent()}>
                        <Plus className={`h-12 w-12 mb-4 opacity-20 ${isViewer ? "" : "group-hover:scale-110 group-hover:text-brand"} transition-all`} />
                        <p className="font-bold text-xs uppercase tracking-[0.3em]">{isViewer ? "NO EVENTS YET" : "ADD YOUR FIRST EVENT"}</p>
                      </div>
                    )}
                  </div>
                </div>
                {!isViewer && (
                  <div className={`sticky bottom-4 z-40 mx-auto -mt-20 mb-4 w-fit max-w-full shrink-0 ${showMap || showTasks || showCosts || showMobilePreview || showAssistant ? "hidden lg:block" : ""}`}>
                    <DockBar onAddEvent={handleAddEvent} />
                  </div>
                )}
              </>
            )}

            {/* Media tab */}
            {activeTab === "media" && (
              <TripMediaGallery
                tripId={trip.id}
                media={trip.media ?? []}
                onUpdate={(media) => updateTrip(trip.id, { media })}
                uploaderName={user?.name}
              />
            )}

            {activeTab === "people" && (
              <div className="px-3 sm:px-4 lg:px-10 pt-5 sm:pt-6 pb-24 w-full">
                <div className="w-full space-y-8">
                  {/* Trip Travelers */}
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4 mb-4">
                      <div className="min-w-0">
                        <h3 className="text-lg font-semibold tracking-tight text-foreground">Trip travellers</h3>
                        {(() => {
                          // Who has the app is what an organiser chases, so it leads: a count and a bar
                          const total = tripTravelers.length;
                          const inApp = tripTravelers.filter(t => memberByTraveler.has(t.id)).length;
                          if (!total) return <p className="text-sm text-muted-foreground mt-0.5">No one on this trip yet</p>;
                          if (!membersLoaded) return <p className="text-sm text-muted-foreground mt-0.5 tabular-nums">{total} on this trip</p>;
                          return (
                            <div className="mt-1.5">
                              <p className="text-sm text-foreground tabular-nums">
                                <span className="font-semibold">{inApp} of {total}</span> <span className="text-muted-foreground">have the app</span>
                              </p>
                              <div className="mt-2 h-1.5 w-48 max-w-full rounded-full bg-secondary overflow-hidden" role="img" aria-label={`${inApp} of ${total} have the app`}>
                                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((inApp / total) * 100)}%` }} />
                              </div>
                              {inApp < total && <p className="text-xs text-muted-foreground mt-2">{total - inApp} still to join. Share the trip PIN or link with them.</p>}
                            </div>
                          );
                        })()}
                        {membersErrorFor === tripId && (
                          <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mt-1">
                            {APP_MEMBERS_ERROR}{" "}
                            <button type="button" onClick={() => setMembersReload(n => n + 1)} className="underline underline-offset-2 hover:text-foreground">Try again</button>
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap sm:justify-end gap-2 shrink-0">
                      {tripTravelers.length > 2 && !bulkEmailMode && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="shrink-0"
                          onClick={() => {
                            const init: Record<string, string> = {};
                            tripTravelers.forEach(t => { init[t.id] = t.email || ""; });
                            setBulkEmails(init);
                            setBulkEmailMode(true);
                          }}
                        >
                          <Envelope /> Edit emails
                        </Button>
                      )}
                        {!isViewer && tripTravelers.length > 0 && bookableEvents(trip.events).length > 0 && (
                          <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => openBookingRefs()}>
                            <Ticket /> Booking references
                          </Button>
                        )}
                        <Button type="button" size="sm" className="shrink-0" onClick={() => setAddPeopleOpen(true)}>
                          <UserPlus /> Add traveller
                        </Button>
                      </div>
                    </div>

                    {/* Bulk email editor */}
                    {bulkEmailMode && tripTravelers.length > 0 && (
                      <div className="mb-6 rounded-xl bg-card border border-border shadow-sm">
                        {/* Save and Cancel stay at the top while the list scrolls, so nobody has to scroll down to leave */}
                        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 rounded-t-xl border-b border-border bg-card/95 px-4 py-3 backdrop-blur">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">Edit emails</p>
                            <p className="text-xs text-muted-foreground tabular-nums">{tripTravelers.filter(t => bulkEmails[t.id]?.trim()).length} of {tripTravelers.length} have an email</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <Button type="button" variant="ghost" size="sm" onClick={() => setBulkEmailMode(false)}>Cancel</Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={emailSaving}
                              onClick={async () => {
                              for (const t of tripTravelers) {
                                const newEmail = (bulkEmails[t.id] || "").trim();
                                if (newEmail !== (t.email || "")) {
                                  if (!await saveTravelerEmail(t.id, newEmail)) return;
                                }
                              }
                              setBulkEmailMode(false);
                              toast.success("Emails updated");
                            }}
                            >
                              {emailSaving ? <><SpinnerGap className="animate-spin" /> Saving…</> : "Save emails"}
                            </Button>
                          </div>
                        </div>
                        <div className="divide-y divide-border">
                          {tripTravelers.map(t => (
                            <div key={t.id} className="flex items-center gap-3 px-4 py-2.5">
                              <PersonAvatar avatar={t.avatar} initials={t.initials} name={t.name} className="h-8 w-8" fallbackClassName="bg-brand/10 text-brand text-[10px] font-black" />
                              <p className="text-sm font-medium text-foreground w-32 sm:w-44 truncate shrink-0">{t.name}</p>
                              <Input
                                type="email"
                                value={bulkEmails[t.id] || ""}
                                onChange={e => setBulkEmails(prev => ({ ...prev, [t.id]: e.target.value }))}
                                placeholder="email@example.com"
                                className="flex-1"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {tripTravelers.length > 0 ? (
                      // One row per person in fixed columns, so the list scans down instead of repeating itself
                      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                        <div aria-hidden="true" className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_6rem_2.5rem] gap-4 border-b border-border bg-secondary/50 px-4 py-2 text-[11px] font-medium text-muted-foreground md:grid">
                          <span>Traveller</span><span>App</span><span>Role</span><span>Tagged on</span><span />
                        </div>
                        <ul className="divide-y divide-border">
                        {tripTravelers.map(t => {
                          const eventCount = trip.events.filter(e => e.assignedTo?.includes(t.id)).length;
                          const isEditing = editingEmailId === t.id;
                          // Their app account if they've joined, otherwise the name saved with the coordinator
                          const member = memberByTraveler.get(t.id);
                          const appUid = member?.uid;
                          const isCoordinator = trip.coordinators?.some(c => c.userId === appUid || c.name.trim().toLowerCase() === t.name.trim().toLowerCase());
                          const isLeader = !!trip.travelers?.find(p => p.id === t.id)?.tripLeader || member?.role === "leader";
                          const invited = trip.travelers?.find(tv => tv.id === t.id)?.invitedAt;
                          return (
                            <li key={t.id} className="group grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-4 gap-y-1.5 px-4 py-3 transition-colors hover:bg-secondary/40 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_6rem_2.5rem]">
                              {/* Traveller */}
                              <div className="flex min-w-0 items-center gap-3">
                                <PersonAvatar avatar={t.avatar} initials={t.initials} name={t.name} className="h-9 w-9 shrink-0" fallbackClassName="bg-brand/10 text-brand text-[11px] font-semibold" />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-semibold text-foreground">{t.name}</p>
                                  {isEditing ? (
                                    <form
                                      className="mt-1 flex items-center gap-1.5"
                                      onSubmit={async e => {
                                        e.preventDefault();
                                        if (emailSaving || !await saveTravelerEmail(t.id, editingEmailValue)) return;
                                        setEditingEmailId(null);
                                        toast.success("Email saved");
                                      }}
                                    >
                                      <Input
                                        autoFocus
                                        type="email"
                                        value={editingEmailValue}
                                        onChange={e => setEditingEmailValue(e.target.value)}
                                        onKeyDown={e => { if (e.key === "Escape") setEditingEmailId(null); }}
                                        placeholder="email@example.com"
                                        className="h-8 flex-1"
                                      />
                                      <Button type="submit" size="icon-sm" aria-label="Save email"><Check weight="bold" /></Button>
                                    </form>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => { setEditingEmailId(t.id); setEditingEmailValue(t.email || ""); }}
                                      className="block max-w-full truncate text-left text-xs"
                                      title="Edit email"
                                    >
                                      {t.email
                                        ? <span className="text-muted-foreground hover:text-foreground">{t.email}</span>
                                        : <span className="font-medium text-foreground underline-offset-2 hover:underline">Add email</span>}
                                    </button>
                                  )}
                                  {/* They confirmed a different email in the app: offer it in one click */}
                                  {!isEditing && member?.email && member.email.toLowerCase() !== (t.email || "").toLowerCase() ? (
                                    <button
                                      type="button"
                                      disabled={emailSaving} onClick={async () => { if (await saveTravelerEmail(t.id, member.email!)) toast.success("Email saved"); }}
                                      className="mt-0.5 block max-w-full truncate text-left text-xs font-medium text-link hover:underline"
                                    >
                                      Use {member.email} from the app
                                    </button>
                                  ) : null}
                                </div>
                              </div>

                              {/* Remove: on hover, in the last column; on phones it sits beside the name */}
                              <button
                                type="button"
                                aria-label={`Remove ${t.name} from trip`}
                                // Someone already using the app for this traveller gets a warning first
                                onClick={() => (memberByTraveler.has(t.id) ? setRemoveTarget({ id: t.id, name: t.name }) : removeTravelerFromTrip(t))}
                                className="col-start-2 row-start-1 flex h-8 w-8 items-center justify-center justify-self-end rounded-lg text-muted-foreground opacity-0 transition-colors hover:bg-red-500/10 hover:text-red-500 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 md:col-start-5"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>

                              {/* App */}
                              <div className="col-span-2 flex items-center gap-1.5 pl-12 text-xs md:col-span-1 md:col-start-2 md:row-start-1 md:pl-0">
                                {member ? (
                                  <>
                                    <DeviceMobile className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" weight="bold" aria-hidden="true" />
                                    <span className="truncate text-foreground">{member.last_seen_at ? `Opened ${timeAgo(member.last_seen_at)}` : "In the app"}</span>
                                  </>
                                ) : membersLoaded ? (
                                  <span className="truncate text-muted-foreground">
                                    {invited ? `Invited ${new Date(invited).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, not joined` : "Not joined yet"}
                                  </span>
                                ) : null}
                              </div>

                              {/* Role */}
                              <div className="col-span-2 flex flex-wrap items-center gap-2 pl-12 md:col-span-1 md:col-start-3 md:row-start-1 md:pl-0">
                                {canBeTripLeader(t.email) && (
                                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-foreground">
                                    <Checkbox checked={isLeader} onCheckedChange={on => void setTripLeader(t, on === true)} />
                                    Trip leader
                                  </label>
                                )}
                                {isCoordinator && (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                                    <Headset aria-hidden="true" className="h-3 w-3" weight="bold" /> Coordinator
                                  </span>
                                )}
                              </div>

                              {/* Tagged on: events picked for them by name; everyone's events aren't counted */}
                              <p className="col-span-2 pl-12 text-xs text-muted-foreground tabular-nums md:col-span-1 md:col-start-4 md:row-start-1 md:pl-0">
                                {eventCount ? `${eventCount} event${eventCount === 1 ? "" : "s"}` : "None"}
                              </p>
                            </li>
                          );
                        })}
                        </ul>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-16 bg-card border-2 border-dashed border-border rounded-xl text-muted-foreground">
                        <Users className="h-10 w-10 mb-3 opacity-20" />
                        <p className="text-xs font-medium">No travellers assigned yet</p>
                        <p className="text-[10px] text-muted-foreground mt-1">Add travelers below to tag them on specific events</p>
                      </div>
                    )}
                  </div>

                  {/* Groups: named sets of travellers, a shortcut for picking who's going on events */}
                  {tripTravelers.length > 1 && (
                    <div>
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4 mb-4">
                        <div className="min-w-0">
                          <h3 className="text-lg font-semibold tracking-tight text-foreground">Groups</h3>
                          <p className="text-sm text-muted-foreground mt-0.5">Pick a group in Who's going to tick everyone in it at once.</p>
                        </div>
                        {!isViewer && !groupDraft && (
                          <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setGroupDraft({ id: crypto.randomUUID(), name: "", memberIds: [] })}>
                            <Plus /> New group
                          </Button>
                        )}
                      </div>
                      {(() => {
                        const groups = trip.groups ?? [];
                        const isNew = !!groupDraft && !groups.some(g => g.id === groupDraft.id);
                        const saveDraft = () => {
                          if (!groupDraft) return;
                          const name = groupDraft.name.trim();
                          if (!name) { toast.error("Give the group a name"); return; }
                          const next = { ...groupDraft, name };
                          updateTrip(trip.id, { groups: isNew ? [...groups, next] : groups.map(g => (g.id === next.id ? next : g)) });
                          setGroupDraft(null);
                        };
                        const editor = groupDraft && (
                          <div key={groupDraft.id} className="p-3 sm:p-4 rounded-xl bg-card border border-brand/30 space-y-3">
                            <Input
                              autoFocus
                              value={groupDraft.name}
                              onChange={e => setGroupDraft(prev => prev ? { ...prev, name: e.target.value } : null)}
                              onKeyDown={e => { if (e.key === "Enter") saveDraft(); if (e.key === "Escape") setGroupDraft(null); }}
                              placeholder="Group name, e.g. Early departures"
                              aria-label="Group name"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              {tripTravelers.map(t => {
                                const inGroup = groupDraft.memberIds.includes(t.id);
                                return (
                                  <button
                                    key={t.id}
                                    type="button"
                                    aria-pressed={inGroup}
                                    onClick={() => setGroupDraft(prev => prev ? { ...prev, memberIds: inGroup ? prev.memberIds.filter(id => id !== t.id) : [...prev.memberIds, t.id] } : null)}
                                    className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium border transition-all ${
                                      inGroup ? "bg-brand/10 border-brand/30 text-brand" : "bg-background border-border text-muted-foreground hover:border-brand/30"
                                    }`}
                                  >
                                    <PersonAvatar avatar={t.avatar} initials={t.initials} name={t.name} className="h-5 w-5" fallbackClassName="text-[8px] font-black" />
                                    {t.name}
                                    {inGroup && <Check className="h-3 w-3" />}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              {!isNew ? (
                                <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { updateTrip(trip.id, { groups: groups.filter(g => g.id !== groupDraft.id) }); setGroupDraft(null); }}>
                                  <Trash /> Delete group
                                </Button>
                              ) : <span />}
                              <div className="flex items-center gap-2">
                                <Button type="button" variant="ghost" size="sm" onClick={() => setGroupDraft(null)}>Cancel</Button>
                                <Button type="button" size="sm" onClick={saveDraft}>Done</Button>
                              </div>
                            </div>
                          </div>
                        );
                        if (!groups.length && !groupDraft) {
                          return <p className="text-xs text-muted-foreground">No groups yet. Make one for people who travel together, arrive late or leave early.</p>;
                        }
                        return (
                          <div className="space-y-2">
                            {groups.map(g => groupDraft?.id === g.id ? editor : (
                              <div key={g.id} className="flex items-center gap-3 p-3 rounded-xl bg-card border border-border">
                                <div className="h-10 w-10 rounded-full bg-secondary flex items-center justify-center shrink-0">
                                  <UsersThree className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-bold text-foreground truncate">{g.name}</p>
                                  <p className="text-xs text-muted-foreground truncate">
                                    {g.memberIds.length
                                      ? tripTravelers.filter(t => g.memberIds.includes(t.id)).map(t => t.name).join(", ")
                                      : "No one yet"}
                                  </p>
                                </div>
                                {!isViewer && !groupDraft && (
                                  <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setGroupDraft(g)}>Edit</Button>
                                )}
                              </div>
                            ))}
                            {isNew && editor}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* In the app but not matched to anyone on the list: they see everyone's plan until linked */}
                  {unlistedMembers.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <h3 className="text-sm font-semibold text-foreground">In the app, not on the list</h3>
                        <span className="text-[11px] font-medium text-muted-foreground">{unlistedMembers.length}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mb-4">They joined without picking a name, so they see everyone's plan. Link each one to a traveller to give them their own.</p>
                      <div className="space-y-2">
                        {unlistedMembers.map(m => {
                          const free = tripTravelers.filter(t => !memberByTraveler.has(t.id));
                          return (
                            <div key={m.keys[0]} className="flex items-center gap-3 p-3 rounded-xl bg-card border border-border">
                              <div className="h-10 w-10 rounded-xl bg-secondary border border-border flex items-center justify-center text-muted-foreground text-xs font-black uppercase shrink-0">
                                {(m.name || "?").trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("")}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-bold text-foreground truncate">{m.name || "Unnamed traveller"}</p>
                                <p className="text-[10px] font-medium text-muted-foreground truncate">
                                  {m.email || "No email"}{m.joined_at ? `, joined ${new Date(m.joined_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                                </p>
                              </div>
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  disabled={!free.length}
                                  className="h-8 px-3 rounded-lg border border-border bg-secondary text-xs font-medium text-foreground hover:border-brand/40 flex items-center gap-1.5 shrink-0 disabled:opacity-40"
                                >
                                  <LinkSimple className="h-3.5 w-3.5" weight="bold" /> {free.length ? "Link to traveller" : "Everyone's linked"}
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56 bg-card border border-border shadow-2xl rounded-xl p-1 max-h-72 overflow-y-auto">
                                  {free.map(t => (
                                    <DropdownMenuItem
                                      key={t.id}
                                      className="rounded-lg text-xs"
                                      onClick={async () => {
                                        try {
                                          for (const deviceId of m.deviceIds) await setMemberTraveler(trip.id, deviceId, t.id);
                                          setMembersReload(n => n + 1);
                                          toast.success(`${m.name || "They"} now see ${t.name}'s plan`);
                                        } catch {
                                          toast.error("Couldn't link them. Only editors can do this.");
                                        }
                                      }}
                                    >
                                      {t.name}
                                    </DropdownMenuItem>
                                  ))}
                                </DropdownMenuContent>
                              </DropdownMenu>
                              <button
                                type="button"
                                title="Remove from trip"
                                aria-label={`Remove ${m.name || "this traveller"} from the trip`}
                                onClick={() => setRemoveMemberTarget({ keys: m.keys, name: m.name || "This traveller" })}
                                className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors shrink-0"
                              >
                                <X className="h-3.5 w-3.5" weight="bold" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Add Travelers: opened from the section header, so it's in reach however long the list gets */}
                  <Dialog open={addPeopleOpen} onOpenChange={open => { setAddPeopleOpen(open); if (!open) setPeopleSearch(""); }}>
                    <DialogContent id="add-people-dialog" initialFocus={() => document.getElementById("add-people-dialog")} className="sm:max-w-3xl max-h-[85vh] overflow-y-auto outline-none">
                    <DialogHeader>
                      <DialogTitle className="text-base font-semibold tracking-tight text-foreground">Add travellers</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:gap-6">
                    <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="relative flex-1 min-w-0">
                        <MagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          value={peopleSearch}
                          onChange={e => setPeopleSearch(e.target.value)}
                          placeholder="Search travelers..."
                          className="w-full pl-9"
                        />
                      </div>
                      <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => { setAddPeopleOpen(false); setPeopleSearch(""); setBulkAddOpen(true); }}>
                        <UserPlus /> Add many
                      </Button>
                    </div>
                    {(() => {
                      const filtered = availableTravelers.filter(t =>
                        !peopleSearch || t.name.toLowerCase().includes(peopleSearch.toLowerCase()) || t.email.toLowerCase().includes(peopleSearch.toLowerCase())
                      );
                      return filtered.length > 0 ? (
                        <div className="space-y-1.5 md:h-[402px] md:overflow-y-auto">
                          {filtered.map(t => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                const newIds = [...(trip.travelerIds || []), t.id];
                                const newTravelers = [...(trip.travelers || []), tripTravelerOf(t)];
                                updateTrip(trip.id, { travelerIds: newIds, travelers: newTravelers });
                                toast.success(`Added ${t.name} to trip`);
                              }}
                              className="w-full flex items-center gap-3 p-3 rounded-xl bg-background border border-border hover:border-brand/30 hover:bg-brand/5 transition-all group text-left"
                            >
                              <PersonAvatar avatar={t.avatar} initials={t.initials} name={t.name} className="h-9 w-9" fallbackClassName="text-[10px] font-black group-hover:bg-brand/10 group-hover:text-brand transition-colors" />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-foreground/80 truncate group-hover:text-slate-900 dark:group-hover:text-white transition-colors">{t.name}</p>
                                <p className="text-[10px] text-muted-foreground truncate">{t.email || <span className="italic text-muted-foreground">No email</span>}</p>
                              </div>
                              <Plus className="h-4 w-4 text-muted-foreground group-hover:text-brand transition-colors shrink-0" />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="text-center py-4 text-muted-foreground">
                          <p className="text-xs font-medium">{allTravelers.length === 0 ? "No travelers yet" : "All travelers are assigned"}</p>
                        </div>
                      );
                    })()}
                    </div>

                    <div className="min-w-0 space-y-4 border-t border-border pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
                    {/* Teammates aren't always in the directory; adding one uses their login email, so the app matches them */}
                    {(() => {
                      const team = teamToAdd.filter(m => !peopleSearch || m.name.toLowerCase().includes(peopleSearch.toLowerCase()) || m.email.toLowerCase().includes(peopleSearch.toLowerCase()));
                      return team.length > 0 && (
                        <div>
                          <p className="text-xs font-medium text-muted-foreground mb-3">Your team</p>
                          <div className="space-y-1.5 md:max-h-[198px] md:overflow-y-auto">
                            {team.map(m => {
                              const initials = m.name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
                              return (
                                <button
                                  key={m.userId}
                                  type="button"
                                  onClick={() => {
                                    const id = `custom-${Date.now()}`;
                                    const email = m.email.trim().toLowerCase();
                                    setCustomTravelers(prev => [...prev, { id, name: m.name, email, role: "Traveler", avatar: m.avatar ?? "", initials, status: "Active" }]);
                                    updateTrip(trip.id, { travelerIds: [...(trip.travelerIds || []), id], travelers: [...(trip.travelers || []), tripTravelerOf({ id, name: m.name, initials, email, avatar: m.avatar })] });
                                    toast.success(`Added ${m.name} to trip`);
                                  }}
                                  className="w-full flex items-center gap-3 p-3 rounded-xl bg-background border border-border hover:border-brand/30 hover:bg-brand/5 transition-all group text-left"
                                >
                                  <PersonAvatar avatar={m.avatar} initials={initials} name={m.name} className="h-9 w-9" fallbackClassName="text-[10px] font-black group-hover:bg-brand/10 group-hover:text-brand transition-colors" />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-bold text-foreground/80 truncate">{m.name}</p>
                                    <p className="text-[10px] text-muted-foreground truncate">{m.email}</p>
                                  </div>
                                  <Plus className="h-4 w-4 text-muted-foreground group-hover:text-brand transition-colors shrink-0" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Quick add traveler inline */}
                    <div className="pt-4 border-t border-border first:pt-0 first:border-t-0">
                      <p className="text-xs font-medium text-muted-foreground mb-3">Quick add</p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const form = e.currentTarget;
                          const nameVal = (form.elements.namedItem("qname") as HTMLInputElement).value.trim();
                          const emailVal = (form.elements.namedItem("qemail") as HTMLInputElement).value.trim();
                          if (!nameVal) return;
                          const id = `custom-${Date.now()}`;
                          const initials = nameVal.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
                          const newUser: UserType = { id, name: nameVal, email: emailVal, role: "Traveler", avatar: "", initials, status: "Active" };
                          setCustomTravelers(prev => [...prev, newUser]);
                          const newIds = [...(trip.travelerIds || []), id];
                          const newTravelers = [...(trip.travelers || []), { id, name: nameVal, initials, ...(emailVal ? { email: emailVal } : {}) }];
                          updateTrip(trip.id, { travelerIds: newIds, travelers: newTravelers });
                          toast.success(`Added ${nameVal} to trip`);
                          form.reset();
                        }}
                        className="space-y-2"
                      >
                        <Input name="qname" required placeholder="Name" className="w-full font-bold" />
                        <Input name="qemail" type="email" placeholder="Email (links their app account)" className="w-full font-bold" />
                        <button type="submit" className="w-full h-9 rounded-xl bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5">
                          <UserPlus className="h-3.5 w-3.5" /> Add to Trip
                        </button>
                      </form>
                    </div>
                    </div>
                    </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
            )}
          </main>

          {showMap && (
            <aside className="absolute inset-0 lg:relative lg:inset-auto w-full lg:w-[40%] h-full border-l-0 lg:border-l border-border bg-card animate-in slide-in-from-right duration-500 z-40 overflow-hidden shadow-2xl flex flex-col">
              {/* Mobile header bar */}
              <div className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-border bg-card/95/95 backdrop-blur-sm shrink-0 z-50">
                <div className="flex items-center gap-2.5">
                  <MapIcon className="h-4 w-4 text-brand" />
                  <span className="text-xs font-medium text-foreground">Route map</span>
                </div>
                <button
                  onClick={() => setShowMap(false)}
                  className="h-8 w-8 rounded-lg bg-secondary border border-border flex items-center justify-center active:scale-95 transition-transform"
                  aria-label="Close map"
                >
                  <X className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <Suspense fallback={<p role="status" className="p-6 text-sm text-muted-foreground">Loading map…</p>}><TripMap theme={theme} trip={trip} /></Suspense>
              </div>
            </aside>
          )}
          {showTasks && (
            <aside className="absolute inset-0 lg:relative lg:inset-auto w-full lg:w-[40%] h-full border-l-0 lg:border-l border-border bg-card animate-in slide-in-from-right duration-500 z-40 overflow-hidden shadow-2xl flex flex-col">
              <div className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-border bg-card/95/95 backdrop-blur-sm shrink-0 z-50">
                <div className="flex items-center gap-2.5">
                  <ListChecks className="h-4 w-4 text-brand" />
                  <span className="text-xs font-medium text-foreground">Tasks</span>
                </div>
                <button
                  onClick={() => setShowTasks(false)}
                  className="h-8 w-8 rounded-lg bg-secondary border border-border flex items-center justify-center active:scale-95 transition-transform"
                  aria-label="Close tasks"
                >
                  <X className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </div>
              <TaskChecklist
                readOnly={isViewer}
                tasks={trip.tasks ?? []}
                onUpdate={(tasks) => { if (!isViewer && !demoGate()) updateTrip(trip.id, { tasks }); }}
                travelers={trip.travelers}
              />
            </aside>
          )}
          {showCosts && (
            <aside className="absolute inset-0 lg:relative lg:inset-auto w-full lg:w-[40%] h-full border-l-0 lg:border-l border-border bg-card animate-in slide-in-from-right duration-500 z-40 overflow-hidden shadow-2xl flex flex-col">
              <div className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-border bg-card/95/95 backdrop-blur-sm shrink-0 z-50">
                <div className="flex items-center gap-2.5">
                  <Wallet className="h-4 w-4 text-brand" />
                  <span className="text-xs font-medium text-foreground">Costs</span>
                </div>
                <button
                  onClick={() => setShowCosts(false)}
                  className="h-8 w-8 rounded-lg bg-secondary border border-border flex items-center justify-center active:scale-95 transition-transform"
                  aria-label="Close costs"
                >
                  <X className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </div>
              <CostSummary trip={trip} onOpenEvent={event => isViewer ? setReadOnlyEvent(event) : handleEditEvent(event)} onEditBudget={isViewer ? undefined : handleOpenEditTrip} />
            </aside>
          )}
          {showMobilePreview && (
            <aside
              className={`absolute inset-0 lg:relative lg:inset-auto w-full h-full border-l-0 lg:border-l border-border bg-card animate-in slide-in-from-right duration-500 z-40 overflow-hidden shadow-2xl flex flex-col ${previewWidth ? "lg:w-(--preview-w) lg:shrink-0" : "lg:w-[40%]"}`}
              style={previewWidth ? ({ "--preview-w": `${previewWidth}px` } as React.CSSProperties) : undefined}
            >
              {/* Drag to resize the panel; double-click puts it back */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize phone preview"
                title="Drag to resize. Double-click to reset."
                onPointerDown={startPreviewResize}
                onDoubleClick={() => { setPreviewWidth(null); try { localStorage.removeItem("daf-preview-width"); } catch { /* private mode */ } }}
                className="hidden lg:block absolute left-0 top-0 bottom-0 w-1.5 -ml-0.5 z-10 cursor-col-resize hover:bg-border active:bg-foreground/20 transition-colors"
              />
              <MobilePreview
                trip={trip}
                events={groupedEvents.flatMap(([, evs]) => evs).map(ev => (viewAsId ? { ...ev, confNumber: refForTraveller(ev, viewAsId) } : ev))}
                activeEventId={isEditPanelOpen && editingEvent ? editingEvent.id : null}
                viewAsName={viewAsTraveler?.name ?? null}
                onClose={() => setShowMobilePreview(false)}
              />
            </aside>
          )}
          {showAssistant && !isViewer && (
            <aside className="absolute inset-0 lg:relative lg:inset-auto w-full lg:w-[40%] h-full border-l-0 lg:border-l border-border bg-card animate-in slide-in-from-right duration-500 z-40 overflow-hidden shadow-2xl flex flex-col">
              <ItineraryAssistant
                key={trip.id}
                trip={trip}
                onUpdateEvents={(events) => updateTrip(trip.id, { events })}
                onUpdateInfo={(info) => updateTrip(trip.id, { info })}
                onClose={() => setShowAssistant(false)}
                guard={demoGate}
                directory={allTravelers.filter(p => !(trip.travelerIds ?? []).includes(p.id)).map(p => ({ id: p.id, name: p.name }))}
                onUpdateTrip={updates => updateTrip(trip.id, updates)}
                onAddTraveller={addTravellerFromAssistant}
                onRemoveTraveller={id => {
                  const t = tripTravelers.find(p => p.id === id);
                  if (!t) return;
                  // Someone using the app gets the same warning as removing them by hand
                  if (memberByTraveler.has(id)) setRemoveTarget({ id: t.id, name: t.name }); else void removeTravelerFromTrip(t);
                }}
                // The assistant's publish opens the same review as the Publish button, never a silent publish
                onPublish={() => setPublishConfirmOpen(true)}
                onEmailTravellers={handleSendEmail}
                onImportPdfs={isViewer ? undefined : () => openBookingRefs(true)}
              />
            </aside>
          )}
        </div>
      </div>

      <Dialog open={!!readOnlyEvent} onOpenChange={open => { if (!open) setReadOnlyEvent(null); }}>
        <DialogContent showCloseButton className="max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>{readOnlyEvent?.title || "Event details"}</DialogTitle></DialogHeader>
          {readOnlyEvent && <EventPhonePreview ev={readOnlyEvent} trip={trip} onBack={() => setReadOnlyEvent(null)} onOpenEvent={setReadOnlyEvent} />}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!discardEditor}
        onOpenChange={open => { if (!open) setDiscardEditor(null); }}
        title="Discard unsaved changes?"
        description="Your changes in this editor have not been saved. Keep editing to save them, or discard them to close."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        destructive
        onConfirm={() => { if (discardEditor) closeEditor(discardEditor); setDiscardEditor(null); }}
      />
      {/* Event Edit Dialog - full screen */}
      <ConfirmDialog
        open={!!confirmClearInfo}
        onOpenChange={open => { if (!open) setConfirmClearInfo(null); }}
        title={clearing.length === 1 && clearing[0].startsWith("the organiser") ? "Remove the organiser?" : clearing.length > 1 ? "Remove these from the trip?" : "Remove all information?"}
        description={`Saving removes ${clearing.join(" and ")} from this trip. Travellers lose ${clearing.length > 1 || !clearing[0]?.startsWith("the organiser") ? "them" : "it"} the next time you publish.`}
        confirmLabel="Remove"
        destructive
        onConfirm={async () => { await confirmClearInfo?.(); setConfirmClearInfo(null); }}
      />
      {bookingRefsOpen && (
        <BookingRefsDialog
          startWithImport={bookingRefsImport}
          events={trip.events}
          travellers={tripTravelers}
          saving={savingChanges}
          onClose={() => setBookingRefsOpen(false)}
          onSave={saveBookingRefs}
        />
      )}
      <ConfirmDialog
        open={discardPromptOpen}
        onOpenChange={setDiscardPromptOpen}
        title="Discard changes?"
        description="Your unsaved changes to this event will be lost."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        destructive
        onConfirm={discardEventChanges}
      />
      <Dialog open={isEditPanelOpen} onOpenChange={handleEventDialogOpenChange}>
        {/* Opening focuses the title, not the first status pill (whose focus ring read as a selection) */}
        <DialogContent initialFocus={() => document.getElementById("event-title")} className="max-w-2xl lg:max-w-5xl w-[95vw] p-0 bg-card border border-border shadow-2xl rounded-xl overflow-hidden flex flex-col max-h-[95vh] sm:max-h-[90vh]">
          <form onSubmit={handleSaveEvent} className="flex flex-col h-full min-h-0">
            {/* Header */}
            <div className="px-4 sm:px-8 py-4 sm:py-6 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
              <div>
                <DialogTitle className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                  {editingEvent?.title ? "Edit event" : "New event"}
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-1">Anything left blank can be filled in later.</p>
              </div>
              {/* Status: a quiet switch beside the title, so it doesn't outshout the event */}
              <div role="radiogroup" aria-label="Status" className="flex w-fit items-center gap-0.5 rounded-lg bg-secondary p-0.5 sm:shrink-0">
                {(["Proposed", "Confirmed", "Cancelled"] as const).map(s => (
                  <button key={s} type="button" role="radio" aria-checked={editingEvent?.status === s}
                    onClick={() => setEditingEvent(prev => prev ? { ...prev, status: s } : null)}
                    className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                      editingEvent?.status === s ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Body: the form, with the traveller's view of the event beside it on wide screens */}
            <div className="flex-1 min-h-0 flex">
            <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
              <div>
                {/* Category tabs */}
                {/* What kind of event: one compact switch rather than five big pills */}
                <div className="px-4 sm:px-6 pt-4 pb-1">
                <div role="radiogroup" aria-label="Event type" className="flex w-full flex-wrap gap-0.5 rounded-lg bg-secondary p-0.5 sm:w-fit">
                  {([
                    { id: "flight", label: "Flight", icon: AirplaneTilt },
                    { id: "hotel", label: "Hotel", icon: Bed },
                    { id: "activity", label: "Activity", icon: MapPin },
                    { id: "dining", label: "Dining", icon: ForkKnife },
                    { id: "transfer", label: "Transfer", icon: Car },
                  ] as const).map(cat => (
                    <button key={cat.id} type="button" role="radio" onClick={() => setEditingEvent(prev => prev ? { ...prev, type: cat.id } : null)}
                      aria-checked={editingEvent?.type === cat.id}
                      className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors sm:flex-none ${editingEvent?.type === cat.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                      <cat.icon className={`h-4 w-4 ${editingEvent?.type === cat.id ? CATEGORY_CLASS[cat.id].fg : ""}`} weight={editingEvent?.type === cat.id ? "fill" : "regular"} aria-hidden="true" />
                      {cat.label}
                    </button>
                  ))}
                </div>
                </div>

                {/* Live search - flight */}
                {editingEvent?.type === "flight" && (
                  <FlightSearch
                    onSelect={(data) => setEditingEvent(prev => prev ? { ...prev, ...data, title: prev.title || data.title || "" } : null)}
                    defaultDate={editingEvent?.date}
                  />
                )}

                {/* Live search - hotel */}
                {editingEvent?.type === "hotel" && (
                  <HotelSearch
                    onSelect={({ checkin: ci, checkout: co, notes, ...data }) => { setEditingEvent(prev => {
                      if (!prev) return null;
                      // Never clobber what the agent already typed (title, notes, dates)
                      return { ...prev, ...data, title: prev.title || data.title || "", notes: prev.notes || notes, checkin: prev.checkin || ci || "", checkout: prev.checkout || co || "" };
                    }); }}
                    defaultCheckin={trip.start}
                    defaultCheckout={trip.end}
                  />
                )}

                {/* Live search - activity */}
                {editingEvent?.type === "activity" && (
                  <ActivitySearch
                    defaultLocation={trip.destination}
                    onSelect={({ notes, ...data }) => setEditingEvent(prev => prev ? { ...prev, ...data, title: prev.title || data.title || "", notes: prev.notes || notes } : null)}
                  />
                )}

                {/* Live search - dining */}
                {editingEvent?.type === "dining" && (
                  <DiningSearch
                    defaultLocation={trip.destination}
                    onSelect={({ notes, ...data }) => setEditingEvent(prev => prev ? { ...prev, ...data, title: prev.title || data.title || "", notes: prev.notes || notes } : null)}
                  />
                )}

                <div className="px-4 sm:px-6 pb-5 pt-4 space-y-5">
                  {/* The title leads, large, so the form reads as this event rather than a stack of boxes */}
                  <div className="space-y-1">
                    <Label htmlFor="event-title" className="sr-only">Event title</Label>
                    <Input
                      id="event-title"
                      spellCheck
                      value={editingEvent?.title || ""}
                      onChange={e => { setEditingEvent(prev => prev ? { ...prev, title: e.target.value } : null); if (eventErrors.title) setEventErrors(prev => ({ ...prev, title: undefined })); }}
                      placeholder="What's happening? e.g. Transfer to hotel"
                      aria-invalid={!!eventErrors.title} aria-describedby={eventErrors.title ? "event-title-error" : undefined}
                      className="w-full h-12 px-3.5 text-xl font-semibold tracking-tight bg-background border-border rounded-lg focus-visible:border-brand focus-visible:ring-0 md:text-xl"
                    />
                    {eventErrors.title && <p id="event-title-error" role="alert" className="text-[11px] font-semibold text-red-500">{eventErrors.title}</p>}
                  </div>

                  {/* Date + Time */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="event-date" className="text-xs font-medium text-muted-foreground">{editingEvent?.type === "hotel" && editingEvent?.isCheckout ? "Check-out date" : "Date"}</Label>
                      <Popover>
                        <PopoverTrigger id="event-date" aria-invalid={!!eventErrors.date} aria-describedby={eventErrors.date ? "event-date-error" : undefined} className={cn(
                          "w-full h-9 flex items-center gap-2 px-3 rounded-lg text-sm font-medium bg-card border border-border hover:border-brand/50 transition-colors text-left",
                          editingEvent?.date ? "text-foreground" : "text-muted-foreground"
                        )}>
                          <CalendarDots className="h-3.5 w-3.5 text-brand shrink-0" />
                          <span className="text-sm">{editingEvent?.date ? format(parseISO(editingEvent.date), "MMM d, yyyy") : "Pick a date..."}</span>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0 border border-border shadow-2xl rounded-xl bg-card" align="start">
                          <Calendar mode="single" selected={editingEvent?.date ? parseISO(editingEvent.date) : undefined}
                            onSelect={(day) => { if (!day) return; setEventErrors(prev => ({ ...prev, date: undefined })); setEditingEvent(prev => {
                              if (!prev) return null;
                              const formatted = format(day, "yyyy-MM-dd");
                              const updates: Partial<TravelEvent> = { date: formatted };
                              if (prev.type === "hotel" && prev.isCheckout) updates.checkout = formatted;
                              else if (prev.type === "hotel" && !prev.isOvernight) updates.checkin = formatted;
                              return { ...prev, ...updates };
                            }); }} initialFocus />
                        </PopoverContent>
                      </Popover>
                      {eventErrors.date && <p id="event-date-error" role="alert" className="text-[11px] font-semibold text-red-500">{eventErrors.date}</p>}
                    </div>
                    {/* An overnight is a night in a stay already checked into: no time of its own */}
                    {!(editingEvent?.type === "hotel" && editingEvent?.isOvernight) && <div className="space-y-1.5">
                      <Label htmlFor="workspace-field-1" className="text-xs font-medium text-muted-foreground">{editingEvent?.type === "hotel" ? (editingEvent.isCheckout ? "Check-out time" : "Check-in time") : "Start time"}</Label>
                      <Input id="workspace-field-1" value={editingEvent?.time || ""} onChange={e => { setEditingEvent(prev => prev ? { ...prev, time: e.target.value } : null); if (eventErrors.time) setEventErrors(prev => ({ ...prev, time: undefined })); }} onBlur={e => { const f = formatTimeInput(e.target.value); if (f !== e.target.value) setEditingEvent(prev => prev ? { ...prev, time: f } : null); setEventErrors(prev => ({ ...prev, time: isValidTimeInput(e.target.value) ? undefined : TIME_INPUT_ERROR })); }} placeholder={editingEvent?.type === "hotel" ? (editingEvent.isCheckout ? "11:00" : "15:00") : "10:30"} aria-invalid={!!eventErrors.time} aria-describedby={eventErrors.time ? "event-time-error" : undefined} className={`h-9 text-sm font-medium bg-card text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors ${eventErrors.time ? "border-red-500" : "border-border"}`} />
                      {eventErrors.time && <p id="event-time-error" role="alert" className="text-[11px] font-semibold text-red-500">{eventErrors.time}</p>}
                    </div>}
                  </div>

                  {/* Hotel row: the stay's check-in, a night in it, or its check-out day */}
                  {editingEvent?.type === "hotel" && (
                    <ButtonGroup aria-label="Hotel item">
                      {([
                        { mode: "checkin", label: "Check-in" },
                        { mode: "overnight", label: "Overnight", Icon: Moon },
                        { mode: "checkout", label: "Check-out" },
                      ] as const).map(({ mode, label, ...o }) => {
                        const on = stayModeOf(editingEvent) === mode;
                        const Icon = "Icon" in o ? o.Icon : null;
                        return (
                          <Button key={mode} type="button" variant={on ? "default" : "outline"} size="sm" aria-pressed={on}
                            className={cn("gap-1.5", !on && "text-muted-foreground")}
                            onClick={() => {
                              if (on) return;
                              // A check-in with someone's booking: never wipe it on one click, ask first
                              if (mode !== "checkin" && stayModeOf(editingEvent) === "checkin" && (editingEvent.confNumber?.trim() || Object.values(editingEvent.travelerRefs ?? {}).some(v => v?.trim()) || Object.keys(editingEvent.travelerDocs ?? {}).length)) {
                                setOvernightAsk(mode);
                                return;
                              }
                              setOvernightAsk(null);
                              setEditingEvent(prev => prev ? withStayMode(prev, mode) : null);
                              setEventErrors(prev => ({ ...prev, time: undefined, endTime: undefined, checkout: undefined }));
                            }}>
                            {Icon && <Icon className="h-3.5 w-3.5" />}
                            {label}
                          </Button>
                        );
                      })}
                    </ButtonGroup>
                  )}
                  {overnightAsk && editingEvent?.type === "hotel" && stayModeOf(editingEvent) === "checkin" && (() => {
                    const refs = Object.values(editingEvent.travelerRefs ?? {}).filter(v => v?.trim()).length + (editingEvent.confNumber?.trim() ? 1 : 0);
                    const pdfs = Object.keys(editingEvent.travelerDocs ?? {}).length;
                    const held = [refs && `${refs} booking reference${refs === 1 ? "" : "s"}`, pdfs && `${pdfs} hotel PDF${pdfs === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
                    const target = overnightAsk === "overnight" ? "Overnight" : "Check-out";
                    return (
                      <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                        <p className="text-xs text-foreground">
                          This is the stay's check-in, with {held}. {target} {overnightAsk === "overnight" ? "is for the nights after check-in" : "is for the day you leave"}, and switching to it removes them.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" size="sm" onClick={() => setOvernightAsk(null)}>Keep as check-in</Button>
                          <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => {
                            const mode = overnightAsk;
                            setOvernightAsk(null);
                            setEditingEvent(prev => prev ? withStayMode(prev, mode) : null);
                            setEventErrors(prev => ({ ...prev, time: undefined, endTime: undefined, checkout: undefined }));
                          }}>Remove them and mark {target}</Button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Transfer type selector */}
                  {editingEvent?.type === "transfer" && (
                    <div className="space-y-1.5">
                      <p id="transport-type-label" className="text-xs font-medium text-muted-foreground">Transport type</p>
                      <div className="flex gap-2">
                        {([
                          { value: "car", label: "Car", Icon: Car },
                          { value: "train", label: "Train", Icon: Train },
                          { value: "bus", label: "Bus", Icon: Bus },
                          { value: "ferry", label: "Ferry", Icon: Boat },
                          { value: "cruise", label: "Cruise", Icon: Anchor },
                          { value: "other", label: "Other", Icon: Compass },
                        ] as const).map(({ value, label, Icon }) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setEditingEvent(prev => prev ? { ...prev, transferType: value } : null)}
                            className={cn(
                              "flex flex-col items-center gap-1 px-3 py-2 rounded-xl border text-xs font-medium transition-all",
                              (editingEvent.transferType || "car") === value
                                ? "border-brand bg-brand/10 text-brand"
                                : "border-border text-muted-foreground hover:border-brand/30 hover:text-brand/70"
                            )}
                          >
                            <Icon className="h-4 w-4" />
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Who meets them and where: travellers see these on the phone and in arrival mode */}
                  {editingEvent?.type === "transfer" && (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="workspace-field-2" className="text-xs font-medium text-muted-foreground">Meeting point</Label>
                        <Input id="workspace-field-2" value={editingEvent?.meetingPoint || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, meetingPoint: e.target.value } : null)} spellCheck placeholder="e.g., Exit B, Arrivals hall" className="h-9 text-sm font-medium bg-card border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors" />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="workspace-field-3" className="text-xs font-medium text-muted-foreground">Driver or guide</Label>
                          <Input id="workspace-field-3" value={editingEvent?.contactName || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, contactName: e.target.value } : null)} placeholder="e.g., Somchai" className="h-9 text-sm font-medium bg-card border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors" />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="workspace-field-4" className="text-xs font-medium text-muted-foreground">Their phone</Label>
                          <Input id="workspace-field-4" type="tel" value={editingEvent?.contactPhone || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, contactPhone: e.target.value } : null)} placeholder="e.g., +66 81 234 5678" className="h-9 text-sm font-medium bg-card border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors" />
                        </div>
                      </div>
                      <p className="text-[11px] text-muted-foreground">Travellers see these in the app, unlike notes and supplier.</p>
                    </div>
                  )}

                  {/* Check-out Time for a hotel's check-in row; a check-out row's own time is its check-out */}
                  {editingEvent?.type === "hotel" && !editingEvent?.isOvernight && !editingEvent?.isCheckout && (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="workspace-field-5" className="text-xs font-medium text-muted-foreground">Check-out time</Label>
                        <Input id="workspace-field-5" value={editingEvent?.endTime || ""} onChange={e => { setEditingEvent(prev => prev ? { ...prev, endTime: e.target.value } : null); setEventErrors(prev => ({ ...prev, endTime: undefined })); }} onBlur={e => { const f = formatTimeInput(e.target.value); if (f !== e.target.value) setEditingEvent(prev => prev ? { ...prev, endTime: f } : null); setEventErrors(prev => ({ ...prev, endTime: isValidTimeInput(e.target.value) ? undefined : TIME_INPUT_ERROR })); }} placeholder="11:00" aria-invalid={!!eventErrors.endTime} aria-describedby={eventErrors.endTime ? "event-endTime-error" : undefined} className="h-9 text-sm font-medium bg-card border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors" />
                        {eventErrors.endTime && <p id="event-endTime-error" role="alert" className="text-[11px] font-semibold text-red-500">{eventErrors.endTime}</p>}
                      </div>
                    </div>
                  )}

                  {/* End Time + Duration for activity/dining */}
                  {(editingEvent?.type === "activity" || editingEvent?.type === "dining" || editingEvent?.type === "transfer") && (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="workspace-field-6" className="text-xs font-medium text-muted-foreground">End time</Label>
                        <Input id="workspace-field-6" value={editingEvent?.endTime || ""} onChange={e => { setEditingEvent(prev => prev ? { ...prev, endTime: e.target.value } : null); setEventErrors(prev => ({ ...prev, endTime: undefined })); }} onBlur={e => { const f = formatTimeInput(e.target.value); if (f !== e.target.value) setEditingEvent(prev => prev ? { ...prev, endTime: f } : null); setEventErrors(prev => ({ ...prev, endTime: isValidTimeInput(e.target.value) ? undefined : TIME_INPUT_ERROR })); }} placeholder="14:00" aria-invalid={!!eventErrors.endTime} aria-describedby={eventErrors.endTime ? "event-endTime-error" : undefined} className="h-9 text-sm font-medium bg-card border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors" />
                        {(() => {
                          // A same-day end before the start is almost always a typo or a misread document
                          const start = parseTimeInput(editingEvent?.time), end = parseTimeInput(editingEvent?.endTime);
                          return start && end && end < start
                            ? <p className="text-[11px] text-amber-600 dark:text-amber-400">Ends before it starts ({start}). Check the times.</p>
                            : null;
                        })()}
                        {eventErrors.endTime && <p id="event-endTime-error" role="alert" className="text-[11px] font-semibold text-red-500">{eventErrors.endTime}</p>}
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="workspace-field-7" className="text-xs font-medium text-muted-foreground">Duration</Label>
                        <Input id="workspace-field-7" value={editingEvent?.duration || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, duration: e.target.value } : null)} placeholder="e.g., 3h 30m" className="h-9 text-sm font-medium bg-card border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors" />
                      </div>
                    </div>
                  )}

                  {/* Location - with Mapbox autocomplete */}
                  <div className="space-y-1.5">
                    <label htmlFor="event-location" className="text-xs font-medium text-muted-foreground">Location or address</label>
                    <LocationAutocomplete
                      id="event-location"
                      ariaLabel="Location"
                      destination={trip?.destination}
                      value={editingEvent?.location || ""}
                      onChange={(val, coords) => setEditingEvent(prev => prev ? { ...prev, location: val, locationCoords: coords ?? prev.locationCoords } : null)}
                      placeholder="Search for a place..."
                      className="h-9 w-full text-sm font-medium bg-card border border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 focus-visible:outline-none transition-colors"
                    />
                  </div>

                </div>

                {/* Who's going: everyone, or only some people; travellers only see the events they're on */}
                <div className="px-4 sm:px-6 py-3.5 border-t border-border space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-semibold text-foreground">Who's going</span>
                      <span className="text-[11px] text-muted-foreground">
                        {editingEvent?.assignedTo === undefined ? "Everyone" : `${editingEvent.assignedTo.length} of ${tripTravelers.length}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 bg-secondary rounded-lg p-0.5">
                      <button
                        type="button"
                        onClick={() => setEditingEvent(prev => prev ? { ...prev, assignedTo: undefined } : null)}
                        aria-pressed={!editingEvent?.assignedTo}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                          !editingEvent?.assignedTo
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Everyone
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingEvent(prev => prev ? { ...prev, assignedTo: prev.assignedTo?.length ? prev.assignedTo : [] } : null)}
                        aria-pressed={Array.isArray(editingEvent?.assignedTo)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                          Array.isArray(editingEvent?.assignedTo)
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Only some
                      </button>
                    </div>
                  </div>
                  {editingEvent?.assignedTo !== undefined && (
                    <div className="space-y-1.5">
                      {/* Groups tick or untick all their members at once; names can still be changed one by one after */}
                      {(trip?.groups ?? []).filter(g => g.memberIds.some(id => tripTravelers.some(t => t.id === id))).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {(trip?.groups ?? []).map(g => {
                            const members = g.memberIds.filter(id => tripTravelers.some(t => t.id === id));
                            if (!members.length) return null;
                            const allIn = members.every(id => editingEvent.assignedTo?.includes(id));
                            return (
                              <button
                                key={g.id}
                                type="button"
                                aria-pressed={allIn}
                                onClick={() => setEditingEvent(prev => {
                                  if (!prev) return null;
                                  const current = prev.assignedTo || [];
                                  return { ...prev, assignedTo: allIn ? current.filter(id => !members.includes(id)) : [...current, ...members.filter(id => !current.includes(id))] };
                                })}
                                className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium border transition-all ${
                                  allIn ? "bg-brand/10 border-brand/30 text-brand" : "bg-background border-border text-foreground hover:border-brand/30"
                                }`}
                              >
                                <UsersThree className="h-4 w-4" aria-hidden="true" />
                                {g.name}
                                <span className="text-muted-foreground tabular-nums">{members.length}</span>
                                {allIn && <Check className="h-3 w-3" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {tripTravelers.length > 0 && (() => {
                        const allPicked = tripTravelers.every(t => editingEvent.assignedTo?.includes(t.id));
                        return (
                          <button
                            type="button"
                            onClick={() => setEditingEvent(prev => prev ? { ...prev, assignedTo: allPicked ? [] : tripTravelers.map(t => t.id) } : null)}
                            className="text-xs font-medium text-brand hover:underline underline-offset-2"
                          >
                            {allPicked ? "Clear all" : "Select all"}
                          </button>
                        );
                      })()}
                      {tripTravelers.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {tripTravelers.map(t => {
                            const isAssigned = editingEvent.assignedTo?.includes(t.id);
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => {
                                  setEditingEvent(prev => {
                                    if (!prev) return null;
                                    const current = prev.assignedTo || [];
                                    const next = isAssigned
                                      ? current.filter(id => id !== t.id)
                                      : [...current, t.id];
                                    return { ...prev, assignedTo: next };
                                  });
                                }}
                                className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium border transition-all ${
                                  isAssigned
                                    ? "bg-brand/10 border-brand/30 text-brand"
                                    : "bg-background border-border text-muted-foreground hover:border-brand/30"
                                }`}
                              >
                                <PersonAvatar avatar={t.avatar} initials={t.initials} name={t.name} className="h-5 w-5" fallbackClassName="text-[8px] font-black" />
                                {t.name.split(" ")[0]}
                                {isAssigned && <Check className="h-3 w-3" />}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-[10px] text-muted-foreground font-medium">
                          Add travelers in the People tab first to assign them to events.
                        </p>
                      )}
                      {/* The people ticked here can be saved as a group, for the next event they share */}
                      {(() => {
                        const picked = (editingEvent.assignedTo ?? []).filter(id => tripTravelers.some(t => t.id === id));
                        const groups = trip?.groups ?? [];
                        const matches = groups.some(g => g.memberIds.length === picked.length && picked.every(id => g.memberIds.includes(id)));
                        if (!trip || picked.length < 2 || matches || isViewer) return null;
                        const save = () => {
                          const name = (newGroupName ?? "").trim();
                          if (!name) { toast.error("Give the group a name"); return; }
                          updateTrip(trip.id, { groups: [...groups, { id: crypto.randomUUID(), name, memberIds: picked }] });
                          setNewGroupName(null);
                          toast.success(`Saved ${name}, ${picked.length} people`);
                        };
                        return newGroupName === null ? (
                          <button type="button" onClick={() => setNewGroupName("")} className="flex items-center gap-1.5 text-xs font-medium text-brand hover:underline underline-offset-2">
                            <UsersThree className="h-3.5 w-3.5" aria-hidden="true" /> Save these {picked.length} as a group
                          </button>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Input
                              autoFocus
                              value={newGroupName}
                              onChange={e => setNewGroupName(e.target.value)}
                              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); save(); } if (e.key === "Escape") { e.stopPropagation(); setNewGroupName(null); } }}
                              placeholder="Group name, e.g. Early departures"
                              aria-label="Group name"
                              className="h-8 flex-1"
                            />
                            <Button type="button" variant="ghost" size="sm" onClick={() => setNewGroupName(null)}>Cancel</Button>
                            <Button type="button" size="sm" onClick={save}>Save group</Button>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

              </div>

              {/* Details, media and notes as tabs: one open at a time, each saying what's in it */}
              <Tabs defaultValue="details" className="flex-col gap-0 border-t border-border">
                <div className="px-4 pt-4 sm:px-6">
                  <TabsList aria-label="More about this event" className="w-full">
                    <TabsTrigger value="details" className="flex-1 gap-1.5">
                      Details
                      <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                        {[editingEvent?.supplier, editingEvent && hasBookingRef(editingEvent), editingEvent?.price].filter(Boolean).length || ""}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="media" className="flex-1 gap-1.5">
                      Media &amp; documents
                      <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                        {(editingEvent?.media?.length ?? 0) + (editingEvent?.documents?.length ?? 0) + (editingEvent?.image ? 1 : 0) || ""}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="notes" className="flex-1 gap-1.5">
                      Notes
                      <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                        {[editingEvent?.description, editingEvent?.notes].filter(v => v?.trim()).length || ""}
                      </span>
                    </TabsTrigger>
                  </TabsList>
                </div>
                  <TabsContent value="details">
                    <div className="p-4 sm:p-6 pt-1 space-y-5">
                  {/* Supplier + Conf# */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="workspace-field-8" className="text-xs font-medium text-muted-foreground">Supplier</Label>
                      <Input id="workspace-field-8" list="known-suppliers" value={editingEvent?.supplier || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, supplier: e.target.value } : null)} placeholder="e.g., Qatar Airways" className="h-9 text-sm font-medium bg-card border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors" />
                      <datalist id="known-suppliers">
                        {knownSuppliers.map(name => <option key={name} value={name} />)}
                      </datalist>
                    </div>
                    {!(editingEvent?.type === "hotel" && (editingEvent?.isOvernight || editingEvent?.isCheckout)) && <div className="space-y-1.5">
                      <Label htmlFor="workspace-field-9" className="text-xs font-medium text-muted-foreground">Booking reference</Label>
                      <Input id="workspace-field-9" value={editingEvent?.confNumber || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, confNumber: e.target.value } : null)} placeholder="e.g., ABC123" className="h-9 text-sm font-medium bg-card border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors" />
                    </div>}
                  </div>

                  {editingEvent && !(editingEvent.type === "hotel" && (editingEvent.isOvernight || editingEvent.isCheckout)) && (
                    <TravelerRefsFields
                      event={editingEvent}
                      travellers={tripTravelers}
                      onChange={refs => setEditingEvent(prev => prev ? { ...prev, travelerRefs: refs } : null)}
                      onOpenAll={openBookingRefsFromEvent}
                    />
                  )}

                  {/* Price */}
                  <div className="space-y-1.5">
                    <Label htmlFor="workspace-field-10" className="text-xs font-medium text-muted-foreground">Price</Label>
                    <Input id="workspace-field-10" value={editingEvent?.price || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, price: e.target.value } : null)} placeholder="e.g., 1,200 per person" className="h-9 text-sm font-medium bg-card border-border text-foreground rounded-lg hover:border-brand/50 focus-visible:border-brand focus-visible:ring-0 transition-colors" />
                  </div>

                  {/* Type-specific fields */}
                  {(editingEvent?.type === "flight" || editingEvent?.type === "hotel") && (
                    <div className="space-y-4 pt-1">
                      <div className="flex items-center gap-3">
                        <div className="h-px flex-1 bg-secondary" />
                        <span className="text-xs font-medium text-muted-foreground">
                          {editingEvent.type === "flight" ? "Flight Details" : "Hotel Details"}
                        </span>
                        <div className="h-px flex-1 bg-secondary" />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        {editingEvent.type === "flight" ? (
                          <>
                            {[
                              { key: "airline", label: "Airline" }, { key: "flightNum", label: "Flight No." },
                              { key: "terminal", label: "Dep Terminal" }, { key: "arrTerminal", label: "Arr Terminal" },
                              { key: "gate", label: "Gate" },
                            ].map(f => (
                              <div key={f.key} className="space-y-1.5">
                                <Label htmlFor={"workspace-field-11-" + f.key} className="text-xs font-medium text-muted-foreground">{f.label}</Label>
                                <Input id={"workspace-field-11-" + f.key} value={((editingEvent as unknown as Record<string, string | undefined>)[f.key] ?? "") || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, [f.key]: e.target.value } : null)} className="h-9 text-sm bg-card border-border text-foreground rounded-lg focus-visible:border-brand focus-visible:ring-0" />
                              </div>
                            ))}
                            <div className="space-y-1.5">
                              <Label htmlFor="workspace-field-12" className="text-xs font-medium text-muted-foreground">Arrival time</Label>
                              <Input id="workspace-field-12" value={editingEvent?.endTime || ""} onChange={e => { setEditingEvent(prev => prev ? { ...prev, endTime: e.target.value } : null); setEventErrors(prev => ({ ...prev, endTime: undefined })); }} onBlur={e => { const f = formatTimeInput(e.target.value); if (f !== e.target.value) setEditingEvent(prev => prev ? { ...prev, endTime: f } : null); setEventErrors(prev => ({ ...prev, endTime: isValidTimeInput(e.target.value) ? undefined : TIME_INPUT_ERROR })); }} placeholder="e.g., 14:30" aria-invalid={!!eventErrors.endTime} aria-describedby={eventErrors.endTime ? "event-endTime-error" : undefined} className="h-9 text-sm bg-card border-border text-foreground rounded-lg focus-visible:border-brand focus-visible:ring-0" />
                              {eventErrors.endTime && <p id="event-endTime-error" role="alert" className="text-[11px] font-semibold text-red-500">{eventErrors.endTime}</p>}
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="workspace-field-13" className="text-xs font-medium text-muted-foreground">Duration</Label>
                              <Input id="workspace-field-13" value={editingEvent?.duration || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, duration: e.target.value } : null)} placeholder="e.g., 3h 30m" className="h-9 text-sm bg-card border-border text-foreground rounded-lg focus-visible:border-brand focus-visible:ring-0" />
                            </div>
                            <div className="col-span-2 space-y-1.5">
                              <Label htmlFor="workspace-field-14" className="text-xs font-medium text-muted-foreground">Seat or ticket details</Label>
                              <Input id="workspace-field-14" value={editingEvent?.seatDetails || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, seatDetails: e.target.value } : null)} placeholder="e.g., 14A, 14B - Business Class" className="h-9 text-sm bg-card border-border text-foreground rounded-lg focus-visible:border-brand focus-visible:ring-0" />
                            </div>
                          </>
                        ) : (
                          <>
                            {/* An overnight or check-out takes its stay's dates from the check-in */}
                            {stayModeOf(editingEvent) === "checkin" && [{ key: "checkin", label: "Check-in" }, { key: "checkout", label: "Check-out" }].map(f => {
                              const val = ((editingEvent as unknown as Record<string, string | undefined>)[f.key] ?? "") || "";
                              const parsed = val ? (() => { try { return parseISO(val); } catch { return null; } })() : null;
                              const isValid = parsed && !isNaN(parsed.getTime());
                              return (
                                <div key={f.key} className="space-y-1.5">
                                  <label htmlFor={`event-${f.key}`} className="text-xs font-medium text-muted-foreground">{f.label}</label>
                                  <Popover>
                                    <PopoverTrigger id={`event-${f.key}`} aria-invalid={f.key === "checkout" && !!eventErrors.checkout} aria-describedby={f.key === "checkout" && eventErrors.checkout ? "event-checkout-error" : undefined} className={cn(
                                      "w-full h-9 flex items-center gap-2 px-3 rounded-lg text-sm bg-background border border-border hover:border-brand/50 transition-colors text-left",
                                      isValid ? "text-foreground font-semibold" : "text-muted-foreground"
                                    )}>
                                      <CalendarDots className="h-3.5 w-3.5 text-brand shrink-0" />
                                      <span className="text-sm truncate">{isValid ? format(parsed!, "MMM d, yyyy") : "Pick a date..."}</span>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0 border border-border shadow-2xl rounded-xl bg-card" align="start">
                                      <Calendar mode="single" selected={isValid ? parsed! : undefined}
                                        onSelect={(day) => day && setEditingEvent(prev => {
                                          if (!prev) return null;
                                          const formatted = format(day, "yyyy-MM-dd");
                                          const updates: Partial<TravelEvent> = { [f.key]: formatted };
                                          if (f.key === "checkin") updates.date = formatted;
                                          return { ...prev, ...updates };
                                        })} initialFocus />
                                    </PopoverContent>
                                  </Popover>
                                  {f.key === "checkout" && eventErrors.checkout && <p id="event-checkout-error" role="alert" className="text-sm text-destructive">{eventErrors.checkout}</p>}
                                </div>
                              );
                            })}
                            <div className="space-y-1.5">
                              <Label htmlFor="workspace-field-15" className="text-xs font-medium text-muted-foreground">Room type</Label>
                              <Input id="workspace-field-15" value={editingEvent?.roomType || ""} onChange={e => setEditingEvent(prev => prev ? { ...prev, roomType: e.target.value } : null)} className="h-9 text-sm bg-card border-border text-foreground rounded-lg focus-visible:border-brand focus-visible:ring-0" />
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                    </div>
                  </TabsContent>

              <TabsContent value="media">
              <div className="flex flex-col bg-slate-50/40 dark:bg-background">
                {/* Search bar */}
                <div className="p-3 sm:p-4 border-b border-border shrink-0 bg-card">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <MagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={imageSearch}
                        onChange={e => setImageSearch(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); runImageSearch(imageSearch); } }}
                        placeholder="Search images..."
                        className="w-full pl-9"
                      />
                    </div>
                    <button type="button" onClick={() => runImageSearch(imageSearch)}
                      className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity shrink-0 flex items-center gap-1">
                      {isSearchingImages ? <SpinnerGap className="h-3 w-3 animate-spin" /> : <MagnifyingGlass className="h-3 w-3" />}
                    </button>
                    {imageSearch && (
                      <button type="button" onClick={() => { setImageSearch(""); setImageResults([]); setImageSearchSource(null); }}
                        className="h-9 w-9 rounded-lg bg-secondary border border-border flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 mt-2">
                    {(["auto", "google", "unsplash", "pexels"] as const).map(s => (
                      <button key={s} type="button" onClick={() => { setPreferredImageSource(s); if (imageLastQuery) runImageSearch(imageLastQuery, 1, s); }}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${preferredImageSource === s ? "bg-brand/15 text-brand" : "text-muted-foreground hover:text-slate-600 dark:hover:text-muted-foreground"}`}>
                        {s === "auto" ? "Auto" : s === "google" ? "Google" : s === "unsplash" ? "Unsplash" : "Pexels"}
                      </button>
                    ))}
                  </div>
                  {imageIsAuto && (
                    <p className="text-[10px] text-muted-foreground mt-2 flex items-center gap-1">
                      <MagicWand className="h-3 w-3 text-brand" /> Auto-matching from title
                    </p>
                  )}
                </div>

                {/* Selected image preview */}
                <div className="relative h-28 sm:h-44 shrink-0 bg-secondary dark:bg-card overflow-hidden">
                  {editingEvent?.image ? (
                    <FocalPointPicker src={editingEvent.image} alt={editingEvent.title ? `Selected image for ${editingEvent.title}` : "Selected event image"} value={editingEvent.imagePosition}
                      onChange={imagePosition => setEditingEvent(prev => prev ? { ...prev, imagePosition } : null)} className="absolute inset-0">
                      <div className="absolute inset-0 bg-linear-to-t from-black/70 via-transparent to-transparent" />
                      <div className="absolute bottom-2 sm:bottom-3 left-3 right-3">
                        {editingEvent.title && <p className="text-white font-extrabold uppercase text-xs sm:text-base leading-tight drop-shadow-lg line-clamp-1 sm:line-clamp-2">{editingEvent.title}</p>}
                      </div>
                      <div className="absolute top-2 right-2 flex items-center gap-1.5">
                        {imageIsAuto && (
                          <div className="flex items-center gap-1 bg-primary text-primary-foreground text-[11px] font-medium px-2 py-0.5 rounded-lg">
                            <MagicWand className="h-2.5 w-2.5" /> Auto
                          </div>
                        )}
                        <button type="button" onClick={() => { setEditingEvent(prev => prev ? { ...prev, image: "" } : null); setImageIsAuto(false); }}
                          className="h-6 w-6 rounded-full bg-black/60 hover:bg-red-500/80 flex items-center justify-center text-white transition-colors" title="Remove image">
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </FocalPointPicker>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center gap-2 text-center">
                      <Camera className="h-7 w-7 text-muted-foreground" />
                      <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-bold">No image selected</p>
                    </div>
                  )}
                </div>

                {/* Scrollable area: results + media + docs + people + notes */}
                <div className="flex-1 overflow-y-auto min-h-0">
                {/* Results grid */}
                <div className="p-3">
                  {isSearchingImages ? (
                    <div className="flex items-center justify-center h-24 gap-2 text-muted-foreground">
                      <SpinnerGap className="h-4 w-4 animate-spin text-brand" />
                      <span className="text-xs font-medium">Searching...</span>
                    </div>
                  ) : imageResults.length > 0 ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {imageResults.map((url, i) => (
                          <button key={i} type="button"
                            onClick={() => { setEditingEvent(prev => prev ? { ...prev, image: url, imagePosition: undefined } : null); setImageIsAuto(false); }}
                            className={`relative h-[72px] rounded-lg overflow-hidden border-2 transition-all hover:scale-[1.02] ${editingEvent?.image === url ? "border-brand shadow-lg shadow-brand/30 scale-[1.02]" : "border-transparent hover:border-brand/50"}`}>
                            <img src={url} alt={`Image option ${i + 1}${imageSearch ? ` for ${imageSearch}` : ""}`} className="w-full h-full object-cover" loading="lazy" onError={e => { (e.target as HTMLImageElement).parentElement!.style.display = "none"; }} />
                          </button>
                        ))}
                      </div>
                      {imageLastQuery && (
                        <ImagePager page={imagePage} busy={isSearchingImages} atEnd={imageSearchSource === "local"} onPage={next => runImageSearch(imageLastQuery, next)} />
                      )}
                      {imageSearchSource === "local" && (
                        <p className="text-xs text-muted-foreground text-center pt-1" role="status">
                          {imageLastQuery ? `No photos found for "${imageLastQuery}". Showing suggestions instead.` : "Showing suggestions."}
                        </p>
                      )}
                      {imageSearchSource === "google" && (
                        <p className="text-[9px] text-brand/60 font-medium text-center pt-1">
                          Google Image Search
                        </p>
                      )}
                      {imageSearchSource === "unsplash" && (
                        <p className="text-[9px] text-muted-foreground/70 font-medium text-center pt-1">
                          Unsplash
                        </p>
                      )}
                      {imageSearchSource === "pexels" && (
                        <p className="text-[9px] text-muted-foreground/70 font-medium text-center pt-1">
                          Pexels
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center h-20 gap-1.5 text-center">
                      <MagnifyingGlass className="h-5 w-5 text-muted-foreground" />
                      <p className="text-[10px] text-muted-foreground font-medium">Type to search images</p>
                    </div>
                  )}
                </div>

                {/* Media Upload */}
                <div className="p-3 sm:p-4 border-t border-border bg-card space-y-2 sm:space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-muted-foreground">Photos & Videos</label>
                    <button type="button" onClick={() => mediaInputRef.current?.click()}
                      className="h-7 px-3 rounded-lg bg-brand/10 border border-brand/20 text-brand text-xs font-medium cursor-pointer hover:bg-brand/20 transition-colors flex items-center gap-1.5">
                      <Upload className="h-3 w-3" /> Upload
                    </button>
                    <input ref={mediaInputRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={handleMediaUpload} />
                  </div>
                  {(editingEvent?.media?.length ?? 0) > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {editingEvent!.media!.map((m, i) => (
                        <div key={i} className="relative group">
                          {m.type === "image" ? (
                            <button type="button" onClick={() => { setEditingEvent(prev => prev ? { ...prev, image: m.url, imagePosition: undefined } : null); setImageIsAuto(false); }}
                              className={`block w-full h-14 rounded-lg overflow-hidden border-2 transition-all hover:scale-[1.02] ${editingEvent?.image === m.url ? "border-brand shadow-lg shadow-brand/30 scale-[1.02]" : "border-border hover:border-brand/50"}`}>
                              <img src={m.url} alt={m.name} className="w-full h-full object-cover" />
                            </button>
                          ) : (
                            <div className="h-14 w-full bg-secondary rounded-lg border border-border flex flex-col items-center justify-center gap-0.5 px-1">
                              <Video className="h-4 w-4 text-brand" />
                              <span className="text-[8px] text-muted-foreground font-bold truncate w-full text-center leading-none">{m.name.replace(/\.[^.]+$/, "")}</span>
                            </div>
                          )}
                          <button type="button" onClick={() => handleRemoveMedia(i)}
                            className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-red-500 text-white hidden group-hover:flex items-center justify-center shadow-sm">
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <button type="button" onClick={() => mediaInputRef.current?.click()}
                      className="w-full h-10 rounded-lg border-2 border-dashed border-border flex items-center justify-center gap-2 text-muted-foreground hover:border-brand/50 hover:text-brand transition-colors group">
                      <ImageIcon2 className="h-4 w-4" />
                      <span className="text-xs font-medium">Add photos or videos</span>
                    </button>
                  )}
                </div>

                {/* Documents / Vouchers */}
                <div className="p-3 sm:p-4 border-t border-border bg-card space-y-2 sm:space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-muted-foreground">Documents / Vouchers</label>
                    <button type="button" onClick={() => documentInputRef.current?.click()}
                      className="h-7 px-3 rounded-lg bg-brand/10 border border-brand/20 text-brand text-xs font-medium cursor-pointer hover:bg-brand/20 transition-colors flex items-center gap-1.5">
                      <Paperclip className="h-3 w-3" /> Attach
                    </button>
                    <input ref={documentInputRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.rtf,image/*" multiple className="hidden" onChange={handleDocumentUpload} />
                  </div>
                  {(editingEvent?.documents?.length ?? 0) > 0 ? (
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e: DragEndEvent) => {
                      const { active, over } = e;
                      if (!over || active.id === over.id || !editingEvent?.documents) return;
                      const oldIdx = editingEvent.documents.findIndex(d => d.id === active.id);
                      const newIdx = editingEvent.documents.findIndex(d => d.id === over.id);
                      if (oldIdx === -1 || newIdx === -1) return;
                      setEditingEvent(prev => prev ? { ...prev, documents: arrayMove([...prev.documents!], oldIdx, newIdx) } : null);
                    }}>
                      <SortableContext items={editingEvent!.documents!.map(d => d.id)} strategy={verticalListSortingStrategy}>
                        <div className="space-y-1.5">
                          {editingEvent!.documents!.map((doc, i) => (
                            <SortableItem key={doc.id} id={doc.id} handleClass="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-6 z-10 h-6 w-5 flex items-center justify-center text-muted-foreground opacity-0 group-hover/sort:opacity-100 hover:text-brand cursor-grab active:cursor-grabbing transition-opacity">
                              <div className="flex items-center gap-2.5 p-2 rounded-lg bg-background border border-border hover:border-brand/40 transition-colors">
                                <div className="h-8 w-8 rounded-md bg-brand/10 flex items-center justify-center shrink-0">
                                  <FileText className="h-3.5 w-3.5 text-brand" />
                                </div>
                                <button type="button" onClick={() => handleOpenDocument(doc.url)} className="flex-1 min-w-0 text-left">
                                  <p className="text-xs font-bold text-foreground truncate">{doc.name}</p>
                                  <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">{formatFileSize(doc.size)}</p>
                                </button>
                                <button type="button" onClick={() => handleRemoveDocument(i)}
                                  className="h-6 w-6 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-500/10 flex items-center justify-center transition-colors opacity-0 group-hover/sort:opacity-100 shrink-0">
                                  <Trash className="h-3 w-3" />
                                </button>
                              </div>
                            </SortableItem>
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  ) : uploadingDocs.length ? null : (
                    <button type="button" onClick={() => documentInputRef.current?.click()}
                      className="w-full h-10 rounded-lg border-2 border-dashed border-border flex items-center justify-center gap-2 text-muted-foreground hover:border-brand/50 hover:text-brand transition-colors">
                      <Paperclip className="h-4 w-4" />
                      <span className="text-xs font-medium">Attach PDF, voucher, or booking confirmation</span>
                    </button>
                  )}
                  {uploadingDocs.length > 0 && (
                    <div className="space-y-1.5" role="status" aria-live="polite">
                      {uploadingDocs.map(doc => (
                        <div key={doc.id} className="flex items-center gap-2.5 p-2 rounded-lg bg-background border border-dashed border-border">
                          <div className="h-8 w-8 rounded-md bg-secondary flex items-center justify-center shrink-0">
                            <SpinnerGap className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden="true" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">{doc.name}</p>
                            <p className="text-[10px] font-medium text-muted-foreground">Uploading...</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                </div>{/* end media scroll area */}
              </div>
                </TabsContent>

              <TabsContent value="notes">
              <div>
                {/* AI Assist */}
                <div className="p-3 sm:p-4 bg-card">
                  <button
                    type="button"
                    onClick={handleAiAssist}
                    disabled={aiAssistLoading || (!editingEvent?.title && !editingEvent?.location)}
                    className="w-full h-9 rounded-lg bg-secondary border border-border text-foreground text-sm font-medium flex items-center justify-center gap-2 hover:bg-secondary/70 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {aiAssistLoading ? <SpinnerGap className="h-4 w-4 animate-spin text-muted-foreground" /> : <MagicWand className="h-4 w-4 text-muted-foreground" />}
                    {aiAssistLoading ? "Writing…" : "Write description and notes"}
                  </button>
                </div>

                {/* Description (visible to travelers) */}
                <div className="p-3 sm:p-4 border-t border-border bg-card space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="event-description" className="text-xs font-medium text-muted-foreground">Description (Visible to Travelers)</Label>
                    <button type="button" onClick={() => handleFixSpelling("description")} disabled={!!proofreading || !editingEvent?.description?.trim()} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                      {proofreading === "description" ? <SpinnerGap className="h-3.5 w-3.5 animate-spin" /> : <TextAa className="h-3.5 w-3.5" />}
                      {proofreading === "description" ? "Checking…" : "Fix spelling"}
                    </button>
                  </div>
                  <Textarea id="event-description" value={editingEvent?.description || ""} readOnly={proofreading === "description"} onChange={e => setEditingEvent(prev => prev ? { ...prev, description: e.target.value } : null)} placeholder="Public-facing description travelers will see..." className="rounded-lg h-14 sm:h-20 text-sm font-medium bg-background border-border text-foreground resize-none focus-visible:border-brand focus-visible:ring-0" />
                </div>

                {/* Notes */}
                <div className="p-3 sm:p-4 border-t border-border bg-card space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="event-notes" className="text-xs font-medium text-muted-foreground">Agent Notes (Internal)</Label>
                    <button type="button" onClick={() => handleFixSpelling("notes")} disabled={!!proofreading || !editingEvent?.notes?.trim()} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                      {proofreading === "notes" ? <SpinnerGap className="h-3.5 w-3.5 animate-spin" /> : <TextAa className="h-3.5 w-3.5" />}
                      {proofreading === "notes" ? "Checking…" : "Fix spelling"}
                    </button>
                  </div>
                  <Textarea id="event-notes" value={editingEvent?.notes || ""} readOnly={proofreading === "notes"} onChange={e => setEditingEvent(prev => prev ? { ...prev, notes: e.target.value } : null)} className="rounded-lg h-14 sm:h-20 text-sm font-medium bg-background border-border text-foreground resize-none focus-visible:border-brand focus-visible:ring-0" />
                </div>
              </div>
                </TabsContent>
              </Tabs>
            </div>

            {/* What travellers will see, updating as the form changes; wide screens only */}
            <aside aria-label="What travellers see" className="hidden w-[360px] shrink-0 flex-col border-l border-border bg-secondary/50 px-6 py-5 lg:flex">
              <p className="text-xs font-medium text-muted-foreground">What travellers see</p>
              <div className="mt-3 min-h-0 flex-1 overflow-hidden rounded-xl border-[6px] border-foreground/10 bg-background shadow-sm">
                <div className="h-full overflow-y-auto">
                  {editingEvent && <EventPhonePreview ev={{ ...editingEvent, title: editingEvent.title || "Untitled event" }} trip={trip} />}
                </div>
              </div>
            </aside>
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-8 py-4 sm:py-5 bg-card border-t border-border flex items-center justify-between gap-3 shrink-0">
              <Button type="button" variant="ghost" onClick={() => { if (uploadingDocs.length) { toast("Wait a moment, still uploading your documents"); return; } setIsEditPanelOpen(false); }} className="h-10 px-4 text-[13px] font-medium text-muted-foreground">Cancel</Button>
              <Button disabled={savingChanges} type="submit" className="h-10 px-8 rounded-lg bg-brand hover:opacity-90 text-primary-foreground font-semibold text-[13px] shadow-lg shadow-brand/20">
                Save event
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <EventPhotosDialog
        trip={trip}
        open={photosOpen}
        onOpenChange={setPhotosOpen}
        onSave={images => {
          updateTrip(trip.id, { events: trip.events.map(e => images[e.id] ? { ...e, image: images[e.id], imagePosition: undefined } : e) });
          toast.success(`${Object.keys(images).length} ${Object.keys(images).length === 1 ? "photo" : "photos"} updated`);
        }}
      />
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md bg-card border-l border-border p-0 overflow-y-auto">
          <SheetHeader className="px-5 pt-5 pb-4 border-b border-border">
            <SheetTitle className="text-lg font-semibold tracking-tight text-foreground">History</SheetTitle>
            <SheetDescription className="text-sm text-muted-foreground">Who changed what on {trip.name}, newest first.</SheetDescription>
          </SheetHeader>
          <TripHistorySheet history={trip.history ?? []} />
        </SheetContent>
      </Sheet>
      <BulkAddPeopleDialog
        open={bulkAddOpen}
        onOpenChange={setBulkAddOpen}
        existing={allTravelers}
        tripName={trip.name}
        onTripIds={new Set([...(trip.travelerIds ?? []), ...(trip.travelers ?? []).map(t => t.id)])}
        onAdd={async selection => {
          await saveBulkPeople({ ...selection, tripId: trip.id });
          toast.success(`Saved ${selection.matched.length + selection.created.length} people and their trip details`);
        }}
      />
      <ImportItineraryDialog
        open={reimportOpen}
        onOpenChange={setReimportOpen}
        existingTripId={trip?.id}
      />

      <ShareTripDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        tripId={trip.id}
        tripName={trip.name}
        onPublish={isViewer ? undefined : () => { setShareOpen(false); setPublishConfirmOpen(true); }}
        publishing={publishing}
        notInvited={(trip.travelers ?? []).filter(t => !t.invitedAt).length}
        travellerCount={(trip.travelers ?? []).length}
        onEmailTravellers={isViewer ? undefined : () => { setShareOpen(false); handleSendEmail(); }}
      />

      {messageOpen && <MessageDialog open onOpenChange={setMessageOpen} trips={[trip]} />}

      <ConfirmDialog
        open={publishConfirmOpen}
        onOpenChange={setPublishConfirmOpen}
        title={pendingChanges > 0 ? "Publish saved changes?" : "Publish this trip?"}
        description={pendingChanges > 0
          ? `Travellers on ${trip.name} get the latest version${pendingList.notified.length ? " and a notification about what changed" : ""}.`
          : pendingChanges === 0 ? "Travellers already have the latest version. Publishing again does not send a change notification." : `Travellers can open ${trip.name} and get a notification that it's published.`}
        confirmLabel="Publish"
        onConfirm={handlePublish}
        subject={{ title: trip.name, subtitle: trip.destination, image: trip.image }}
        details={<div className="space-y-3">
          {pendingChanges > 0 && <p className="text-sm text-muted-foreground">All saved changes are included, even those that do not send a notification.</p>}
          {/* Check it as travellers will, before it goes out */}
          <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => { setPublishConfirmOpen(false); setPreviewOpen(true); }}>
            <Eye /> Preview what travellers see
          </Button>
          {pendingChanges > 0 && (
          <div className="max-h-64 space-y-3 overflow-y-auto rounded-xl border border-border p-3">
            {([["Travellers are notified", pendingList.notified], ["Updates without a notification", pendingList.quiet]] as const).map(([heading, lines]) => lines.length > 0 && (
              <div key={heading} className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">{heading}</p>
                <ul className="space-y-1.5">
                  {lines.map((line, i) => <li key={`${i}-${line}`} className="text-sm text-foreground break-words">{line}</li>)}
                </ul>
              </div>
            ))}
          </div>
          )}
        </div>}
      />

      <ConfirmDialog
        open={unpublishOpen}
        onOpenChange={setUnpublishOpen}
        title="Unpublish this trip?"
        description="Your saved work stays in the workspace. Publish again when you are ready to make the trip available to travellers."
        confirmLabel="Unpublish trip"
        onConfirm={async () => {
          if (isViewer || demoGate()) return;
          const latest = latestTripRef.current ?? trip;
          await saveTrip(latest.id, { status: "Draft" }, latest);
          toast.success("Trip unpublished. Your saved work is still here.");
        }}
      />

      <SendInviteModal
        open={sendInviteOpen}
        onOpenChange={open => { setSendInviteOpen(open); if (!open) setInvitePreselect(undefined); }}
        trip={trip}
        travelers={tripTravelers}
        preselectedIds={invitePreselect}
        // The send endpoint stamps who was invited onto the trip itself; the trip listener brings it in
      />

      <ItineraryPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        trip={trip}
      />

      {/* Edit Trip Dialog */}
      <Dialog open={editTripOpen} onOpenChange={open => requestEditorClose("trip", open)}>
        <DialogContent className="max-w-2xl bg-card rounded-xl border border-border shadow-2xl overflow-hidden p-0 flex flex-col max-h-[calc(100dvh-2rem)]">
          <form onSubmit={handleSaveTrip} className="flex flex-col min-h-0 flex-1">
            <DialogHeader className="px-8 pt-8 pb-5 border-b border-border shrink-0">
              <DialogTitle className="text-2xl font-semibold tracking-tight text-foreground">Edit Trip</DialogTitle>
              <p className="text-xs text-muted-foreground font-medium mt-1">Configure trip details, organizer, and traveler information</p>
            </DialogHeader>
            <div className="p-6 space-y-6 flex-1 min-h-0 overflow-y-auto">

              {/* ── Section: Cover Image ── */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 mb-1">
                  <ImageIcon2 className="h-3.5 w-3.5 text-brand" />
                  <label className="text-xs font-medium text-muted-foreground">Cover Image</label>
                </div>
                {editingTrip.image && (
                  <FocalPointPicker src={editingTrip.image} value={editingTrip.imagePosition} onChange={imagePosition => setEditingTrip(prev => ({ ...prev, imagePosition }))} className="h-36 rounded-xl">
                    <div className="absolute inset-0 bg-linear-to-t from-black/40 to-transparent pointer-events-none" />
                  </FocalPointPicker>
                )}
                <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} />
                <CoverPhotoPicker
                  value={editingTrip.image}
                  onChange={url => setEditingTrip(prev => ({ ...prev, image: url, imagePosition: undefined }))}
                  destination={editingTrip.destination}
                  source={preferredImageSource === "auto" ? undefined : preferredImageSource}
                  onUploadClick={() => coverInputRef.current?.click()}
                />
              </div>

              {/* ── Section: Trip Details ── */}
              <div className="pt-5 border-t border-border">
                <div className="flex items-center gap-2 mb-4">
                  <MapPin className="h-3.5 w-3.5 text-brand" />
                  <h4 className="text-xs font-medium text-muted-foreground">Trip Details</h4>
                </div>
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="workspace-field-16" className="text-xs font-medium text-muted-foreground">Trip Name</Label>
                    <Input id="workspace-field-16" required aria-invalid={!!tripErrors.name} aria-describedby={tripErrors.name ? "trip-name-error" : undefined} value={editingTrip.name ?? ""} onChange={e => setEditingTrip(prev => ({ ...prev, name: e.target.value }))} spellCheck placeholder="e.g., Kenya Safari 2025" className="h-10 text-sm bg-background border-border text-foreground rounded-xl focus-visible:border-brand focus-visible:ring-0" />
                    {tripErrors.name && <p id="trip-name-error" role="alert" className="text-sm text-destructive">{tripErrors.name}</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="workspace-field-17" className="text-xs font-medium text-muted-foreground">Destination</Label>
                      <Input id="workspace-field-17" value={editingTrip.destination ?? ""} onChange={e => setEditingTrip(prev => ({ ...prev, destination: e.target.value }))} placeholder="e.g., Nairobi, Kenya" className="h-10 text-sm bg-background border-border text-foreground rounded-xl focus-visible:border-brand focus-visible:ring-0" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="workspace-field-18" className="text-xs font-medium text-muted-foreground">Attendees</Label>
                      <Input id="workspace-field-18" value={editingTrip.attendees ?? ""} onChange={e => setEditingTrip(prev => ({ ...prev, attendees: e.target.value }))} placeholder="e.g., 4 Travelers" className="h-10 text-sm bg-background border-border text-foreground rounded-xl focus-visible:border-brand focus-visible:ring-0" />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="trip-start" className="text-xs font-medium text-muted-foreground">Start date</label>
                      <Popover>
                        <PopoverTrigger id="trip-start" aria-invalid={!!tripErrors.dates} aria-describedby={tripErrors.dates ? "trip-dates-error" : undefined} className="w-full h-10 px-3 text-sm font-semibold bg-background border border-border text-foreground rounded-xl focus:outline-none focus:border-brand transition-colors flex items-center justify-between gap-2 text-left">
                          <span className={editingTrip.start ? "" : "text-muted-foreground"}>
                            {editingTrip.start ? format(parseISO(editingTrip.start), "d MMM yyyy") : "Select date"}
                          </span>
                          <CalendarDots className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        </PopoverTrigger>
                        <PopoverContent align="start" className="p-0 w-auto">
                          <Calendar mode="single" selected={editingTrip.start ? parseISO(editingTrip.start) : undefined} onSelect={d => d && setEditingTrip(prev => ({ ...prev, start: format(d, "yyyy-MM-dd") }))} />
                        </PopoverContent>
                      </Popover>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="trip-end" className="text-xs font-medium text-muted-foreground">End date</label>
                      <Popover>
                        <PopoverTrigger id="trip-end" aria-invalid={!!tripErrors.dates} aria-describedby={tripErrors.dates ? "trip-dates-error" : undefined} className="w-full h-10 px-3 text-sm font-semibold bg-background border border-border text-foreground rounded-xl focus:outline-none focus:border-brand transition-colors flex items-center justify-between gap-2 text-left">
                          <span className={editingTrip.end ? "" : "text-muted-foreground"}>
                            {editingTrip.end ? format(parseISO(editingTrip.end), "d MMM yyyy") : "Select date"}
                          </span>
                          <CalendarDots className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        </PopoverTrigger>
                        <PopoverContent align="start" className="p-0 w-auto">
                          <Calendar disabled={editingTrip.start ? { before: parseISO(editingTrip.start) } : undefined} mode="single" selected={editingTrip.end ? parseISO(editingTrip.end) : undefined} onSelect={d => d && setEditingTrip(prev => ({ ...prev, end: format(d, "yyyy-MM-dd") }))} />
                        </PopoverContent>
                      </Popover>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Currency</label>
                      <Select value={editingTrip.currency ?? "USD"} onValueChange={v => setEditingTrip(prev => ({ ...prev, currency: v ?? "USD" }))}>
                        <SelectTrigger className="w-full h-10 rounded-lg" aria-label="Currency"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem key="USD" value="USD">USD - US Dollar</SelectItem>
                          <SelectItem key="EUR" value="EUR">EUR - Euro</SelectItem>
                          <SelectItem key="GBP" value="GBP">GBP - British Pound</SelectItem>
                          <SelectItem key="AED" value="AED">AED - UAE Dirham</SelectItem>
                          <SelectItem key="AUD" value="AUD">AUD - Australian Dollar</SelectItem>
                          <SelectItem key="CAD" value="CAD">CAD - Canadian Dollar</SelectItem>
                          <SelectItem key="CHF" value="CHF">CHF - Swiss Franc</SelectItem>
                          <SelectItem key="CNY" value="CNY">CNY - Chinese Yuan</SelectItem>
                          <SelectItem key="INR" value="INR">INR - Indian Rupee</SelectItem>
                          <SelectItem key="JPY" value="JPY">JPY - Japanese Yen</SelectItem>
                          <SelectItem key="KES" value="KES">KES - Kenyan Shilling</SelectItem>
                          <SelectItem key="MXN" value="MXN">MXN - Mexican Peso</SelectItem>
                          <SelectItem key="NGN" value="NGN">NGN - Nigerian Naira</SelectItem>
                          <SelectItem key="SGD" value="SGD">SGD - Singapore Dollar</SelectItem>
                          <SelectItem key="THB" value="THB">THB - Thai Baht</SelectItem>
                          <SelectItem key="ZAR" value="ZAR">ZAR - South African Rand</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              </div>

              {tripErrors.dates && <p id="trip-dates-error" role="alert" className="text-sm text-destructive">{tripErrors.dates}</p>}
              {editingTrip.start && editingTrip.end && trip.events.some(event => event.date < editingTrip.start! || event.date > editingTrip.end!) && <p role="status" className="rounded-lg bg-secondary p-3 text-sm text-foreground">Some events fall outside these dates. They will stay in your itinerary; review them before publishing.</p>}

              {/* ── Section: Organizer / Agent ── */}
              <div className="pt-5 border-t border-border">
                <div className="flex items-center gap-2 mb-4">
                  <Users className="h-3.5 w-3.5 text-brand" />
                  <h4 className="text-xs font-medium text-muted-foreground">Organizer / Agent</h4>
                </div>
                <OrganizerPersonSelect people={tripTravelers} value={editingTrip.organizer || {}} onChange={organizer => setEditingTrip(prev => ({ ...prev, organizer: { ...organizer, name: organizer.name || "" } }))} />
                <div className="flex gap-5">
                  {/* Avatar preview */}
                  <div className="shrink-0 flex flex-col items-center gap-2">
                    <div className="w-16 h-16 rounded-xl bg-brand/10 border border-brand/20 flex items-center justify-center">
                      {editingTrip.organizer?.avatar ? <img src={editingTrip.organizer.avatar} alt="" className="w-full h-full rounded-xl object-cover" /> : editingTrip.organizer?.name ? (
                        <span className="text-lg font-bold text-brand">
                          {editingTrip.organizer.name.split(" ").slice(0, 2).map((w: string) => w[0]).join("")}
                        </span>
                      ) : (
                        <Users className="h-6 w-6 text-brand/40" />
                      )}
                    </div>
                    <span className="text-[8px] font-bold text-muted-foreground uppercase tracking-wider">Preview</span>
                  </div>
                  {/* Fields */}
                  <div className="flex-1 grid grid-cols-2 gap-3">
                    {([
                      { key: "name" as const, label: "Full Name", placeholder: "e.g., Jane Smith", span: 2 },
                      { key: "role" as const, label: "Role", placeholder: "e.g., Travel Consultant" },
                      { key: "company" as const, label: "Company", placeholder: "e.g., Acme Travel" },
                      { key: "email" as const, label: "Email", placeholder: "e.g., jane@acme.com" },
                      { key: "phone" as const, label: "Phone", placeholder: "e.g., +1 555 0123" },
                    ] satisfies { key: keyof TripOrganizer; label: string; placeholder: string; span?: number }[]).map(f => (
                      <div key={f.key} className={`space-y-1 ${f.span === 2 ? "col-span-2" : ""}`}>
                        <Label htmlFor={"workspace-field-19-" + f.key} className="text-xs font-medium text-muted-foreground">{f.label}</Label>
                        <Input id={"workspace-field-19-" + f.key}
                          disabled={savingChanges || (!!editingTrip.organizer?.travelerId && (f.key === "name" || f.key === "email"))}
                          value={editingTrip.organizer?.[f.key] ?? ""}
                          onChange={e => setEditingTrip(prev => ({ ...prev, organizer: { ...(prev.organizer ?? { name: "" }), [f.key]: e.target.value } }))}
                          placeholder={f.placeholder}
                          className="h-9 text-sm bg-background border-border text-foreground rounded-xl focus-visible:border-brand focus-visible:ring-0"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* ── Section: Information & Documents ── */}
              <div className="pt-5 border-t border-border">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <FileText className="h-3.5 w-3.5 text-brand" />
                    <h4 className="text-xs font-medium text-muted-foreground">Trip information</h4>
                    {(editingTrip.info?.length ?? 0) > 0 && (
                      <span className="text-[9px] font-bold text-brand bg-brand/10 px-2 py-0.5 rounded-lg">{editingTrip.info!.length}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingTrip(prev => ({
                      ...prev,
                      info: [...(prev.info ?? []), { id: Date.now().toString(), title: "", body: "" }],
                    }))}
                    className="h-7 px-3 rounded-lg bg-brand/10 hover:bg-brand/20 text-xs font-medium text-brand transition-colors flex items-center gap-1"
                  >
                    <Plus className="h-3 w-3" /> Add Page
                  </button>
                </div>
                {(editingTrip.info ?? []).length === 0 && (
                  <div className="text-center py-8 rounded-xl border-2 border-dashed border-border bg-slate-50/50 dark:bg-[#080808]">
                    <div className="w-10 h-10 rounded-xl bg-brand/10 border border-brand/20 flex items-center justify-center mx-auto mb-3">
                      <FileText className="h-5 w-5 text-brand/50" />
                    </div>
                    <p className="text-xs text-muted-foreground font-bold">No information pages yet</p>
                    <p className="text-[10px] text-muted-foreground mt-1 max-w-[200px] mx-auto">Add travel tips, visa info, packing lists, and more for your travelers</p>
                  </div>
                )}
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e: DragEndEvent) => {
                  const { active, over } = e;
                  if (!over || active.id === over.id) return;
                  const items = editingTrip.info ?? [];
                  const oldIdx = items.findIndex(i => i.id === active.id);
                  const newIdx = items.findIndex(i => i.id === over.id);
                  if (oldIdx === -1 || newIdx === -1) return;
                  setEditingTrip(prev => ({ ...prev, info: arrayMove([...(prev.info ?? [])], oldIdx, newIdx) }));
                }}>
                  <SortableContext items={(editingTrip.info ?? []).map(i => i.id)} strategy={verticalListSortingStrategy}>
                    {(editingTrip.info ?? []).map((item, idx) => (
                      <SortableItem key={item.id} id={item.id} handleClass="absolute left-1 top-3 z-10 h-7 w-5 flex items-center justify-center text-muted-foreground opacity-0 group-hover/sort:opacity-100 hover:text-brand cursor-grab active:cursor-grabbing transition-opacity">
                        <div className="mb-3 rounded-xl bg-card border border-border overflow-hidden shadow-sm hover:shadow-md transition-shadow">
                          <div className="flex items-center gap-3 px-4 py-3">
                            <div className="shrink-0 w-7 h-7 rounded-lg bg-brand/10 border border-brand/20 flex items-center justify-center">
                              <span className="text-[11px] font-black text-brand">{idx + 1}</span>
                            </div>
                            <Input
                              spellCheck
                              value={item.title}
                              onChange={e => {
                                const updated = [...(editingTrip.info ?? [])];
                                updated[idx] = { ...updated[idx], title: e.target.value };
                                setEditingTrip(prev => ({ ...prev, info: updated }));
                              }}
                              placeholder="Page title - e.g., Visa Requirements"
                              className="h-8 text-sm font-bold bg-transparent border-0 text-foreground focus-visible:ring-0 p-0 flex-1 placeholder:text-slate-300 dark:placeholder:text-[#333]"
                            />
                            <button
                              type="button"
                              title={item.leaderOnly ? "Leader only - hidden from travelers" : "Visible to everyone"}
                              onClick={() => {
                                const updated = [...(editingTrip.info ?? [])];
                                updated[idx] = { ...updated[idx], leaderOnly: !updated[idx].leaderOnly };
                                setEditingTrip(prev => ({ ...prev, info: updated }));
                              }}
                              className={`shrink-0 h-7 w-7 rounded-lg flex items-center justify-center transition-all ${item.leaderOnly ? "text-amber-500 bg-amber-500/10 hover:bg-amber-500/20" : "text-muted-foreground hover:text-brand hover:bg-brand/10 opacity-0 group-hover/sort:opacity-100"}`}
                            >
                              {item.leaderOnly ? <EyeSlash className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = (editingTrip.info ?? []).filter((_, i) => i !== idx);
                                setEditingTrip(prev => ({ ...prev, info: updated }));
                              }}
                              className="shrink-0 h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-red-500 hover:bg-red-500/10 opacity-0 group-hover/sort:opacity-100 transition-all"
                            >
                              <Trash className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="px-4 pb-4">
                            <RichTextEditor
                              value={item.body}
                              rich={item.bodyRich}
                              onChange={(body, bodyRich) => setEditingTrip(prev => ({ ...prev, info: prev.info?.map(page => page.id === item.id ? { ...page, body, bodyRich } : page) }))}
                            />
                          </div>
                        </div>
                      </SortableItem>
                    ))}
                  </SortableContext>
                </DndContext>
              </div>

              {trip.status !== "Published" && <div className="space-y-2">
                <Label htmlFor="trip-planning-status">Planning status</Label>
                <select id="trip-planning-status" value={editingTrip.status ?? "Draft"} onChange={event => setEditingTrip(current => ({ ...current, status: event.target.value as "Draft" | "In Progress" }))} className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm">
                  <option value="Draft">Draft</option><option value="In Progress">In progress</option>
                </select>
              </div>}
              <p className="border-t border-border pt-5 text-sm text-muted-foreground">Saving updates your draft. Use Publish in the workspace when you are ready for travellers to see your changes.</p>

            </div>
            <DialogFooter className="px-8 py-5 border-t border-border flex items-center justify-between shrink-0">
              <button type="button" className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors px-4 py-2" onClick={() => requestEditorClose("trip")}>Cancel</button>
              <Button disabled={savingChanges} type="submit" className="h-11 px-10 rounded-xl bg-brand hover:opacity-90 text-slate-900 dark:text-black font-medium text-xs shadow-lg shadow-brand/20">Save Changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── Organizer mini-dialog ── */}
      <Dialog open={editOrgOpen} onOpenChange={open => requestEditorClose("org", open)}>
        <DialogContent className={`${trip.organizationId ? "max-w-4xl" : "max-w-md"} max-h-[90dvh] overflow-y-auto bg-card rounded-xl border border-border shadow-2xl p-0`}>
          {/* min-w-0: the dialog is a grid, and a long name in the dropdown would otherwise push it past the screen */}
          <form onSubmit={handleSaveOrg} className="min-w-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-brand/10 border border-brand/20 flex items-center justify-center">
                  <Users className="h-4 w-4 text-brand" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">Who's responsible</DialogTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">Who oversees this trip, and who travellers contact</p>
                </div>
              </div>
            </DialogHeader>
            <div className={`p-6 ${trip.organizationId ? "grid gap-6 md:grid-cols-2 md:gap-8" : ""}`}>
              {trip.organizationId && (
                <section className="min-w-0 space-y-2 border-b border-border pb-6 md:border-b-0 md:border-r md:pb-0 md:pr-8">
                  <div className="flex items-baseline justify-between gap-3">
                    <h4 className="text-sm font-semibold text-foreground">Trip coordinators</h4>
                    <span className="shrink-0 text-xs text-muted-foreground">Not shown to travellers</span>
                  </div>
                  {canPickCoordinators ? (
                    <>
                      <p className="text-xs text-muted-foreground">Overseeing from home. They get an email if a flight is delayed, cancelled or diverted, or a photo is reported.</p>
                      <TripCoordinatorsPicker members={teamMembers} failed={teamFailed} value={editCoordinators} onChange={setEditCoordinators} />
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">This trip is private, so only you can see it. Share it with your team to add coordinators.</p>
                  )}
                </section>
              )}
              <section className="min-w-0 space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <h4 className="text-sm font-semibold text-foreground">Traveller contact</h4>
                <span className="shrink-0 text-xs text-muted-foreground">Shown to travellers</span>
              </div>
              <OrganizerPersonSelect people={tripTravelers} team={teamMembers ?? []} value={editOrgData} onChange={setEditOrgData} />
              {([
                { key: "name" as const, label: "Full Name", placeholder: "e.g., Jane Smith" },
                { key: "role" as const, label: "Role", placeholder: "e.g., Travel Consultant" },
                { key: "company" as const, label: "Company", placeholder: "e.g., Acme Travel" },
                { key: "email" as const, label: "Email", placeholder: "e.g., jane@acme.com" },
                { key: "phone" as const, label: "Phone", placeholder: "e.g., +1 555 0123" },
              ] satisfies { key: keyof TripOrganizer; label: string; placeholder: string }[]).map(f => (
                <div key={f.key} className="space-y-1">
                  <Label htmlFor={"workspace-field-20-" + f.key} className="text-xs font-medium text-muted-foreground">{f.label}</Label>
                  <Input id={"workspace-field-20-" + f.key}
                    disabled={savingChanges || (!!editOrgData.travelerId && (f.key === "name" || f.key === "email"))}
                    value={editOrgData[f.key] ?? ""}
                    onChange={e => setEditOrgData(prev => ({ ...prev, [f.key]: e.target.value }))}
                    placeholder={f.placeholder}
                    className="h-10 text-sm bg-background border-border text-foreground rounded-xl focus-visible:border-brand focus-visible:ring-0"
                  />
                </div>
              ))}
              </section>
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border flex items-center justify-between">
              <button type="button" className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors px-4 py-2" onClick={() => requestEditorClose("org")}>Cancel</button>
              <Button disabled={savingChanges} type="submit" className="h-10 px-8 rounded-xl bg-primary hover:opacity-90 text-primary-foreground font-medium text-xs">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── Information mini-dialog ── */}
      <Dialog open={editInfoOpen} onOpenChange={open => requestEditorClose("info", open)}>
        <DialogContent initialFocus={() => document.querySelector<HTMLElement>('[aria-label="Page title"]')} className="dialog-mobile-full border-0 bg-card p-0 gap-0 overflow-hidden sm:w-[calc(100vw-2rem)] sm:max-w-2xl sm:h-auto sm:max-h-[85vh] sm:rounded-xl sm:border sm:border-border shadow-2xl flex flex-col">
          <form onSubmit={handleSaveInfo} className="flex flex-col h-full sm:h-auto sm:max-h-[85vh]">
            <DialogHeader className="px-5 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-border shrink-0">
              <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">Trip information</DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">Pages travellers see in the app, with files for the whole trip below.</p>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
              {editInfoData.length === 0 && (
                <div className="text-center py-10">
                  <p className="text-sm font-medium text-foreground">No pages yet</p>
                  <p className="text-xs text-muted-foreground mt-1">Visa rules, contacts, packing lists, anything travellers should know.</p>
                  {/* Travellers still see the published copy; if that has cards, they can be brought back here */}
                  {(trip.publishedSnapshot?.info?.length ?? 0) > 0 && (
                    <div className="mt-5 flex flex-col items-center gap-2">
                      <p className="text-xs text-muted-foreground">The published version travellers see has {trip.publishedSnapshot!.info!.length} {trip.publishedSnapshot!.info!.length === 1 ? "page" : "pages"}.</p>
                      <button
                        type="button"
                        onClick={() => setEditInfoData(trip.publishedSnapshot!.info!.map(i => ({ ...i, documents: i.documents ? [...i.documents] : undefined })))}
                        className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity"
                      >
                        Restore from published version
                      </button>
                    </div>
                  )}
                </div>
              )}
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e: DragEndEvent) => {
                const { active, over } = e;
                if (!over || active.id === over.id) return;
                const oldIdx = editInfoData.findIndex(i => i.id === active.id);
                const newIdx = editInfoData.findIndex(i => i.id === over.id);
                if (oldIdx === -1 || newIdx === -1) return;
                setEditInfoData(prev => arrayMove([...prev], oldIdx, newIdx));
              }}>
                <SortableContext items={editInfoData.map(i => i.id)} strategy={verticalListSortingStrategy}>
                  {editInfoData.map((item, idx) => (
                    <SortableItem key={item.id} id={item.id} handleClass="absolute left-1.5 top-4 z-10 h-7 w-5 flex items-center justify-center text-muted-foreground opacity-0 group-hover/sort:opacity-100 [@media(hover:none)]:opacity-100 hover:text-foreground cursor-grab active:cursor-grabbing transition-opacity">
                      <div data-info-page={item.id} className="rounded-xl border border-border bg-background scroll-mt-4">
                        <div className="flex items-center gap-3 pl-8 pr-3 pt-3">
                          <Input
                            spellCheck
                            value={item.title}
                            onChange={e => {
                              const updated = [...editInfoData];
                              updated[idx] = { ...updated[idx], title: e.target.value };
                              setEditInfoData(updated);
                            }}
                            placeholder="Page title, e.g. Visa requirements"
                            aria-label="Page title"
                            className="h-9 text-base font-semibold bg-transparent dark:bg-transparent border-0 shadow-none text-foreground focus-visible:ring-0 p-0 flex-1"
                          />
                          {/* Leaders only: kept from travellers, shown to trip leaders */}
                          <label className="flex items-center gap-2 shrink-0 text-xs text-muted-foreground cursor-pointer select-none">
                            <Switch
                              size="sm"
                              checked={!!item.leaderOnly}
                              onCheckedChange={checked => {
                                const updated = [...editInfoData];
                                updated[idx] = { ...updated[idx], leaderOnly: checked || undefined };
                                setEditInfoData(updated);
                              }}
                            />
                            Leaders only
                          </label>
                          <button
                            type="button"
                            disabled={infoUploads > 0} aria-label={`Delete ${item.title || "page"}`}
                            onClick={() => setEditInfoData(prev => prev.filter((_, i) => i !== idx))}
                            className="shrink-0 h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-red-500 hover:bg-red-500/10 sm:opacity-0 sm:group-hover/sort:opacity-100 focus-visible:opacity-100 transition-all"
                          >
                            <Trash className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="pl-8 pr-4 pb-3 space-y-3">
                          <RichTextEditor
                            value={item.body}
                            rich={item.bodyRich}
                            onChange={(body, bodyRich) => setEditInfoData(prev => prev.map(page => page.id === item.id ? { ...page, body, bodyRich } : page))}
                          />
                          {/* Per-page attachments */}
                          {item.documents && item.documents.length > 0 && (
                            <div className="space-y-1.5">
                              {item.documents.map((doc, docIdx) => (
                                <div key={doc.id} className="group/pdoc flex items-center gap-2 px-3 py-2 rounded-lg bg-card border border-border hover:border-brand/30 transition-colors">
                                  <Paperclip className="h-3 w-3 text-brand shrink-0" />
                                  {renamingDocId === doc.id ? (
                                    <Input
                                      autoFocus
                                      value={renameValue}
                                      onChange={e => setRenameValue(e.target.value)}
                                      onBlur={() => {
                                        if (renameValue.trim()) {
                                          const updated = [...editInfoData];
                                          const docs = [...(updated[idx].documents || [])];
                                          docs[docIdx] = { ...docs[docIdx], name: renameValue.trim() };
                                          updated[idx] = { ...updated[idx], documents: docs };
                                          setEditInfoData(updated);
                                        }
                                        setRenamingDocId(null);
                                      }}
                                      onKeyDown={e => {
                                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                                        if (e.key === "Escape") setRenamingDocId(null);
                                      }}
                                      className="flex-1 font-bold"
                                    />
                                  ) : (
                                    <span
                                      className="text-xs font-bold text-foreground truncate flex-1 cursor-pointer"
                                      onDoubleClick={() => { setRenamingDocId(doc.id); setRenameValue(doc.name); }}
                                      title="Double-click to rename"
                                    >{doc.name}</span>
                                  )}
                                  <span className="text-[9px] text-muted-foreground font-medium shrink-0">{formatFileSize(doc.size)}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const updated = [...editInfoData];
                                      updated[idx] = { ...updated[idx], documents: (updated[idx].documents || []).filter(d => d.id !== doc.id) };
                                      setEditInfoData(updated);
                                    }}
                                    className="shrink-0 h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-red-500 hover:bg-red-500/10 opacity-0 group-hover/pdoc:opacity-100 transition-all"
                                  >
                                    <Trash className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          <label className="flex items-center gap-2 cursor-pointer text-muted-foreground hover:text-brand transition-colors">
                            <input type="file" multiple accept={TRIP_DOC_ACCEPT} onChange={e => { handleInfoPageDocFiles(Array.from(e.target.files || []), idx); e.target.value = ""; }} className="hidden" />
                            <Paperclip className="h-3 w-3" />
                            <span className="text-xs font-medium">Attach files</span>
                          </label>
                        </div>
                      </div>
                    </SortableItem>
                  ))}
                </SortableContext>
              </DndContext>
              <Button type="button" variant="outline" onClick={() => setEditInfoData(prev => [...prev, { id: Date.now().toString(), title: "", body: "" }])} className="w-full">
                <Plus /> Add page
              </Button>
              {unusedSavedInfo.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger className={buttonVariants({ variant: "outline", className: "w-full mt-2" })}>
                    <Files /> Add from saved info
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-72 bg-card border border-border shadow-2xl rounded-xl p-1">
                    {unusedSavedInfo.map(item => (
                      <DropdownMenuItem key={item.id} onClick={() => setEditInfoData(prev => [...prev, infoFromSaved(item)])}>
                        <span className="truncate">{item.title}</span>
                      </DropdownMenuItem>
                    ))}
                    {unusedSavedInfo.length > 1 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setEditInfoData(prev => [...prev, ...unusedSavedInfo.map(infoFromSaved)])}>Add all</DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {/* Documents section inside edit dialog */}
              <div className="mt-8">
                <p className="text-sm font-medium text-foreground mb-1">Files for the whole trip</p>
                <p className="text-xs text-muted-foreground mb-3">Tickets, vouchers and guides travellers can open from Trip info.</p>
                {trip.documents && trip.documents.length > 0 && (
                  <div className="space-y-1.5 mb-3">
                    {trip.documents.map(doc => (
                      <div key={doc.id} className="group/doc flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-card border border-border hover:border-brand/30 transition-colors">
                        <Paperclip className="h-3.5 w-3.5 text-brand shrink-0" />
                        <div className="min-w-0 flex-1">
                          {renamingDocId === doc.id ? (
                            <Input
                              autoFocus
                              value={renameValue}
                              onChange={e => setRenameValue(e.target.value)}
                              onBlur={() => { handleRenameTripDoc(doc.id, renameValue); setRenamingDocId(null); }}
                              onKeyDown={e => { if (e.key === "Enter") { handleRenameTripDoc(doc.id, renameValue); setRenamingDocId(null); } if (e.key === "Escape") setRenamingDocId(null); }}
                              className="w-full font-bold"
                            />
                          ) : (
                            <span
                              className="text-sm font-bold text-foreground truncate block cursor-pointer"
                              onDoubleClick={() => { setRenamingDocId(doc.id); setRenameValue(doc.name); }}
                              title="Double-click to rename"
                            >{doc.name}</span>
                          )}
                        </div>
                        <span className="text-[10px] text-muted-foreground font-medium shrink-0">{formatFileSize(doc.size)}</span>
                        <button type="button" onClick={() => handleRemoveTripDoc(doc.id)} className="shrink-0 h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-red-500 hover:bg-red-500/10 opacity-0 group-hover/doc:opacity-100 transition-all">
                          <Trash className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <input ref={tripDocInputRef2} type="file" multiple accept={TRIP_DOC_ACCEPT} onChange={handleTripDocInput} className="hidden" />
                <button
                  type="button"
                  onClick={() => tripDocInputRef2.current?.click()}
                  className="w-full py-3 px-4 rounded-xl border border-dashed border-border hover:border-foreground/30 hover:bg-secondary/50 transition-colors flex items-center justify-center gap-2"
                >
                  <Upload className="h-4 w-4 text-muted-foreground" />
                  <span className="text-xs font-medium text-muted-foreground">Upload files</span>
                </button>
              </div>
            </div>
            <DialogFooter className="px-5 sm:px-6 py-4 border-t border-border flex items-center justify-between shrink-0">
              <button type="button" className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors px-4 py-2" onClick={() => requestEditorClose("info")}>Cancel</button>
              <Button disabled={savingChanges} type="submit" className="h-10 px-8 rounded-xl bg-primary hover:opacity-90 text-primary-foreground font-medium text-xs">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!removeTarget}
        onOpenChange={open => { if (!open) setRemoveTarget(null); }}
        title="Remove from this trip?"
        subject={(() => { const t = tripTravelers.find(x => x.id === removeTarget?.id); return t ? { title: t.name, subtitle: t.email, person: { avatar: t.avatar, initials: t.initials } } : undefined; })()}
        description={`${removeTarget?.name ?? "They"} already use the app for this trip. Removing them unlinks their account: they stay on the trip but will see everyone's plan instead of their own.`}
        confirmLabel="Remove"
        destructive
        onConfirm={async () => { if (removeTarget) await removeTravelerFromTrip(removeTarget); setRemoveTarget(null); }}
      />

      <ConfirmDialog
        open={!!removeMemberTarget}
        onOpenChange={(open) => { if (!open) setRemoveMemberTarget(null); }}
        title="Remove from trip?"
        subject={removeMemberTarget ? { title: removeMemberTarget.name, person: { initials: removeMemberTarget.name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase() } } : undefined}
        description={`${removeMemberTarget?.name ?? "They"} leave this trip in the app. Their account and their other trips are untouched; they can join again with the PIN.`}
        confirmLabel="Remove"
        destructive
        onConfirm={async () => {
          const target = removeMemberTarget;
          if (!target) return;
          try {
            for (const key of target.keys) await removeUserFromTrip(key, trip.id);
            setMembersReload(n => n + 1);
            toast.success(`${target.name} removed from the app for this trip`);
          } catch {
            toast.error("Couldn't remove them. Only editors can do this.");
          }
          setRemoveMemberTarget(null);
        }}
      />

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title="Delete this trip?"
        description="It's permanently removed, along with all its events. This can't be undone."
        confirmLabel="Delete trip"
        subject={{ title: trip.name, subtitle: trip.destination, image: trip.image }}
        onConfirm={handleDeleteTrip}
        destructive
      />

      <DemoUpgradeDialog open={upgradeOpen} onOpenChange={setUpgradeOpen} />


    </div>
  );
}
