import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import type { CrewDetail } from "@workspace/api-client-react";

// Quiet hours: never fire reminders between 22:00 and 08:00 local time.
// If a calculated trigger lands inside the window, defer to 08:30 the same
// (or next) morning. Mirrors the gentle, low-noise tone of the rest of the
// app — drift cards, ritual reminders, etc. — which never blast at night.
const QUIET_START_HOUR = 22;
const QUIET_END_HOUR = 8;

function shiftOutOfQuietHours(date: Date): Date {
  const out = new Date(date);
  const hour = out.getHours();
  if (hour >= QUIET_START_HOUR) {
    // Late evening — defer to 08:30 next morning.
    out.setDate(out.getDate() + 1);
    out.setHours(QUIET_END_HOUR, 30, 0, 0);
  } else if (hour < QUIET_END_HOUR) {
    // Early hours — defer to 08:30 same morning.
    out.setHours(QUIET_END_HOUR, 30, 0, 0);
  }
  return out;
}

type ScheduledReminder = {
  id: string;
  trigger: Date;
  title: string;
  body: string;
  data: Record<string, unknown>;
};

function buildReminders(crews: CrewDetail[]): ScheduledReminder[] {
  const now = Date.now();
  const reminders: ScheduledReminder[] = [];

  for (const crew of crews) {
    for (const session of crew.sessions ?? []) {
      if (session.status !== "scheduled") continue;
      if (!session.scheduledFor) continue;
      const sessionAt = new Date(session.scheduledFor);
      if (isNaN(sessionAt.getTime())) continue;
      if (sessionAt.getTime() < now) continue;

      const dateLabel = sessionAt.toLocaleDateString(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
      });
      const hostLabel = session.hostContactName
        ? `${session.hostContactName}'s turn`
        : "Your turn";

      // 3 days out — gentle heads up.
      const t3 = shiftOutOfQuietHours(
        new Date(sessionAt.getTime() - 3 * 24 * 60 * 60 * 1000),
      );
      if (t3.getTime() > now) {
        reminders.push({
          id: `crew-host-3d-${session.id}`,
          trigger: t3,
          title: `${crew.name} — ${hostLabel} on ${dateLabel}`,
          body: "3 days out. Lock the plan when you're ready.",
          data: {
            kind: "crew-host-reminder",
            crewId: crew.id,
            sessionId: session.id,
            stage: "t3",
          },
        });
      }

      // 1 day out — last chance to confirm details.
      const t1 = shiftOutOfQuietHours(
        new Date(sessionAt.getTime() - 1 * 24 * 60 * 60 * 1000),
      );
      if (t1.getTime() > now) {
        reminders.push({
          id: `crew-host-1d-${session.id}`,
          trigger: t1,
          title: `${crew.name} — ${hostLabel} tomorrow`,
          body: "Tap to send invites or pass the turn.",
          data: {
            kind: "crew-host-reminder",
            crewId: crew.id,
            sessionId: session.id,
            stage: "t1",
          },
        });
      }
    }
  }

  return reminders;
}

// Schedules local push notifications at T-3 days and T-1 day before each
// scheduled crew session. The 1-day reminder doubles as the "send invites or
// pass the turn" prompt — tapping it deep-links into the crew detail screen,
// which surfaces the in-app prompt banner when within 24h.
//
// Identifiers (`crew-host-3d-<sessionId>`, `crew-host-1d-<sessionId>`) ensure
// re-running this hook simply replaces prior triggers; cancelled or skipped
// sessions disappear from the active set on the next render and their
// notifications are torn down.
export function useCrewHostReminders(crews: CrewDetail[] | undefined) {
  const lastKey = useRef<string>("");
  const scheduledIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (Platform.OS === "web") return;
    if (!crews) return;

    const reminders = buildReminders(crews);
    const key = reminders
      .map((r) => `${r.id}:${r.trigger.toISOString()}`)
      .sort()
      .join("|");
    if (key === lastKey.current) return;
    lastKey.current = key;

    let cancelled = false;
    (async () => {
      try {
        const perm = await Notifications.getPermissionsAsync();
        if (!perm.granted) {
          const req = await Notifications.requestPermissionsAsync();
          if (!req.granted) return;
        }

        // Cancel reminders that no longer correspond to an active session
        // (skipped, completed, deleted, or rescheduled).
        const activeIds = new Set(reminders.map((r) => r.id));
        for (const prev of scheduledIds.current) {
          if (!activeIds.has(prev)) {
            await Notifications.cancelScheduledNotificationAsync(prev).catch(() => {});
          }
        }
        scheduledIds.current = activeIds;

        for (const r of reminders) {
          if (cancelled) return;
          await Notifications.cancelScheduledNotificationAsync(r.id).catch(() => {});
          await Notifications.scheduleNotificationAsync({
            identifier: r.id,
            content: { title: r.title, body: r.body, data: r.data },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: r.trigger,
            },
          });
        }
      } catch {
        // Best-effort — never block UI on notification failures.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [crews]);

  // Tapping a host reminder deep-links into the crew detail screen.
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const data = res.notification.request.content.data as
        | { kind?: string; crewId?: number }
        | undefined;
      if (data?.kind === "crew-host-reminder" && data.crewId) {
        router.push(`/crew/${data.crewId}`);
      }
    });
    return () => sub.remove();
  }, []);
}
