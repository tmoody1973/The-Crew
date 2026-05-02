import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, Image } from "react-native";
import { Feather } from "@expo/vector-icons";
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
}

interface ContactCardProps {
  contact: ContactSummary;
  onPress: () => void;
}

const TIER_LABELS: Record<string, string> = {
  inner_5: "Inner 5",
  sympathy_15: "Sympathy 15",
  affinity_50: "Affinity 50",
  unranked: "Unranked",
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

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function ContactCard({ contact, onPress }: ContactCardProps) {
  const colors = useColors();
  const drift = getDriftStatus(contact.tier, contact.daysSinceLastHang);

  const tierColor = {
    inner_5: colors.inner5,
    sympathy_15: colors.sympathy15,
    affinity_50: colors.affinity50,
    unranked: colors.unranked,
  }[contact.tier];

  const driftColor = drift === "danger" ? colors.driftWarning : drift === "warn" ? "#D4933C" : colors.driftOk;

  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
      onPress={onPress}
      activeOpacity={0.75}
      testID={`contact-card-${contact.id}`}
    >
      <View style={styles.avatarContainer}>
        {contact.photoUrl ? (
          <Image source={{ uri: contact.photoUrl }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatarFallback, { backgroundColor: tierColor + "22" }]}>
            <Text style={[styles.initials, { color: tierColor }]}>{getInitials(contact.name)}</Text>
          </View>
        )}
        {contact.locality === "diaspora" && (
          <View style={[styles.localityDot, { backgroundColor: colors.affinity50 }]} />
        )}
      </View>

      <View style={styles.info}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={1}>{contact.name}</Text>
          <View style={[styles.tierBadge, { backgroundColor: tierColor + "22" }]}>
            <Text style={[styles.tierText, { color: tierColor }]}>{TIER_LABELS[contact.tier]}</Text>
          </View>
        </View>

        <View style={styles.metaRow}>
          <Text style={[styles.hours, { color: colors.mutedForeground }]}>
            {contact.totalHallHours}h
          </Text>
          {contact.daysSinceLastHang != null && (
            <View style={styles.driftRow}>
              <View style={[styles.driftDot, { backgroundColor: driftColor }]} />
              <Text style={[styles.driftText, { color: driftColor }]}>
                {contact.daysSinceLastHang}d ago
              </Text>
            </View>
          )}
          {contact.locality === "diaspora" && (
            <Text style={[styles.diasporaTag, { color: colors.affinity50 }]}>diaspora</Text>
          )}
        </View>

        {contact.obsessions && contact.obsessions.length > 0 && (
          <Text style={[styles.obsessions, { color: colors.mutedForeground }]} numberOfLines={1}>
            {contact.obsessions.slice(0, 3).join(" · ")}
          </Text>
        )}
      </View>

      <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  avatarContainer: {
    position: "relative",
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
  },
  localityDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: "#fff",
  },
  info: {
    flex: 1,
    gap: 3,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  name: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    flex: 1,
  },
  tierBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  tierText: {
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  hours: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  driftRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  driftDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  driftText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  diasporaTag: {
    fontSize: 10,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  obsessions: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    marginTop: 1,
  },
});
