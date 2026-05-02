import React, { useState } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  ScrollView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";

import { HairlineDivider } from "@/components/HairlineDivider";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { VenueCard, type VenueSummary } from "@/components/VenueCard";
import { useColors } from "@/hooks/useColors";
import { listVenues } from "@workspace/api-client-react";

const CATEGORIES = [
  "all",
  "cafe",
  "bar",
  "brewery",
  "bookstore",
  "record-shop",
  "outdoor",
  "restaurant",
] as const;
type Category = (typeof CATEGORIES)[number];

function formatCategory(c: Category): string {
  if (c === "all") return "All";
  if (c === "record-shop") return "Records";
  return c.charAt(0).toUpperCase() + c.slice(1);
}

export default function VenuesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [category, setCategory] = useState<Category>("all");

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["venues"],
    queryFn: () => listVenues(),
  });

  const venues = (data ?? []) as VenueSummary[];
  const filtered = category === "all" ? venues : venues.filter((v) => v.category === category);

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
      <StatusBarRow />

      <View style={styles.titleRow}>
        <PT preset="serifDisplay">recap.</PT>
      </View>
      <View style={styles.captionRow}>
        <PT preset="meta" color={colors.stone}>
          {venues.length} places · scored for talk-friendliness
        </PT>
      </View>

      {/* Filter chips: text-only with terracotta underline */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {CATEGORIES.map((c) => {
          const active = category === c;
          return (
            <TouchableOpacity
              key={c}
              onPress={() => setCategory(c)}
              style={[
                styles.filterChip,
                active && { borderBottomColor: colors.terracotta, borderBottomWidth: 1 },
              ]}
            >
              <PT preset="meta" color={active ? colors.paper : colors.stone}>
                {formatCategory(c)}
              </PT>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <HairlineDivider />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.terracotta} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(v) => v.id}
          renderItem={({ item }) => <VenueCard venue={item} />}
          ItemSeparatorComponent={() => <HairlineDivider />}
          contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.terracotta} />
          }
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.center}>
              <PT preset="serifBody" color={colors.stone} align="center">
                no venues in this category.
              </PT>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  titleRow: { paddingHorizontal: 20, paddingTop: 18 },
  captionRow: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 14 },
  filterRow: {
    paddingHorizontal: 16,
    gap: 4,
    paddingBottom: 14,
  },
  filterChip: {
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "transparent",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 60,
    paddingHorizontal: 32,
  },
});
