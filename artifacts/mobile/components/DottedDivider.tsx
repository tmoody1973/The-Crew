import React from "react";
import { View, StyleSheet } from "react-native";
import Svg, { Line } from "react-native-svg";
import { useColors } from "@/hooks/useColors";

interface Props {
  color?: string;
  height?: number;
}

export function DottedDivider({ color, height = 1 }: Props) {
  const colors = useColors();
  const stroke = color ?? colors.stone;
  return (
    <View style={[styles.wrap, { height: Math.max(height, 2) }]}>
      <Svg width="100%" height={Math.max(height, 2)}>
        <Line
          x1="0"
          y1="1"
          x2="100%"
          y2="1"
          stroke={stroke}
          strokeWidth={height}
          strokeDasharray="4 6"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },
});
