import React, { useMemo } from "react";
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
import { useQuery } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { listHangs } from "@workspace/api-client-react";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { PrintHeader } from "@/components/PrintHeader";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { HallHoursRuler } from "@/components/HallHoursRuler";
import { SERIF, INTER_SB } from "@/constants/fonts";

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).toUpperCase();
}

export default function RecapScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["hangs"],
    queryFn: () => listHangs(),
  });

  const hangs = data ?? [];

  const { needRecap, recapped } = useMemo(() => {
    const completed = hangs.filter((h) => h.status === "completed");
    return {
      needRecap: completed.filter((h) => !h.recappedAt),
      recapped: completed.filter((h) => h.recappedAt),
    };
  }, [hangs]);

  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.ink }]}>
      <View style={{ paddingTop: topPad }}>
        <StatusBar9to41 />
      </View>

      <PrintHeader
        title="Recap"
        eyebrow="No. 03 — HALL HOURS LEDGER"
        meta={`${needRecap.length} awaiting · ${recapped.length} logged`}
      />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.terracotta} />
        </View>
      ) : needRecap.length === 0 && recapped.length === 0 ? (
        <View style={styles.center}>
          <Text style={[styles.emptyTitle, { color: colors.paper }]}>No completed hangs.</Text>
          <Text style={[styles.emptyText, { color: colors.stone }]}>
            Once a hang wraps, you can log Hall hours here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={[
            ...(needRecap.length ? [{ kind: "header" as const, title: "AWAITING RECAP", dotted: true }] : []),
            ...needRecap.map((h) => ({ kind: "row" as const, hang: h, awaiting: true })),
            ...(recapped.length ? [{ kind: "header" as const, title: "LOGGED", dotted: false }] : []),
            ...recapped.map((h) => ({ kind: "row" as const, hang: h, awaiting: false })),
          ]}
          keyExtractor={(item, idx) =>
            item.kind === "header" ? `h-${item.title}` : `r-${item.hang.id}-${idx}`
          }
          contentContainerStyle={{ paddingBottom: insets.bottom + 100, paddingTop: 14 }}
          renderItem={({ item }) => {
            if (item.kind === "header") {
              return (
                <View style={styles.sectionHeader}>
                  <Eyebrow color={item.dotted ? colors.terracotta : colors.stone}>{item.title}</Eyebrow>
                  <View style={{ height: 8 }} />
                  {item.dotted ? <DottedDivider /> : <HairlineDivider />}
                </View>
              );
            }
            const h = item.hang;
            const totalContacts = h.invitations.filter((i) => i.status === "yes").length;
            const estHours = Math.round(((h.durationMinutes ?? 90) / 60) * 10) / 10;
            return (
              <TouchableOpacity
                style={styles.recapRow}
                onPress={() => router.push(`/hang/${h.id}/recap`)}
                activeOpacity={0.6}
              >
                <View style={styles.rowHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.dateLine, { color: colors.stone }]}>
                      {formatDate(h.scheduledAt ?? undefined)}
                    </Text>
                    <Text style={[styles.placeName, { color: colors.paper }]} numberOfLines={1}>
                      {h.placeName || "Untitled hang"}
                    </Text>
                    <Text style={[styles.crewLine, { color: colors.stone }]} numberOfLines={1}>
                      {totalContacts} attended · ≈{estHours}h
                    </Text>
                  </View>
                  {item.awaiting ? (
                    <View style={[styles.cta, { borderColor: colors.terracotta }]}>
                      <Text style={[styles.ctaText, { color: colors.terracotta }]}>LOG →</Text>
                    </View>
                  ) : (
                    <Text style={[styles.dot, { color: colors.stone }]}>◆</Text>
                  )}
                </View>
                <View style={{ height: 10 }} />
                <HallHoursRuler hours={Math.round(estHours * totalContacts)} compact showLabel={false} />
                <View style={{ height: 4 }} />
                <HairlineDivider />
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
  sectionHeader: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 6 },
  recapRow: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 4 },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  dateLine: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
  placeName: { fontSize: 18, fontFamily: SERIF, marginTop: 2, letterSpacing: -0.2 },
  crewLine: { fontSize: 11, fontFamily: SERIF, fontStyle: "italic", marginTop: 2 },
  cta: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  ctaText: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  dot: { fontSize: 14, fontFamily: SERIF },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 40,
  },
  emptyTitle: { fontSize: 24, fontFamily: SERIF, letterSpacing: -0.3 },
  emptyText: { fontSize: 13, fontFamily: SERIF, fontStyle: "italic", textAlign: "center", lineHeight: 19 },
});
