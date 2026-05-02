import React, { useState, useCallback, useMemo } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useRouter, useLocalSearchParams, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { HairlineDivider } from "@/components/HairlineDivider";
import { MonogramTile } from "@/components/MonogramTile";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { SANS_REGULAR, SERIF_REGULAR } from "@/constants/typography";
import { useColors } from "@/hooks/useColors";
import { VenueCard, type VenueSummary } from "@/components/VenueCard";
import {
  listContacts,
  createHang,
  listVenues,
  searchVenues,
  generateHangInvites,
} from "@workspace/api-client-react";
import type { Contact } from "@workspace/api-client-react";

const STEPS = ["crew", "place", "time", "review"] as const;
type Step = (typeof STEPS)[number];
const STEP_TITLES: Record<Step, string> = {
  crew: "who?",
  place: "where?",
  time: "when?",
  review: "send.",
};

type Vibe = "chill" | "catch_up" | "activity" | "celebration";

const VIBE_OPTIONS: ReadonlyArray<{ value: Vibe; label: string }> = [
  { value: "chill", label: "chill" },
  { value: "catch_up", label: "catch-up" },
  { value: "activity", label: "activity" },
  { value: "celebration", label: "celebration" },
];

const DURATION_OPTIONS = [60, 90, 120, 180];

