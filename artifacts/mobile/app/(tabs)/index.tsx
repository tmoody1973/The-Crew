import React, { useState, useCallback } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as Contacts from "expo-contacts";

import { ContactCard, type ContactSummary } from "@/components/ContactCard";
import { HairlineDivider } from "@/components/HairlineDivider";
import { MonogramTile } from "@/components/MonogramTile";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { useAppContext } from "@/context/AppContext";
import { useColors } from "@/hooks/useColors";
import { listContacts, importContacts } from "@workspace/api-client-react";

const FILTERS = [
  { value: "drift", label: "Drift" },
  { value: "inner_5", label: "Inner 5" },
  { value: "sympathy_15", label: "Sympathy 15" },
  { value: "affinity_50", label: "Affinity 50" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

const TIER_THRESHOLDS: Record<string, number> = {
  inner_5: 14,
  sympathy_15: 30,
  affinity_50: 90,
  unranked: 180,
};

function applyFilter(contacts: ContactSummary[], filter: Filter): ContactSummary[] {
  if (filter === "drift") {
    return [...contacts].sort(
      (a, b) => (b.daysSinceLastHang ?? 0) - (a.daysSinceLastHang ?? 0),
    );
  }
  return contacts.filter((c) => c.tier === filter);
}

function findMostDrifted(contacts: ContactSummary[]): ContactSummary | null {
  const inner = contacts.filter((c) => c.tier === "inner_5");
  const pool = inner.length > 0 ? inner : contacts;
  let worst: ContactSummary | null = null;
  let worstScore = -Infinity;
  for (const c of pool) {
    const days = c.daysSinceLastHang ?? 0;
    const threshold = TIER_THRESHOLDS[c.tier] ?? 30;
    const overshoot = days - threshold;
    if (overshoot > worstScore && days > threshold) {
      worst = c;
      worstScore = overshoot;
    }
  }
  return worst;
}

export default function CrewScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { user } = useAppContext();
  const [filter, setFilter] = useState<Filter>("drift");

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["contacts"],
    queryFn: () => listContacts(),
  });

  const importMutation = useMutation({
    mutationFn: (body: Parameters<typeof importContacts>[0]) => importContacts(body),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        "Import complete",
        `${result.imported} new contact(s) added.${result.skipped > 0 ? ` ${result.skipped} already existed.` : ""}`,
      );
    },
    onError: () => Alert.alert("Import failed", "Could not save contacts."),
  });

  const contacts = (data ?? []) as ContactSummary[];
  const filtered = applyFilter(contacts, filter);
  const drifted = findMostDrifted(contacts);

  const handlePlanHang = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/hang/new");
  }, [router]);

  const handleAddContact = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/contact/new");
  }, [router]);

  const handleImportContacts = useCallback(async () => {
    if (Platform.OS === "web") {
      handleAddContact();
      return;
    }
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== "granted") {
        handleAddContact();
        return;
      }
      const { data: phoneContacts } = await Contacts.getContactsAsync({
        fields: [
          Contacts.Fields.Name,
          Contacts.Fields.PhoneNumbers,
          Contacts.Fields.Emails,
          Contacts.Fields.Image,
        ],
        pageSize: 500,
      });
      const candidates = phoneContacts
        .filter((c) => c.name && (c.phoneNumbers?.length || c.emails?.length))
        .slice(0, 200)
        .map((c) => ({
          name: c.name!,
          phone: c.phoneNumbers?.[0]?.number ?? undefined,
          email: c.emails?.[0]?.email ?? undefined,
          photoUrl: c.image?.uri ?? undefined,
        }));
      if (candidates.length === 0) {
        handleAddContact();
        return;
      }
      Alert.alert(
        "Import contacts",
        `Found ${candidates.length} contact(s). Add to your Crew?`,
        [
          { text: "Add manually instead", onPress: handleAddContact },
          { text: "Cancel", style: "cancel" },
          { text: "Import", onPress: () => importMutation.mutate({ contacts: candidates }) },
        ],
      );
    } catch {
      handleAddContact();
    }
  }, [importMutation, handleAddContact]);

  const handleAddPress = () => {
    if (Platform.OS === "web") {
      handleAddContact();
    } else {
      Alert.alert("Add to Crew", undefined, [
        { text: "Import from phone", onPress: handleImportContacts },
        { text: "Add manually", onPress: handleAddContact },
        { text: "Cancel", style: "cancel" },
      ]);
    }
  };

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
      <StatusBarRow />

      {/* Title row */}
      <View style={styles.titleRow}>
        <PT preset="serifDisplay">the Crew.</PT>
        <TouchableOpacity onPress={handleAddPress} accessibilityLabel="Add to Crew">
          <MonogramTile name={user?.name ?? "TM"} />
        </TouchableOpacity>
      </View>

      <View style={styles.captionRow}>
        <PT preset="meta" color={colors.stone}>
          {contacts.length} people. sorted by drift.
        </PT>
      </View>

      {/* Filter chips: text-only with terracotta underline on active */}
      <View style={styles.filterRow}>
        {FILTERS.map((f) => {
          const active = filter === f.value;
          return (
            <TouchableOpacity
              key={f.value}
              onPress={() => setFilter(f.value)}
              style={[
                styles.filterChip,
                active && { borderBottomColor: colors.terracotta, borderBottomWidth: 1 },
              ]}
            >
              <PT preset="meta" color={active ? colors.paper : colors.stone}>
                {f.label}
              </PT>
            </TouchableOpacity>
          );
        })}
      </View>

      <HairlineDivider />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.terracotta} />
        </View>
      ) : contacts.length === 0 ? (
        <View style={styles.center}>
          <PT preset="serifTitle" align="center">
            no one in the Crew yet.
          </PT>
          <PT preset="serifBody" color={colors.stone} align="center" style={styles.emptyBody}>
            import from your phone or add a friend manually to start tracking Hall hours.
          </PT>
          <TouchableOpacity onPress={handleAddPress} style={styles.emptyCta}>
            <PT preset="cta" color={colors.terracotta}>
              + add someone  →
            </PT>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {/* DRIFTING ↑ banner — most-drifted Inner 5 contact */}
          {drifted && filter === "drift" && (
            <TouchableOpacity
              style={styles.driftBanner}
              onPress={() => router.push(`/contact/${drifted.id}`)}
              activeOpacity={0.7}
            >
              <View style={styles.driftHeader}>
                <PT preset="cta" color={colors.terracotta}>
                  Drifting ↑
                </PT>
              </View>
              <PT preset="serifTitle" style={styles.driftName}>
                {drifted.name.toLowerCase()}.
              </PT>
              <PT preset="serifItalic" color={colors.stone} style={styles.driftSub}>
                {drifted.daysSinceLastHang ?? 0} days · {drifted.tier === "inner_5" ? "Inner 5" : drifted.tier.replace("_", " ")}. Long overdue.
              </PT>
            </TouchableOpacity>
          )}

          <FlatList
            data={filtered}
            keyExtractor={(c) => c.id.toString()}
            renderItem={({ item }) => (
              <ContactCard
                contact={item}
                onPress={() => router.push(`/contact/${item.id}`)}
              />
            )}
            ItemSeparatorComponent={() => <HairlineDivider />}
            ListHeaderComponent={drifted && filter === "drift" ? <HairlineDivider /> : null}
            contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={refetch}
                tintColor={colors.terracotta}
              />
            }
            showsVerticalScrollIndicator={false}
          />
        </>
      )}

      {/* Footer CTA: + PLAN A HANG → */}
      {contacts.length > 0 && (
        <View style={[styles.footerCta, { borderTopColor: colors.ink2, paddingBottom: insets.bottom + 70 }]}>
          <TouchableOpacity onPress={handlePlanHang} style={styles.footerInner}>
            <PT preset="cta" color={colors.terracotta}>
              + plan a hang  →
            </PT>
          </TouchableOpacity>
        </View>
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
  captionRow: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 18,
  },
  filterRow: {
    flexDirection: "row",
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
  driftBanner: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 4,
  },
  driftHeader: {
    flexDirection: "row",
  },
  driftName: {
    fontSize: 24,
    lineHeight: 28,
  },
  driftSub: {
    fontSize: 14,
    lineHeight: 18,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyBody: { fontSize: 15 },
  emptyCta: { paddingTop: 8 },
  footerCta: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerInner: {
    paddingVertical: 16,
    alignItems: "center",
  },
});
