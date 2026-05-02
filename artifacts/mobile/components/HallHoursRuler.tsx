import React from "react";
import { View, StyleSheet, type DimensionValue } from "react-native";

import { PT } from "@/components/PT";
import { useColors } from "@/hooks/useColors";

interface HallHoursRulerProps {
  hours: number;
  /** Prior total (renders as paper fill); current `hours - previousHours` renders terracotta. */
  previousHours?: number;
  /** Hide the header `143.5` row — used in compact stat strips. */
  showLabel?: boolean;
  compact?: boolean;
  /** Override the trailing copy under the bar (e.g. recap-specific sentence). */
  caption?: string;
}

const THRESHOLDS = [
  { hours: 50, label: "CASUAL", short: "50" },
  { hours: 90, label: "FRIEND", short: "90" },
  { hours: 200, label: "CLOSE", short: "200" },
];

const MAX = 220;

function pct(v: number): DimensionValue {
  const clamped = Math.max(0, Math.min(v, MAX));
  return `${((clamped / MAX) * 100).toFixed(2)}%` as DimensionValue;
}

/**
 * Print-style horizontal Hall-hours ruler.
 * - 1px stone baseline spans the full width.
 * - Prior-total fills paper.
 * - Today's increment fills terracotta and overlaps the paper layer.
 * - Three labeled tick marks at 50 / 90 / 200 (CASUAL · FRIEND · CLOSE).
 */
export function HallHoursRuler({
  hours,
  previousHours,
  showLabel = true,
  compact = false,
  caption,
}: HallHoursRulerProps) {
  const colors = useColors();
  const prior = previousHours != null ? Math.max(0, Math.min(previousHours, hours)) : hours;
  const gain = hours - prior;
  const nextThreshold = THRESHOLDS.find((t) => t.hours > hours);
  const trackHeight = compact ? 6 : 10;

  return (
    <View style={styles.container}>
      {showLabel && (
        <View style={styles.headerRow}>
          <PT preset="serifTitle" style={styles.hours}>
            {hours.toFixed(hours % 1 === 0 ? 0 : 1)}
            <PT preset="meta" color={colors.stone}>{"  HRS"}</PT>
          </PT>
          {gain > 0 && (
            <PT preset="meta" color={colors.terracotta}>
              +{gain.toFixed(gain % 1 === 0 ? 0 : 1)} HRS
            </PT>
          )}
        </View>
      )}

      <View style={styles.trackWrap}>
        {/* baseline */}
        <View
          style={[
            styles.baseline,
            { backgroundColor: colors.stone, top: trackHeight / 2 - StyleSheet.hairlineWidth / 2 },
          ]}
        />

        <View style={[styles.track, { height: trackHeight }]}>
          {/* prior fill (paper) */}
          {prior > 0 && (
            <View
              style={[
                StyleSheet.absoluteFill,
                { width: pct(prior), backgroundColor: colors.paper },
              ]}
            />
          )}
          {/* today's increment (terracotta) */}
          {gain > 0 && (
            <View
              style={[
                styles.gain,
                {
                  left: pct(prior),
                  width: pct(gain),
                  height: trackHeight,
                  backgroundColor: colors.terracotta,
                },
              ]}
            />
          )}

          {/* tick marks */}
          {THRESHOLDS.map((t) => (
            <View
              key={t.hours}
              style={[
                styles.tick,
                {
                  left: pct(t.hours),
                  height: trackHeight + 6,
                  top: -3,
                  backgroundColor: hours >= t.hours ? colors.paper : colors.stone,
                },
              ]}
            />
          ))}
        </View>
      </View>

      {!compact && (
        <View style={styles.tickLabels}>
          {THRESHOLDS.map((t) => (
            <View key={t.hours} style={[styles.tickLabelWrapper, { left: pct(t.hours) }]}>
              <PT preset="meta" color={colors.stone}>
                {t.short} · {t.label}
              </PT>
            </View>
          ))}
        </View>
      )}

      {!compact && (caption || (showLabel && nextThreshold)) && (
        <PT preset="serifBody" color={colors.paper} style={styles.caption}>
          {caption ??
            `${hours.toFixed(hours % 1 === 0 ? 0 : 1)} / ${nextThreshold!.hours} hours to ${nextThreshold!.label.toLowerCase()}-friend. ${(nextThreshold!.hours - hours).toFixed(hours % 1 === 0 ? 0 : 1)} to go.`}
        </PT>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  hours: {
    fontSize: 22,
  },
  trackWrap: {
    position: "relative",
    height: 16,
    justifyContent: "center",
  },
  baseline: {
    position: "absolute",
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  track: {
    position: "relative",
    overflow: "visible",
  },
  gain: {
    position: "absolute",
    top: 0,
  },
  tick: {
    position: "absolute",
    width: StyleSheet.hairlineWidth * 2,
  },
  tickLabels: {
    position: "relative",
    height: 14,
    marginTop: 2,
  },
  tickLabelWrapper: {
    position: "absolute",
    transform: [{ translateX: -22 }],
  },
  caption: {
    fontSize: 14,
    lineHeight: 19,
    marginTop: 4,
  },
});
