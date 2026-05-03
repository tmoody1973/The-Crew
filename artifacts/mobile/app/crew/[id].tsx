import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  TextInput,
  RefreshControl,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";
import {
  getCrew,
  getCrewAggregates,
  getHang,
  scheduleCrewSession,
  completeCrewSession,
  removeCrewMember,
  updateCrewMember,
  deleteCrew,
  addCrewMember,
  listContacts,
  listCrewMessages,
  postCrewMessage,
  markCrewThreadRead,
  setCrewMessageSeen,
  customFetch,
  type CrewDetail,
  type CrewMember,
  type CrewSession,
  type CrewMessage,
  type CrewAggregates,
  type CrewMemberAttendance,
  type Contact,
} from "@workspace/api-client-react";
import { MonogramTile } from "@/components/MonogramTile";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { PrintHeader } from "@/components/PrintHeader";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";

const CADENCE_LABEL: Record<string, string> = {
  weekly: "WEEKLY",
  biweekly: "BIWEEKLY",
  monthly: "MONTHLY",
  ad_hoc: "AD HOC",
};

const HOST_POLICY_LABEL: Record<string, string> = {
  rotating: "ROTATING HOST",
  fixed: "FIXED HOST",
  none: "NO HOST",
};

const SESSION_STATUS_GLYPH: Record<string, string> = {
  suggested: "◇",
  scheduled: "→",
  completed: "◆",
  skipped: "✕",
};

function formatDate(d: string | Date | null | undefined): string {
  if (!d) return "TBD";
  return new Date(d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).toUpperCase();
}

function formatRelativeDate(d: string | Date | null | undefined): string {
  if (!d) return "NEVER";
  const then = new Date(d).getTime();
  const days = Math.floor((Date.now() - then) / (24 * 60 * 60 * 1000));
  if (days <= 0) return "TODAY";
  if (days === 1) return "1 DAY AGO";
  if (days < 30) return `${days} DAYS AGO`;
  const months = Math.floor(days / 30);
  if (months === 1) return "1 MO AGO";
  if (months < 12) return `${months} MOS AGO`;
  const years = Math.floor(days / 365);
  return years === 1 ? "1 YR AGO" : `${years} YRS AGO`;
}

function formatDateTime(d: string | Date | null | undefined): string {
  if (!d) return "TBD";
  const date = new Date(d);
  return (
    date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).toUpperCase() +
    " · " +
    date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase()
  );
}

