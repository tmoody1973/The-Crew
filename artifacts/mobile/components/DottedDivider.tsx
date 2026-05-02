import React from "react";
import { View, StyleSheet, type ViewStyle } from "react-native";

import { PT } from "@/components/PT";
import { useColors } from "@/hooks/useColors";

interface DottedDividerProps {
  /** Optional center label, e.g. "HANG RECAP". */
  label?: string;
  style?: ViewStyle;
}

/**
 * Dotted hairline divider — the print prototype uses a `4 6` dasharray.
 * In React Native we approximate with a row of `·` glyphs (it's pixel-cheap
 * and renders consistently across iOS / Android / web).
 */
export function DottedDivider({ label, style }: DottedDividerProps) {
  const colors = useColors();
  // ~28 dots reads as a hairline at typical row widths
  const dots = "·  ".repeat(28);

  if (!label) {
    return (
      <View style={[styles.row, style]}>
        <PT preset="meta" color={colors.ink3} numberOfLines={1}>
          {dots}
        </PT>
      </View>
    );
  }

  return (
    <View style={[styles.labeledRow, style]}>
      <PT preset="meta" color={colors.ink3} numberOfLines={1} style={styles.flex}>
        ·  ·  ·  ·  ·  ·  ·  ·  ·
      </PT>
      <PT preset="meta" color={colors.stone} style={styles.label}>
        {label}
      </PT>
      <PT preset="meta" color={colors.ink3} numberOfLines={1} style={styles.flex}>
        ·  ·  ·  ·  ·  ·  ·  ·  ·
      </PT>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    overflow: "hidden",
    paddingVertical: 6,
  },
  labeledRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
  },
  flex: { flex: 1 },
  label: {},
});
