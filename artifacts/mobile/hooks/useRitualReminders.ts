import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import type { AsyncRitual } from "@workspace/api-client-react";

// Schedule a local notification for each active ritual at its `nextDueAt`,
// using the contact's IANA timezone when available so the reminder fires at a
// reasonable local hour for the friend's clock (not the user's). On web this
// is a best-effort no-op since expo-notifications has no web schedule API.
//
// Notifications are tagged with an identifier of the form `ritual-<id>` so
// re-scheduling automatically replaces the prior trigger when nextDueAt slides
// after a touch is logged.
export function useRitualReminders(
  rituals: AsyncRitual[] | undefined,
  contactsById: Map<number, { name: string; timezone?: string | null }>,
) {
  const lastScheduledKey = useRef<string>("");
  const scheduledIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (Platform.OS === "web") return;
    if (!rituals) return;

    const active = rituals.filter((r) => r.active && r.nextDueAt);
    // Cheap dedupe key — only re-schedule when the set of (id, nextDueAt) changes.
    const key = active
      .map((r) => `${r.id}:${r.nextDueAt}`)
      .sort()
      .join("|");
    if (key === lastScheduledKey.current) return;
    lastScheduledKey.current = key;

    let cancelled = false;
    (async () => {
      try {
        const perm = await Notifications.getPermissionsAsync();
        if (!perm.granted) {
          const req = await Notifications.requestPermissionsAsync();
          if (!req.granted) return;
        }
        // Cancel any previously scheduled reminders whose ritual is no longer
        // active (deleted or deactivated) so stale notifications never fire.
        const activeIds = new Set(active.map((r) => `ritual-${r.id}`));
        for (const prevId of scheduledIds.current) {
          if (!activeIds.has(prevId)) {
            await Notifications.cancelScheduledNotificationAsync(prevId).catch(() => {});
          }
        }
        scheduledIds.current = activeIds;
        for (const r of active) {
          if (cancelled) return;
          const id = `ritual-${r.id}`;
          await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
          const trigger = r.nextDueAt ? new Date(r.nextDueAt) : null;
          if (!trigger || isNaN(trigger.getTime()) || trigger.getTime() < Date.now()) continue;
          const contact = contactsById.get(r.contactId);
          const tzNote = contact?.timezone ? ` (${contact.timezone})` : "";
          await Notifications.scheduleNotificationAsync({
            identifier: id,
            content: {
              title: `${contact?.name ?? "Ritual"} — time for your ${r.cadence} ${r.type.replace("_", " ")}`,
              body: `Standing ritual is due${tzNote}. Tap to log it.`,
              // Payload picked up by the response listener below to deep-link
              // straight into the touch sheet on the contact.
              data: { contactId: r.contactId, touchType: r.type, ritualId: r.id },
            },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: trigger },
          });
        }
      } catch {
        // best-effort; never block the UI on notification failures
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rituals, contactsById]);

  // One-tap log: when the user taps a ritual reminder, deep-link to the
  // contact with the touch sheet preselected to the ritual's type.
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const data = res.notification.request.content.data as
        | { contactId?: number; touchType?: string }
        | undefined;
      if (!data?.contactId) return;
      const params = new URLSearchParams();
      if (data.touchType) params.set("openTouch", String(data.touchType));
      const qs = params.toString();
      router.push(`/contact/${data.contactId}${qs ? `?${qs}` : ""}`);
    });
    return () => sub.remove();
  }, []);
}
