import React from "react";
import { Text, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { useColors } from "@/hooks/useColors";
import { INTER_SB } from "@/constants/fonts";

interface Props {
  children: React.ReactNode;
  color?: string;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
}

export function Eyebrow({ children, color, style, containerStyle }: Props) {
  const colors = useColors();
  return (
    <View style={containerStyle}>
      <Text style={[styles.text, { color: color ?? colors.stone }, style]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: 10,
    fontFamily: INTER_SB,
    letterSpacing: 1.8,
    textTransform: "uppercase",
  },
});
