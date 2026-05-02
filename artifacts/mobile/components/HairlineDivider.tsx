import React from "react";
import { View, StyleSheet, type ViewStyle } from "react-native";

import { useColors } from "@/hooks/useColors";

interface HairlineDividerProps {
  /** Use the lighter ink-3 hairline for sub-section separators. */
  soft?: boolean;
  style?: ViewStyle;
}

export function HairlineDivider({ soft, style }: HairlineDividerProps) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.line,
        { backgroundColor: soft ? colors.ink3 : colors.ink2 },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  line: {
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
});
