import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { useColors } from "@/hooks/useColors";

type FeatherIconName = ComponentProps<typeof Feather>["name"];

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
}

function getScoreColor(score: number, colors: ReturnType<typeof useColors>): string {
  if (score >= 85) return colors.driftOk;
  if (score >= 70) return "#D4933C";
  return colors.driftWarning;
}

const CATEGORY_ICONS: Record<string, FeatherIconName> = {
  cafe: "coffee",
  bar: "sun",
  brewery: "droplet",
  bookstore: "book",
  "record-shop": "disc",
  outdoor: "wind",
  restaurant: "scissors",
  community: "users",
};

export function VenueCard({ venue, onPress, showScore = true }: VenueCardProps) {
  const colors = useColors();
  const scoreColor = getScoreColor(venue.talkFriendlinessScore, colors);
  const icon: FeatherIconName = CATEGORY_ICONS[venue.category] ?? "map-pin";

  const content = (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.header}>
        <View style={[styles.iconContainer, { backgroundColor: colors.secondary }]}>
          <Feather name={icon} size={18} color={colors.primary} />
        </View>
        <View style={styles.titleArea}>
          <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={1}>{venue.name}</Text>
          <Text style={[styles.category, { color: colors.mutedForeground }]}>
            {venue.category} · {venue.bestTime}
          </Text>
        </View>
        {showScore && (
          <View style={[styles.scoreBadge, { backgroundColor: scoreColor + "22" }]}>
            <Text style={[styles.scoreText, { color: scoreColor }]}>{venue.talkFriendlinessScore}</Text>
          </View>
        )}
      </View>

      <Text style={[styles.rationale, { color: colors.mutedForeground }]} numberOfLines={2}>
        {venue.rationale}
      </Text>

      <View style={styles.tags}>
        {venue.tags.slice(0, 4).map((tag) => (
          <View key={tag} style={[styles.tag, { backgroundColor: colors.secondary }]}>
            <Text style={[styles.tagText, { color: colors.secondaryForeground }]}>{tag}</Text>
          </View>
        ))}
      </View>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.75} testID={`venue-${venue.id}`}>
        {content}
      </TouchableOpacity>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  card: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  titleArea: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  category: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textTransform: "capitalize",
  },
  scoreBadge: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  scoreText: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
  },
  rationale: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 19,
  },
  tags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagText: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
  },
});
