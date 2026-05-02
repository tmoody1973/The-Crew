import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { useColors } from "@/hooks/useColors";
import { INTER_MED, INTER_SB } from "@/constants/fonts";

interface Props {
  url?: string;
}

export function FauxBrowserBar({ url = "thecrew.app/r" }: Props) {
  const colors = useColors();
  return (
    <View style={[styles.bar, { backgroundColor: colors.ink2, borderBottomColor: colors.ink3 }]}>
      <View style={styles.dots}>
        <View style={[styles.dot, { backgroundColor: "#ff5f56" }]} />
        <View style={[styles.dot, { backgroundColor: "#ffbd2e" }]} />
        <View style={[styles.dot, { backgroundColor: "#27c93f" }]} />
      </View>
      <View style={[styles.urlPill, { backgroundColor: colors.ink }]}>
        <Text style={[styles.lock, { color: colors.stone }]}>⚿</Text>
        <Text style={[styles.url, { color: colors.paper }]} numberOfLines={1}>{url}</Text>
      </View>
      <Text style={[styles.share, { color: colors.stone }]}>↑</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  urlPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  lock: { fontSize: 10, fontFamily: INTER_SB },
  url: { fontSize: 12, fontFamily: INTER_MED, flex: 1 },
  share: { fontSize: 16, fontFamily: INTER_SB, paddingHorizontal: 4 },
});
