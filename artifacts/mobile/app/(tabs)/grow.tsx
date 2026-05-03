import React, { useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { useAppContext } from "@/context/AppContext";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { PrintHeader } from "@/components/PrintHeader";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import { getGrowDashboard, getGrowState } from "@workspace/api-client-react";

export default function GrowScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAppContext();

  const stateQuery = useQuery({
    queryKey: ["grow-state"],
    queryFn: () => getGrowState(),
  });

  const dashQuery = useQuery({
    queryKey: ["grow-dashboard"],
    queryFn: () => getGrowDashboard(),
    enabled: !!stateQuery.data?.growEnabled,
  });

  const refetchState = stateQuery.refetch;
  const refetchDash = dashQuery.refetch;
  const growEnabledRef = stateQuery.data?.growEnabled;
  useFocusEffect(
    useCallback(() => {
      refetchState();
      if (growEnabledRef) refetchDash();
    }, [refetchState, refetchDash, growEnabledRef]),
  );

  const topPad = Platform.OS === "web" ? 32 : insets.top;
  const enabled = stateQuery.data?.growEnabled ?? false;

  if (stateQuery.isLoading) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  if (!enabled) {
    return (
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 title="Grow" />
        </View>
        <PrintHeader
          title="Make a friend."
          eyebrow="No. 02 — THE GROW TRACK"
          meta="A parallel practice. For new cities, new chapters, new circles."
        />
        <ScrollView contentContainerStyle={{ padding: 22, paddingBottom: insets.bottom + 80 }}>
          <View style={{ height: 8 }} />
          <Text style={[styles.intro, { color: colors.paper }]}>
            The Crew tab keeps the people you already love close. The Grow tab is for
            people you don't know yet — and a quiet practice to meet them.
          </Text>
          <View style={{ height: 22 }} />
          <DottedDivider />
          <View style={{ height: 22 }} />
          <Bullet text="Ask the friends you have for intros to the friends you don't." />
          <Bullet text="Become a regular somewhere — same place, same time, weekly." />
          <Bullet text="Turn audience into friends, one reply at a time." />
          <View style={{ height: 28 }} />
          <TouchableOpacity
            style={[styles.bigBtn, { borderColor: colors.paper }]}
            onPress={() => router.push("/grow/onboarding")}
          >
            <Text style={[styles.bigBtnText, { color: colors.paper }]}>BEGIN THE PRACTICE →</Text>
          </TouchableOpacity>
          <View style={{ height: 14 }} />
          <Text style={[styles.fineprint, { color: colors.stone }]}>
            No streaks. No badges. No leaderboards. Just a small set of habits.
          </Text>
        </ScrollView>
      </View>
    );
  }

  const d = dashQuery.data;
  const total =
    (d?.prospectsBySource.bridge ?? 0) +
    (d?.prospectsBySource.regulars ?? 0) +
    (d?.prospectsBySource.audience ?? 0) +
    (d?.prospectsBySource.manual ?? 0);

  return (
    <View style={[styles.container, { backgroundColor: colors.ink }]}>
      <View style={{ paddingTop: topPad }}>
        <StatusBar9to41 title="Grow" />
      </View>
      <PrintHeader
        title="Grow."
        eyebrow={`No. 02 — ${stateQuery.data?.growCity?.toUpperCase() ?? "THE PRACTICE"}`}
        meta={`${total} prospect${total === 1 ? "" : "s"} in motion · ${d?.activeBridgeRequests ?? 0} bridge${(d?.activeBridgeRequests ?? 0) === 1 ? "" : "s"} open`}
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
        refreshControl={
          <RefreshControl
            refreshing={dashQuery.isRefetching}
            onRefresh={dashQuery.refetch}
            tintColor={colors.terracotta}
          />
        }
      >
        {/* Starter checklist */}
        {d && !(d.starterChecklist.askedBridge && d.starterChecklist.startedRegulars && d.starterChecklist.reviewedAudience) && (
          <View style={styles.section}>
            <Eyebrow>FIRST WEEK</Eyebrow>
            <View style={{ height: 10 }} />
            <CheckRow done={d.starterChecklist.askedBridge} text="Ask one friend for an intro." />
            <CheckRow done={d.starterChecklist.startedRegulars} text="Pick a place to become a regular." />
            <CheckRow done={d.starterChecklist.reviewedAudience} text="Review your audience for friends-in-waiting." />
            <View style={{ height: 14 }} />
            <DottedDivider />
          </View>
        )}

        {/* Three pillars */}
        <View style={styles.section}>
          <Eyebrow>THREE PRACTICES</Eyebrow>
          <View style={{ height: 12 }} />
          <PillarRow
            label="BRIDGES"
            count={d?.prospectsBySource.bridge ?? 0}
            sub={`${d?.activeBridgeRequests ?? 0} open ask${(d?.activeBridgeRequests ?? 0) === 1 ? "" : "s"}`}
            onPress={() => router.push("/grow/bridges")}
          />
          <HairlineDivider />
          <PillarRow
            label="REGULARS"
            count={d?.prospectsBySource.regulars ?? 0}
            sub={d?.nextRegularsLabel ?? "no place yet"}
            onPress={() => router.push("/grow/regulars")}
          />
          <HairlineDivider />
          <PillarRow
            label="AUDIENCE"
            count={d?.prospectsBySource.audience ?? 0}
            sub={`${d?.recentAudienceCount ?? 0} contact${(d?.recentAudienceCount ?? 0) === 1 ? "" : "s"} on file`}
            onPress={() => router.push("/grow/audience")}
          />
        </View>

        <View style={styles.section}>
          <Eyebrow>LIFECYCLE</Eyebrow>
          <View style={{ height: 12 }} />
          <View style={styles.lifecycleRow}>
            <LifecycleCell
              label="AUDIENCE"
              count={d?.prospectsByStatus.audience ?? 0}
            />
            <LifecycleArrow />
            <LifecycleCell
              label="PROSPECT"
              count={d?.prospectsByStatus.prospect ?? 0}
            />
            <LifecycleArrow />
            <LifecycleCell
              label="HANG SET"
              count={d?.prospectsByStatus.firstHangScheduled ?? 0}
            />
            <LifecycleArrow />
            <LifecycleCell
              label="CONTACT"
              count={d?.prospectsByStatus.promoted ?? 0}
              accent
            />
          </View>
        </View>

        <View style={styles.section}>
          <Eyebrow>EVERYONE IN MOTION</Eyebrow>
          <View style={{ height: 8 }} />
          <HairlineDivider />
          <View style={{ height: 12 }} />
          <TouchableOpacity
            style={[styles.bigBtn, { borderColor: colors.paper }]}
            onPress={() => router.push("/grow/prospects")}
          >
            <Text style={[styles.bigBtnText, { color: colors.paper }]}>
              SEE ALL PROSPECTS ({total}) →
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.section, { paddingTop: 32 }]}>
          <DottedDivider />
          <View style={{ height: 14 }} />
          <Text style={[styles.fineprint, { color: colors.stone }]}>
            Friendship is a long form. Move at the pace of trust.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function Bullet({ text }: { text: string }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", marginBottom: 14 }}>
      <Text style={{ color: colors.paper, fontFamily: SERIF, fontSize: 16, marginRight: 10 }}>·</Text>
      <Text style={{ color: colors.paper, fontFamily: SERIF, fontSize: 16, lineHeight: 24, flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

function CheckRow({ done, text }: { done: boolean; text: string }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 6 }}>
      <Text
        style={{
          color: done ? colors.paper : colors.stone,
          fontFamily: INTER_SB,
          fontSize: 14,
          width: 24,
        }}
      >
        {done ? "✓" : "○"}
      </Text>
      <Text
        style={{
          color: done ? colors.stone : colors.paper,
          fontFamily: SERIF,
          fontSize: 15,
          textDecorationLine: done ? "line-through" : "none",
          flex: 1,
        }}
      >
        {text}
      </Text>
    </View>
  );
}

