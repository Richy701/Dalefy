// Public links must stay on the app-link domain regardless of the API host.
export function publicTripLink(tripId: string): string {
  return `https://dalefy.app/shared/${encodeURIComponent(tripId)}`;
}
