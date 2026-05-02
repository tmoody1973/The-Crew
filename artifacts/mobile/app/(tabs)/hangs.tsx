import React, { useCallback } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { HairlineDivider } from "@/components/HairlineDivider";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { useColors } from "@/hooks/useColors";
import { listHangs } from "@workspace/api-client-react";

const STATUS_LABEL: Record<string, string> = {
  draft: "DRAFT",
  sent: "SENT",
  confirmed: "LIVE",
  completed: "RECAPPED",
  cancelled: "CANCELLED",
};

const VIBE_LABELS: Record<string, string> = {
  chill: "chill",
  catch_up: "catch-up",
  activity: "activity",
  celebration: "celebration",
};

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "DATE TBD";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "DATE TBD";
  return d
    .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    .toUpperCase();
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

  const renderHang = ({ item }: { item: (typeof hangs)[0] }) => {
    const confirmed = item.invitations.filter((i) => i.status === "yes").length;
    const total = item.invitations.length;
    const statusLabel = STATUS_LABEL[item.status] ?? item.status.toUpperCase();
    const isLive = item.status === "confirmed";

    return (
      <TouchableOpacity
        style={styles.row}
        onPress={() => router.push(`/hang/${item.id}`)}
        activeOpacity={0.65}
        testID={`hang-${item.id}`}
      >
        <View style={styles.rowInfo}>
          <PT preset="serifBody" numberOfLines={1} style={styles.placeName}>
            {(item.placeName || "place tbd").toLowerCase()}
          </PT>
          <PT preset="meta" color={colors.stone} numberOfLines={1}>
            {formatDate(item.scheduledAt ?? undefined)}
            {total > 0 ? `  ·  ${confirmed}/${total} YES` : ""}
            {item.vibe ? `  ·  ${VIBE_LABELS[item.vibe] ?? item.vibe}` : ""}
          </PT>
        </View>
        <PT preset="meta" color={isLive ? colors.terracotta : colors.stone}>
          {statusLabel}
        </PT>
      </TouchableOpacity>
    );
  };

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
      <StatusBarRow />

      <View style={styles.titleRow}>
        <PT preset="serifDisplay">plan.</PT>
        <TouchableOpacity onPress={handleNewHang} testID="new-hang-btn">
          <PT preset="cta" color={colors.terracotta}>
            + new  →
          </PT>
        </TouchableOpacity>
      </View>

      <View style={styles.captionRow}>
        <PT preset="meta" color={colors.stone}>
          {hangs.length} hangs · {active.length} live
        </PT>
      </View>

      <HairlineDivider />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.terracotta} />
        </View>
      ) : hangs.length === 0 ? (
        <View style={styles.center}>
          <PT preset="serifTitle" align="center">
            no hangs yet.
          </PT>
          <PT preset="serifBody" color={colors.stone} align="center" style={styles.emptyBody}>
            plan a hang and send personalized invites to your crew.
          </PT>
          <TouchableOpacity onPress={handleNewHang} style={{ paddingTop: 8 }}>
            <PT preset="cta" color={colors.terracotta}>
              + plan a hang  →
            </PT>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={[...active, ...past]}
          keyExtractor={(h) => h.id.toString()}
          renderItem={renderHang}
          ItemSeparatorComponent={() => <HairlineDivider />}
          contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.terracotta} />
          }
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            active.length > 0 && past.length > 0 ? (
              <View style={styles.sectionHeader}>
                <PT preset="meta" color={colors.stone}>
                  Upcoming
                </PT>
              </View>
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  captionRow: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 18 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 12,
  },
  rowInfo: { flex: 1, gap: 4 },
  placeName: { fontSize: 19, lineHeight: 22 },
  sectionHeader: { paddingHorizontal: 20, paddingVertical: 14 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyBody: { fontSize: 15 },
});
