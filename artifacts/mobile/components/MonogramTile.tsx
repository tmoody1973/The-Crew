import React from "react";
import { View, Text, StyleSheet, Image } from "react-native";
import { useColors } from "@/hooks/useColors";
import { SERIF } from "@/constants/fonts";

interface Props {
  name: string;
  size?: number;
  /** Photo URL is intentionally ignored in list contexts (per print spec).
   *  Pass `showPhoto` only on the contact profile hero where we explicitly want the headshot. */
  photoUrl?: string | null;
  showPhoto?: boolean;
  accent?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return ((parts[0][0] ?? "") + (parts[parts.length - 1][0] ?? "")).toUpperCase();
}

export function MonogramTile({ name, size = 36, photoUrl, showPhoto, accent }: Props) {
  const colors = useColors();
  if (showPhoto && photoUrl) {
    return (
      <Image
        source={{ uri: photoUrl }}
        style={{ width: size, height: size, borderWidth: 1, borderColor: colors.ink2 }}
      />
    );
  }
  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderColor: accent ? colors.terracotta : colors.ink2,
        },
      ]}
    >
      <Text
        style={[
          styles.initials,
          {
            color: accent ? colors.terracotta : colors.paper,
            fontSize: Math.round(size * 0.42),
          },
        ]}
      >
        {getInitials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: {
    fontFamily: SERIF,
    letterSpacing: 0.5,
  },
});