function LifecycleCell({ label, count, accent }: { label: string; count: number; accent?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text
        style={{
          color: accent ? colors.terracotta : colors.paper,
          fontFamily: SERIF,
          fontSize: 24,
          letterSpacing: -0.3,
        }}
      >
        {count}
      </Text>
      <View style={{ height: 4 }} />
      <Text
        style={{
          color: colors.stone,
          fontFamily: INTER_SB,
          fontSize: 9,
          letterSpacing: 1.4,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function LifecycleArrow() {
  const colors = useColors();
  return (
    <Text style={{ color: colors.stone, fontFamily: SERIF, fontSize: 14, paddingHorizontal: 4 }}>›</Text>
  );
}

function PillarRow({
  label,
  count,
  sub,
  onPress,
}: {
  label: string;
  count: number;
  sub: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <TouchableOpacity onPress={onPress} style={styles.pillar}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.stone, fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 }}>
          {label}
        </Text>
        <View style={{ height: 4 }} />
        <Text style={{ color: colors.paper, fontSize: 22, fontFamily: SERIF, letterSpacing: -0.3 }}>
          {count} prospect{count === 1 ? "" : "s"}
        </Text>
        <Text style={{ color: colors.stone, fontSize: 13, fontFamily: SERIF_ITALIC, marginTop: 2 }}>
          {sub}
        </Text>
      </View>
      <Text style={{ color: colors.paper, fontSize: 18, fontFamily: SERIF }}>→</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  section: { paddingHorizontal: 22, paddingTop: 22 },
  intro: { fontSize: 17, fontFamily: SERIF, lineHeight: 26 },
  bigBtn: { paddingVertical: 16, borderWidth: 1, alignItems: "center" },
  bigBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  fineprint: { fontSize: 12, fontFamily: SERIF_ITALIC, lineHeight: 18, textAlign: "center" },
  pillar: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
  },
  lifecycleRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
  },
});
