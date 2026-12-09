import type { FormattedBody } from "./formattedText";
export type View = "dashboard" | "workspace";
export type DisplayMode = "grid" | "list";
export type Theme = "light" | "dark";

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
  /** Leaders only: everyone's seats and tickets. A traveller's own seat arrives as seatDetails, their ticket as ticketNumber */
  travelerSeats?: Record<string, string>;
  travelerTickets?: Record<string, string>;
  ticketNumber?: string;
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
  /** Worked out by zonedEvents, never saved: the zone this event's clock time is in */
  localTz?: string;
  checkin?: string;
  checkout?: string;
  isOvernight?: boolean;
  /** A hotel's check-out day: date is the check-out date, time the check-out time; checkin/checkout hold the stay's dates */
  isCheckout?: boolean;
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
  likes?: { uid: string; name: string; avatar?: string }[];
  /** The uploader's profile picture, filled in by the server */
  uploaderAvatar?: string;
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
  name: string;
  role?: string;
  company?: string;
  email?: string;
  phone?: string;
  avatar?: string;
}

export interface TripInfo {
  id: string;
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

export interface Trip {
  id: string;
  /** Set by the server when the signed-in person oversees this trip from home. */
  coordinator?: boolean;
  name: string;
  attendees: string;
  organizationId?: string;
  /** Actual traveler IDs linked to this trip (source of truth for relationships) */
  travelerIds?: string[];
  /** Denormalized traveler display info — synced for shared view access */
  travelers?: Array<{ id: string; name: string; initials: string; email?: string; avatar?: string }>;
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
  archivedAt?: string;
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
  time: string;
  read: boolean;
  type: "info" | "success" | "warning" | "flight" | "landed" | "boarding" | "hotel" | "dining" | "activity" | "transfer";
  tripId?: string;
  /** Where tapping it goes, when the organiser pointed it somewhere */
  eventId?: string;
  date?: string;
  infoId?: string;
  /** In the server's push log, so it comes back on any phone and survives the daily reset */
  logged?: boolean;
  mediaId?: string;
  /** Photo of the person behind it, e.g. who liked your photo */
  avatar?: string;
}
