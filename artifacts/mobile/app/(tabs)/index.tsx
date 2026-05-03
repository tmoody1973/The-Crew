import React, { useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  TextInput,
  Alert,
  ScrollView,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as Contacts from "expo-contacts";

import { useColors } from "@/hooks/useColors";
import { ContactCard, type ContactSummary } from "@/components/ContactCard";
import { useRitualReminders } from "@/hooks/useRitualReminders";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { PrintHeader } from "@/components/PrintHeader";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, INTER_SB, INTER_MED } from "@/constants/fonts";
import {
  listContacts,
  importContacts,
  listRituals,
  listInboundVisits,
  type AsyncRitual,
  type InboundVisit,
} from "@workspace/api-client-react";

const FILTER_OPTIONS = ["all", "drift", "inner_5", "sympathy_15", "affinity_50"] as const;
type FilterOption = (typeof FILTER_OPTIONS)[number];

const FILTER_LABEL: Record<FilterOption, string> = {
  all: "ALL",
  drift: "DRIFT",
  inner_5: "INNER 5",
  sympathy_15: "SYMPATHY 15",
  affinity_50: "AFFINITY 50",
};

const TIER_THRESHOLDS: Record<string, number> = {
  inner_5: 21,
  sympathy_15: 45,
  affinity_50: 90,
  unranked: 180,
};

// Days of grace for active rituals — softer drift alarm when there's a rhythm
// already declared. Mirrors `ritualGraceDays` on the server side.
const RITUAL_GRACE: Record<string, number> = {
  weekly: 9,
  biweekly: 17,
  monthly: 35,
};

// Drift logic: when a contact has an active ritual, the ritual's cadence
// (with grace) is the primary signal — drift = ritual is overdue. Without a
// ritual, fall back to the tier baseline scaled ×2 for diaspora.
function effectiveThreshold(
  c: ContactSummary & { locality?: string },
  rituals: AsyncRitual[],
): number {
  const r = rituals.find((x) => x.contactId === c.id && x.active);
  if (r) {
    return RITUAL_GRACE[r.cadence] ?? Math.max(7, (r.intervalDays ?? 14) + 2);
  }
  const base = TIER_THRESHOLDS[c.tier] ?? 90;
  return c.locality === "diaspora" ? base * 2 : base;
}

function isDriftingFor(c: ContactSummary, rituals: AsyncRitual[]): boolean {
  if (c.daysSinceLastHang == null) return false;
  return c.daysSinceLastHang > effectiveThreshold(c, rituals);
}

