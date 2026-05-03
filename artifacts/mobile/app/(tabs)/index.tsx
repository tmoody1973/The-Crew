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
import { useCrewMessageNotifications } from "@/hooks/useCrewMessageNotifications";
import { ContactCard, type ContactSummary } from "@/components/ContactCard";
import { isDriftingFor } from "@/utils/drift";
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
  listCrews,
  listLonelinessCheckins,
  updateLonelinessPreferences,
  type AsyncRitual,
  type InboundVisit,
  type CrewWithMembers,
} from "@workspace/api-client-react";
import { useAppContext } from "@/context/AppContext";
import { shouldShowQuarterlyPrompt } from "@/utils/loneliness";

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

function isDrifting(c: ContactSummary): boolean {
  if (c.daysSinceLastHang == null) return false;
  const tierThreshold = TIER_THRESHOLDS[c.tier] ?? 90;
  // If the contact is in a standing crew, their drift threshold is the crew
  // cadence window — whichever is tighter between their tier and the crew.
  const threshold =
    c.crewCadenceDays != null && c.crewCadenceDays > 0
      ? Math.min(tierThreshold, c.crewCadenceDays)
      : tierThreshold;
  return c.daysSinceLastHang > threshold;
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

  const { data: crewsData } = useQuery({
    queryKey: ["crews"],
    queryFn: () => listCrews(),
  });
  const crews = (crewsData ?? []) as CrewWithMembers[];
  useCrewMessageNotifications(crews);

  const { user, refreshUser } = useAppContext();
  const { data: lonelinessData, isFetched: lonelinessFetched } = useQuery({
    queryKey: ["loneliness-checkins"],
    queryFn: () => listLonelinessCheckins(),
  });
  const lastCheckinAt = lonelinessData?.[0]?.createdAt ?? null;
  // Only consider showing the prompt once the check-ins query has resolved at
  // least once; otherwise users with a recent check-in would see a brief
  // false-positive flash of the card on cold load.
  const showLonelinessPrompt =
    lonelinessFetched &&
    shouldShowQuarterlyPrompt({
      promptDisabled: user?.lonelinessPromptDisabled,
      snoozedUntil: user?.lonelinessSnoozedUntil ?? null,
      lastCheckinAt,
    });
  const snoozeLoneliness = useMutation({
    mutationFn: () => updateLonelinessPreferences({ snoozeWeeks: 4 }),
    onSuccess: () => refreshUser(),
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
  // Note: ritual reminder scheduling lives in RitualRemindersHost (mounted in
  // app/_layout.tsx) so notifications register at auth time, not only when the
  // user lands on the home tab.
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
        const inTownIds = new Set(inTown.map((c) => c.id));
        const driftingNoVisit = drifting.filter((c) => !inTownIds.has(c.id));
        if (driftingNoVisit.length > 0) {
          result.push({ title: "DRIFTING ↑", data: driftingNoVisit });
        }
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
    const inTownIds = new Set(inTown.map((c) => c.id));
    if (drifting.length > 0) {
      const driftingNoVisit = drifting.filter((c) => !inTownIds.has(c.id));
      if (driftingNoVisit.length > 0) {
        result.push({ title: "DRIFTING ↑", data: driftingNoVisit });
      }
    }
    const others = filtered.filter((c) => !isDrifting(c) && !inTownIds.has(c.id));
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

      {showLonelinessPrompt ? (
        <View
          style={[styles.lonelinessCard, { borderColor: colors.ink2 }]}
          testID="loneliness-prompt-card"
        >
          <Text style={[styles.lonelinessEyebrow, { color: colors.stone }]}>
            QUARTERLY · UCLA-3
          </Text>
          <Text style={[styles.lonelinessTitle, { color: colors.paper }]}>
            A quiet check on your baseline.
          </Text>
          <Text style={[styles.lonelinessBody, { color: colors.stone }]}>
            Three short questions, about a minute. Helps you notice the trend
            over time. No pressure.
          </Text>
          <View style={styles.lonelinessActions}>
            <TouchableOpacity
              onPress={() => router.push("/loneliness/checkin")}
              hitSlop={6}
              testID="loneliness-prompt-take"
            >
              <Text style={[styles.lonelinessPrimary, { color: colors.terracotta }]}>
                TAKE IT →
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => snoozeLoneliness.mutate()}
              hitSlop={6}
              disabled={snoozeLoneliness.isPending}
              testID="loneliness-prompt-snooze"
            >
              <Text style={[styles.lonelinessSecondary, { color: colors.stone }]}>
                SNOOZE 4W
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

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

      {/* Standing Crews bar — shows crew count and quick access to each crew */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.crewsBar}
      >
        <TouchableOpacity
          style={[
            styles.crewCreateChip,
            { backgroundColor: colors.terracotta, borderColor: colors.terracotta },
          ]}
          onPress={() => router.push("/crew/new")}
          hitSlop={6}
          testID="crew-create-btn"
        >
          <Text
            style={[styles.crewCreateChipText, { color: colors.paper }]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            + NEW CREW
          </Text>
        </TouchableOpacity>
        {crews.length === 0 ? (
          <Text
            style={[styles.crewEmptyHelper, { color: colors.stone }]}
            numberOfLines={2}
          >
            Group close contacts{"\n"}into a crew.
          </Text>
        ) : null}
        {crews.map((crew) => {
          const unread = crew.unreadMessageCount ?? 0;
          const memberCount = crew.members.filter((m) => !m.pausedAt).length;
          return (
            <TouchableOpacity
              key={crew.id}
              style={[
                styles.crewChip,
                { borderColor: unread > 0 ? colors.terracotta : colors.ink2 },
              ]}
              onPress={() => router.push(`/crew/${crew.id}`)}
              hitSlop={4}
            >
              <Text
                style={[styles.crewChipText, { color: colors.paper }]}
                numberOfLines={1}
              >
                {crew.name.toUpperCase()}
              </Text>
              <Text style={[styles.crewChipCount, { color: colors.stone }]}>
                · {memberCount}
              </Text>
              {unread > 0 ? (
                <View style={[styles.crewChipUnread, { backgroundColor: colors.terracotta }]}>
                  <Text style={[styles.crewChipUnreadText, { color: colors.paper }]}>
                    {unread > 9 ? "9+" : unread}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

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
  lonelinessCard: {
    marginHorizontal: 22,
    marginTop: 6,
    marginBottom: 10,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  lonelinessEyebrow: {
    fontSize: 10,
    fontFamily: INTER_SB,
    letterSpacing: 1.6,
  },
  lonelinessTitle: {
    fontSize: 18,
    fontFamily: SERIF,
    letterSpacing: -0.2,
    marginTop: 6,
  },
  lonelinessBody: {
    fontSize: 13,
    fontFamily: SERIF,
    lineHeight: 19,
    marginTop: 6,
  },
  lonelinessActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
  },
  lonelinessPrimary: {
    fontSize: 11,
    fontFamily: INTER_SB,
    letterSpacing: 1.6,
  },
  lonelinessSecondary: {
    fontSize: 11,
    fontFamily: INTER_SB,
    letterSpacing: 1.6,
  },
  shortcutRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingTop: 12,
  },
  shortcut: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  crewsBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 10,
    gap: 8,
  },
  crewCreateChip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    flexShrink: 0,
    flexGrow: 0,
    minWidth: 110,
    minHeight: 32,
  },
  crewCreateChipText: {
    fontSize: 12,
    fontFamily: INTER_SB,
    lineHeight: 16,
    letterSpacing: 1.4,
    includeFontPadding: false,
    textAlign: "center",
  },
  crewEmptyHelper: {
    fontSize: 11,
    fontFamily: SERIF,
    fontStyle: "italic",
    lineHeight: 14,
    maxWidth: 160,
    marginLeft: 4,
    flexShrink: 0,
  },
  crewChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    gap: 6,
  },
  crewChipText: {
    fontSize: 12,
    fontFamily: INTER_SB,
    lineHeight: 16,
    letterSpacing: 1.2,
    maxWidth: 140,
    includeFontPadding: false,
  },
  crewChipCount: {
    fontSize: 11,
    fontFamily: INTER_SB,
    lineHeight: 14,
    letterSpacing: 0.6,
    includeFontPadding: false,
  },
  crewChipUnread: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 2,
  },
  crewChipUnreadText: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 0.4 },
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
