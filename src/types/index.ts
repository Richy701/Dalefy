import type { FormattedBody } from "../../mobile/shared/formattedText";
export type View = "dashboard" | "workspace";
export type DisplayMode = "grid" | "list";
export type Theme = "light" | "dim" | "dark";

export interface EventDocument {
  id: string;
  name: string;
  mimeType: string;
  url: string;    // data URL for v1
  size: number;
  uploadedAt: string;
}

/** Which part of a photo stays in view when it is cropped, as percentages of its width and height */
export interface ImageFocalPoint {
  x: number;
  y: number;
}

export interface TravelEvent {
  id: string;
  type: "flight" | "hotel" | "activity" | "dining" | "transfer";
  date: string;
  time: string;
  endTime?: string;
  title: string;
  description?: string;
  location: string;
  locationCoords?: [number, number];
  supplier?: string;
  price?: string;
  confNumber?: string;
  /** Individual booking references by traveller id; anyone without one uses confNumber */
  travelerRefs?: Record<string, string>;
  /** Seats by traveller id; each traveller's phone only gets their own */
  travelerSeats?: Record<string, string>;
  /** Ticket numbers by traveller id; each traveller's phone only gets their own */
  travelerTickets?: Record<string, string>;
  /** A traveller's own booking confirmation (a hotel's PDF with its QR), by traveller id; each phone only gets their own */
  travelerDocs?: Record<string, EventDocument>;
  image?: string;
  imagePosition?: ImageFocalPoint;
  roomType?: string;
  airline?: string;
  flightNum?: string;
  terminal?: string;
  arrTerminal?: string;
  gate?: string;
  /** Departure check-in desk or row, from the airline when it publishes one */
  checkInDesk?: string;
  arrGate?: string;
  baggageBelt?: string;
  seatDetails?: string;
  duration?: string;
  status?: string;
  /** Live estimates ("HH:MM", local) saved by the flight status job; time/endTime stay as scheduled */
  revisedTime?: string;
  revisedEndTime?: string;
  /** When the flight status job first saw the flight land (ISO) */
  arrivedAt?: string;
  depAirport?: string;
  arrAirport?: string;
  depCoords?: [number, number];
  arrCoords?: [number, number];
  depTz?: string;
  arrTz?: string;
  checkin?: string;
  checkout?: string;
  isOvernight?: boolean;
  /** A hotel's check-out day: date is the check-out date, time the check-out time; checkin/checkout hold the stay's dates */
  isCheckout?: boolean;
  /** The check-in row this check-out was made from, kept in step when that row is saved */
  checkoutFor?: string;
  transferType?: "car" | "train" | "bus" | "ferry" | "cruise" | "other";
  /** Transfers: where travellers meet the driver or guide, and who that is. Travellers see these, unlike notes and supplier. */
  meetingPoint?: string;
  contactName?: string;
  contactPhone?: string;
  endDate?: string;
  aircraft?: string;
  notes?: string;
  media?: Array<{ type: "image" | "video"; url: string; name: string }>;
  documents?: EventDocument[];
  /** When undefined/empty = everyone on the trip sees this event. When populated = only these traveler IDs. */
  assignedTo?: string[];
}

export interface TripMedia {
  id: string;
  type: "image" | "video";
  name: string;
  url: string;
  /** Small preview generated on upload; grids use it and fall back to url */
  thumbUrl?: string;
  size: number;
  uploadedAt: string;
  /** When the photo was taken (EXIF, device local time); groups the gallery by trip day */
  takenAt?: string;
  uploadedBy?: string;
  uploaderId?: string;
}

export interface TripOrganizer {
  /** Stable identity of a selected trip traveller; contact fields are a saved copy. */
  travelerId?: string;
  name: string;
  role?: string;
  company?: string;
  email?: string;
  phone?: string;
  avatar?: string;
}

/** A team member overseeing a trip from home. The name is kept for display; alerts read the email from their profile. */
export interface TripCoordinator {
  userId: string;
  name: string;
}

