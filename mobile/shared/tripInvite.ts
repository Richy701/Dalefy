export type TripInvite = { kind: "link" | "pin"; value: string };

/** An invite may be copied with the surrounding share message. Never truncate arbitrary clipboard text to a PIN. */
export function parseTripInvite(text: string): TripInvite | null {
  const id = text.match(/(?:^|\/)shared\/([A-Za-z0-9_-]+)(?=$|[\s?#/.,!;)])/i)?.[1];
  if (id) return { kind: "link", value: id };
  const pin = text.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z0-9]{4,6}$/.test(pin) ? { kind: "pin", value: pin } : null;
}
