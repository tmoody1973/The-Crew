import React from "react";
import { View, Text, StyleSheet, type DimensionValue } from "react-native";
import { useColors } from "@/hooks/useColors";

interface HallHoursRulerProps {
  hours: number;
  previousHours?: number;
  showLabel?: boolean;
  compact?: boolean;
}

const THRESHOLDS = [
  { hours: 50, label: "casual", shortLabel: "50h" },
  { hours: 90, label: "friend", shortLabel: "90h" },
  { hours: 200, label: "close", shortLabel: "200h" },
];

const MAX = 220;

function toPct(v: number): DimensionValue {
  const clamped = Math.min(v, MAX);
  return `${((clamped / MAX) * 100).toFixed(2)}%` as DimensionValue;
}

function toPctNum(v: number): number {
  return Math.min(v, MAX) / MAX;
}

export function HallHoursRuler({ hours, previousHours, showLabel = true, compact = false }: HallHoursRulerProps) {
  const colors = useColors();
  const hasGain = previousHours != null && hours > previousHours;
  const currentStage = THRESHOLDS.filter((t) => hours >= t.hours).pop()?.label ?? "acquaintance";
  const nextThreshold = THRESHOLDS.find((t) => t.hours > hours);

  return (
    <View style={styles.container}>
      {showLabel && (
        <View style={styles.headerRow}>
          <Text style={[styles.hours, { color: colors.foreground }]}>
            {hours}<Text style={[styles.unit, { color: colors.mutedForeground }]}> hrs</Text>
          </Text>
          <Text style={[styles.stage, { color: colors.mutedForeground }]}>{currentStage}</Text>
        </View>
      )}

      <View style={[styles.track, { backgroundColor: colors.hallHoursBackground, height: compact ? 6 : 10 }]}>
        {hasGain && previousHours != null && (
          <View
            style={[
              StyleSheet.absoluteFill,
              { width: toPct(previousHours), backgroundColor: colors.hallHoursFill },
            ]}
          />
        )}
        <View
          style={[
            StyleSheet.absoluteFill,
            { width: toPct(hours), backgroundColor: hasGain ? colors.hallHoursRuler : colors.hallHoursFill },
          ]}
        />

        {THRESHOLDS.map((t) => (
          <View
            key={t.hours}
            style={[
              styles.tick,
              {
                left: toPct(t.hours),
                height: compact ? 10 : 16,
                backgroundColor: hours >= t.hours ? colors.hallHoursRuler : colors.border,
              },
            ]}
          />
        ))}
      </View>

      {!compact && (
        <View style={styles.tickLabels}>
          {THRESHOLDS.map((t) => (
            <View key={t.hours} style={[styles.tickLabelWrapper, { left: toPct(t.hours) }]}>
              <Text style={[styles.tickLabel, { color: colors.mutedForeground }]}>{t.shortLabel}</Text>
            </View>
          ))}
        </View>
      )}

      {showLabel && nextThreshold && !compact && (
        <Text style={[styles.nextLabel, { color: colors.mutedForeground }]}>
          {nextThreshold.hours - hours}h to {nextThreshold.label}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 4,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  hours: {
    fontSize: 18,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
  },
  unit: {
    fontSize: 13,
    fontWeight: "400",
  },
  stage: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  track: {
    borderRadius: 100,
    overflow: "hidden",
    position: "relative",
  },
  tick: {
    position: "absolute",
    width: 2,
    top: -3,
    borderRadius: 1,
  },
  tickLabels: {
    position: "relative",
    height: 14,
    marginTop: 2,
  },
  tickLabelWrapper: {
    position: "absolute",
    transform: [{ translateX: -10 }],
  },
  tickLabel: {
    fontSize: 10,
    fontFamily: "Inter_400Regular",
  },
  nextLabel: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },
});
