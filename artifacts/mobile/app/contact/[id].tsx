import React, { useState, useMemo, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
  Platform,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as SMS from "expo-sms";

import { useColors } from "@/hooks/useColors";
import { HallHoursRuler } from "@/components/HallHoursRuler";
import { MonogramTile } from "@/components/MonogramTile";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import {
  getContact,
  deleteContact,
  listContactLogs,
  createBridgeRequest,
  getGrowState,
  listContactTouches,
  createTouch,
  listContactRituals,
  createRitual,
  deleteRitual,
  createInboundVisit,
  type HangLog,
  type Touch,
  type AsyncRitual,
} from "@workspace/api-client-react";
import { useAppContext } from "@/context/AppContext";

function formatLogDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }).toUpperCase();
}

const TIER_LABELS: Record<string, string> = {
  inner_5: "INNER 5",
  sympathy_15: "SYMPATHY 15",
  affinity_50: "AFFINITY 50",
  unranked: "UNRANKED",
};

type TouchType = "voice_memo" | "phone_call" | "video_call" | "letter" | "postcard";
const TOUCH_OPTIONS: Array<{ value: TouchType; label: string; defaultMins: number }> = [
  { value: "voice_memo", label: "Voice memo", defaultMins: 5 },
  { value: "phone_call", label: "Phone call", defaultMins: 30 },
  { value: "video_call", label: "Video call", defaultMins: 30 },
  { value: "letter", label: "Letter", defaultMins: 30 },
  { value: "postcard", label: "Postcard", defaultMins: 10 },
];
const TOUCH_LABEL: Record<TouchType, string> = Object.fromEntries(
  TOUCH_OPTIONS.map((t) => [t.value, t.label]),
) as Record<TouchType, string>;

type Cadence = "weekly" | "biweekly" | "monthly" | "custom";
const CADENCE_OPTIONS: Array<{ value: Cadence; label: string }> = [
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Every 2 wks" },
  { value: "monthly", label: "Monthly" },
  { value: "custom", label: "Custom" },
];

