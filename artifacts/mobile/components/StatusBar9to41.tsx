import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { useColors } from "@/hooks/useColors";
import { INTER_SB } from "@/constants/fonts";

interface Props {
  title?: string;
}

export function StatusBar9to41({ title = "The Crew" }: Props) {
  const colors = useColors();
  return (
    <View style={[styles.bar, { borderBottomColor: colors.ink2 }]}>
      <Text style={[styles.side, { color: colors.paper }]}>9:41</Text>
      <Text style={[styles.center, { color: colors.stone }]}>···  {title}  ···</Text>
      <Text style={[styles.side, { color: colors.paper }]}>●●●●</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  side: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 0.3 },
  center: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.2 },
});
