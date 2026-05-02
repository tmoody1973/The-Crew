import React from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";

import { PT } from "@/components/PT";
import { useColors } from "@/hooks/useColors";

interface ClaudeSuggestsCardProps {
  title: string;
  body: string;
  ctaLabel?: string;
  onPress?: () => void;
}

/**
 * "↑ CLAUDE SUGGESTS" callout — terracotta arrow + uppercase Inter title,
 * Georgia paper body, optional terracotta CTA underneath. Hairline border
 * box, no fill (per print prototype).
 */
export function ClaudeSuggestsCard({ title, body, ctaLabel, onPress }: ClaudeSuggestsCardProps) {
  const colors = useColors();
  return (
    <View style={[styles.box, { borderColor: colors.ink2 }]}>
      <View style={styles.titleRow}>
        <PT preset="meta" color={colors.terracotta}>
          ↑
        </PT>
        <PT preset="eyebrow" color={colors.terracotta}>
          Claude suggests
        </PT>
      </View>
      <PT preset="serifBody" style={styles.body}>
        {body}
      </PT>
      <PT preset="serifItalic" color={colors.stone} style={styles.titleHint}>
        {title}
      </PT>
      {ctaLabel && (
        <TouchableOpacity onPress={onPress} style={styles.cta} activeOpacity={0.7}>
          <PT preset="cta" color={colors.terracotta}>
            {ctaLabel}  →
          </PT>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 8,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  body: {
    marginTop: 4,
  },
  titleHint: {
    fontSize: 13,
  },
  cta: {
    marginTop: 8,
    paddingTop: 8,
  },
});
