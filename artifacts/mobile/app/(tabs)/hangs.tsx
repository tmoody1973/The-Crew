import React, { useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { listHangs } from "@workspace/api-client-react";

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  draft: { label: "Draft", color: "#A09888", icon: "edit-3" },
  sent: { label: "Sent", color: "#7B9E87", icon: "send" },
  confirmed: { label: "Confirmed", color: "#C45E3C", icon: "check-circle" },
  completed: { label: "Done", color: "#6B85A0", icon: "check-square" },
  cancelled: { label: "Cancelled", color: "#D94F3D", icon: "x-circle" },
};

const VIBE_LABELS: Record<string, string> = {
  chill: "Chill",
  catch_up: "Catch Up",
  activity: "Activity",
  celebration: "Celebration",
};

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "No date set";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function HangsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["hangs"],
    queryFn: () => listHangs(),
  });

  const hangs = data ?? [];
  const active = hangs.filter((h) => !["completed", "cancelled"].includes(h.status));
  const past = hangs.filter((h) => ["completed", "cancelled"].includes(h.status));

  const handleNewHang = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/hang/new");
  }, [router]);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const renderHang = ({ item }: { item: (typeof hangs)[0] }) => {
    const config = STATUS_CONFIG[item.status] ?? STATUS_CONFIG.draft;
    const confirmed = item.invitations.filter((i) => i.status === "yes").length;
    const total = item.invitations.length;

    return (
      <TouchableOpacity
        style={[styles.hangCard, { backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => router.push(`/hang/${item.id}`)}
        activeOpacity={0.75}
        testID={`hang-${item.id}`}
      >
        <View style={styles.hangHeader}>
          <View style={[styles.statusDot, { backgroundColor: config.color }]} />
          <View style={styles.hangInfo}>
            <Text style={[styles.hangPlace, { color: colors.foreground }]} numberOfLines={1}>
              {item.placeName || "Place TBD"}
            </Text>
            <Text style={[styles.hangDate, { color: colors.mutedForeground }]}>
              {formatDate(item.scheduledAt ?? undefined)}
            </Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: config.color + "22" }]}>
            <Text style={[styles.statusText, { color: config.color }]}>{config.label}</Text>
          </View>
        </View>

        {total > 0 && (
          <View style={styles.invitees}>
            <View style={styles.rsvpRow}>
              <Feather name="users" size={12} color={colors.mutedForeground} />
              <Text style={[styles.rsvpText, { color: colors.mutedForeground }]}>
                {confirmed}/{total} confirmed
              </Text>
              {item.vibe && (
                <View style={[styles.vibePill, { backgroundColor: colors.secondary }]}>
                  <Text style={[styles.vibeText, { color: colors.mutedForeground }]}>
                    {VIBE_LABELS[item.vibe] ?? item.vibe}
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}

        {item.status === "completed" && !item.recappedAt && (
          <TouchableOpacity
            style={[styles.recapBtn, { backgroundColor: colors.primary + "15", borderColor: colors.primary }]}
            onPress={() => router.push(`/hang/${item.id}/recap`)}
          >
            <Feather name="clock" size={12} color={colors.primary} />
            <Text style={[styles.recapText, { color: colors.primary }]}>Log Hall hours</Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    );
  };

  const topPadValue = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPadValue + 8 }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>Hangs</Text>
        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
          onPress={handleNewHang}
          testID="new-hang-btn"
        >
          <Feather name="plus" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : hangs.length === 0 ? (
        <View style={styles.center}>
          <Feather name="calendar" size={40} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No hangs yet</Text>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
            Plan a hang and send personalized invites to your crew.
          </Text>
          <TouchableOpacity
            style={[styles.emptyBtn, { backgroundColor: colors.primary }]}
            onPress={handleNewHang}
          >
            <Text style={styles.emptyBtnText}>Plan a hang</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={[...active, ...past]}
          keyExtractor={(h) => h.id.toString()}
          renderItem={renderHang}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 100 }]}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />
          }
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            active.length > 0 && past.length > 0 ? (
              <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>UPCOMING</Text>
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  title: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.5,
  },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  list: {
    paddingHorizontal: 20,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 40,
  },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
  emptyBtn: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10, marginTop: 4 },
  emptyBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  sectionLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    marginBottom: 10,
  },
  hangCard: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  hangHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  hangInfo: { flex: 1 },
  hangPlace: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  hangDate: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  invitees: { gap: 8 },
  rsvpRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  rsvpText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  vibePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  vibeText: { fontSize: 10, fontFamily: "Inter_500Medium" },
  recapBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
  },
  recapText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
});
