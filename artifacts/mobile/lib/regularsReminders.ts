// Local notification helpers for regulars practices.
// Schedules a weekly reminder ~30 minutes before the next session.
// Gracefully no-ops in environments where notifications aren't available
// (Expo Go on iOS for SDK 53+, web, missing permissions).
import { Platform } from "react-native";

let Notifications: typeof import("expo-notifications") | null = null;
try {
  // Lazy require so web/SSR doesn't blow up.
   
  Notifications = require("expo-notifications");
} catch {
  Notifications = null;
}

export async function scheduleRegularsReminder(opts: {
  practiceId: number;
  venueName: string;
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
  timeOfDay: string; // "HH:MM"
}): Promise<string | null> {
  if (!Notifications || Platform.OS === "web") return null;
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return null;

    const [hh = "0", mm = "0"] = opts.timeOfDay.split(":");
    // Compute fire-time as (session - 30 min), correctly rolling weekday
    // back when the lead time crosses midnight (e.g. 00:15 Mon → 23:45 Sun).
    const totalMinutes = parseInt(hh) * 60 + parseInt(mm) - 30;
    let dayOffset = 0;
    let normalized = totalMinutes;
    if (normalized < 0) {
      normalized += 24 * 60;
      dayOffset = -1;
    }
    const hour = Math.floor(normalized / 60);
    const minute = normalized % 60;
    const dayOfWeek = (opts.dayOfWeek + dayOffset + 7) % 7;

    const trigger: import("expo-notifications").NotificationTriggerInput = {
      // expo-notifications uses 1=Sunday for weekday triggers
      weekday: dayOfWeek + 1,
      hour,
      minute,
      repeats: true,
    } as import("expo-notifications").NotificationTriggerInput;

    return await Notifications.scheduleNotificationAsync({
      identifier: `regulars-${opts.practiceId}`,
      content: {
        title: opts.venueName,
        body: "Almost time. Show up. Names will start to repeat.",
        sound: false,
      },
      trigger,
    });
  } catch (err) {
    console.warn("scheduleRegularsReminder failed", err);
    return null;
  }
}

export async function cancelRegularsReminder(practiceId: number): Promise<void> {
  if (!Notifications) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(`regulars-${practiceId}`);
  } catch {
    // ignore — identifier may not exist
  }
}