export default function NewHangScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ contactId?: string }>();

  const [step, setStep] = useState<Step>("crew");
  const [selectedContactIds, setSelectedContactIds] = useState<number[]>(
    params.contactId ? [parseInt(params.contactId)] : [],
  );
  const [placeKind, setPlaceKind] = useState<"suggested" | "searched" | "home" | "custom">("suggested");
  const [selectedVenue, setSelectedVenue] = useState<VenueSummary | null>(null);
  const [customPlace, setCustomPlace] = useState("");
  const [venueQuery, setVenueQuery] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [vibe, setVibe] = useState<Vibe>("chill");

  const { data: contactsData, isLoading: loadingContacts } = useQuery({
    queryKey: ["contacts"],
    queryFn: () => listContacts(),
  });
  const { data: venuesData, isLoading: loadingVenues } = useQuery({
    queryKey: ["venues-all"],
    queryFn: () => listVenues(),
    enabled: step === "place",
  });

  const [debouncedQuery, setDebouncedQuery] = useState("");
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(venueQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [venueQuery]);
  const { data: searchResults, isFetching: searching } = useQuery({
    queryKey: ["venues-search", debouncedQuery],
    queryFn: () => searchVenues({ q: debouncedQuery }),
    enabled: step === "place" && placeKind === "suggested" && debouncedQuery.length >= 2,
  });

  const createMutation = useMutation({
    mutationFn: async (body: Parameters<typeof createHang>[0]) => {
      const hang = await createHang(body);
      try {
        await generateHangInvites(hang.id);
      } catch (err) {
        console.warn("Could not pre-generate invites:", err);
      }
      return hang;
    },
    onSuccess: (hang) => {
      queryClient.invalidateQueries({ queryKey: ["hangs"] });
      queryClient.invalidateQueries({ queryKey: ["hang", String(hang.id)] });
      router.replace(`/hang/${hang.id}`);
    },
    onError: () => Alert.alert("Error", "Could not create hang"),
  });

  const contacts: Contact[] = (contactsData ?? []) as Contact[];
  const allVenues = (venuesData ?? []) as VenueSummary[];

  const filteredVenues = useMemo(() => {
    const q = venueQuery.trim().toLowerCase();
    if (!q) return allVenues.slice(0, 8);
    const serverHits: VenueSummary[] = (searchResults ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      address: r.address,
      category: r.category,
      talkFriendlinessScore:
        allVenues.find((v) => v.id === r.id)?.talkFriendlinessScore ?? 0,
      rationale: allVenues.find((v) => v.id === r.id)?.rationale ?? "",
      bestTime: allVenues.find((v) => v.id === r.id)?.bestTime ?? "",
      tags: allVenues.find((v) => v.id === r.id)?.tags ?? [],
    }));
    if (serverHits.length > 0) return serverHits;
    return allVenues.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        (v.address ?? "").toLowerCase().includes(q) ||
        (v.category ?? "").toLowerCase().includes(q),
    );
  }, [allVenues, venueQuery, searchResults]);

  const toggleContact = (id: number) =>
    setSelectedContactIds((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));

  const stepIndex = STEPS.indexOf(step);

  const goNext = async () => {
    if (step === "crew" && selectedContactIds.length === 0) {
      Alert.alert("Select at least one person");
      return;
    }
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (stepIndex < STEPS.length - 1) setStep(STEPS[stepIndex + 1]);
  };
  const goBack = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (stepIndex > 0) setStep(STEPS[stepIndex - 1]);
    else router.back();
  };

  const handleCreate = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const placeName =
      placeKind === "suggested" || placeKind === "searched"
        ? selectedVenue?.name
        : placeKind === "home"
          ? "Home"
          : customPlace || undefined;
    const placeAddress =
      placeKind === "suggested" || placeKind === "searched" ? selectedVenue?.address : undefined;
    createMutation.mutate({
      contactIds: selectedContactIds,
      placeName,
      placeAddress,
      placeId: selectedVenue?.id,
      placeKind,
      scheduledAt: scheduledAt || undefined,
      durationMinutes,
      vibe,
    });
  }, [createMutation, placeKind, selectedVenue, customPlace, selectedContactIds, scheduledAt, durationMinutes, vibe]);

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
        <StatusBarRow />

        {/* Header: ← BACK · STEP n / 4 · CANCEL */}
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={goBack}>
            <PT preset="meta" color={colors.stone}>
              ← {stepIndex === 0 ? "Cancel" : "Back"}
            </PT>
          </TouchableOpacity>
          <PT preset="meta" color={colors.stone}>
            Step {stepIndex + 1} / {STEPS.length}
          </PT>
          <TouchableOpacity onPress={() => router.back()}>
            <PT preset="meta" color={colors.stone}>
              Close
            </PT>
          </TouchableOpacity>
        </View>

        <View style={styles.titleRow}>
          <PT preset="serifDisplay">{STEP_TITLES[step]}</PT>
        </View>

        <HairlineDivider />

        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 110 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* STEP 1 — CREW */}
          {step === "crew" && (
            <>
              <View style={styles.captionRow}>
                <PT preset="meta" color={colors.stone}>
                  {selectedContactIds.length} selected · sorted by drift
                </PT>
              </View>
              {loadingContacts ? (
                <ActivityIndicator color={colors.terracotta} style={{ marginTop: 30 }} />
              ) : (
                contacts
                  .slice()
                  .sort(
                    (a, b) => (b.daysSinceLastHang ?? 0) - (a.daysSinceLastHang ?? 0),
                  )
                  .map((contact) => {
                    const selected = selectedContactIds.includes(contact.id);
                    return (
                      <View key={contact.id}>
                        <TouchableOpacity
                          style={styles.contactRow}
                          onPress={() => toggleContact(contact.id)}
                          activeOpacity={0.65}
                        >
                          <MonogramTile name={contact.name} active={selected} />
                          <View style={styles.contactInfo}>
                            <PT preset="serifBody" style={styles.contactName}>
                              {contact.name.toLowerCase()}
                            </PT>
                            <PT preset="meta" color={colors.stone}>
                              {contact.daysSinceLastHang != null
                                ? `${contact.daysSinceLastHang}d ago`
                                : "never"}
                              {`  ·  ${contact.totalHallHours}h`}
                            </PT>
                          </View>
                          <PT preset="cta" color={selected ? colors.terracotta : colors.stone}>
                            {selected ? "✓" : "+"}
                          </PT>
                        </TouchableOpacity>
                        <HairlineDivider />
                      </View>
                    );
                  })
              )}
            </>
          )}

          {/* STEP 2 — PLACE */}
          {step === "place" && (
            <>
              <View style={styles.placeKindRow}>
                {(["suggested", "home", "custom"] as const).map((pk) => {
                  const active = placeKind === pk;
                  return (
                    <TouchableOpacity
                      key={pk}
                      onPress={() => {
                        setPlaceKind(pk);
                        if (pk !== "suggested") setSelectedVenue(null);
                      }}
                      style={[
                        styles.placeKindChip,
                        active && { borderBottomColor: colors.terracotta, borderBottomWidth: 1 },
                      ]}
                    >
                      <PT preset="meta" color={active ? colors.paper : colors.stone}>
                        {pk === "suggested" ? "Suggest" : pk === "home" ? "Home" : "Custom"}
                      </PT>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {placeKind === "suggested" && (
                <>
                  <View style={[styles.searchBox, { borderBottomColor: colors.ink2 }]}>
                    <PT preset="meta" color={colors.stone}>
                      Search
                    </PT>
                    <TextInput
                      value={venueQuery}
                      onChangeText={setVenueQuery}
                      placeholder="venue or neighborhood"
                      placeholderTextColor={colors.stone}
                      style={[styles.searchInput, { color: colors.paper }]}
                      autoCorrect={false}
                    />
                  </View>

                  {loadingVenues || (searching && filteredVenues.length === 0) ? (
                    <ActivityIndicator color={colors.terracotta} style={{ marginTop: 24 }} />
                  ) : filteredVenues.length === 0 ? (
                    <View style={styles.emptyVenues}>
                      <PT preset="serifBody" color={colors.stone} align="center">
                        no matches.
                      </PT>
                      <PT preset="meta" color={colors.stone} align="center" style={{ marginTop: 4 }}>
                        try Custom to type a place.
                      </PT>
                    </View>
                  ) : (
                    filteredVenues.map((venue) => (
                      <View key={venue.id}>
                        <TouchableOpacity
                          onPress={() => setSelectedVenue(venue)}
                          activeOpacity={0.65}
                          style={selectedVenue?.id === venue.id ? styles.venueSelected : undefined}
                        >
                          <VenueCard venue={venue} />
                        </TouchableOpacity>
                        <HairlineDivider />
                      </View>
                    ))
                  )}
                </>
              )}

              {placeKind === "home" && (
                <View style={styles.homeBox}>
                  <PT preset="serifTitle">home.</PT>
                  <PT preset="serifItalic" color={colors.stone}>
                    private, comfortable, no time pressure.
                  </PT>
                </View>
              )}

              {placeKind === "custom" && (
                <View style={[styles.inputWrap, { borderBottomColor: colors.ink2 }]}>
                  <TextInput
                    value={customPlace}
                    onChangeText={setCustomPlace}
                    style={[styles.fieldInput, { color: colors.paper }]}
                    placeholder="enter a place name or address"
                    placeholderTextColor={colors.stone}
                  />
                </View>
              )}
            </>
          )}

          {/* STEP 3 — TIME & VIBE */}
          {step === "time" && (
            <View style={{ gap: 24, paddingTop: 8 }}>
              <View style={styles.fieldGroup}>
                <PT preset="eyebrow" color={colors.stone}>
                  Date & time
                </PT>
                <View style={[styles.inputWrap, { borderBottomColor: colors.ink2 }]}>
                  <TextInput
                    value={scheduledAt}
                    onChangeText={setScheduledAt}
                    style={[styles.fieldInput, { color: colors.paper }]}
                    placeholder="e.g., Saturday 2pm (or leave blank)"
                    placeholderTextColor={colors.stone}
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <PT preset="eyebrow" color={colors.stone}>
                  Duration
                </PT>
                <View style={styles.optionRow}>
                  {DURATION_OPTIONS.map((d) => {
                    const active = durationMinutes === d;
                    return (
                      <TouchableOpacity
                        key={d}
                        onPress={() => setDurationMinutes(d)}
                        style={[
                          styles.optionChip,
                          active && { borderBottomColor: colors.terracotta, borderBottomWidth: 1 },
                        ]}
                      >
                        <PT preset="serifBody" color={active ? colors.paper : colors.stone}>
                          {d < 60 ? `${d}m` : `${d / 60}h`}
                        </PT>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <PT preset="eyebrow" color={colors.stone}>
                  Vibe
                </PT>
                <View style={styles.optionRow}>
                  {VIBE_OPTIONS.map((v) => {
                    const active = vibe === v.value;
                    return (
                      <TouchableOpacity
                        key={v.value}
                        onPress={() => setVibe(v.value)}
                        style={[
                          styles.optionChip,
                          active && { borderBottomColor: colors.terracotta, borderBottomWidth: 1 },
                        ]}
                      >
                        <PT preset="serifBody" color={active ? colors.paper : colors.stone}>
                          {v.label}
                        </PT>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>
          )}

          {/* STEP 4 — REVIEW */}
          {step === "review" && (
            <View style={{ paddingTop: 8 }}>
              <View style={styles.summarySection}>
                <PT preset="eyebrow" color={colors.stone}>
                  Crew
                </PT>
                <PT preset="serifBody" style={styles.summaryValue}>
                  {contacts
                    .filter((c) => selectedContactIds.includes(c.id))
                    .map((c) => c.name.toLowerCase())
                    .join(", ")}
                </PT>
              </View>
              <HairlineDivider />

              <View style={styles.summarySection}>
                <PT preset="eyebrow" color={colors.stone}>
                  Place
                </PT>
                <PT preset="serifBody" style={styles.summaryValue}>
                  {(placeKind === "suggested"
                    ? selectedVenue?.name ?? "venue tbd"
                    : placeKind === "home"
                      ? "home"
                      : customPlace || "tbd"
                  ).toLowerCase()}
                </PT>
              </View>
              <HairlineDivider />

              <View style={styles.summarySection}>
                <PT preset="eyebrow" color={colors.stone}>
                  When
                </PT>
                <PT preset="serifBody" style={styles.summaryValue}>
                  {scheduledAt ? scheduledAt : "time tbd"}
                </PT>
                <PT preset="meta" color={colors.stone}>
                  {durationMinutes / 60}h · {vibe.replace("_", " ")}
                </PT>
              </View>
              <HairlineDivider />

              <View style={styles.reviewNote}>
                <PT preset="serifItalic" color={colors.stone}>
                  ↑ Claude will draft personalized invites, ready to send via SMS, email, or WhatsApp.
                </PT>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Bottom CTA */}
        <View
          style={[
            styles.bottomBar,
            { borderTopColor: colors.ink2, paddingBottom: insets.bottom + 12 },
          ]}
        >
          {step === "review" ? (
            <TouchableOpacity
              onPress={handleCreate}
              disabled={createMutation.isPending}
              testID="create-hang-btn"
              style={styles.bottomCta}
            >
              {createMutation.isPending ? (
                <ActivityIndicator color={colors.terracotta} />
              ) : (
                <PT preset="cta" color={colors.terracotta}>
                  send invites  →
                </PT>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={goNext} style={styles.bottomCta} testID="wizard-next-btn">
              <PT preset="cta" color={colors.terracotta}>
                next  →
              </PT>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  titleRow: { paddingHorizontal: 20, paddingVertical: 16 },
  captionRow: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8 },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 14,
  },
  contactInfo: { flex: 1, gap: 4 },
  contactName: { fontSize: 18 },
  placeKindRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 4,
  },
  placeKindChip: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "transparent",
  },
  searchBox: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  searchInput: {
    fontSize: 16,
    fontFamily: SERIF_REGULAR,
    paddingVertical: 4,
  },
  emptyVenues: { padding: 32 },
  venueSelected: {
    borderLeftWidth: 2,
    borderLeftColor: "#b34a2c",
  },
  homeBox: { padding: 24, gap: 8 },
  inputWrap: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fieldInput: {
    fontSize: 18,
    fontFamily: SERIF_REGULAR,
    paddingVertical: 4,
  },
  fieldGroup: { gap: 10, paddingHorizontal: 20 },
  optionRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  optionChip: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "transparent",
  },
  summarySection: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 6,
  },
  summaryValue: { fontSize: 20, lineHeight: 26 },
  reviewNote: { paddingHorizontal: 20, paddingTop: 18 },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bottomCta: {
    paddingVertical: 18,
    alignItems: "center",
  },
});
