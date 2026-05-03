import React, { useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
  Linking,
} from "react-native";
import Svg, { Line, Circle, Polyline, Text as SvgText } from "react-native-svg";
import { Stack, useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { Eyebrow } from "@/components/Eyebrow";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import {
  listLonelinessCheckins,
  type LonelinessCheckin,
} from "@workspace/api-client-react";
import {
  bandFor,
  bandLabel,
  UCLA3_MAX_SCORE,
  UCLA3_MIN_SCORE,
} from "@/utils/loneliness";

// Calm baseline trend view. The chart is intentionally low-chroma — same
// terracotta line over a hairline grid — so it doesn't read as a
// gamified leaderboard. Bands (3-5 / 6-7 / 8-9) are shown as quiet rule
// lines, not colored zones, to avoid suggesting "win" / "lose" regions.

const SURGEON_GENERAL_URL =
  "https://www.hhs.gov/sites/default/files/surgeon-general-social-connection-advisory.pdf";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function BaselineScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { ack } = useLocalSearchParams<{ ack?: string }>();
  const { data, isLoading } = useQuery({
    queryKey: ["loneliness-checkins"],
    queryFn: () => listLonelinessCheckins(),
  });

  // Server returns newest-first; chart needs oldest→newest.
  const checkins = useMemo<LonelinessCheckin[]>(() => {
    const rows = (data ?? []).slice();
    rows.sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    return rows;
  }, [data]);

  const latest = checkins.length ? checkins[checkins.length - 1] : null;
  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <>
      <Stack.Screen
        options={{
          title: "Baseline",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.ink }]}
        contentContainerStyle={{
          paddingTop: topPad + 8,
          paddingBottom: insets.bottom + 120,
          paddingHorizontal: 22,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Eyebrow>NO. 05 — BASELINE · UCLA-3</Eyebrow>
        <View style={{ height: 10 }} />
        <HairlineDivider />
        <View style={{ height: 18 }} />

        <Text style={[styles.title, { color: colors.paper }]}>Your baseline.</Text>
        <View style={{ height: 6 }} />
        <Text style={[styles.aside, { color: colors.stone }]}>
          A self-measurement, not a diagnosis.
        </Text>
        {ack === "1" ? (
          <>
            <View style={{ height: 14 }} />
            <View
              style={[styles.ackBlock, { borderColor: colors.ink2 }]}
              testID="loneliness-ack"
            >
              <Text style={[styles.ackText, { color: colors.paper }]}>
                Recorded.
              </Text>
            </View>
          </>
        ) : null}
        <View style={{ height: 22 }} />

        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.terracotta} />
          </View>
        ) : checkins.length === 0 ? (
          <View>
            <Text style={[styles.body, { color: colors.paper }]}>
              No measurements yet. The first one is the most useful — it sets a
              reference point you can come back to in three months.
            </Text>
            <View style={{ height: 18 }} />
            <TouchableOpacity
              style={[styles.primaryBtn, { borderColor: colors.terracotta }]}
              onPress={() => router.push("/loneliness/checkin")}
              testID="loneliness-take-first-btn"
            >
              <Text style={[styles.primaryText, { color: colors.terracotta }]}>
                TAKE THE CHECK-IN →
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {latest ? (
              <View>
                <Eyebrow>MOST RECENT</Eyebrow>
                <View style={{ height: 6 }} />
                <View style={styles.latestRow}>
                  <Text style={[styles.latestScore, { color: colors.paper }]}>
                    {latest.score}
                    <Text style={[styles.latestOf, { color: colors.stone }]}>
                      {" "}/ {UCLA3_MAX_SCORE}
                    </Text>
                  </Text>
                  <Text style={[styles.latestBand, { color: colors.stone }]}>
                    {bandLabel(bandFor(latest.score))}
                  </Text>
                </View>
                <Text style={[styles.aside, { color: colors.stone }]}>
                  {formatDate(latest.createdAt)}
                </Text>
                <View style={{ height: 18 }} />
                <DottedDivider />
                <View style={{ height: 18 }} />
              </View>
            ) : null}

            <Eyebrow>TREND</Eyebrow>
            <View style={{ height: 10 }} />
            <Chart checkins={checkins} colors={colors} />
            <View style={{ height: 14 }} />

            {[...checkins].reverse().map((c) => (
              <View key={c.id} style={styles.histRow}>
                <Text style={[styles.histDate, { color: colors.paper }]}>
                  {formatDate(c.createdAt)}
                </Text>
                <Text style={[styles.histBand, { color: colors.stone }]}>
                  {bandLabel(bandFor(c.score))}
                </Text>
                <Text style={[styles.histScore, { color: colors.terracotta }]}>
                  {c.score}
                </Text>
              </View>
            ))}

            <View style={{ height: 24 }} />
            <TouchableOpacity
              style={[styles.primaryBtn, { borderColor: colors.terracotta }]}
              onPress={() => router.push("/loneliness/checkin")}
              testID="loneliness-take-again-btn"
            >
              <Text style={[styles.primaryText, { color: colors.terracotta }]}>
                TAKE A CHECK-IN NOW →
              </Text>
            </TouchableOpacity>
          </>
        )}

        <View style={{ height: 28 }} />
        <DottedDivider />
        <View style={{ height: 14 }} />
        <Text style={[styles.aside, { color: colors.stone }]}>
          Bands per UCLA-3 published interpretation: 3-5 lower · 6-7 moderate
          · 8-9 higher. This is a self-measurement tool, not a clinical
          assessment.
        </Text>
        <View style={{ height: 6 }} />
        <TouchableOpacity onPress={() => Linking.openURL(SURGEON_GENERAL_URL)}>
          <Text style={[styles.link, { color: colors.terracotta }]}>
            Surgeon General's 2023 advisory →
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </>
  );
}

