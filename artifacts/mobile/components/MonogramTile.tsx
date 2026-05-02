import React from "react";
import { View, StyleSheet, type ViewStyle } from "react-native";

import { PT } from "@/components/PT";
import { useColors } from "@/hooks/useColors";

interface MonogramTileProps {
  name: string;
  size?: number;
  /** When true, fills the tile with terracotta and shows a paper ✓ instead of initials. */
  selected?: boolean;
  /**
   * Highlights the tile in terracotta but keeps the initials visible (used for
   * the user's own monogram, the focused contact, or a "present at hang" mark).
   * Acts as a non-checkmark variant of `selected`.
   */
  active?: boolean;
  /** Override fill color (e.g. terracotta for the user's own monogram). */
  fill?: string;
  style?: ViewStyle;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((n) => n[0])
    .filter(Boolean)
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/**
 * A 36×36 (default) square monogram tile — thin paper hairline border,
 * no fill, two-letter Georgia initials. Replaces the round photo avatar
 * everywhere in the list/wizard surfaces.
 */
export function MonogramTile({
  name,
  size = 36,
  selected,
  active,
  fill,
  style,
}: MonogramTileProps) {
  const colors = useColors();
  const resolvedFill = fill ?? (selected || active ? colors.terracotta : undefined);
  const isFilled = !!resolvedFill;
  const fontSize = Math.round(size * 0.38);

  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          backgroundColor: resolvedFill ?? "transparent",
          borderColor: isFilled ? "transparent" : colors.paper,
        },
        style,
      ]}
    >
      <PT
        preset="serifBody"
        color={colors.paper}
        style={{ fontSize, lineHeight: fontSize + 2, letterSpacing: 0.5 }}
      >
        {selected ? "✓" : getInitials(name)}
      </PT>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
});