export default function CrewScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<FilterOption>("all");
  const [search, setSearch] = useState("");

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["contacts"],
    queryFn: () => listContacts(),
  });

  const { data: rituals } = useQuery({
    queryKey: ["rituals"],
    queryFn: () => listRituals(),
  });

  const { data: inboundVisits } = useQuery({
    queryKey: ["inbound-visits"],
    queryFn: () => listInboundVisits(),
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
  const filtered = contacts.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase()),
  );

  const ritualList = rituals ?? [];
  const contactsById = useMemo(
    () => new Map(contacts.map((c) => [c.id, { name: c.name, timezone: (c as ContactSummary & { timezone?: string | null }).timezone ?? null }])),
    [contacts],
  );
  useRitualReminders(ritualList, contactsById);
  const isDrifting = useCallback(
    (c: ContactSummary) => isDriftingFor(c, ritualList),
    [ritualList],
  );

  const drifting = useMemo(
    () => filtered.filter(isDrifting).sort((a, b) => (b.daysSinceLastHang ?? 0) - (a.daysSinceLastHang ?? 0)),
    [filtered, isDrifting],
  );

  // ── In-town: contacts with an active inbound visit covering today ────
  const inTown = useMemo(() => {
    const visits = inboundVisits ?? [];
    if (visits.length === 0) return [] as ContactSummary[];
    const today = new Date().toISOString().slice(0, 10);
    const activeContactIds = new Set(
      visits
        .filter((v: InboundVisit) => v.startDate <= today && today <= v.endDate)
        .map((v) => v.contactId),
    );
    return filtered.filter((c) => activeContactIds.has(c.id));
  }, [filtered, inboundVisits]);

  // ── Ritual-due: rituals whose nextDueAt has passed ───────────────────
  const ritualDueIds = useMemo(() => {
    const now = Date.now();
    return new Set(
      ritualList
        .filter((r) => r.active && r.nextDueAt && new Date(r.nextDueAt).getTime() <= now)
        .map((r) => r.contactId),
    );
  }, [ritualList]);

  const sections = useMemo(() => {
    const result: { title: string; data: ContactSummary[] }[] = [];

    if (filter === "drift") {
      if (drifting.length > 0) {
        result.push({ title: "DRIFTING ↑", data: drifting });
      }
      return result;
    }

    if (filter === "inner_5" || filter === "sympathy_15" || filter === "affinity_50") {
      const data = filtered
        .filter((c) => c.tier === filter)
        .sort((a, b) => a.name.localeCompare(b.name));
      if (data.length) result.push({ title: FILTER_LABEL[filter], data });
      return result;
    }

    if (inTown.length > 0) {
      result.push({ title: "IN TOWN ◇", data: inTown });
    }
    if (drifting.length > 0) {
      result.push({ title: "DRIFTING ↑", data: drifting });
    }
    const others = filtered.filter((c) => !isDrifting(c) && !inTown.some((x) => x.id === c.id));
    const grouped: Record<string, ContactSummary[]> = {};
    for (const c of [...others].sort((a, b) => a.name.localeCompare(b.name))) {
      const letter = (c.name[0] ?? "?").toUpperCase();
      grouped[letter] ??= [];
      grouped[letter].push(c);
    }
    for (const letter of Object.keys(grouped).sort()) {
      result.push({ title: letter, data: grouped[letter] });
    }
    return result;
  }, [filtered, drifting, filter, inTown, isDrifting]);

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
        Alert.alert("No importable contacts", "We couldn't find any contacts with name + phone/email.");
        return;
      }
      Alert.alert(
        "Import contacts",
        `Found ${candidates.length} contact(s). Add to your Crew?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Import", onPress: () => importMutation.mutate({ contacts: candidates }) },
        ],
      );
    } catch (e) {
      console.warn("contacts import error", e);
      Alert.alert("Error", "Could not read contacts.");
    }
  }, [importMutation]);

  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.ink }]}>
      <View style={{ paddingTop: topPad }}>
        <StatusBar9to41 />
      </View>

      <PrintHeader
        title="The Crew"
        eyebrow="No. 01 — YOUR CIRCLE"
        meta={`${contacts.length} contacts · ${drifting.length} drifting`}
        right={
          <TouchableOpacity onPress={handleAddContact} testID="add-contact-btn">
            <Text style={[styles.addGlyph, { color: colors.terracotta }]}>+</Text>
          </TouchableOpacity>
        }
      />

      <View style={styles.shortcutRow}>
        <TouchableOpacity onPress={() => router.push("/trips")} hitSlop={8} testID="trips-link">
          <Text style={[styles.shortcut, { color: colors.stone }]}>TRAVEL →</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.push("/drift")} hitSlop={8}>
          <Text style={[styles.shortcut, { color: drifting.length > 0 ? colors.terracotta : colors.stone }]}>
            DRIFT ({drifting.length}) →
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchRow}>
        <Text style={[styles.searchPrefix, { color: colors.stone }]}>FIND.</Text>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="search by name…"
          placeholderTextColor={colors.stone}
          style={[styles.searchInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
        />
        {Platform.OS !== "web" && (
          <TouchableOpacity onPress={handleImportContacts} disabled={importMutation.isPending}>
            {importMutation.isPending ? (
              <ActivityIndicator size="small" color={colors.terracotta} />
            ) : (
              <Text style={[styles.searchPrefix, { color: colors.terracotta }]}>IMPORT</Text>
            )}
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.sortRow}
      >
        {FILTER_OPTIONS.map((s, idx) => {
          const active = filter === s;
          return (
            <React.Fragment key={s}>
              {idx > 0 ? <Text style={[styles.sortSep, { color: colors.ink3 }]}>·</Text> : null}
              <TouchableOpacity onPress={() => setFilter(s)} style={styles.sortItem}>
                <Text
                  style={[
                    styles.sortText,
                    { color: active ? colors.terracotta : colors.stone },
                  ]}
                >
                  {FILTER_LABEL[s]}
                </Text>
                {active ? (
                  <View style={[styles.sortRule, { backgroundColor: colors.terracotta }]} />
                ) : null}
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
      ) : sections.length === 0 ? (
        <View style={styles.center}>
          <Text style={[styles.emptyTitle, { color: colors.paper }]}>No one yet.</Text>
          <Text style={[styles.emptyText, { color: colors.stone }]}>
            Import from your phone or add a friend manually to start tracking Hall hours.
          </Text>
          <TouchableOpacity
            style={[styles.emptyBtn, { borderColor: colors.terracotta }]}
            onPress={handleAddContact}
          >
            <Text style={[styles.emptyBtnText, { color: colors.terracotta }]}>ADD MANUALLY →</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(c) => c.id.toString()}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
          ItemSeparatorComponent={() => <HairlineDivider />}
          renderSectionHeader={({ section }) => (
            <View style={[styles.sectionHeader, { backgroundColor: colors.ink }]}>
              <Eyebrow color={section.title.startsWith("DRIFTING") ? colors.terracotta : colors.stone}>
                {section.title}
              </Eyebrow>
              <View style={{ height: 8 }} />
              {section.title.startsWith("DRIFTING") ? <DottedDivider /> : <HairlineDivider />}
            </View>
          )}
          renderSectionFooter={() => <View style={{ height: 18 }} />}
          renderItem={({ item }) => (
            <ContactCard
              contact={item}
              onPress={() => router.push(`/contact/${item.id}`)}
              drifting={isDrifting(item) || ritualDueIds.has(item.id)}
              inTown={inTown.some((x) => x.id === item.id)}
            />
          )}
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
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 4,
    gap: 12,
  },
  searchPrefix: {
    fontSize: 10,
    fontFamily: INTER_SB,
    letterSpacing: 1.6,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: SERIF,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 14,
    gap: 12,
  },
  sortItem: { paddingBottom: 4 },
  sortText: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.8 },
  sortSep: { fontSize: 14, paddingHorizontal: 2 },
  sortRule: { height: 1, marginTop: 4, width: "100%" },
  shortcutRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingTop: 12,
  },
  shortcut: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  sectionHeader: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 0,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    paddingHorizontal: 40,
  },
  emptyTitle: { fontSize: 24, fontFamily: SERIF, letterSpacing: -0.3 },
  emptyText: { fontSize: 13, fontFamily: SERIF, textAlign: "center", lineHeight: 19, fontStyle: "italic" },
  emptyBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  emptyBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
