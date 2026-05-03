import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
} from "react-native";
import { useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { HairlineDivider } from "@/components/HairlineDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import { listProspects, type Prospect } from "@workspace/api-client-react";

const FILTERS = ["all", "bridge", "regulars", "audience", "manual"] as const;
type FilterKey = (typeof FILTERS)[number];

const FILTER_LABEL: Record<FilterKey, string> = {
  all: "ALL",
  bridge: "BRIDGES",
  regulars: "REGULARS",
  audience: "AUDIENCE",
  manual: "MANUAL",
};

const STATUS_LABEL: Record<string, string> = {
  audience: "AUDIENCE",
  prospect: "PROSPECT",
  first_hang_scheduled: "HANG SCHEDULED",
  promoted: "PROMOTED ✓",
  passed: "PASSED",
};

export default function ProspectsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<FilterKey>("all");

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["prospects"],
    queryFn: () => listProspects(),
  });

  const all = (data ?? []) as Prospect[];
  const visible = useMemo(
    () =>
      all
        .filter((p) => p.status !== "promoted" && p.status !== "passed")
        .filter((p) => (filter === "all" ? true : p.source === filter)),
    [all, filter],
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: "Prospects",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () => (
            <TouchableOpacity onPress={() => router.push("/grow/prospect/new")}>
              <Text style={{ color: colors.paper, fontSize: 22, fontFamily: SERIF, marginRight: 4 }}>+</Text>
            </TouchableOpacity>
          ),
        }}
      />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((f, i) => {
            const active = filter === f;
            return (
              <React.Fragment key={f}>
                {i > 0 && <Text style={[styles.sep, { color: colors.ink3 }]}>·</Text>}
                <TouchableOpacity onPress={() => setFilter(f)} style={{ paddingBottom: 4 }}>
                  <Text
                    style={[
                      styles.filterText,
                      { color: active ? colors.paper : colors.stone },
                    ]}
                  >
                    {FILTER_LABEL[f]}
                  </Text>
                  {active ? <View style={[styles.activeRule, { backgroundColor: colors.paper }]} /> : null}
                </TouchableOpacity>
              </React.Fragment>
            );
          })}
        </ScrollView>
        <HairlineDivider />

        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.terracotta} />
          </View>
        ) : visible.length === 0 ? (
          <View style={styles.center}>
            <Text style={[styles.emptyTitle, { color: colors.paper }]}>
              No prospects yet.
            </Text>
            <Text style={[styles.emptyText, { color: colors.stone }]}>
              Add one manually, ask a friend for an intro, or start a regulars practice.
            </Text>
            <TouchableOpacity
              style={[styles.emptyBtn, { borderColor: colors.paper }]}
              onPress={() => router.push("/grow/prospect/new")}
            >
              <Text style={[styles.emptyBtnText, { color: colors.paper }]}>ADD PROSPECT →</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={visible}
            keyExtractor={(p) => p.id.toString()}
            ItemSeparatorComponent={() => <HairlineDivider />}
            contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={refetch}
                tintColor={colors.terracotta}
              />
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.row}
                onPress={() => router.push(`/grow/prospect/${item.id}`)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: colors.paper }]}>{item.name}</Text>
                  <Text style={[styles.meta, { color: colors.stone }]}>
                    {STATUS_LABEL[item.status] ?? item.status.toUpperCase()} ·{" "}
                    {item.source.toUpperCase()}
                    {item.bridgeContactName ? ` via ${item.bridgeContactName}` : ""}
                    {item.city ? ` · ${item.city}` : ""}
                  </Text>
                  {item.notes ? (
                    <Text style={[styles.note, { color: colors.paper }]} numberOfLines={2}>
                      "{item.notes}"
                    </Text>
                  ) : null}
                </View>
                <Text style={{ color: colors.stone, fontFamily: SERIF, fontSize: 18 }}>→</Text>
              </TouchableOpacity>
            )}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 14,
    gap: 12,
  },
  filterText: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.8 },
  sep: { fontSize: 14, paddingHorizontal: 2 },
  activeRule: { height: 1, marginTop: 4, width: "100%" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 16,
    gap: 12,
  },
  name: { fontSize: 18, fontFamily: SERIF, letterSpacing: -0.2 },
  meta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 4 },
  note: { fontSize: 13, fontFamily: SERIF_ITALIC, marginTop: 6, lineHeight: 18 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40, gap: 12 },
  emptyTitle: { fontSize: 22, fontFamily: SERIF },
  emptyText: { fontSize: 13, fontFamily: SERIF_ITALIC, textAlign: "center", lineHeight: 19 },
  emptyBtn: { paddingHorizontal: 18, paddingVertical: 12, borderWidth: 1, marginTop: 8 },
  emptyBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
