import React from "react";
import { View, StyleSheet } from "react-native";
import { useColors } from "@/hooks/useColors";

export function HairlineDivider({ color }: { color?: string }) {
  const colors = useColors();
  return <View style={[styles.line, { backgroundColor: color ?? colors.ink2 }]} />;
}

const styles = StyleSheet.create({
  line: { height: StyleSheet.hairlineWidth, width: "100%" },
});