// Quiet line chart — hairline x axis, faint band rules, terracotta line and
// dots. Width is responsive to container; height fixed for consistency.
function Chart({
  checkins,
  colors,
}: {
  checkins: LonelinessCheckin[];
  colors: ReturnType<typeof useColors>;
}) {
  const W = 320;
  const H = 140;
  const PAD_L = 18;
  const PAD_R = 10;
  const PAD_T = 10;
  const PAD_B = 22;

  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_T - PAD_B;

  const xFor = (i: number) => {
    if (checkins.length <= 1) return PAD_L + chartW / 2;
    return PAD_L + (i / (checkins.length - 1)) * chartW;
  };
  const yFor = (score: number) => {
    const range = UCLA3_MAX_SCORE - UCLA3_MIN_SCORE;
    const t = (score - UCLA3_MIN_SCORE) / range;
    // Higher score (more lonely) lower on chart so the line going *down* is
    // the calmer direction. Reads more naturally for a "trend you're tracking".
    return PAD_T + t * chartH;
  };

  const points = checkins.map((c, i) => `${xFor(i)},${yFor(c.score)}`).join(" ");

  return (
    <View style={{ width: "100%", aspectRatio: W / H }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        {/* Band rules at score = 6 (lower/moderate) and 8 (moderate/higher) */}
        {[6, 8].map((s) => (
          <Line
            key={s}
            x1={PAD_L}
            x2={W - PAD_R}
            y1={yFor(s)}
            y2={yFor(s)}
            stroke={colors.ink2}
            strokeDasharray="2 4"
            strokeWidth={1}
          />
        ))}
        {/* Y-axis ticks */}
        {[3, 6, 9].map((s) => (
          <SvgText
            key={s}
            x={4}
            y={yFor(s) + 3}
            fill={colors.stone}
            fontSize={8}
            fontFamily={INTER_SB}
          >
            {s}
          </SvgText>
        ))}
        {/* Baseline x-axis */}
        <Line
          x1={PAD_L}
          x2={W - PAD_R}
          y1={H - PAD_B}
          y2={H - PAD_B}
          stroke={colors.ink2}
          strokeWidth={1}
        />
        {/* Trend line */}
        {checkins.length > 1 ? (
          <Polyline
            points={points}
            fill="none"
            stroke={colors.terracotta}
            strokeWidth={1.5}
          />
        ) : null}
        {/* Dots */}
        {checkins.map((c, i) => (
          <Circle
            key={c.id}
            cx={xFor(i)}
            cy={yFor(c.score)}
            r={3}
            fill={colors.terracotta}
          />
        ))}
        {/* Date labels — first and last only to keep the chart calm */}
        {checkins.length > 0 ? (
          <SvgText
            x={xFor(0)}
            y={H - 6}
            fill={colors.stone}
            fontSize={8}
            fontFamily={INTER_SB}
            textAnchor="start"
          >
            {formatDate(checkins[0].createdAt)}
          </SvgText>
        ) : null}
        {checkins.length > 1 ? (
          <SvgText
            x={xFor(checkins.length - 1)}
            y={H - 6}
            fill={colors.stone}
            fontSize={8}
            fontFamily={INTER_SB}
            textAnchor="end"
          >
            {formatDate(checkins[checkins.length - 1].createdAt)}
          </SvgText>
        ) : null}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { paddingVertical: 40, alignItems: "center" },
  title: {
    fontSize: 30,
    fontFamily: SERIF,
    letterSpacing: -0.4,
    lineHeight: 34,
  },
  aside: { fontSize: 12, fontFamily: SERIF_ITALIC, lineHeight: 18 },
  body: { fontSize: 15, fontFamily: SERIF, lineHeight: 22 },
  latestRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  latestScore: { fontSize: 44, fontFamily: SERIF, letterSpacing: -0.6 },
  latestOf: { fontSize: 16, fontFamily: SERIF_ITALIC },
  latestBand: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  histRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  histDate: { flex: 1, fontSize: 14, fontFamily: SERIF },
  histBand: {
    flex: 1,
    fontSize: 10,
    fontFamily: INTER_SB,
    letterSpacing: 1.4,
    textAlign: "right",
    paddingRight: 14,
  },
  histScore: { fontSize: 16, fontFamily: SERIF, minWidth: 24, textAlign: "right" },
  primaryBtn: {
    alignSelf: "flex-start",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderWidth: 1,
  },
  primaryText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  link: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  ackBlock: {
    borderLeftWidth: 2,
    paddingLeft: 12,
    paddingVertical: 4,
  },
  ackText: { fontSize: 14, fontFamily: SERIF_ITALIC },
});
