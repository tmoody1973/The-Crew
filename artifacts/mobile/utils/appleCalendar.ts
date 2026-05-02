import { Platform } from "react-native";
import * as Calendar from "expo-calendar";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface AppleCalHang {
  id: number;
  placeName: string | null;
  placeAddress: string | null;
  scheduledAt: string | null;
  durationMinutes: number | null;
  vibe: string | null;
  recapNote: string | null;
}

export type PushResult =
  | { kind: "ok"; eventId: string; updated: boolean }
  | { kind: "no_scheduled_at" }
  | { kind: "permission_denied" }
  | { kind: "no_writable_calendar" }
  | { kind: "unsupported_platform" }
  | { kind: "error"; message: string };

const STORAGE_PREFIX = "apple-cal-event-id:";
const storageKey = (hangId: number) => `${STORAGE_PREFIX}${hangId}`;

async function pickWritableCalendarId(): Promise<string | null> {
  const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const writable = cals.filter((c) => c.allowsModifications);
  if (writable.length === 0) return null;
  // Prefer the user's default if exposed (iOS), otherwise first writable.
  const defaultCal =
    Platform.OS === "ios"
      ? await Calendar.getDefaultCalendarAsync().catch(() => null)
      : null;
  if (defaultCal && writable.some((c) => c.id === defaultCal.id)) {
    return defaultCal.id;
  }
  return writable[0].id;
}

function buildEventDetails(hang: AppleCalHang): Partial<Calendar.Event> {
  const start = new Date(hang.scheduledAt!);
  const end = new Date(
    start.getTime() + (hang.durationMinutes ?? 90) * 60 * 1000,
  );
  return {
    title: hang.placeName ? `Hang at ${hang.placeName}` : "Hang (via The Crew)",
    location: hang.placeAddress ?? undefined,
    notes:
      hang.recapNote ??
      `A hang scheduled via The Crew. Vibe: ${hang.vibe ?? "chill"}.`,
    startDate: start,
    endDate: end,
    timeZone: undefined,
  };
}

// Creates the event in the device calendar, or patches the existing event if
// we've already pushed this hang from this device. Returns a structured
// result so callers can give the user a precise message.
export async function pushHangToAppleCalendar(
  hang: AppleCalHang,
): Promise<PushResult> {
  if (Platform.OS === "web") return { kind: "unsupported_platform" };
  if (!hang.scheduledAt) return { kind: "no_scheduled_at" };

  const perm = await Calendar.requestCalendarPermissionsAsync();
  if (perm.status !== "granted") return { kind: "permission_denied" };

  try {
    const details = buildEventDetails(hang);
    const existingId = await AsyncStorage.getItem(storageKey(hang.id));
    if (existingId) {
      try {
        await Calendar.updateEventAsync(existingId, details);
        return { kind: "ok", eventId: existingId, updated: true };
      } catch {
        // Stale id (event deleted by user, calendar removed, etc.) — fall
        // through and create a fresh event.
        await AsyncStorage.removeItem(storageKey(hang.id));
      }
    }
    const calendarId = await pickWritableCalendarId();
    if (!calendarId) return { kind: "no_writable_calendar" };
    const eventId = await Calendar.createEventAsync(calendarId, details);
    await AsyncStorage.setItem(storageKey(hang.id), eventId);
    return { kind: "ok", eventId, updated: false };
  } catch (err) {
    return {
      kind: "error",
      message: err instanceof Error ? err.message : "Unknown error",
    };
  }
}

// Removes the local mapping. Used when the user cancels a hang so a future
// re-push doesn't try to patch a now-orphan event.
export async function forgetAppleCalendarMapping(hangId: number): Promise<void> {
  await AsyncStorage.removeItem(storageKey(hangId));
}