// Sparse, low-key sparkline for the crew detail page. Mirrors the
// HallHoursRuler aesthetic — a thin baseline with 12 monthly bars and a
// dotted line marking the cadence target. Bars at/over target use the
// terracotta accent; under-target bars stay stone so the eye reads the
// quiet months without judging them.
function CrewSparkline({ aggregates }: { aggregates: CrewAggregates }) {
  const colors = useColors();
  const buckets = aggregates.sparkline;
  const target = aggregates.monthlyTarget;
  const max = Math.max(target, ...buckets.map((b) => b.sessionsHeld), 1);
  const trackHeight = 40;
  return (
    <View>
      <View style={[sparkStyles.track, { height: trackHeight, borderBottomColor: colors.ink2 }]}>
        {target > 0 ? (
          <View
            style={[
              sparkStyles.targetLine,
              {
                bottom: (target / max) * trackHeight,
                borderTopColor: colors.stone,
              },
            ]}
          />
        ) : null}
        <View style={sparkStyles.barsRow}>
          {buckets.map((b, i) => {
            const pct = b.sessionsHeld / max;
            const meets = target > 0 && b.sessionsHeld >= Math.floor(target);
            return (
              <View key={b.month} style={sparkStyles.barCell}>
                <View
                  style={[
                    sparkStyles.bar,
                    {
                      height: Math.max(pct * trackHeight, b.sessionsHeld > 0 ? 2 : 0),
                      backgroundColor: meets
                        ? colors.terracotta
                        : b.sessionsHeld > 0
                          ? colors.stone
                          : "transparent",
                    },
                  ]}
                />
              </View>
            );
          })}
        </View>
      </View>
      <View style={sparkStyles.labelRow}>
        {buckets.map((b, i) => {
          // Only label every 3rd month to keep it readable on narrow screens.
          const show = i % 3 === 0 || i === buckets.length - 1;
          return (
            <View key={b.month} style={sparkStyles.labelCell}>
              {show ? (
                <Text style={[sparkStyles.label, { color: colors.stone }]}>
                  {b.month.slice(5)}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const sparkStyles = StyleSheet.create({
  track: {
    position: "relative",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  targetLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderStyle: "dashed",
  },
  barsRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: "100%",
    gap: 4,
  },
  barCell: { flex: 1, alignItems: "stretch", justifyContent: "flex-end" },
  bar: { width: "100%" },
  labelRow: {
    flexDirection: "row",
    marginTop: 4,
    gap: 4,
  },
  labelCell: { flex: 1, alignItems: "flex-start" },
  label: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 0.6 },
});

export default function CrewDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const topPad = Platform.OS === "web" ? 32 : insets.top;

  const [showAttendance, setShowAttendance] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [attendees, setAttendees] = useState<number[]>([]);
  const [recapNote, setRecapNote] = useState("");
  const [showAddMember, setShowAddMember] = useState(false);
  const [messageDraft, setMessageDraft] = useState("");
  const [draftAuthorContactId, setDraftAuthorContactId] = useState<number | null>(null);
  const [showAuthorPicker, setShowAuthorPicker] = useState(false);

  const {
    data: crew,
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["crew", id],
    queryFn: () => getCrew(parseInt(id)),
    enabled: !!id,
  });

  const {
    data: aggregates,
    refetch: refetchAggregates,
  } = useQuery({
    queryKey: ["crew-aggregates", id],
    queryFn: () => getCrewAggregates(parseInt(id)),
    enabled: !!id,
  });

  useFocusEffect(
    useCallback(() => {
      refetch();
      refetchAggregates();
    }, [refetch, refetchAggregates]),
  );

  const { data: contactsData } = useQuery({
    queryKey: ["contacts"],
    queryFn: () => listContacts(),
    enabled: showAddMember,
  });

  const scheduleM = useMutation({
    mutationFn: (body: { scheduledFor: string; hostContactId?: number }) =>
      scheduleCrewSession(parseInt(id), body),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["crew", id] });
      queryClient.invalidateQueries({ queryKey: ["hangs"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.push(`/hang/${result.hangId}`);
    },
    onError: () => Alert.alert("Error", "Could not schedule session"),
  });

  const completeM = useMutation({
    mutationFn: (body: { attendeeContactIds: number[]; note?: string }) =>
      completeCrewSession(parseInt(id), activeSessionId!, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crew", id] });
      queryClient.invalidateQueries({ queryKey: ["crew-aggregates", id] });
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowAttendance(false);
      setActiveSessionId(null);
      setAttendees([]);
      setRecapNote("");
    },
    onError: () => Alert.alert("Error", "Could not complete session"),
  });

  const removeMemberM = useMutation({
    mutationFn: (memberId: number) => removeCrewMember(parseInt(id), memberId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crew", id] });
      queryClient.invalidateQueries({ queryKey: ["crew-aggregates", id] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
  });

  const pauseMemberM = useMutation({
    mutationFn: ({ memberId, paused }: { memberId: number; paused: boolean }) =>
      updateCrewMember(parseInt(id), memberId, { paused }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crew", id] });
      queryClient.invalidateQueries({ queryKey: ["crew-aggregates", id] });
    },
  });

  const messagesQuery = useQuery({
    queryKey: ["crew-messages", id],
    queryFn: () => listCrewMessages(parseInt(id)),
    enabled: !!id,
  });

  const markReadM = useMutation({
    mutationFn: () => markCrewThreadRead(parseInt(id)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crews"] });
    },
  });

  // Mark the thread read whenever the screen is focused and there are
  // messages to acknowledge. This clears the home-screen badge.
  useFocusEffect(
    useCallback(() => {
      if ((messagesQuery.data?.messages?.length ?? 0) > 0) {
        markReadM.mutate();
      }
      // Refresh whenever we land on the screen so a friend's relayed
      // "running late" arrives without a manual pull.
      messagesQuery.refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [messagesQuery.data?.messages?.length, id]),
  );

  const setSeenM = useMutation({
    mutationFn: ({
      messageId,
      contactId,
      seen,
    }: {
      messageId: number;
      contactId: number;
      seen: boolean;
    }) => setCrewMessageSeen(parseInt(id), messageId, { contactId, seen }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crew-messages", id] });
    },
  });

  const postMessageM = useMutation({
    mutationFn: (body: { body: string; authorContactId?: number | null }) =>
      postCrewMessage(parseInt(id), body),
    onSuccess: () => {
      setMessageDraft("");
      setDraftAuthorContactId(null);
      setShowAuthorPicker(false);
      queryClient.invalidateQueries({ queryKey: ["crew-messages", id] });
      queryClient.invalidateQueries({ queryKey: ["crews"] });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    onError: () => Alert.alert("Couldn't post", "Try again in a moment."),
  });

  const addMemberM = useMutation({
    mutationFn: (contactId: number) =>
      addCrewMember(parseInt(id), { contactId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crew", id] });
      queryClient.invalidateQueries({ queryKey: ["crew-aggregates", id] });
      setShowAddMember(false);
    },
  });

  const deleteCrewM = useMutation({
    mutationFn: () => deleteCrew(parseInt(id)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crews"] });
      router.back();
    },
  });

  const handleScheduleNext = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const next = crew?.nextSession;
    const suggestedDate = next?.suggestedDate ? new Date(next.suggestedDate) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    Alert.alert(
      "Schedule next session",
      `Suggested: ${formatDate(suggestedDate)}\nProposed host: ${next?.proposedHostContactName ?? "none"}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Schedule",
          onPress: () => {
            scheduleM.mutate({
              scheduledFor: suggestedDate.toISOString(),
              hostContactId: next?.proposedHostContactId ?? undefined,
            });
          },
        },
      ],
    );
  }, [crew, scheduleM]);

  const handleOpenAttendance = useCallback(
    async (session: CrewSession) => {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setActiveSessionId(session.id);
      const memberIds = (crew?.members ?? [])
        .filter((m) => !m.pausedAt)
        .map((m) => m.contactId);
      setAttendees(memberIds);
      setShowAttendance(true);
    },
    [crew],
  );

  const handleRemoveMember = useCallback(
    async (member: CrewMember) => {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      Alert.alert(
        `Remove ${member.contactName}?`,
        "They'll be quietly removed from the host queue and future sessions. No notification is sent.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Remove",
            style: "destructive",
            onPress: () => removeMemberM.mutate(member.id),
          },
        ],
      );
    },
    [removeMemberM],
  );

  const handleDeleteCrew = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      "Delete crew?",
      "This removes the crew and all its session history. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => deleteCrewM.mutate() },
      ],
    );
  }, [deleteCrewM]);

  // ── Host-reminder surface (must run before any early returns to keep
  // hook ordering stable across renders). The values fall back to safe
  // defaults when `crew` is still loading.
  const upcomingScheduled = (crew?.sessions ?? [])
    .filter(
      (s) =>
        s.status === "scheduled" &&
        s.scheduledFor &&
        new Date(s.scheduledFor).getTime() > Date.now(),
    )
    .sort(
      (a, b) =>
        new Date(a.scheduledFor!).getTime() -
        new Date(b.scheduledFor!).getTime(),
    )[0];
  const upcomingMs = upcomingScheduled?.scheduledFor
    ? new Date(upcomingScheduled.scheduledFor).getTime() - Date.now()
    : null;
  const within3Days = upcomingMs != null && upcomingMs <= 3 * 24 * 60 * 60 * 1000;
  const within24h = upcomingMs != null && upcomingMs <= 24 * 60 * 60 * 1000;

  const upcomingHangId = upcomingScheduled?.hangId ?? null;
  const upcomingHangQuery = useQuery({
    queryKey: ["hang", upcomingHangId],
    queryFn: () => getHang(upcomingHangId as number),
    enabled: !!upcomingHangId && within24h,
  });
  const draftedInvites =
    (upcomingHangQuery.data?.invitations ?? []).filter(
      (inv) => inv.status === "drafted",
    ).length;
  const invitesNotSent = within24h && draftedInvites > 0;

  const skipUpcomingM = useMutation({
    mutationFn: async () => {
      if (!upcomingScheduled) return;
      await customFetch(
        `/crews/${parseInt(id)}/sessions/${upcomingScheduled.id}/skip`,
        { method: "POST" },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crew", id] });
      queryClient.invalidateQueries({ queryKey: ["crews"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    onError: () => Alert.alert("Error", "Could not pass the turn."),
  });

  const handlePassTurn = useCallback(() => {
    Alert.alert(
      "Pass this turn?",
      "The session will be skipped and the next eligible member moves to the front of the host queue.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Pass turn",
          style: "destructive",
          onPress: () => skipUpcomingM.mutate(),
        },
      ],
    );
  }, [skipUpcomingM]);

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} style={{ marginTop: 80 }} />
      </View>
    );
  }

  if (!crew) {
    return (
      <View style={[styles.container, { backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" }]}>
        <Text style={{ color: colors.stone, fontFamily: SERIF }}>Crew not found.</Text>
      </View>
    );
  }

  const activeMembers = crew.members.filter((m) => !m.pausedAt);
  const pausedMembers = crew.members.filter((m) => !!m.pausedAt);
  const recentSessions = (crew.sessions ?? []).slice(0, 8);
  const nextHostName = crew.nextSession?.proposedHostContactName;
  const nextDate = crew.nextSession?.suggestedDate;

  const upcomingHostLabel = upcomingScheduled?.hostContactName
    ? `${upcomingScheduled.hostContactName.toUpperCase()}'S TURN`
    : "YOUR TURN TO HOST";

  const existingMemberContactIds = new Set(crew.members.map((m) => m.contactId));
  const addableCandidates = ((contactsData ?? []) as Contact[]).filter(
    (c) => !existingMemberContactIds.has(c.id),
  );

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 />
        </View>

        <PrintHeader
          title={crew.name}
          eyebrow={`${CADENCE_LABEL[crew.cadence] ?? crew.cadence} · ${HOST_POLICY_LABEL[crew.hostPolicy] ?? crew.hostPolicy}`}
          meta={`${activeMembers.length} members · ${(crew.sessions ?? []).filter((s) => s.status === "completed").length} sessions`}
          right={
            <TouchableOpacity onPress={() => router.back()} hitSlop={8}>
              <Text style={[styles.backGlyph, { color: colors.stone }]}>←</Text>
            </TouchableOpacity>
          }
        />

        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                refetch();
                refetchAggregates();
              }}
              tintColor={colors.terracotta}
            />
          }
        >
          {/* Next session card */}
          <View style={[styles.nextCard, { borderColor: colors.terracotta, backgroundColor: colors.ink2 }]}>
            <Eyebrow color={colors.terracotta}>NEXT SESSION</Eyebrow>
            <View style={{ height: 6 }} />
            <Text style={[styles.nextDate, { color: colors.paper }]}>
              {nextDate ? formatDate(nextDate) : "Not scheduled"}
            </Text>
            {nextHostName ? (
              <Text style={[styles.nextHost, { color: colors.stone }]}>HOST: {nextHostName.toUpperCase()}</Text>
            ) : null}
            <View style={{ height: 14 }} />
            <TouchableOpacity
              style={[styles.scheduleBtn, { borderColor: colors.terracotta }]}
              onPress={handleScheduleNext}
              disabled={scheduleM.isPending}
            >
              {scheduleM.isPending ? (
                <ActivityIndicator color={colors.terracotta} />
              ) : (
                <Text style={[styles.scheduleBtnText, { color: colors.terracotta }]}>SCHEDULE SESSION →</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Host reminder — surfaces 3 days out, escalates within 24h to a
              "send invites or pass turn" prompt if invitations are still
              drafted. Mirrors the local push notifications scheduled by
              `useCrewHostReminders`. */}
          {upcomingScheduled && within3Days ? (
            <View
              style={[
                styles.reminderCard,
                {
                  borderColor: within24h ? colors.terracotta : colors.ink2,
                  backgroundColor: colors.ink2,
                },
              ]}
            >
              <Eyebrow color={colors.terracotta}>
                {within24h ? "TOMORROW · HOST REMINDER" : "HOST REMINDER"}
              </Eyebrow>
              <View style={{ height: 6 }} />
              <Text style={[styles.reminderTitle, { color: colors.paper }]}>
                {upcomingHostLabel} ON {formatDate(upcomingScheduled.scheduledFor)}
              </Text>
              {invitesNotSent ? (
                <>
                  <View style={{ height: 6 }} />
                  <Text style={[styles.reminderBody, { color: colors.stone }]}>
                    {draftedInvites} invite{draftedInvites === 1 ? "" : "s"} still
                    in draft. Send them — or pass the turn so the next host can
                    pick it up.
                  </Text>
                  <View style={{ height: 12 }} />
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <TouchableOpacity
                      style={[
                        styles.reminderPrimaryBtn,
                        { backgroundColor: colors.terracotta },
                      ]}
                      onPress={() => {
                        if (upcomingScheduled.hangId) {
                          router.push(`/hang/${upcomingScheduled.hangId}`);
                        }
                      }}
                    >
                      <Text
                        style={[styles.reminderPrimaryBtnText, { color: colors.paper }]}
                      >
                        SEND INVITES →
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.reminderSecondaryBtn, { borderColor: colors.stone }]}
                      onPress={handlePassTurn}
                      disabled={skipUpcomingM.isPending}
                    >
                      {skipUpcomingM.isPending ? (
                        <ActivityIndicator color={colors.stone} />
                      ) : (
                        <Text
                          style={[styles.reminderSecondaryBtnText, { color: colors.stone }]}
                        >
                          PASS TURN
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <>
                  <View style={{ height: 6 }} />
                  <Text style={[styles.reminderBody, { color: colors.stone }]}>
                    {within24h
                      ? "All invites are out — be the host you'd want to come hang with."
                      : "A few days out. Confirm the venue, ping the crew if anything's changed."}
                  </Text>
                  {upcomingScheduled.hangId ? (
                    <>
                      <View style={{ height: 12 }} />
                      <TouchableOpacity
                        onPress={() => router.push(`/hang/${upcomingScheduled.hangId}`)}
                      >
                        <Text
                          style={[styles.reminderSecondaryBtnText, { color: colors.terracotta }]}
                        >
                          OPEN SESSION →
                        </Text>
                      </TouchableOpacity>
                    </>
                  ) : null}
                </>
              )}
            </View>
          ) : null}

          <HairlineDivider />

          {/* Pattern over time — 12-month sparkline of sessions held vs the
              cadence target. Tracked, not gamified: no leaderboard, no
              shaming. Just a quiet read on whether the crew is fading. */}
          {aggregates ? (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Eyebrow>PATTERN — LAST 12 MONTHS</Eyebrow>
                {aggregates.currentStreakMonths > 0 ? (
                  <Text style={[styles.sectionAction, { color: colors.terracotta }]}>
                    {aggregates.currentStreakMonths}-MO STREAK
                  </Text>
                ) : null}
              </View>
              <View style={{ height: 10 }} />
              <CrewSparkline aggregates={aggregates} />
              <View style={{ height: 8 }} />
              <Text style={[styles.patternMeta, { color: colors.stone }]}>
                {aggregates.totalCompletedSessions} TOTAL SESSIONS
                {aggregates.monthlyTarget > 0
                  ? ` · TARGET ${
                      aggregates.monthlyTarget >= 1
                        ? Math.round(aggregates.monthlyTarget)
                        : aggregates.monthlyTarget.toFixed(1)
                    }/MO`
                  : " · NO CADENCE TARGET"}
              </Text>
            </View>
          ) : null}

          {aggregates ? <HairlineDivider /> : null}

          {/* Members */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Eyebrow>MEMBERS ({activeMembers.length})</Eyebrow>
              <TouchableOpacity onPress={() => setShowAddMember(true)} hitSlop={8}>
                <Text style={[styles.sectionAction, { color: colors.terracotta }]}>+ ADD</Text>
              </TouchableOpacity>
            </View>
            <View style={{ height: 6 }} />
            {activeMembers.length === 0 && pausedMembers.length === 0 ? (
              <View style={styles.membersEmpty} testID="crew-members-empty">
                <Text style={[styles.membersEmptyTitle, { color: colors.paper }]}>
                  Just you so far.
                </Text>
                <Text style={[styles.membersEmptyText, { color: colors.stone }]}>
                  Add a few close contacts to start a host rotation and track who shows up.
                </Text>
                <View style={{ height: 14 }} />
                <TouchableOpacity
                  style={[styles.membersEmptyBtn, { borderColor: colors.terracotta }]}
                  onPress={() => setShowAddMember(true)}
                  testID="crew-members-empty-add"
                >
                  <Text style={[styles.membersEmptyBtnText, { color: colors.terracotta }]}>
                    ADD MEMBERS →
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {activeMembers.map((m, idx) => (
              <React.Fragment key={m.id}>
                {idx > 0 ? <HairlineDivider /> : null}
                <View style={styles.memberRow}>
                  <MonogramTile name={m.contactName} size={36} accent={false} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.memberName, { color: colors.paper }]}>{m.contactName}</Text>
                    {m.isHostEligible ? (
                      <Text style={[styles.memberMeta, { color: colors.stone }]}>HOST ELIGIBLE · #{m.hostOrder + 1} IN QUEUE</Text>
                    ) : (
                      <Text style={[styles.memberMeta, { color: colors.stone }]}>NOT IN HOST ROTATION</Text>
                    )}
                  </View>
                  <TouchableOpacity
                    onPress={() => handleRemoveMember(m)}
                    hitSlop={8}
                    style={{ paddingLeft: 8 }}
                  >
                    <Text style={[styles.removeGlyph, { color: colors.stone }]}>×</Text>
                  </TouchableOpacity>
                </View>
              </React.Fragment>
            ))}
            {pausedMembers.length > 0 ? (
              <>
                <View style={{ height: 14 }} />
                <Eyebrow color={colors.stone}>PAUSED ({pausedMembers.length})</Eyebrow>
                <View style={{ height: 6 }} />
                {pausedMembers.map((m, idx) => (
                  <React.Fragment key={m.id}>
                    {idx > 0 ? <HairlineDivider /> : null}
                    <View style={styles.memberRow}>
                      <MonogramTile name={m.contactName} size={36} accent={false} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.memberName, { color: colors.stone }]}>{m.contactName}</Text>
                        <Text style={[styles.memberMeta, { color: colors.stone }]}>PAUSED</Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => pauseMemberM.mutate({ memberId: m.id, paused: false })}
                        hitSlop={8}
                      >
                        <Text style={[styles.memberMeta, { color: colors.terracotta }]}>RESTORE</Text>
                      </TouchableOpacity>
                    </View>
                  </React.Fragment>
                ))}
              </>
            ) : null}
          </View>

          <HairlineDivider />

          {/* Per-member attendance — last attended date and a hairline
              attendance ratio. A 1:1 nudge appears for anyone drifting
              under 50% over the trailing window (≥3 eligible sessions),
              so a single missed session never trips the prompt. */}
          {aggregates && aggregates.memberAttendance.length > 0 ? (
            <>
              <View style={styles.section}>
                <Eyebrow>ATTENDANCE</Eyebrow>
                <View style={{ height: 8 }} />
                {aggregates.memberAttendance.map(
                  (a: CrewMemberAttendance, idx: number) => {
                    const ratePct =
                      a.attendanceRate != null
                        ? Math.round(a.attendanceRate * 100)
                        : null;
                    return (
                      <React.Fragment key={a.memberId}>
                        {idx > 0 ? <HairlineDivider /> : null}
                        <View style={styles.attendanceRow}>
                          <MonogramTile
                            name={a.contactName}
                            size={32}
                            accent={a.lowAttendance}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.memberName, { color: colors.paper }]}>
                              {a.contactName}
                            </Text>
                            <Text style={[styles.memberMeta, { color: colors.stone }]}>
                              LAST {formatRelativeDate(a.lastAttendedAt)}
                              {a.eligibleSessions > 0
                                ? ` · ${a.attendedSessions}/${a.eligibleSessions}`
                                : ""}
                            </Text>
                            {a.lowAttendance ? (
                              <Text
                                style={[
                                  styles.attendanceNudge,
                                  { color: colors.terracotta },
                                ]}
                              >
                                Drifting — maybe a 1:1 check-in?
                              </Text>
                            ) : null}
                          </View>
                          {ratePct != null ? (
                            <Text
                              style={[
                                styles.attendancePct,
                                {
                                  color: a.lowAttendance
                                    ? colors.terracotta
                                    : colors.paper,
                                },
                              ]}
                            >
                              {ratePct}%
                            </Text>
                          ) : (
                            <Text style={[styles.attendancePct, { color: colors.stone }]}>
                              —
                            </Text>
                          )}
                        </View>
                      </React.Fragment>
                    );
                  },
                )}
              </View>
              <HairlineDivider />
            </>
          ) : null}

          {/* Add member picker */}
          {showAddMember ? (
            <View style={styles.section}>
              <Eyebrow color={colors.stone}>ADD MEMBER</Eyebrow>
              <View style={{ height: 8 }} />
              {addableCandidates.length === 0 ? (
                <Text style={[styles.emptyText, { color: colors.stone }]}>No contacts to add.</Text>
              ) : (
                addableCandidates.slice(0, 20).map((c, idx) => (
                  <React.Fragment key={c.id}>
                    {idx > 0 ? <HairlineDivider /> : null}
                    <TouchableOpacity
                      style={styles.memberRow}
                      onPress={() => addMemberM.mutate(c.id)}
                      disabled={addMemberM.isPending}
                    >
                      <MonogramTile name={c.name} size={32} accent={false} />
                      <Text style={[styles.memberName, { color: colors.paper }]}>{c.name}</Text>
                      <Text style={[styles.memberMeta, { color: colors.terracotta }]}>ADD +</Text>
                    </TouchableOpacity>
                  </React.Fragment>
                ))
              )}
              <View style={{ height: 10 }} />
              <TouchableOpacity onPress={() => setShowAddMember(false)}>
                <Text style={[styles.memberMeta, { color: colors.stone }]}>CANCEL</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Crew thread (chat) */}
          <View style={styles.section}>
            <Eyebrow>THREAD</Eyebrow>
            <View style={{ height: 8 }} />
            {(() => {
              const messages = messagesQuery.data?.messages ?? [];
              const lastReadAt = messagesQuery.data?.lastReadAt
                ? new Date(messagesQuery.data.lastReadAt).getTime()
                : 0;
              if (messages.length === 0) {
                return (
                  <Text style={[styles.emptyText, { color: colors.stone }]}>
                    No messages yet — first one breaks the seal.
                  </Text>
                );
              }
              return messages.map((m: CrewMessage, idx: number) => {
                const isUnread = new Date(m.createdAt).getTime() > lastReadAt;
                const authorLabel = m.authorContactName
                  ? m.authorContactName.toUpperCase()
                  : "ME";
                return (
                  <React.Fragment key={m.id}>
                    {idx > 0 ? <HairlineDivider /> : null}
                    <View style={styles.messageRow}>
                      <MonogramTile name={m.authorContactName ?? "Me"} size={28} accent={isUnread} />
                      <View style={{ flex: 1 }}>
                        <View style={styles.messageHeader}>
                          <Text
                            style={[
                              styles.messageAuthor,
                              { color: isUnread ? colors.terracotta : colors.stone },
                            ]}
                          >
                            {authorLabel}
                          </Text>
                          <Text style={[styles.messageTime, { color: colors.stone }]}>
                            {formatDateTime(m.createdAt)}
                          </Text>
                        </View>
                        <Text style={[styles.messageBody, { color: colors.paper }]}>
                          {m.body}
                        </Text>
                        {/* Per-message read receipts: tap a member's chip to
                            toggle whether they've "seen" this message — useful
                            after the owner relays a reply via text/IRL. */}
                        <View style={styles.seenRow}>
                          <Text style={[styles.seenLabel, { color: colors.stone }]}>
                            SEEN
                          </Text>
                          {activeMembers.map((mem) => {
                            const seen = (m.seenBy ?? []).some(
                              (s) => s.contactId === mem.contactId,
                            );
                            return (
                              <TouchableOpacity
                                key={mem.id}
                                onPress={() =>
                                  setSeenM.mutate({
                                    messageId: m.id,
                                    contactId: mem.contactId,
                                    seen: !seen,
                                  })
                                }
                                disabled={setSeenM.isPending}
                                style={[
                                  styles.seenChip,
                                  {
                                    borderColor: seen ? colors.terracotta : colors.ink2,
                                    backgroundColor: seen
                                      ? colors.terracotta
                                      : "transparent",
                                  },
                                ]}
                                testID={`crew-message-seen-${m.id}-${mem.contactId}`}
                              >
                                <Text
                                  style={[
                                    styles.seenChipText,
                                    {
                                      color: seen ? colors.paper : colors.stone,
                                    },
                                  ]}
                                >
                                  {mem.contactName.split(" ")[0].toUpperCase()}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>
                    </View>
                  </React.Fragment>
                );
              });
            })()}
            <View style={{ height: 12 }} />
            {showAuthorPicker ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingBottom: 8 }}
              >
                <TouchableOpacity
                  style={[
                    styles.authorChip,
                    {
                      borderColor:
                        draftAuthorContactId === null ? colors.terracotta : colors.ink2,
                    },
                  ]}
                  onPress={() => setDraftAuthorContactId(null)}
                >
                  <Text
                    style={[
                      styles.authorChipText,
                      {
                        color:
                          draftAuthorContactId === null ? colors.terracotta : colors.stone,
                      },
                    ]}
                  >
                    ME
                  </Text>
                </TouchableOpacity>
                {activeMembers.map((m) => {
                  const sel = draftAuthorContactId === m.contactId;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      style={[
                        styles.authorChip,
                        { borderColor: sel ? colors.terracotta : colors.ink2 },
                      ]}
                      onPress={() => setDraftAuthorContactId(m.contactId)}
                    >
                      <Text
                        style={[
                          styles.authorChipText,
                          { color: sel ? colors.terracotta : colors.stone },
                        ]}
                      >
                        {m.contactName.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}
            <View style={styles.composerRow}>
              <TextInput
                value={messageDraft}
                onChangeText={setMessageDraft}
                placeholder={
                  draftAuthorContactId
                    ? `Relay from ${
                        activeMembers.find((m) => m.contactId === draftAuthorContactId)
                          ?.contactName ?? "member"
                      }…`
                    : "Post to the crew…"
                }
                placeholderTextColor={colors.stone}
                style={[styles.composerInput, { color: colors.paper, borderColor: colors.ink2 }]}
                multiline
                maxLength={1000}
                testID="crew-message-input"
              />
              <View style={styles.composerActions}>
                <TouchableOpacity
                  onPress={() => setShowAuthorPicker((s) => !s)}
                  hitSlop={6}
                  testID="crew-message-attribution-toggle"
                >
                  <Text style={[styles.composerMeta, { color: colors.stone }]}>
                    {showAuthorPicker ? "HIDE ATTRIBUTION" : "ATTRIBUTE TO MEMBER"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    postMessageM.mutate({
                      body: messageDraft,
                      authorContactId: draftAuthorContactId,
                    })
                  }
                  disabled={postMessageM.isPending || !messageDraft.trim()}
                  testID="crew-message-send"
                >
                  {postMessageM.isPending ? (
                    <ActivityIndicator color={colors.terracotta} size="small" />
                  ) : (
                    <Text
                      style={[
                        styles.composerSend,
                        {
                          color: messageDraft.trim() ? colors.terracotta : colors.stone,
                        },
                      ]}
                    >
                      POST →
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <HairlineDivider />

          {/* Recent sessions */}
          <View style={styles.section}>
            <Eyebrow>SESSIONS</Eyebrow>
            <View style={{ height: 8 }} />
            {recentSessions.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.stone }]}>No sessions yet.</Text>
            ) : (
              recentSessions.map((s, idx) => {
                const glyph = SESSION_STATUS_GLYPH[s.status] ?? "◇";
                const isScheduled = s.status === "scheduled";
                return (
                  <React.Fragment key={s.id}>
                    {idx > 0 ? <HairlineDivider /> : null}
                    <View style={styles.sessionRow}>
                      <Text style={[styles.sessionGlyph, { color: s.status === "completed" ? colors.terracotta : colors.stone }]}>
                        {glyph}
                      </Text>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.sessionDate, { color: s.status === "completed" ? colors.paper : colors.stone }]}>
                          {formatDateTime(s.scheduledFor)}
                        </Text>
                        {s.hostContactName ? (
                          <Text style={[styles.sessionMeta, { color: colors.stone }]}>HOST: {s.hostContactName.toUpperCase()}</Text>
                        ) : null}
                        {s.note ? (
                          <Text style={[styles.sessionNote, { color: colors.stone }]} numberOfLines={1}>{s.note}</Text>
                        ) : null}
                        {s.attendeeContactIds && s.attendeeContactIds.length > 0 ? (
                          <Text style={[styles.sessionMeta, { color: colors.stone }]}>
                            {s.attendeeContactIds.length} ATTENDED
                          </Text>
                        ) : null}
                      </View>
                      {isScheduled ? (
                        <TouchableOpacity
                          onPress={() => handleOpenAttendance(s)}
                          style={[styles.recapBtn, { borderColor: colors.terracotta }]}
                        >
                          <Text style={[styles.recapBtnText, { color: colors.terracotta }]}>RECAP</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </React.Fragment>
                );
              })
            )}
          </View>

          <HairlineDivider />

          {/* Danger zone */}
          <View style={styles.section}>
            <TouchableOpacity onPress={handleDeleteCrew}>
              <Text style={[styles.memberMeta, { color: colors.stone }]}>DELETE CREW</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        {/* Attendance modal */}
        {showAttendance ? (
          <View style={[styles.attendanceSheet, { backgroundColor: colors.ink, borderTopColor: colors.ink2 }]}>
            <View style={{ paddingHorizontal: 22, paddingTop: 16, paddingBottom: 12 }}>
              <Eyebrow color={colors.terracotta}>SESSION RECAP — WHO SHOWED UP?</Eyebrow>
              <View style={{ height: 12 }} />
              {activeMembers.map((m, idx) => {
                const checked = attendees.includes(m.contactId);
                return (
                  <React.Fragment key={m.id}>
                    {idx > 0 ? <HairlineDivider /> : null}
                    <TouchableOpacity
                      style={styles.attendeeRow}
                      onPress={() =>
                        setAttendees((prev) =>
                          checked ? prev.filter((id) => id !== m.contactId) : [...prev, m.contactId],
                        )
                      }
                    >
                      <MonogramTile name={m.contactName} size={32} accent={checked} />
                      <Text style={[styles.memberName, { color: checked ? colors.paper : colors.stone }]}>{m.contactName}</Text>
                      <Text style={[styles.checkMark, { color: checked ? colors.terracotta : colors.stone }]}>
                        {checked ? "◆" : "◇"}
                      </Text>
                    </TouchableOpacity>
                  </React.Fragment>
                );
              })}
              <View style={{ height: 14 }} />
              <TextInput
                value={recapNote}
                onChangeText={setRecapNote}
                placeholder="Session note (optional)…"
                placeholderTextColor={colors.stone}
                style={[styles.noteInput, { color: colors.paper, borderColor: colors.ink2 }]}
                multiline
              />
              <View style={{ height: 14 }} />
              <View style={{ flexDirection: "row", gap: 12 }}>
                <TouchableOpacity
                  style={[styles.cancelBtn, { borderColor: colors.stone }]}
                  onPress={() => {
                    setShowAttendance(false);
                    setActiveSessionId(null);
                  }}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.stone }]}>CANCEL</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.completeBtn, { backgroundColor: colors.terracotta }]}
                  onPress={() =>
                    completeM.mutate({
                      attendeeContactIds: attendees,
                      note: recapNote.trim() || undefined,
                    })
                  }
                  disabled={completeM.isPending || attendees.length === 0}
                >
                  {completeM.isPending ? (
                    <ActivityIndicator color={colors.paper} />
                  ) : (
                    <Text style={[styles.completeBtnText, { color: colors.paper }]}>COMPLETE SESSION →</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  backGlyph: { fontSize: 24, fontFamily: SERIF },
  nextCard: {
    margin: 22,
    padding: 18,
    borderWidth: 1,
  },
  nextDate: { fontSize: 22, fontFamily: SERIF, letterSpacing: -0.3 },
  nextHost: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6, marginTop: 4 },
  scheduleBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    alignItems: "center",
  },
  scheduleBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.8 },
  reminderCard: {
    marginHorizontal: 22,
    marginBottom: 10,
    padding: 16,
    borderWidth: 1,
  },
  reminderTitle: { fontSize: 16, fontFamily: SERIF, letterSpacing: -0.2 },
  reminderBody: { fontSize: 13, fontFamily: SERIF, lineHeight: 18 },
  reminderPrimaryBtn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  reminderPrimaryBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  reminderSecondaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    alignItems: "center",
  },
  reminderSecondaryBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  section: { paddingHorizontal: 22, paddingVertical: 18 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionAction: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  memberRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 12 },
  patternMeta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
  attendanceRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 12 },
  attendancePct: { fontSize: 16, fontFamily: SERIF, letterSpacing: -0.2 },
  attendanceNudge: {
    fontSize: 12,
    fontFamily: SERIF_ITALIC,
    marginTop: 4,
  },
  memberName: { fontSize: 16, fontFamily: SERIF },
  memberMeta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 2 },
  removeGlyph: { fontSize: 22, fontFamily: SERIF, lineHeight: 24 },
  sessionRow: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 12, gap: 12 },
  sessionGlyph: { fontSize: 16, fontFamily: SERIF, lineHeight: 22, width: 18 },
  sessionDate: { fontSize: 14, fontFamily: INTER_SB, letterSpacing: 0.5 },
  sessionMeta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 2 },
  sessionNote: { fontSize: 13, fontFamily: SERIF, fontStyle: "italic", marginTop: 3 },
  recapBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  recapBtnText: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
  emptyText: { fontSize: 14, fontFamily: SERIF, fontStyle: "italic" },
  membersEmpty: {
    paddingVertical: 14,
    alignItems: "flex-start",
  },
  membersEmptyTitle: {
    fontSize: 18,
    fontFamily: SERIF,
    letterSpacing: -0.2,
  },
  membersEmptyText: {
    fontSize: 13,
    fontFamily: SERIF,
    fontStyle: "italic",
    lineHeight: 19,
    marginTop: 4,
  },
  membersEmptyBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  membersEmptyBtnText: {
    fontSize: 11,
    fontFamily: INTER_SB,
    letterSpacing: 1.6,
  },
  attendanceSheet: {
    borderTopWidth: 1,
    maxHeight: "60%",
  },
  attendeeRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, gap: 12 },
  checkMark: { fontSize: 18, fontFamily: SERIF },
  noteInput: {
    fontFamily: SERIF,
    fontSize: 15,
    borderWidth: 1,
    padding: 10,
    minHeight: 60,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderWidth: 1,
    alignItems: "center",
  },
  cancelBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  completeBtn: {
    flex: 2,
    paddingVertical: 14,
    alignItems: "center",
  },
  completeBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  messageRow: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 10, gap: 10 },
  messageHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  messageAuthor: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
  messageTime: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 0.6 },
  messageBody: { fontSize: 14, fontFamily: SERIF, lineHeight: 20, marginTop: 3 },
  authorChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
  },
  authorChipText: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.2 },
  composerRow: { gap: 8 },
  composerInput: {
    fontFamily: SERIF,
    fontSize: 15,
    borderWidth: 1,
    padding: 10,
    minHeight: 48,
    maxHeight: 140,
  },
  composerActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  composerMeta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
  composerSend: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  seenRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
  },
  seenLabel: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.2, marginRight: 2 },
  seenChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
  },
  seenChipText: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1 },
});
