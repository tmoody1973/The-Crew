import React from "react";
import { View, StyleSheet } from "react-native";

import { PT } from "@/components/PT";
import { useColors } from "@/hooks/useColors";

/**
 * Faux iOS status row shown at the top of every full-screen view in the
 * print prototype:  9:41  ···  The Crew  ···  ●●●●
 * Renders identically across platforms (paper text on ink, no real clock).
 */
export function StatusBarRow() {
  const colors = useColors();
  return (
    <View style={[styles.row, { backgroundColor: colors.ink }]}>
      <PT preset="meta" color={colors.paper} style={styles.side}>
        9:41
      </PT>
      <PT preset="meta" color={colors.stone}>
        ··· The Crew ···
      </PT>
      <PT preset="meta" color={colors.paper} style={[styles.side, styles.right]}>
        ●●●●
      </PT>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6,
  },
  side: {
    minWidth: 60,
  },
  right: {
    textAlign: "right",
  },
});
