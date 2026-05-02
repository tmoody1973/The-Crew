import React from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";

import { MonogramTile } from "@/components/MonogramTile";
import { PT } from "@/components/PT";
import { useColors } from "@/hooks/useColors";

export interface ContactSummary {
  id: number;
  name: string;
  photoUrl?: string | null;
  tier: "inner_5" | "sympathy_15" | "affinity_50" | "unranked";
  locality: "local" | "diaspora";
  totalHallHours: number;
  daysSinceLastHang?: number | null;
  obsessions?: string[] | null;
  city?: string | null;
}

interface ContactCardProps {
  contact: ContactSummary;
  onPress: () => void;
  /** Show selected state in wizard / multi-pick contexts. */
  selected?: boolean;
  /** Trailing element override (e.g. a custom day-counter chip). */
  trailing?: React.ReactNode;
}

const TIER_LABELS: Record<string, string> = {
  inner_5: "Inner 5",
  sympathy_15: "Sympathy 15",
  affinity_50: "Affinity 50",
  unranked: "Unranked",
};

function formatDays(days: number | null | undefined): string | null {
  if (days == null) return null;
  if (days === 0) return "TODAY";
  return `${days}D AGO`;
}

/**
 * Print-style flat row: monogram tile + Georgia paper name on line 1,
 * uppercase Inter stone meta (`156D AGO · AFFINITY 50 · LAGOS`) on line 2,
 * `›` chevron right. No card fill, no shadow, no tier color, no obsessions
 * preview, no hours number — those are conveyed in the contact profile
 * surface, not in the list.
 */
export function ContactCard({ contact, onPress, selected, trailing }: ContactCardProps) {
  const colors = useColors();

  const metaParts = [
    formatDays(contact.daysSinceLastHang),
    TIER_LABELS[contact.tier],
    contact.city ?? (contact.locality === "diaspora" ? "DIASPORA" : null),
  ].filter((p): p is string => !!p);

  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      activeOpacity={0.65}
      testID={`contact-card-${contact.id}`}
    >
      <MonogramTile name={contact.name} selected={selected} />

      <View style={styles.info}>
        <PT preset="serifBody" numberOfLines={1} style={styles.name}>
          {contact.name.toLowerCase()}
        </PT>
        <PT preset="meta" color={colors.stone} numberOfLines={1}>
          {metaParts.join(" · ")}
        </PT>
      </View>

      {trailing ?? (
        <PT preset="serifTitle" color={colors.stone} style={styles.chevron}>
          ›
        </PT>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  info: {
    flex: 1,
    gap: 4,
  },
  name: {
    fontSize: 19,
    lineHeight: 22,
  },
  chevron: {
    fontSize: 20,
    lineHeight: 20,
  },
});
