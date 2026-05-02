import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { useColors } from "@/hooks/useColors";
import { SERIF, INTER_SB, INTER_MED } from "@/constants/fonts";

export interface VenueSummary {
  id: string;
  name: string;
  address: string;
  category: string;
  talkFriendlinessScore: number;
  rationale: string;
  bestTime: string;
  tags: string[];
}

interface VenueCardProps {
  venue: VenueSummary;
  onPress?: () => void;
  showScore?: boolean;
  selected?: boolean;
  large?: boolean;
}

export function VenueCard({ venue, onPress, showScore = true, selected, large = false }: VenueCardProps) {
  const colors = useColors();
  const accent = selected ? colors.terracotta : colors.ink2;

  const content = (
    <View
      style={[
        styles.card,
        {
          borderLeftColor: selected ? colors.terracotta : colors.stone,
          borderLeftWidth: 2,
          borderTopColor: accent,
          borderBottomColor: accent,
          borderRightColor: accent,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderRightWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.titleArea}>
          <Text style={[styles.eyebrow, { color: colors.stone }]}>
            {(venue.category || "place").toUpperCase()} · {(venue.bestTime || "anytime").toUpperCase()}
          </Text>
          <Text style={[large ? styles.nameLarge : styles.name, { color: colors.paper }]} numberOfLines={2}>
            {venue.name}
          </Text>
          {venue.address ? (
            <Text style={[styles.address, { color: colors.stone }]} numberOfLines={1}>
              {venue.address}
            </Text>
          ) : null}
        </View>
        {showScore && venue.talkFriendlinessScore > 0 && (
          <View style={styles.scoreBlock}>
            <Text
              style={[
                large ? styles.scoreLarge : styles.score,
                { color: colors.terracotta },
              ]}
            >
              {venue.talkFriendlinessScore}
            </Text>
            <Text style={[styles.scoreLabel, { color: colors.stone }]}>TALK</Text>
          </View>
        )}
      </View>

      {venue.rationale ? (
        <Text style={[styles.rationale, { color: colors.paper }]} numberOfLines={large ? 4 : 2}>
          "{venue.rationale}"
        </Text>
      ) : null}

      {venue.tags.length > 0 && (
        <Text style={[styles.tags, { color: colors.stone }]} numberOfLines={1}>
          {venue.tags.slice(0, 4).join(" · ").toUpperCase()}
        </Text>
      )}
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.7} testID={`venue-${venue.id}`}>
        {content}
      </TouchableOpacity>
    );
  }
  return content;
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 10,
  },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  titleArea: { flex: 1, gap: 4 },
  eyebrow: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.6 },
  name: { fontSize: 20, fontFamily: SERIF, letterSpacing: -0.2 },
  nameLarge: { fontSize: 32, fontFamily: SERIF, letterSpacing: -0.5, lineHeight: 36 },
  address: { fontSize: 11, fontFamily: SERIF, fontStyle: "italic" },
  scoreBlock: { alignItems: "center", minWidth: 60 },
  score: { fontSize: 32, fontFamily: SERIF, letterSpacing: -1, lineHeight: 36 },
  scoreLarge: { fontSize: 72, fontFamily: SERIF, letterSpacing: -2, lineHeight: 76 },
  scoreLabel: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.6, marginTop: 2 },
  rationale: { fontSize: 13, fontFamily: SERIF, fontStyle: "italic", lineHeight: 19 },
  tags: { fontSize: 10, fontFamily: INTER_MED, letterSpacing: 1.2 },
});
