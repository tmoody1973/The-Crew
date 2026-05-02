import React from "react";
import { View, StyleSheet } from "react-native";

import { PT } from "@/components/PT";

interface MetaRowProps {
  /** Tokens like "156D AGO", "AFFINITY 50", "LAGOS" — joined by middle-dots. */
  parts: Array<string | null | undefined>;
  color?: string;
  style?: React.ComponentProps<typeof View>["style"];
}

/**
 * Print-style meta line:  156D AGO · AFFINITY 50 · LAGOS
 * Already uppercase + letter-spaced via the `meta` PT preset.
 */
export function MetaRow({ parts, color, style }: MetaRowProps) {
  const visible = parts.filter((p): p is string => !!p && p.length > 0);
  if (visible.length === 0) return null;
  return (
    <View style={[styles.row, style]}>
      <PT preset="meta" color={color}>
        {visible.join(" · ")}
      </PT>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
});
