import React from "react";
import { View, TouchableOpacity, StyleSheet, type ViewProps } from "react-native";

import { PT } from "@/components/PT";
import { useColors } from "@/hooks/useColors";

interface ClaudeSuggestsCardProps extends ViewProps {
  /**
   * Eyebrow text shown next to the terracotta arrow. Pass without a leading
   * arrow ("Claude suggests") or with one ("↑ Next move") — both are accepted.
   */
  label?: string;
  /** Convenience structured content. If `children` is provided, takes precedence. */
  title?: string;
  body?: string;
  ctaLabel?: string;
  onPress?: () => void;
  /** Custom content for the body — preferred when arbitrary JSX is needed. */
  children?: React.ReactNode;
}

/**
 * "↑ CLAUDE SUGGESTS" callout — terracotta arrow + uppercase Inter eyebrow,
 * Georgia paper body, optional terracotta CTA underneath. Hairline border
 * box, no fill (per print prototype). Supports either structured (title/body)
 * or freeform (children) content.
 */
export function ClaudeSuggestsCard({
  label = "Claude suggests",
  title,
  body,
  ctaLabel,
  onPress,
  children,
  style,
  ...rest
}: ClaudeSuggestsCardProps) {
  const colors = useColors();
  // Strip a leading "↑ " from label so we don't double-render the arrow.
  const eyebrowText = label.replace(/^↑\s*/, "");

  return (
    <View {...rest} style={[styles.box, { borderColor: colors.ink2 }, style]}>
      <View style={styles.titleRow}>
        <PT preset="meta" color={colors.terracotta}>
          ↑
        </PT>
        <PT preset="eyebrow" color={colors.terracotta}>
          {eyebrowText}
        </PT>
      </View>

      {children ? (
        <View style={styles.children}>{children}</View>
      ) : (
        <>
          {body ? (
            <PT preset="serifBody" style={styles.body}>
              {body}
            </PT>
          ) : null}
          {title ? (
            <PT preset="serifItalic" color={colors.stone} style={styles.titleHint}>
              {title}
            </PT>
          ) : null}
        </>
      )}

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
  body: { marginTop: 4 },
  titleHint: { fontSize: 13 },
  children: { marginTop: 4, gap: 6 },
  cta: { marginTop: 8, paddingTop: 8 },
});
