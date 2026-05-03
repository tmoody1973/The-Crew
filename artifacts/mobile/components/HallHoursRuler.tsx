import React from "react";
import { View, Text, StyleSheet, type DimensionValue } from "react-native";
import { useColors } from "@/hooks/useColors";
import { INTER_SB, INTER_MED, SERIF } from "@/constants/fonts";

interface HallHoursRulerProps {
  hours: number;
  previousHours?: number;
  // Portion of `hours` that came from async touches (calls, voice memos, etc.).
  // When provided, renders as a lighter shade so the ledger reads honestly:
  // in-person time and async time aren't the same thing, even if both count.
  asyncHours?: number;
  showLabel?: boolean;
  compact?: boolean;
}

const THRESHOLDS = [
  { hours: 50, label: "casual" },
  { hours: 90, label: "friend" },
  { hours: 200, label: "close" },
];

const MAX = 220;

function toPct(v: number): DimensionValue {
  const clamped = Math.min(v, MAX);
  return `${((clamped / MAX) * 100).toFixed(2)}%` as DimensionValue;
}

export function HallHoursRuler({ hours, previousHours, asyncHours, showLabel = true, compact = false }: HallHoursRulerProps) {
  const colors = useColors();
  const hasGain = previousHours != null && hours > previousHours;
  const currentStage = THRESHOLDS.filter((t) => hours >= t.hours).pop()?.label ?? "acquaintance";
  const trackHeight = compact ? 14 : 22;
  const tickHeight = compact ? 10 : 14;
  const asyncShare = asyncHours != null && hours > 0 ? Math.min(asyncHours, hours) : 0;
  const inPerson = hours - asyncShare;

  return (
    <View style={styles.container}>
      {showLabel && (
        <View style={styles.headerRow}>
          <Text style={[styles.hours, { color: colors.paper }]}>
            {Math.round(hours * 10) / 10}
            <Text style={[styles.unit, { color: colors.stone }]}> hrs</Text>
            {asyncShare > 0 ? (
              <Text style={[styles.unit, { color: colors.stone }]}>
                {`  · ${Math.round((hours - asyncShare) * 10) / 10}h in person · ${Math.round(asyncShare * 10) / 10}h async`}
              </Text>
            ) : null}
          </Text>
          <Text style={[styles.stage, { color: colors.stone }]}>{currentStage.toUpperCase()}</Text>
        </View>
      )}

      <View style={[styles.track, { height: trackHeight, borderBottomColor: colors.ink2 }]}>
        {hasGain && previousHours != null && (
          <View
            style={[
              styles.fillRow,
              { left: 0, width: toPct(previousHours), backgroundColor: colors.terracotta + "33" },
            ]}
          />
        )}
        {hasGain && previousHours != null && (
          <View
            style={[
              styles.fillRow,
              {
                left: toPct(previousHours),
                width: toPct(hours - previousHours),
                backgroundColor: colors.terracotta,
              },
            ]}
          />
        )}
        {!hasGain && asyncShare > 0 && (
          <>
            <View
              style={[
                styles.fillRow,
                { left: 0, width: toPct(inPerson), backgroundColor: colors.terracotta + "AA" },
              ]}
            />
            <View
              style={[
                styles.fillRow,
                {
                  left: toPct(inPerson),
                  width: toPct(asyncShare),
                  backgroundColor: colors.terracotta + "44",
                },
              ]}
            />
          </>
        )}
        {!hasGain && asyncShare === 0 && (
          <View
            style={[
              styles.fillRow,
              { left: 0, width: toPct(hours), backgroundColor: colors.terracotta + "55" },
            ]}
          />
        )}

        {THRESHOLDS.map((t) => (
          <View
            key={t.hours}
            style={[
              styles.tick,
              {
                left: toPct(t.hours),
                height: tickHeight,
                backgroundColor: hours >= t.hours ? colors.paper : colors.stone,
              },
            ]}
          />
        ))}
      </View>

      {!compact && (
        <View style={styles.tickLabels}>
          {THRESHOLDS.map((t) => (
            <View key={t.hours} style={[styles.tickLabelWrapper, { left: toPct(t.hours) }]}>
              <Text style={[styles.tickLabel, { color: colors.stone }]}>{t.hours}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 4 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  hours: { fontSize: 22, fontFamily: SERIF },
  unit: { fontSize: 12, fontFamily: INTER_MED },
  stage: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.8 },
  track: {
    position: "relative",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fillRow: {
    position: "absolute",
    bottom: 0,
    height: 4,
  },
  tick: {
    position: "absolute",
    width: 1,
    bottom: 0,
  },
  tickLabels: {
    position: "relative",
    height: 14,
    marginTop: 2,
  },
  tickLabelWrapper: {
    position: "absolute",
    transform: [{ translateX: -8 }],
  },
  tickLabel: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1 },
});
