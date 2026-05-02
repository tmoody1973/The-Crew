import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  TextInput,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as Contacts from "expo-contacts";

import { useColors } from "@/hooks/useColors";
import { ContactCard, type ContactSummary } from "@/components/ContactCard";
import { listContacts, importContacts } from "@workspace/api-client-react";

const SORT_OPTIONS = ["drift", "tier", "hours", "name"] as const;
type SortOption = (typeof SORT_OPTIONS)[number];

function sortContacts(contacts: ContactSummary[], sort: SortOption): ContactSummary[] {
  return [...contacts].sort((a, b) => {
    if (sort === "drift") {
      const da = a.daysSinceLastHang ?? 0;
      const db = b.daysSinceLastHang ?? 0;
      return db - da;
    }
    if (sort === "tier") {
      const order = { inner_5: 0, sympathy_15: 1, affinity_50: 2, unranked: 3 };
      return (order[a.tier] ?? 3) - (order[b.tier] ?? 3);
    }
    if (sort === "hours") return b.totalHallHours - a.totalHallHours;
    return a.name.localeCompare(b.name);
  });
}

export default function CrewScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<SortOption>("drift");
  const [search, setSearch] = useState("");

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
        `${result.imported} new contact(s) added.${result.skipped > 0 ? ` ${result.skipped} already existed.` : ""}`
      );
    },
    onError: () => Alert.alert("Import failed", "Could not save contacts."),
  });

  const contacts = (data ?? []) as ContactSummary[];
  const filtered = contacts.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );
  const sorted = sortContacts(filtered, sort);

  const handleAddContact = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/contact/new");
  }, [router]);

  const handleImportContacts = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (Platform.OS === "web") {
      Alert.alert("Not available on web", "Contact import requires the iOS or Android app.");
      return;
    }
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission needed", "Please allow contact access in Settings to import.");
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

      // Filter to people with names + phone or email
      const candidates = phoneContacts
        .filter((c) => c.name && (c.phoneNumbers?.length || c.emails?.length))
        .slice(0, 200) // cap to avoid huge payloads
        .map((c) => ({
          name: c.name!,
          phone: c.phoneNumbers?.[0]?.number ?? undefined,
          email: c.emails?.[0]?.email ?? undefined,
          photoUrl: c.image?.uri ?? undefined,
        }));

      if (candidates.length === 0) {
        Alert.alert("No importable contacts", "We couldn't find any contacts with name + phone/email.");
        return;
      }

      Alert.alert(
        "Import contacts",
        `Found ${candidates.length} contact(s). Add to your Crew? (Duplicates by phone/email are skipped.)`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Import", onPress: () => importMutation.mutate({ contacts: candidates }) },
        ]
      );
    } catch (e) {
      console.warn("contacts import error", e);
      Alert.alert("Error", "Could not read contacts.");
    }
  }, [importMutation]);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>The Crew</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TouchableOpacity
            style={[styles.iconBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
            onPress={handleImportContacts}
            disabled={importMutation.isPending}
            testID="import-contacts-btn"
          >
            {importMutation.isPending ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Feather name="download" size={16} color={colors.foreground} />
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.addBtn, { backgroundColor: colors.primary }]}
            onPress={handleAddContact}
            testID="add-contact-btn"
          >
            <Feather name="plus" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Search */}
      <View style={[styles.searchContainer, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
        <Feather name="search" size={15} color={colors.mutedForeground} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search contacts..."
          placeholderTextColor={colors.mutedForeground}
          style={[styles.searchInput, { color: colors.foreground }]}
        />
      </View>

      {/* Sort pills */}
      <View style={styles.sortRow}>
        {SORT_OPTIONS.map((s) => (
          <TouchableOpacity
            key={s}
            onPress={() => setSort(s)}
            style={[
              styles.sortPill,
              { backgroundColor: sort === s ? colors.primary : colors.secondary },
            ]}
          >
            <Text style={[styles.sortText, { color: sort === s ? "#fff" : colors.mutedForeground }]}>
              {s === "drift" ? "Drifting" : s.charAt(0).toUpperCase() + s.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : sorted.length === 0 ? (
        <View style={styles.center}>
          <Feather name="users" size={40} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No contacts yet</Text>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
            Import from your phone or add a friend manually to start tracking Hall hours.
          </Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
            <TouchableOpacity
              style={[styles.emptyBtn, { backgroundColor: colors.secondary, borderColor: colors.border, borderWidth: 1 }]}
              onPress={handleImportContacts}
            >
              <Text style={[styles.emptyBtnText, { color: colors.foreground }]}>Import</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.emptyBtn, { backgroundColor: colors.primary }]}
              onPress={handleAddContact}
            >
              <Text style={styles.emptyBtnText}>Add manually</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={(c) => c.id.toString()}
          renderItem={({ item }) => (
            <ContactCard
              contact={item}
              onPress={() => router.push(`/contact/${item.id}`)}
            />
          )}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 100 }]}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />
          }
          scrollEnabled={sorted.length > 0}
          showsVerticalScrollIndicator={false}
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
    paddingBottom: 12,
  },
  title: { fontSize: 28, fontFamily: "Inter_700Bold", letterSpacing: -0.5 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 20,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    height: 40,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular" },
  sortRow: {
    flexDirection: "row",
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 14,
  },
  sortPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20 },
  sortText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  list: { paddingHorizontal: 20, paddingTop: 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 40 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
  emptyBtn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
  emptyBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
