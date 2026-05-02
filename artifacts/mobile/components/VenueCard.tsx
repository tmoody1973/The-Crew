import React from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";

import { HairlineDivider } from "@/components/HairlineDivider";
import { PT } from "@/components/PT";
import { useColors } from "@/hooks/useColors";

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
  /** When true, render the full Place-detail layout (giant 91 score + breakdown). */
  detailed?: boolean;
}

// Print-only iconography: single-letter monogram per category. No emoji.
const CATEGORY_GLYPHS: Record<string, string> = {
  cafe: "C",
  bar: "B",
  brewery: "B",
  bookstore: "L",
  "record-shop": "R",
  outdoor: "O",
  restaurant: "R",
  community: "H",
};

/**
 * Print-style venue row — flat hairline layout, glyph + Georgia paper name,
 * uppercase Inter stone meta (`CAFÉ · BEST 2PM`), trailing big score in
 * Georgia paper. The `detailed` variant matches print 16's place detail page.
 */
export function VenueCard({ venue, onPress, showScore = true, detailed = false }: VenueCardProps) {
  const colors = useColors();
  const glyph = CATEGORY_GLYPHS[venue.category] ?? "◆";

  if (detailed) {
    return (
      <View style={styles.detail}>
        <PT preset="eyebrow" color={colors.stone}>
          Talk-friendliness
        </PT>
        <PT preset="serifTitle" style={styles.detailName}>
          {venue.name.toLowerCase()}
        </PT>
        <PT preset="meta" color={colors.stone} style={styles.detailMeta}>
          {(venue.address || "").toUpperCase()}
        </PT>

        <View style={styles.scoreRow}>
          <PT preset="serifDisplay" style={styles.bigScore}>
            {venue.talkFriendlinessScore}
          </PT>
          <View style={styles.scoreSide}>
            <PT preset="serifItalic" color={colors.stone}>
              {venue.rationale || "built for sitting and reading"}
            </PT>
            <PT preset="meta" color={colors.terracotta} style={styles.bestTime}>
              {(venue.bestTime || "BEST 2PM").toUpperCase()}  ·  ↑ Claude
            </PT>
          </View>
        </View>

        {venue.tags.length > 0 && (
          <View style={styles.tagsRow}>
            {venue.tags.slice(0, 5).map((tag) => (
              <PT key={tag} preset="serifBody" color={colors.paper} style={styles.tagChip}>
                {tag.toLowerCase()}
              </PT>
            ))}
          </View>
        )}

        <HairlineDivider style={{ marginTop: 12 }} />
      </View>
    );
  }

  const content = (
    <View style={styles.row}>
      <View style={styles.glyphBox}>
        <PT preset="serifTitle" color={colors.paper} style={styles.glyph}>
          {glyph}
        </PT>
      </View>
      <View style={styles.info}>
        <PT preset="serifBody" numberOfLines={1} style={styles.name}>
          {venue.name.toLowerCase()}
        </PT>
        <PT preset="meta" color={colors.stone} numberOfLines={1}>
          {(venue.category || "").toUpperCase()}
          {venue.bestTime ? `  ·  ${venue.bestTime.toUpperCase()}` : ""}
        </PT>
      </View>
      {showScore && venue.talkFriendlinessScore > 0 && (
        <PT preset="serifTitle" color={colors.paper} style={styles.score}>
          {venue.talkFriendlinessScore}
        </PT>
      )}
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.65} testID={`venue-${venue.id}`}>
        {content}
      </TouchableOpacity>
    );
  }
  return content;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  glyphBox: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: { fontSize: 22, lineHeight: 26 },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 19, lineHeight: 22 },
  score: { fontSize: 22, lineHeight: 22 },
  detail: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 6,
  },
  detailName: { fontSize: 28, lineHeight: 32, marginTop: 4 },
  detailMeta: { marginBottom: 12 },
  scoreRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 18,
    marginVertical: 8,
  },
  bigScore: { fontSize: 64, lineHeight: 64 },
  scoreSide: { flex: 1, gap: 6, paddingTop: 6 },
  bestTime: { marginTop: 4 },
  tagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 8,
  },
  tagChip: {
    fontSize: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#f4f1e8",
    paddingBottom: 1,
  },
});
