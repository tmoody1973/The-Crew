import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import type { CrewWithMembers } from "@workspace/api-client-react";

// Surface a local notification whenever a crew's unread message count goes
// up. Reuses the same expo-notifications plumbing as `useRitualReminders`
// — local-only, since this is a single-user CRM and there's no external
// push fan-out. Tapping the notification deep-links into the crew thread.
//
// Notifications are tagged `crew-msg-<crewId>` so a follow-up bump replaces
// the prior alert instead of stacking duplicates, and a count drop (the
// user opened the thread) cancels the standing reminder.
export function useCrewMessageNotifications(crews: CrewWithMembers[] | undefined) {
  const lastCounts = useRef<Map<number, number>>(new Map());
  const initialized = useRef<boolean>(false);

  useEffect(() => {
    if (Platform.OS === "web") return;
    if (!crews) return;

    (async () => {
      try {
        // First load: prime the map without firing notifications. Otherwise
        // every cold start would alert for every existing unread thread.
        if (!initialized.current) {
          for (const c of crews) {
            lastCounts.current.set(c.id, c.unreadMessageCount ?? 0);
          }
          initialized.current = true;
          return;
        }
        const perm = await Notifications.getPermissionsAsync();
        if (!perm.granted) {
          const req = await Notifications.requestPermissionsAsync();
          if (!req.granted) {
            // Still update the cache so we don't spam-prompt next render.
            for (const c of crews) {
              lastCounts.current.set(c.id, c.unreadMessageCount ?? 0);
            }
            return;
          }
        }
        for (const c of crews) {
          const prev = lastCounts.current.get(c.id) ?? 0;
          const next = c.unreadMessageCount ?? 0;
          const id = `crew-msg-${c.id}`;
          if (next > prev) {
            await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
            await Notifications.scheduleNotificationAsync({
              identifier: id,
              content: {
                title: `${c.name} — ${next} new ${next === 1 ? "message" : "messages"}`,
                body: "Tap to open the crew thread.",
                data: { crewId: c.id, kind: "crew-thread" },
              },
              // Fire shortly so the OS has a chance to display.
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
                seconds: 1,
                repeats: false,
              },
            });
          } else if (next === 0 && prev > 0) {
            await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
          }
          lastCounts.current.set(c.id, next);
        }
      } catch {
        // Best-effort — never break the UI on notification failures.
      }
    })();
  }, [crews]);

  // Deep-link tapped notifications into the relevant crew thread.
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const data = res.notification.request.content.data as
        | { crewId?: number; kind?: string }
        | undefined;
      if (data?.kind === "crew-thread" && data.crewId) {
        router.push(`/crew/${data.crewId}`);
      }
    });
    return () => sub.remove();
  }, []);
}