export interface TripInfo {
  id: string;
  /** The team saved info item this page was copied from */
  savedInfoId?: string;
  title: string;
  body: string;
  bodyRich?: FormattedBody;
  leaderOnly?: boolean;
  source?: string;
  deadline?: string;
  actionUrl?: string;
  actionLabel?: string;
  notes?: string[];
  completed?: boolean;
  completedAt?: string;
  documents?: EventDocument[];
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  agencyCode: string;
  createdBy: string;
}

export interface OrgMember {
  id: string;
  organizationId: string;
  userId: string;
  role: "owner" | "admin" | "agent" | "viewer";
  joinedAt: string;
  profile?: User;
}

export type OrgRole = OrgMember["role"];

export interface TripTask {
  id: string;
  title: string;
  completed: boolean;
  assignee?: string;
  dueDate?: string;
  category?: "booking" | "documents" | "logistics" | "communication" | "other";
  createdAt: string;
}

export interface TripHistoryEntry {
  id: string;
  /** ISO time */
  at: string;
  /** Who made the change, by display name */
  by: string;
  summary: string;
}

export interface PublishedSnapshot {
  travelers?: Array<{ id: string; name: string; initials: string; avatar?: string }>;
  events: TravelEvent[];
  info?: TripInfo[];
  documents?: EventDocument[];
  organizer?: TripOrganizer;
  image: string;
  imagePosition?: ImageFocalPoint;
  name: string;
  destination?: string;
  start: string;
  end: string;
  paxCount?: string;
  publishedAt: string;
}

/** A named set of the trip's travellers, a shortcut for picking who's going on events. Organiser-only, never published. */
export interface TravellerGroup {
  id: string;
  name: string;
  memberIds: string[];
}

export interface Trip {
  id: string;
  name: string;
  attendees: string;
  organizationId?: string;
  /** Actual traveler IDs linked to this trip (source of truth for relationships) */
  travelerIds?: string[];
  /** Denormalized traveler display info — synced for shared view access */
  /** invitedAt: when the itinerary was last emailed to them from the web */
  /** avatar: the directory photo, copied here so the app can show it */
  travelers?: Array<{ id: string; name: string; initials: string; email?: string; invitedAt?: string; avatar?: string; tripLeader?: boolean }>;
  destination?: string;
  paxCount?: string;
  tripType?: string;
  budget?: string;
  currency?: string;
  start: string;
  end: string;
  status: "Draft" | "Published" | "In Progress";
  image: string;
  imagePosition?: ImageFocalPoint;
  events: TravelEvent[];
  media?: TripMedia[];
  shortCode?: string;
  organizer?: TripOrganizer;
  info?: TripInfo[];
  documents?: EventDocument[];
  tasks?: TripTask[];
  publishedSnapshot?: PublishedSnapshot;
  /** Newest first, capped: who changed what and when */
  history?: TripHistoryEntry[];
  /** Set when the trip is put away after it's over: hidden from the dashboard and reports, never deleted */
  archivedAt?: string;
  /** Only the person who created it can see it */
  private?: boolean;
  /** Who oversees this trip from home. Never published to travellers. */
  coordinators?: TripCoordinator[];
  /** Traveller groups for picking who's going; events still store people, so groups never reach travellers */
  groups?: TravellerGroup[];
  /** Account that created the trip (read-only, from the stored user_id) */
  ownerId?: string;
}

export interface ComplianceDoc {
  name: string;
  status: "Signed" | "Pending" | "Expired" | "Not Required";
  date?: string; // last updated / signed date
}

export interface TravelerProfile {
  phone?: string;
  /** YYYY-MM-DD */
  dateOfBirth?: string;
  nationality?: string;
  dietary?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  notes?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar: string;
  initials: string;
  status: "Active" | "Away" | "Offline";
  compliance?: ComplianceDoc[];
  /** Travel details kept by the organiser: dietary needs, who to call. No passport data, by choice. */
  profile?: TravelerProfile;
}

export interface Notification {
  id: string;
  message: string;
  detail: string;
  /** Caller-supplied display string; superseded by createdAt when present. */
  time: string;
  /** Epoch ms, set automatically when the notification is created. */
  createdAt?: number;
  read: boolean;
  type: "info" | "success" | "warning";
}
