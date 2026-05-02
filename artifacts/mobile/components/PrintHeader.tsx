import React from "react";
import { View, Text, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { useColors } from "@/hooks/useColors";
import { SERIF, INTER_SB } from "@/constants/fonts";
import { HairlineDivider } from "./HairlineDivider";

interface Props {
  title: string;
  eyebrow?: string;
  meta?: string;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function PrintHeader({ title, eyebrow, meta, right, style }: Props) {
  const colors = useColors();
  return (
    <View style={[styles.wrap, style]}>
      {eyebrow ? (
        <Text style={[styles.eyebrow, { color: colors.stone }]}>{eyebrow}</Text>
      ) : null}
      <View style={styles.row}>
        <Text style={[styles.title, { color: colors.paper }]}>{title}</Text>
        {right}
      </View>
      {meta ? <Text style={[styles.meta, { color: colors.stone }]}>{meta}</Text> : null}
      <View style={{ height: 14 }} />
      <HairlineDivider />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 22, paddingTop: 14 },
  eyebrow: {
    fontSize: 10,
    fontFamily: INTER_SB,
    letterSpacing: 2,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  title: { fontSize: 38, fontFamily: SERIF, letterSpacing: -0.5, lineHeight: 42 },
  meta: { fontSize: 12, fontFamily: SERIF, fontStyle: "italic", marginTop: 4 },
});
