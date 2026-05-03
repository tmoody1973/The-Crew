import React, { useMemo } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Platform } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { listContacts, listRituals } from "@workspace/api-client-react";
import type { ContactSummary } from "@/components/ContactCard";
import { effectiveThreshold, isDriftingFor } from "@/utils/drift";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { PrintHeader } from "@/components/PrintHeader";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { MonogramTile } from "@/components/MonogramTile";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";

const TIER_LABEL: Record<string, string> = {
  inner_5: "INNER 5",
  sympathy_15: "SYMPATHY 15",
  affinity_50: "AFFINITY 50",
  unranked: "UNRANKED",
};

export default function DriftFeedScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data, isLoading } = useQuery({ queryKey: ["contacts"], queryFn: () => listContacts() });
  const { data: rituals } = useQuery({ queryKey: ["rituals"], queryFn: () => listRituals() });

  const drifters = useMemo(() => {
    const all = (data ?? []) as ContactSummary[];
    return all
      .filter((c) => {
        if (c.daysSinceLastHang == null) return true;
        return isDriftingFor(c, rituals);
      })
      .sort((a, b) => (b.daysSinceLastHang ?? 9999) - (a.daysSinceLastHang ?? 9999));
  }, [data, rituals]);

  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <>
      <Stack.Screen
        options={{
          title: "Drift",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 title="Drift" />
        </View>
        <PrintHeader
          title="The Drift."
          eyebrow="No. 01b — WHO'S SLIPPING"
          meta={`${drifters.length} ${drifters.length === 1 ? "person" : "people"} past their tier window`}
        />
        <View style={{ paddingHorizontal: 22 }}>
          <Text style={[styles.lede, { color: colors.stone }]}>
            Friendships need contact. These are the ones drifting past their natural tier cadence.
          </Text>
          <View style={{ height: 14 }} />
          <DottedDivider />
        </View>

        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.terracotta} />
          </View>
        ) : drifters.length === 0 ? (
          <View style={styles.center}>
            <Text style={[styles.emptyTitle, { color: colors.paper }]}>No one is drifting.</Text>
            <Text style={[styles.emptySub, { color: colors.stone }]}>Quiet shore. Nice work.</Text>
          </View>
        ) : (
          <FlatList
            data={drifters}
            keyExtractor={(c) => c.id.toString()}
            contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
            ItemSeparatorComponent={() => <HairlineDivider />}
            renderItem={({ item }) => {
              const days = item.daysSinceLastHang ?? 999;
              const threshold = effectiveThreshold(item, rituals);
              const overBy = Math.max(0, days - threshold);
              return (
                <TouchableOpacity
                  style={styles.row}
                  onPress={() => router.push(`/contact/${item.id}`)}
                  activeOpacity={0.6}
                >
                  <MonogramTile name={item.name} size={48} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, { color: colors.paper }]}>{item.name}</Text>
                    <Text style={[styles.meta, { color: colors.stone }]}>
                      {TIER_LABEL[item.tier] ?? "UNRANKED"} · last seen {days}D ago
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={[styles.delta, { color: colors.terracotta }]}>+{overBy}D</Text>
                    <Text style={[styles.deltaHint, { color: colors.stone }]}>OVER WINDOW</Text>
                  </View>
                </TouchableOpacity>
              );
            }}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  lede: { fontSize: 14, fontFamily: SERIF_ITALIC, lineHeight: 21, paddingTop: 12 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40, gap: 8 },
  emptyTitle: { fontSize: 22, fontFamily: SERIF },
  emptySub: { fontSize: 13, fontFamily: SERIF_ITALIC },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 16,
    gap: 14,
  },
  name: { fontSize: 18, fontFamily: SERIF, letterSpacing: -0.2 },
  meta: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.2, marginTop: 4 },
  delta: { fontSize: 20, fontFamily: SERIF, letterSpacing: -0.3 },
  deltaHint: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 2 },
});
