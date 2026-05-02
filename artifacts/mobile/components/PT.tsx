import React from "react";
import { Text as RNText, type TextProps, type TextStyle, StyleSheet } from "react-native";

import {
  SANS_MEDIUM,
  SANS_SEMIBOLD,
  SERIF_ITALIC,
  SERIF_REGULAR,
  SERIF_SEMIBOLD,
  TRACKING_EYEBROW,
  TRACKING_WIDE,
} from "@/constants/typography";
import { useColors } from "@/hooks/useColors";

type Preset =
  | "serifDisplay"
  | "serifTitle"
  | "serifBody"
  | "serifItalic"
  | "eyebrow"
  | "meta"
  | "tag"
  | "cta";

interface PTProps extends TextProps {
  preset?: Preset;
  color?: string;
  align?: TextStyle["align"] extends never ? "left" | "center" | "right" : "left" | "center" | "right";
}

/**
 * The Crew typography wrapper.
 *
 * Use `preset` to pick a print-system style; pass `color` to override
 * (defaults to paper for serif, stone for meta/eyebrow). All Inter presets
 * render uppercase with tracking.
 */
export function PT({ preset = "serifBody", color, align, style, children, ...rest }: PTProps) {
  const colors = useColors();

  const baseStyle = stylesByPreset[preset];
  const defaultColor =
    preset === "eyebrow" || preset === "meta" || preset === "tag"
      ? colors.stone
      : preset === "cta"
        ? colors.terracotta
        : colors.paper;

  return (
    <RNText
      {...rest}
      style={[baseStyle, { color: color ?? defaultColor, textAlign: align }, style]}
    >
      {children}
    </RNText>
  );
}

const stylesByPreset: Record<Preset, TextStyle> = StyleSheet.create({
  serifDisplay: {
    fontFamily: SERIF_REGULAR,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.5,
  },
  serifTitle: {
    fontFamily: SERIF_REGULAR,
    fontSize: 22,
    lineHeight: 26,
  },
  serifBody: {
    fontFamily: SERIF_REGULAR,
    fontSize: 16,
    lineHeight: 22,
  },
  serifItalic: {
    fontFamily: SERIF_ITALIC,
    fontSize: 15,
    lineHeight: 21,
  },
  eyebrow: {
    fontFamily: SANS_MEDIUM,
    fontSize: 11,
    letterSpacing: TRACKING_EYEBROW,
    textTransform: "uppercase",
  },
  meta: {
    fontFamily: SANS_MEDIUM,
    fontSize: 11,
    letterSpacing: TRACKING_WIDE,
    textTransform: "uppercase",
  },
  tag: {
    fontFamily: SANS_SEMIBOLD,
    fontSize: 10,
    letterSpacing: TRACKING_WIDE,
    textTransform: "uppercase",
  },
  cta: {
    fontFamily: SANS_SEMIBOLD,
    fontSize: 13,
    letterSpacing: TRACKING_EYEBROW,
    textTransform: "uppercase",
  },
}) as Record<Preset, TextStyle>;

export { SERIF_REGULAR, SERIF_ITALIC, SERIF_SEMIBOLD };
