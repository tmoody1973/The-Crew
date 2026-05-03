import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { useColors } from "@/hooks/useColors";
import { MonogramTile } from "./MonogramTile";
import { SERIF, INTER_SB, INTER_MED } from "@/constants/fonts";

export interface ContactSummary {
  id: number;
  name: string;
  photoUrl?: string | null;
  tier: "inner_5" | "sympathy_15" | "affinity_50" | "unranked";
  locality: "local" | "diaspora";
  totalHallHours: number;
  daysSinceLastHang?: number | null;
  obsessions?: string[] | null;
}

interface ContactCardProps {
  contact: ContactSummary;
  onPress: () => void;
  drifting?: boolean;
  inTown?: boolean;
}

const TIER_LABELS: Record<string, string> = {
  inner_5: "INNER 5",
  sympathy_15: "SYMPATHY 15",
  affinity_50: "AFFINITY 50",
  unranked: "UNRANKED",
};

function getDriftStatus(tier: string, days: number | null | undefined): "ok" | "warn" | "danger" {
  if (days == null) return "ok";
  const thresholds: Record<string, number> = {
    inner_5: 21,
    sympathy_15: 45,
    affinity_50: 90,
    unranked: 180,
  };
  const threshold = thresholds[tier] ?? 90;
  if (days > threshold * 1.5) return "danger";
  if (days > threshold) return "warn";
  return "ok";
}

export function ContactCard({ contact, onPress, drifting, inTown }: ContactCardProps) {
  const colors = useColors();
  const drift = drifting ? "danger" : getDriftStatus(contact.tier, contact.daysSinceLastHang);
  const isDanger = drift === "danger";

  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      activeOpacity={0.6}
      testID={`contact-card-${contact.id}`}
    >
      <MonogramTile name={contact.name} size={40} accent={isDanger} />

      <View style={styles.info}>
        <Text style={[styles.name, { color: colors.paper }]} numberOfLines={1}>
          {contact.name}
        </Text>
        <View style={styles.metaRow}>
          {contact.daysSinceLastHang != null ? (
            <Text
              style={[
                styles.meta,
                { color: isDanger ? colors.terracotta : colors.stone },
              ]}
            >
              {contact.daysSinceLastHang}D AGO
            </Text>
          ) : (
            <Text style={[styles.meta, { color: colors.stone }]}>NEVER</Text>
          )}
          <Text style={[styles.meta, { color: colors.stone }]}>·</Text>
          <Text style={[styles.meta, { color: colors.stone }]}>
            {TIER_LABELS[contact.tier] ?? "UNRANKED"}
          </Text>
          {inTown ? (
            <>
              <Text style={[styles.meta, { color: colors.stone }]}>·</Text>
              <Text
                style={[styles.meta, { color: colors.terracotta }]}
                testID={`in-town-badge-${contact.id}`}
              >
                IN TOWN
              </Text>
            </>
          ) : null}
        </View>
      </View>

      <Text style={[styles.chevron, { color: colors.stone }]}>›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 22,
    gap: 14,
  },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 19, fontFamily: SERIF, letterSpacing: -0.2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  meta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
  chevron: { fontSize: 24, fontFamily: SERIF, lineHeight: 24 },
});