function todayISO(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export default function ContactDetailScreen() {
  const { id, openTouch } = useLocalSearchParams<{ id: string; openTouch?: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { user } = useAppContext();
  const cid = parseInt(id);

  const { data: growState } = useQuery({
    queryKey: ["grow-state"],
    queryFn: () => getGrowState(),
    enabled: !!user?.growEnabled,
  });

  const bridgeMutation = useMutation({
    mutationFn: (city: string) =>
      createBridgeRequest({ contactId: cid, city, autoDraft: true }),
    onSuccess: (b) => {
      queryClient.invalidateQueries({ queryKey: ["bridge-requests"] });
      queryClient.invalidateQueries({ queryKey: ["grow-dashboard"] });
      router.push(`/grow/bridge/${b.id}`);
    },
    onError: () => Alert.alert("Could not start bridge"),
  });

  const [bridgeModalOpen, setBridgeModalOpen] = useState(false);
  const [bridgeCity, setBridgeCity] = useState("");
  const handleAskBridge = () => {
    setBridgeCity(growState?.growCity ?? "");
    setBridgeModalOpen(true);
  };

  const { data: contact, isLoading } = useQuery({
    queryKey: ["contact", id],
    queryFn: () => getContact(cid),
    enabled: !!id,
  });

  const { data: logs } = useQuery({
    queryKey: ["contact-logs", id],
    queryFn: () => listContactLogs(cid),
    enabled: !!id,
  });

  const { data: touches } = useQuery({
    queryKey: ["contact-touches", id],
    queryFn: () => listContactTouches(cid),
    enabled: !!id,
  });

  const { data: rituals } = useQuery({
    queryKey: ["contact-rituals", id],
    queryFn: () => listContactRituals(cid),
    enabled: !!id,
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteContact(cid),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      router.back();
    },
  });

  // ── Touch logging ────────────────────────────────────────────────────────
  const [touchSheet, setTouchSheet] = useState<{ open: boolean; type: TouchType; minutes: string; note: string }>(
    { open: false, type: "phone_call", minutes: "30", note: "" },
  );
  // Honor `openTouch` deep-link param (from a tapped ritual reminder): open
  // the touch sheet preselected to the ritual's type.
  useEffect(() => {
    if (!openTouch) return;
    const opt = TOUCH_OPTIONS.find((o) => o.value === openTouch);
    if (!opt) return;
    setTouchSheet({ open: true, type: opt.value, minutes: String(opt.defaultMins), note: "" });
  }, [openTouch]);
  const touchMutation = useMutation({
    mutationFn: () =>
      createTouch({
        contactId: cid,
        type: touchSheet.type,
        durationMinutes: Math.max(1, parseInt(touchSheet.minutes) || 1),
        note: touchSheet.note.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contact", id] });
      queryClient.invalidateQueries({ queryKey: ["contact-touches", id] });
      queryClient.invalidateQueries({ queryKey: ["contact-rituals", id] });
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTouchSheet({ open: false, type: "phone_call", minutes: "30", note: "" });
    },
    onError: () => Alert.alert("Could not log touch"),
  });

  // ── Ritual mgmt ─────────────────────────────────────────────────────────
  const [ritualSheet, setRitualSheet] = useState<{
    open: boolean;
    type: TouchType;
    cadence: Cadence;
    intervalDays: string;
  }>({ open: false, type: "phone_call", cadence: "weekly", intervalDays: "21" });
  const ritualMutation = useMutation({
    mutationFn: () => {
      if (ritualSheet.cadence === "custom") {
        const n = parseInt(ritualSheet.intervalDays, 10);
        if (!Number.isFinite(n) || n < 1) {
          throw new Error("Interval days must be a positive number");
        }
        return createRitual({
          contactId: cid,
          type: ritualSheet.type,
          cadence: "custom",
          intervalDays: n,
        });
      }
      return createRitual({
        contactId: cid,
        type: ritualSheet.type,
        cadence: ritualSheet.cadence,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contact-rituals", id] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setRitualSheet({ open: false, type: "phone_call", cadence: "weekly", intervalDays: "21" });
    },
    onError: (e: Error) => Alert.alert("Could not create ritual", e?.message ?? ""),
  });
  const ritualDeleteMutation = useMutation({
    mutationFn: (rid: number) => deleteRitual(rid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["contact-rituals", id] }),
  });

  // ── Inbound visit ───────────────────────────────────────────────────────
  const [visitSheet, setVisitSheet] = useState<{ open: boolean; start: string; end: string; note: string }>(
    { open: false, start: todayISO(), end: todayISO(2), note: "" },
  );
  const visitMutation = useMutation({
    mutationFn: () =>
      createInboundVisit({
        contactId: cid,
        startDate: visitSheet.start,
        endDate: visitSheet.end,
        note: visitSheet.note.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inbound-visits"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setVisitSheet({ open: false, start: todayISO(), end: todayISO(2), note: "" });
    },
    onError: () => Alert.alert("Could not save visit"),
  });

  const handleDelete = () => {
    Alert.alert("Remove contact", `Remove ${contact?.name} from your crew?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => deleteMutation.mutate() },
    ]);
  };

  const handleCall = () => {
    if (contact?.phone) Linking.openURL(`tel:${contact.phone}`);
  };

  const handleSMS = async () => {
    if (!contact?.phone) return;
    if (Platform.OS !== "web") {
      try {
        const available = await SMS.isAvailableAsync();
        if (available) {
          await SMS.sendSMSAsync([contact.phone], "");
          return;
        }
      } catch {
        // fall through
      }
    }
    try {
      await Linking.openURL(`sms:${contact.phone}`);
    } catch {
      Alert.alert("Could not open", "Your device couldn't open the messaging app.");
    }
  };

  const handlePlanHang = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({ pathname: "/hang/new", params: { contactId: contact?.id } });
  };

  // Build a unified ledger of hangs + touches sorted descending.
  const ledger = useMemo(() => {
    type Entry =
      | { kind: "hang"; date: string; log: HangLog }
      | { kind: "touch"; date: string; touch: Touch };
    const items: Entry[] = [];
    for (const l of logs ?? []) items.push({ kind: "hang", date: l.occurredAt, log: l });
    for (const t of touches ?? []) items.push({ kind: "touch", date: t.occurredAt, touch: t });
    items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return items;
  }, [logs, touches]);

  if (isLoading || !contact) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  const lastName = contact.name.split(" ").slice(-1)[0] ?? contact.name;
  const heroTitle = `${contact.name.split(" ")[0]} / ${lastName}.`;
  const daysSince = contact.daysSinceLastHang;
  const localityChip =
    contact.locality === "diaspora"
      ? `DIASPORA${contact.timezone ? ` · ${contact.timezone.split("/").pop()}` : ""}`
      : "";

  return (
    <>
      <Stack.Screen
        options={{
          title: contact.name,
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () => (
            <View style={{ flexDirection: "row", gap: 16, marginRight: 4 }}>
              <TouchableOpacity onPress={() => router.push(`/contact/${id}/edit`)}>
                <Text style={[styles.headerLink, { color: colors.terracotta }]}>EDIT</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleDelete}>
                <Text style={[styles.headerLink, { color: colors.stone }]}>DELETE</Text>
              </TouchableOpacity>
            </View>
          ),
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.ink }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroBlock}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <MonogramTile name={contact.name} photoUrl={contact.photoUrl ?? undefined} showPhoto size={64} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrowName, { color: colors.stone }]}>
                {TIER_LABELS[contact.tier] ?? "UNRANKED"}
                {localityChip ? ` · ${localityChip}` : ""}
                {contact.city ? ` · ${contact.city.toUpperCase()}` : ""}
              </Text>
              <Text style={[styles.heroTitle, { color: colors.paper }]}>{heroTitle}</Text>
            </View>
          </View>
          <View style={{ height: 14 }} />
          <HairlineDivider />
        </View>

        <View style={styles.section}>
          <Eyebrow>HALL HOURS</Eyebrow>
          <View style={{ height: 10 }} />
          <HallHoursRuler
            hours={contact.totalHallHours}
            asyncHours={contact.asyncHallHours}
            showLabel
          />
          {daysSince != null && (
            <Text style={[styles.lastHang, { color: colors.stone }]}>
              Last hang · {daysSince} days ago
            </Text>
          )}
          <View style={{ height: 14 }} />
          <DottedDivider />
        </View>

        <View style={styles.actionRow}>
          {contact.phone && (
            <>
              <TouchableOpacity
                style={[styles.actionBtn, { borderColor: colors.ink2 }]}
                onPress={handleSMS}
              >
                <Text style={[styles.actionLabel, { color: colors.paper }]}>MESSAGE</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { borderColor: colors.ink2 }]}
                onPress={handleCall}
              >
                <Text style={[styles.actionLabel, { color: colors.paper }]}>CALL</Text>
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity
            style={[styles.actionBtn, { borderColor: colors.terracotta }]}
            onPress={handlePlanHang}
          >
            <Text style={[styles.actionLabel, { color: colors.terracotta }]}>PLAN HANG →</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.actionRow, { paddingTop: 8 }]}>
          <TouchableOpacity
            style={[styles.actionBtn, { borderColor: colors.paper }]}
            onPress={() => setTouchSheet((s) => ({ ...s, open: true }))}
            testID="log-touch-btn"
          >
            <Text style={[styles.actionLabel, { color: colors.paper }]}>LOG A TOUCH ↘</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, { borderColor: colors.ink2 }]}
            onPress={() => setVisitSheet((s) => ({ ...s, open: true }))}
            testID="in-town-btn"
          >
            <Text style={[styles.actionLabel, { color: colors.paper }]}>IN TOWN ↗</Text>
          </TouchableOpacity>
        </View>

        {/* Standing rituals */}
        <View style={styles.section}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <Eyebrow>STANDING RITUALS</Eyebrow>
            <TouchableOpacity onPress={() => setRitualSheet((s) => ({ ...s, open: true }))}>
              <Text style={[styles.headerLink, { color: colors.terracotta }]}>+ NEW</Text>
            </TouchableOpacity>
          </View>
          <View style={{ height: 8 }} />
          <HairlineDivider />
          <View style={{ height: 8 }} />
          {!rituals || rituals.length === 0 ? (
            <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 13 }}>
              No standing ritual yet. Set a recurring touch and we'll honor the cadence in your drift score.
            </Text>
          ) : (
            rituals.map((r: AsyncRitual) => (
              <View key={r.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.paper, fontFamily: SERIF, fontSize: 14 }}>
                    {r.label ?? `${TOUCH_LABEL[r.type as TouchType]} ${r.cadence}`}
                  </Text>
                  {r.nextDueAt ? (
                    <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 11, marginTop: 2 }}>
                      next · {formatLogDate(r.nextDueAt)}
                    </Text>
                  ) : null}
                </View>
                <TouchableOpacity onPress={() => ritualDeleteMutation.mutate(r.id)}>
                  <Text style={[styles.headerLink, { color: colors.stone }]}>END</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>

        {contact.familyNotes && (
          <Section title="FAMILY">
            <Text style={[styles.bodyText, { color: colors.paper }]}>{contact.familyNotes}</Text>
          </Section>
        )}

        {contact.obsessions && contact.obsessions.length > 0 && (
          <Section title="OBSESSIONS">
            <Text style={[styles.bodyText, { color: colors.paper }]}>
              {contact.obsessions.join(" · ")}
            </Text>
          </Section>
        )}

        {contact.notes && (
          <Section title="NOTES">
            <Text style={[styles.bodyText, { color: colors.paper }]}>{contact.notes}</Text>
          </Section>
        )}

        {contact.howWeMet && (
          <Section title="HOW WE MET">
            <Text style={[styles.bodyText, { color: colors.paper }]}>{contact.howWeMet}</Text>
          </Section>
        )}

        {user?.growEnabled && (
          <View style={[styles.actionRow, { paddingTop: 8 }]}>
            <TouchableOpacity
              style={[styles.actionBtn, { borderColor: colors.paper, flex: 1 }]}
              onPress={handleAskBridge}
              disabled={bridgeMutation.isPending}
            >
              <Text style={[styles.actionLabel, { color: colors.paper }]}>
                {bridgeMutation.isPending
                  ? "DRAFTING…"
                  : `WHO DO YOU KNOW IN ${(growState?.growCity ?? "…").toUpperCase()}? →`}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {ledger.length > 0 && (
          <View style={{ paddingTop: 22 }}>
            <View style={{ paddingHorizontal: 22 }}>
              <Eyebrow>HANG & TOUCH LEDGER</Eyebrow>
              <View style={{ height: 8 }} />
              <HairlineDivider />
            </View>
            {ledger.map((entry) => (
              <View key={`${entry.kind}-${entry.kind === "hang" ? entry.log.id : entry.touch.id}`}>
                {entry.kind === "hang" ? (
                  <View style={styles.logRow}>
                    <Text style={[styles.logDate, { color: colors.stone }]}>
                      {formatLogDate(entry.log.occurredAt)}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Text style={[styles.logTitle, { color: colors.paper }]}>
                          {entry.log.placeName || "Hang"}
                        </Text>
                        <Text
                          style={[
                            styles.weightBadge,
                            { color: colors.terracotta, borderColor: colors.terracotta },
                          ]}
                        >
                          IN PERSON ×1.0
                        </Text>
                      </View>
                      <Text style={[styles.logMeta, { color: colors.stone }]}>
                        {(entry.log.durationMinutes / 60).toFixed(1)}H
                      </Text>
                      {entry.log.activityDescription ? (
                        <Text style={[styles.logNote, { color: colors.paper }]} numberOfLines={2}>
                          "{entry.log.activityDescription}"
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : (
                  <View style={styles.logRow}>
                    <Text style={[styles.logDate, { color: colors.stone }]}>
                      {formatLogDate(entry.touch.occurredAt)}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Text style={[styles.logTitle, { color: colors.paper }]}>
                          {TOUCH_LABEL[entry.touch.type as TouchType] ?? entry.touch.type}
                        </Text>
                        <Text
                          style={[styles.weightBadge, { color: colors.stone, borderColor: colors.ink2 }]}
                        >
                          ASYNC ×{entry.touch.weight.toFixed(2)}
                        </Text>
                      </View>
                      <Text style={[styles.logMeta, { color: colors.stone }]}>
                        {entry.touch.durationMinutes}m · +{entry.touch.hoursAdded.toFixed(2)}h
                      </Text>
                      {entry.touch.note ? (
                        <Text style={[styles.logNote, { color: colors.paper }]} numberOfLines={2}>
                          "{entry.touch.note}"
                        </Text>
                      ) : null}
                    </View>
                  </View>
                )}
                <HairlineDivider />
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* ── Touch sheet ─────────────────────────────────────────────────── */}
      <Modal
        visible={touchSheet.open}
        transparent
        animationType="fade"
        onRequestClose={() => setTouchSheet((s) => ({ ...s, open: false }))}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.ink, borderColor: colors.ink2 }]}>
            <Eyebrow>LOG A TOUCH</Eyebrow>
            <View style={{ height: 12 }} />
            <View style={styles.pillRow}>
              {TOUCH_OPTIONS.map((t) => {
                const active = touchSheet.type === t.value;
                return (
                  <TouchableOpacity
                    key={t.value}
                    onPress={() =>
                      setTouchSheet((s) => ({ ...s, type: t.value, minutes: String(t.defaultMins) }))
                    }
                    style={[
                      styles.pill,
                      { borderColor: active ? colors.terracotta : colors.ink2 },
                    ]}
                    testID={`touch-type-${t.value}`}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        { color: active ? colors.terracotta : colors.paper },
                      ]}
                    >
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={{ height: 14 }} />
            <Eyebrow>MINUTES</Eyebrow>
            <View style={{ height: 4 }} />
            <TextInput
              value={touchSheet.minutes}
              onChangeText={(v) => setTouchSheet((s) => ({ ...s, minutes: v.replace(/[^0-9]/g, "") }))}
              keyboardType="number-pad"
              style={[styles.modalInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 12 }} />
            <Eyebrow>NOTE (OPTIONAL)</Eyebrow>
            <View style={{ height: 4 }} />
            <TextInput
              value={touchSheet.note}
              onChangeText={(v) => setTouchSheet((s) => ({ ...s, note: v }))}
              placeholder="What did you talk about?"
              placeholderTextColor={colors.stone}
              style={[styles.modalInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 18 }} />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 18 }}>
              <TouchableOpacity onPress={() => setTouchSheet((s) => ({ ...s, open: false }))}>
                <Text style={[styles.headerLink, { color: colors.stone }]}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => touchMutation.mutate()}
                disabled={touchMutation.isPending}
                testID="touch-save-btn"
              >
                <Text style={[styles.headerLink, { color: colors.terracotta }]}>
                  {touchMutation.isPending ? "SAVING…" : "LOG →"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Ritual sheet ───────────────────────────────────────────────── */}
      <Modal
        visible={ritualSheet.open}
        transparent
        animationType="fade"
        onRequestClose={() => setRitualSheet((s) => ({ ...s, open: false }))}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.ink, borderColor: colors.ink2 }]}>
            <Eyebrow>STANDING RITUAL</Eyebrow>
            <View style={{ height: 8 }} />
            <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 12, lineHeight: 18 }}>
              Declare a rhythm. We'll quiet the drift alarm as long as you're keeping it.
            </Text>
            <View style={{ height: 12 }} />
            <Eyebrow>TYPE</Eyebrow>
            <View style={{ height: 6 }} />
            <View style={styles.pillRow}>
              {TOUCH_OPTIONS.map((t) => {
                const active = ritualSheet.type === t.value;
                return (
                  <TouchableOpacity
                    key={t.value}
                    onPress={() => setRitualSheet((s) => ({ ...s, type: t.value }))}
                    style={[styles.pill, { borderColor: active ? colors.terracotta : colors.ink2 }]}
                  >
                    <Text style={[styles.pillText, { color: active ? colors.terracotta : colors.paper }]}>
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={{ height: 14 }} />
            <Eyebrow>CADENCE</Eyebrow>
            <View style={{ height: 6 }} />
            <View style={styles.pillRow}>
              {CADENCE_OPTIONS.map((c) => {
                const active = ritualSheet.cadence === c.value;
                return (
                  <TouchableOpacity
                    key={c.value}
                    onPress={() => setRitualSheet((s) => ({ ...s, cadence: c.value }))}
                    style={[styles.pill, { borderColor: active ? colors.terracotta : colors.ink2 }]}
                  >
                    <Text style={[styles.pillText, { color: active ? colors.terracotta : colors.paper }]}>
                      {c.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {ritualSheet.cadence === "custom" && (
              <>
                <View style={{ height: 14 }} />
                <Eyebrow>EVERY (DAYS)</Eyebrow>
                <View style={{ height: 6 }} />
                <TextInput
                  testID="ritual-interval-days"
                  value={ritualSheet.intervalDays}
                  onChangeText={(t) =>
                    setRitualSheet((s) => ({ ...s, intervalDays: t.replace(/[^0-9]/g, "") }))
                  }
                  keyboardType="number-pad"
                  placeholder="21"
                  placeholderTextColor={colors.stone}
                  style={[
                    styles.modalInput,
                    { borderColor: colors.ink2, color: colors.paper },
                  ]}
                />
              </>
            )}
            <View style={{ height: 18 }} />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 18 }}>
              <TouchableOpacity onPress={() => setRitualSheet((s) => ({ ...s, open: false }))}>
                <Text style={[styles.headerLink, { color: colors.stone }]}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => ritualMutation.mutate()} disabled={ritualMutation.isPending}>
                <Text style={[styles.headerLink, { color: colors.terracotta }]}>
                  {ritualMutation.isPending ? "SAVING…" : "DECLARE →"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Visit sheet ────────────────────────────────────────────────── */}
      <Modal
        visible={visitSheet.open}
        transparent
        animationType="fade"
        onRequestClose={() => setVisitSheet((s) => ({ ...s, open: false }))}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.ink, borderColor: colors.ink2 }]}>
            <Eyebrow>{`${contact.name.toUpperCase()} IS IN TOWN`}</Eyebrow>
            <View style={{ height: 8 }} />
            <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 12 }}>
              We'll surface them on your home screen for these dates.
            </Text>
            <View style={{ height: 12 }} />
            <Eyebrow>FROM (YYYY-MM-DD)</Eyebrow>
            <TextInput
              value={visitSheet.start}
              onChangeText={(v) => setVisitSheet((s) => ({ ...s, start: v }))}
              style={[styles.modalInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 8 }} />
            <Eyebrow>TO (YYYY-MM-DD)</Eyebrow>
            <TextInput
              value={visitSheet.end}
              onChangeText={(v) => setVisitSheet((s) => ({ ...s, end: v }))}
              style={[styles.modalInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 8 }} />
            <Eyebrow>NOTE</Eyebrow>
            <TextInput
              value={visitSheet.note}
              onChangeText={(v) => setVisitSheet((s) => ({ ...s, note: v }))}
              placeholder="Free thursday evening?"
              placeholderTextColor={colors.stone}
              style={[styles.modalInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 18 }} />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 18 }}>
              <TouchableOpacity onPress={() => setVisitSheet((s) => ({ ...s, open: false }))}>
                <Text style={[styles.headerLink, { color: colors.stone }]}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => visitMutation.mutate()} disabled={visitMutation.isPending}>
                <Text style={[styles.headerLink, { color: colors.terracotta }]}>
                  {visitMutation.isPending ? "SAVING…" : "PIN →"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Bridge sheet (existing) ────────────────────────────────────── */}
      <Modal
        visible={bridgeModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setBridgeModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.ink, borderColor: colors.ink2 }]}>
            <Eyebrow>WHO DO YOU KNOW IN…</Eyebrow>
            <View style={{ height: 8 }} />
            <Text style={{ color: colors.paper, fontFamily: SERIF_ITALIC, fontSize: 14, lineHeight: 20 }}>
              Name the city you're trying to grow in. We'll draft a short ask.
            </Text>
            <View style={{ height: 14 }} />
            <TextInput
              value={bridgeCity}
              onChangeText={setBridgeCity}
              placeholder="city"
              placeholderTextColor={colors.stone}
              autoFocus
              style={{
                color: colors.paper,
                fontFamily: SERIF,
                fontSize: 18,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.ink2,
                paddingVertical: 8,
              }}
            />
            <View style={{ height: 18 }} />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 18 }}>
              <TouchableOpacity onPress={() => setBridgeModalOpen(false)}>
                <Text style={{ color: colors.stone, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.4 }}>
                  CANCEL
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  const c = bridgeCity.trim();
                  if (!c) return;
                  setBridgeModalOpen(false);
                  bridgeMutation.mutate(c);
                }}
                disabled={!bridgeCity.trim() || bridgeMutation.isPending}
              >
                <Text
                  style={{
                    color: bridgeCity.trim() ? colors.terracotta : colors.stone,
                    fontFamily: INTER_SB,
                    fontSize: 11,
                    letterSpacing: 1.4,
                  }}
                >
                  DRAFT →
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Eyebrow>{title}</Eyebrow>
      <View style={{ height: 8 }} />
      <HairlineDivider />
      <View style={{ height: 10 }} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  headerLink: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  heroBlock: { paddingHorizontal: 22, paddingTop: 22 },
  eyebrowName: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  heroTitle: { fontSize: 30, fontFamily: SERIF, letterSpacing: -0.5, marginTop: 4 },
  section: { paddingHorizontal: 22, paddingTop: 22 },
  bodyText: { fontSize: 15, fontFamily: SERIF, lineHeight: 22 },
  lastHang: { fontSize: 11, fontFamily: SERIF, fontStyle: "italic", marginTop: 8 },
  actionRow: {
    flexDirection: "row",
    paddingHorizontal: 22,
    paddingTop: 18,
    gap: 8,
  },
  actionBtn: { flex: 1, paddingVertical: 14, borderWidth: 1, alignItems: "center" },
  actionLabel: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  logRow: {
    flexDirection: "row",
    paddingHorizontal: 22,
    paddingVertical: 14,
    gap: 14,
  },
  logDate: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, width: 90 },
  logTitle: { fontSize: 15, fontFamily: SERIF, letterSpacing: -0.2 },
  logMeta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 2 },
  logNote: { fontSize: 13, fontFamily: SERIF, fontStyle: "italic", marginTop: 6, lineHeight: 19 },
  weightBadge: {
    fontSize: 8,
    fontFamily: INTER_SB,
    letterSpacing: 1.2,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  pillText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.2 },
  modalInput: {
    fontSize: 15,
    fontFamily: SERIF,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    maxHeight: "90%",
  },
});

