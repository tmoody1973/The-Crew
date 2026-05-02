import React, { useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { listHangs } from "@workspace/api-client-react";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { PrintHeader } from "@/components/PrintHeader";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";

function formatDate(dateStr: string | null | undefined): { day: string; time: string } {
  if (!dateStr) return { day: "TBD", time: "" };
  const d = new Date(dateStr);
  return {
    day: d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).toUpperCase(),
    time: d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase(),
  };
}

const STATUS_GLYPH: Record<string, string> = {
  draft: "◇",
  sent: "→",
  confirmed: "◆",
  completed: "✓",
  cancelled: "✕",
};

export default function PlanScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["hangs"],
    queryFn: () => listHangs(),
  });

  const hangs = data ?? [];

  const sections = useMemo(() => {
    const upcoming = hangs.filter((h) => ["sent", "confirmed"].includes(h.status));
    const drafts = hangs.filter((h) => h.status === "draft");
    const past = hangs.filter((h) => ["completed", "cancelled"].includes(h.status));

    const result: { title: string; data: typeof hangs; eyebrow: string }[] = [];
    if (upcoming.length) result.push({ title: "UPCOMING", eyebrow: "UPCOMING", data: upcoming });
    if (drafts.length) result.push({ title: "DRAFTS", eyebrow: "DRAFTS", data: drafts });
    if (past.length) result.push({ title: "PAST", eyebrow: "PAST", data: past });
    return result;
  }, [hangs]);

  const handleNewHang = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/hang/new");
  }, [router]);

  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.ink }]}>
      <View style={{ paddingTop: topPad }}>
        <StatusBar9to41 />
      </View>

      <PrintHeader
        title="Plan"
        eyebrow="No. 02 — THE CALENDAR"
        meta={`${hangs.length} hangs on the books`}
        right={
          <TouchableOpacity onPress={handleNewHang} testID="new-hang-btn">
            <Text style={[styles.addGlyph, { color: colors.terracotta }]}>+</Text>
          </TouchableOpacity>
        }
      />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.terracotta} />
        </View>
      ) : sections.length === 0 ? (
        <View style={styles.center}>
          <Text style={[styles.emptyTitle, { color: colors.paper }]}>Nothing on the calendar.</Text>
          <Text style={[styles.emptyText, { color: colors.stone }]}>
            Plan a hang and send personalized invites.
          </Text>
          <TouchableOpacity
            style={[styles.emptyBtn, { borderColor: colors.terracotta }]}
            onPress={handleNewHang}
          >
            <Text style={[styles.emptyBtnText, { color: colors.terracotta }]}>PLAN A HANG →</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(h) => h.id.toString()}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 100, paddingTop: 14 }}
          ItemSeparatorComponent={() => <HairlineDivider />}
          renderSectionHeader={({ section }) => (
            <View style={[styles.sectionHeader, { backgroundColor: colors.ink }]}>
              <Eyebrow>{section.title}</Eyebrow>
              <View style={{ height: 8 }} />
              {section.title === "DRAFTS" ? <DottedDivider /> : <HairlineDivider />}
            </View>
          )}
          renderSectionFooter={() => <View style={{ height: 22 }} />}
          renderItem={({ item }) => {
            const { day, time } = formatDate(item.scheduledAt ?? undefined);
            const confirmed = item.invitations.filter((i) => i.status === "yes").length;
            const total = item.invitations.length;
            return (
              <TouchableOpacity
                style={styles.row}
                onPress={() => router.push(`/hang/${item.id}`)}
                activeOpacity={0.6}
                testID={`hang-${item.id}`}
              >
                <View style={styles.dateCol}>
                  <Text style={[styles.dateDay, { color: colors.paper }]}>{day}</Text>
                  {time ? <Text style={[styles.dateTime, { color: colors.stone }]}>{time}</Text> : null}
                </View>
                <View style={styles.midCol}>
                  <Text style={[styles.placeName, { color: colors.paper }]} numberOfLines={1}>
                    {item.placeName || "Place TBD"}
                  </Text>
                  <Text style={[styles.metaLine, { color: colors.stone }]} numberOfLines={1}>
                    {STATUS_GLYPH[item.status] ?? "·"} {item.status.toUpperCase()}
                    {total > 0 ? `  ·  ${confirmed}/${total} CONFIRMED` : ""}
                    {item.vibe ? `  ·  ${item.vibe.toUpperCase()}` : ""}
                  </Text>
                </View>
                <Text style={[styles.chevron, { color: colors.stone }]}>›</Text>
              </TouchableOpacity>
            );
          }}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.terracotta} />
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  addGlyph: { fontSize: 36, fontFamily: SERIF, lineHeight: 36 },
  sectionHeader: { paddingHorizontal: 22, paddingTop: 18 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 14,
    gap: 14,
  },
  dateCol: { width: 78 },
  dateDay: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  dateTime: { fontSize: 11, fontFamily: SERIF, fontStyle: "italic", marginTop: 2 },
  midCol: { flex: 1 },
  placeName: { fontSize: 18, fontFamily: SERIF, letterSpacing: -0.2 },
  metaLine: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.2, marginTop: 4 },
  chevron: { fontSize: 24, fontFamily: SERIF, lineHeight: 24 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    paddingHorizontal: 40,
  },
  emptyTitle: { fontSize: 24, fontFamily: SERIF, letterSpacing: -0.3 },
  emptyText: { fontSize: 13, fontFamily: SERIF, textAlign: "center", lineHeight: 19, fontStyle: "italic" },
  emptyBtn: { paddingHorizontal: 18, paddingVertical: 12, borderWidth: 1, marginTop: 8 },
  emptyBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
