import React, { useState, useCallback, useMemo } from "react";
import type { ComponentProps } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter, useLocalSearchParams, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { useAppContext } from "@/context/AppContext";
import {
  listContacts,
  createHang,
  listVenues,
  searchVenues,
  generateHangInvites,
  getHang,
} from "@workspace/api-client-react";
import type { Contact } from "@workspace/api-client-react";
import { VenueCard, type VenueSummary } from "@/components/VenueCard";

type FeatherIconName = ComponentProps<typeof Feather>["name"];

const STEPS = ["crew", "place", "time", "review"] as const;
type Step = (typeof STEPS)[number];

const STEP_LABELS = { crew: "Pick Crew", place: "Pick Place", time: "Time & Vibe", review: "Review" };

type Vibe = "chill" | "catch_up" | "activity" | "celebration";

interface VibeOption {
  value: Vibe;
  label: string;
  icon: FeatherIconName;
}

const VIBE_OPTIONS: readonly VibeOption[] = [
  { value: "chill", label: "Chill", icon: "coffee" },
  { value: "catch_up", label: "Catch Up", icon: "message-circle" },
  { value: "activity", label: "Activity", icon: "activity" },
  { value: "celebration", label: "Celebration", icon: "star" },
];

const DURATION_OPTIONS = [60, 90, 120, 180];

function getInitials(name: string): string {
  return name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();
}

export default function NewHangScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { user } = useAppContext();
  const params = useLocalSearchParams<{ contactId?: string }>();

  const [step, setStep] = useState<Step>("crew");
  const [selectedContactIds, setSelectedContactIds] = useState<number[]>(
    params.contactId ? [parseInt(params.contactId)] : []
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

  // Debounced query to /venues/search — hits Google Places when the API key
  // is set, otherwise falls back to the local Milwaukee corpus on the server.
  // Only fires when the user has typed something so we don't spam the API on
  // every keystroke.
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
      // Pre-generate Claude-powered invites server-side so the detail screen
      // shows them immediately. Non-fatal on failure.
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
    // Empty query: show top corpus suggestions (sorted by score on the server).
    if (!q) return allVenues.slice(0, 8);
    // With a query: prefer the server-side search results (Google Places
    // when configured, corpus fallback otherwise). Map the search shape onto
    // VenueSummary so the existing VenueCard renders consistently.
    const serverHits: VenueSummary[] = (searchResults ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      address: r.address,
      category: r.category,
      talkFriendlinessScore:
        // Local corpus rows already include their score; for Google Places we
        // don't have one yet, so leave it 0 (the card hides the badge).
        allVenues.find((v) => v.id === r.id)?.talkFriendlinessScore ?? 0,
      rationale: allVenues.find((v) => v.id === r.id)?.rationale ?? "",
      bestTime: allVenues.find((v) => v.id === r.id)?.bestTime ?? "",
      tags: allVenues.find((v) => v.id === r.id)?.tags ?? [],
    }));
    if (serverHits.length > 0) return serverHits;
    // While the search is in flight, fall back to the local corpus filter so
    // the user still sees something instead of an empty list.
    return allVenues.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        (v.address ?? "").toLowerCase().includes(q) ||
        (v.category ?? "").toLowerCase().includes(q),
    );
  }, [allVenues, venueQuery, searchResults]);

  const toggleContact = (id: number) => {
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const stepIndex = STEPS.indexOf(step);

  const goNext = async () => {
    if (step === "crew" && selectedContactIds.length === 0) {
      Alert.alert("Select at least one person");
      return;
    }
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (stepIndex < STEPS.length - 1) {
      setStep(STEPS[stepIndex + 1]);
    }
  };

  const goBack = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (stepIndex > 0) {
      setStep(STEPS[stepIndex - 1]);
    } else {
      router.back();
    }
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

  const tierColor = (tier: string) => ({
    inner_5: colors.inner5,
    sympathy_15: colors.sympathy15,
    affinity_50: colors.affinity50,
    unranked: colors.unranked,
  }[tier] || colors.unranked);

  return (
    <>
      <Stack.Screen
        options={{
          title: "Plan a Hang",
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.foreground,
          headerLeft: () => (
            <TouchableOpacity onPress={goBack}>
              <Feather name="arrow-left" size={22} color={colors.foreground} />
            </TouchableOpacity>
          ),
        }}
      />
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Step indicator */}
        <View style={styles.stepRow}>
          {STEPS.map((s, i) => (
            <View key={s} style={styles.stepItem}>
              <View
                style={[styles.stepDot, { backgroundColor: i <= stepIndex ? colors.primary : colors.border }]}
              />
              <Text
                style={[styles.stepLabel, { color: i === stepIndex ? colors.primary : colors.mutedForeground }]}
              >
                {STEP_LABELS[s]}
              </Text>
            </View>
          ))}
        </View>

        <ScrollView
          style={styles.content}
          contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* STEP 1: Crew */}
          {step === "crew" && (
            <View style={styles.stepContent}>
              <Text style={[styles.stepTitle, { color: colors.foreground }]}>Who's coming?</Text>
              <Text style={[styles.stepSubtitle, { color: colors.mutedForeground }]}>
                Sorted by drift — longest unseen first.
              </Text>
              {loadingContacts ? (
                <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
              ) : (
                contacts
                  .slice()
                  .sort(
                    (a: Contact, b: Contact) =>
                      (b.daysSinceLastHang ?? 0) - (a.daysSinceLastHang ?? 0),
                  )
                  .map((contact: Contact) => {
                    const selected = selectedContactIds.includes(contact.id);
                    const tc = tierColor(contact.tier);
                    return (
                      <TouchableOpacity
                        key={contact.id}
                        style={[
                          styles.contactRow,
                          {
                            backgroundColor: selected ? colors.primary + "15" : colors.card,
                            borderColor: selected ? colors.primary : colors.border,
                          },
                        ]}
                        onPress={() => toggleContact(contact.id)}
                      >
                        <View style={[styles.miniAvatar, { backgroundColor: tc + "22" }]}>
                          <Text style={[styles.miniInitials, { color: tc }]}>
                            {getInitials(contact.name)}
                          </Text>
                        </View>
                        <View style={styles.contactInfo}>
                          <Text style={[styles.contactName, { color: colors.foreground }]}>{contact.name}</Text>
                          <Text style={[styles.contactMeta, { color: colors.mutedForeground }]}>
                            {contact.daysSinceLastHang != null
                              ? `${contact.daysSinceLastHang}d ago`
                              : "never"}
                            {" · "}
                            {contact.totalHallHours}h
                          </Text>
                        </View>
                        {selected ? (
                          <Feather name="check-circle" size={20} color={colors.primary} />
                        ) : (
                          <Feather name="circle" size={20} color={colors.border} />
                        )}
                      </TouchableOpacity>
                    );
                  })
              )}
            </View>
          )}

          {/* STEP 2: Place */}
          {step === "place" && (
            <View style={styles.stepContent}>
              <Text style={[styles.stepTitle, { color: colors.foreground }]}>Where?</Text>

              {/* Place kind buttons */}
              <View style={styles.placeKindRow}>
                {(["suggested", "home", "custom"] as const).map((pk) => (
                  <TouchableOpacity
                    key={pk}
                    onPress={() => {
                      setPlaceKind(pk);
                      if (pk !== "suggested") setSelectedVenue(null);
                    }}
                    style={[
                      styles.placeKindBtn,
                      {
                        backgroundColor: placeKind === pk ? colors.primary : colors.secondary,
                        borderColor: placeKind === pk ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.placeKindText,
                        { color: placeKind === pk ? "#fff" : colors.mutedForeground },
                      ]}
                    >
                      {pk === "suggested" ? "Suggest" : pk === "home" ? "Home" : "Custom"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {placeKind === "suggested" && (
                <>
                  {/* Venue search */}
                  <View
                    style={[
                      styles.searchBox,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <Feather name="search" size={15} color={colors.mutedForeground} />
                    <TextInput
                      value={venueQuery}
                      onChangeText={setVenueQuery}
                      placeholder="Search venues (powered by Google Places)"
                      placeholderTextColor={colors.mutedForeground}
                      style={[styles.searchInput, { color: colors.foreground }]}
                      autoCorrect={false}
                    />
                    {venueQuery ? (
                      <TouchableOpacity onPress={() => setVenueQuery("")}>
                        <Feather name="x" size={15} color={colors.mutedForeground} />
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  {loadingVenues || (searching && filteredVenues.length === 0) ? (
                    <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
                  ) : filteredVenues.length === 0 ? (
                    <Text style={[styles.emptyVenues, { color: colors.mutedForeground }]}>
                      No matches. Try the Custom tab to enter your own.
                    </Text>
                  ) : (
                    <View style={{ gap: 10 }}>
                      {filteredVenues.map((venue) => (
                        <TouchableOpacity key={venue.id} onPress={() => setSelectedVenue(venue)}>
                          <View
                            style={[
                              selectedVenue?.id === venue.id && {
                                borderColor: colors.primary,
                                borderWidth: 2,
                                borderRadius: 13,
                              },
                            ]}
                          >
                            <VenueCard venue={venue} />
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </>
              )}

              {placeKind === "home" && (
                <View
                  style={[styles.infoBox, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <Feather name="home" size={20} color={colors.primary} />
                  <Text style={[styles.infoText, { color: colors.foreground }]}>
                    Your place. Private, comfortable, no time pressure.
                  </Text>
                </View>
              )}

              {placeKind === "custom" && (
                <TextInput
                  value={customPlace}
                  onChangeText={setCustomPlace}
                  style={[
                    styles.input,
                    { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground },
                  ]}
                  placeholder="Enter a place name or address"
                  placeholderTextColor={colors.mutedForeground}
                />
              )}
            </View>
          )}

          {/* STEP 3: Time & Vibe */}
          {step === "time" && (
            <View style={styles.stepContent}>
              <Text style={[styles.stepTitle, { color: colors.foreground }]}>When and how?</Text>

              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>DATE & TIME</Text>
              <TextInput
                value={scheduledAt}
                onChangeText={setScheduledAt}
                style={[
                  styles.input,
                  { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground },
                ]}
                placeholder="e.g., Saturday 2pm (or leave blank)"
                placeholderTextColor={colors.mutedForeground}
              />

              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>DURATION</Text>
              <View style={styles.durationRow}>
                {DURATION_OPTIONS.map((d) => (
                  <TouchableOpacity
                    key={d}
                    onPress={() => setDurationMinutes(d)}
                    style={[
                      styles.durationPill,
                      {
                        backgroundColor: durationMinutes === d ? colors.primary : colors.secondary,
                        borderColor: durationMinutes === d ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.durationText,
                        { color: durationMinutes === d ? "#fff" : colors.mutedForeground },
                      ]}
                    >
                      {d < 60 ? `${d}m` : `${d / 60}h`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>VIBE</Text>
              <View style={styles.vibeGrid}>
                {VIBE_OPTIONS.map((v) => (
                  <TouchableOpacity
                    key={v.value}
                    onPress={() => setVibe(v.value)}
                    style={[
                      styles.vibeBtn,
                      {
                        backgroundColor: vibe === v.value ? colors.primary : colors.secondary,
                        borderColor: vibe === v.value ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Feather
                      name={v.icon}
                      size={18}
                      color={vibe === v.value ? "#fff" : colors.mutedForeground}
                    />
                    <Text
                      style={[
                        styles.vibeText,
                        { color: vibe === v.value ? "#fff" : colors.mutedForeground },
                      ]}
                    >
                      {v.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* STEP 4: Review */}
          {step === "review" && (
            <View style={styles.stepContent}>
              <Text style={[styles.stepTitle, { color: colors.foreground }]}>Review your hang</Text>

              <View
                style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={styles.summaryRow}>
                  <Feather name="users" size={16} color={colors.mutedForeground} />
                  <Text style={[styles.summaryText, { color: colors.foreground }]}>
                    {contacts
                      .filter((c) => selectedContactIds.includes(c.id))
                      .map((c) => c.name)
                      .join(", ")}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Feather name="map-pin" size={16} color={colors.mutedForeground} />
                  <Text style={[styles.summaryText, { color: colors.foreground }]}>
                    {placeKind === "suggested"
                      ? selectedVenue?.name ?? "Venue TBD"
                      : placeKind === "home"
                      ? "Home"
                      : customPlace || "TBD"}
                  </Text>
                </View>
                {scheduledAt && (
                  <View style={styles.summaryRow}>
                    <Feather name="calendar" size={16} color={colors.mutedForeground} />
                    <Text style={[styles.summaryText, { color: colors.foreground }]}>{scheduledAt}</Text>
                  </View>
                )}
                <View style={styles.summaryRow}>
                  <Feather name="clock" size={16} color={colors.mutedForeground} />
                  <Text style={[styles.summaryText, { color: colors.foreground }]}>
                    {durationMinutes / 60}h · {vibe.replace("_", " ")}
                  </Text>
                </View>
              </View>

              <Text style={[styles.reviewNote, { color: colors.mutedForeground }]}>
                After creating, Claude will draft personalized invites for each person —
                ready to send via SMS, email, or WhatsApp.
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Bottom nav */}
        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: colors.background,
              paddingBottom: insets.bottom + 12,
              borderTopColor: colors.border,
            },
          ]}
        >
          {step === "review" ? (
            <TouchableOpacity
              style={[styles.nextBtn, { backgroundColor: colors.primary }]}
              onPress={handleCreate}
              disabled={createMutation.isPending}
              testID="create-hang-btn"
            >
              {createMutation.isPending ? (
                <>
                  <ActivityIndicator color="#fff" />
                  <Text style={[styles.nextBtnText, { marginLeft: 8 }]}>Drafting invites…</Text>
                </>
              ) : (
                <>
                  <Feather name="zap" size={18} color="#fff" />
                  <Text style={styles.nextBtnText}>Create & Generate Invites</Text>
                </>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.nextBtn, { backgroundColor: colors.primary }]}
              onPress={goNext}
            >
              <Text style={styles.nextBtnText}>Continue</Text>
              <Feather name="arrow-right" size={18} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  stepRow: {
    flexDirection: "row",
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 4,
    alignItems: "center",
  },
  stepItem: { flex: 1, alignItems: "center", gap: 4 },
  stepDot: { width: 6, height: 6, borderRadius: 3 },
  stepLabel: { fontSize: 9, fontFamily: "Inter_500Medium", textAlign: "center" },
  content: { flex: 1 },
  stepContent: { paddingHorizontal: 20, gap: 14 },
  stepTitle: { fontSize: 22, fontFamily: "Inter_700Bold", letterSpacing: -0.3 },
  stepSubtitle: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: -6 },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  miniAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  miniInitials: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  contactInfo: { flex: 1 },
  contactName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  contactMeta: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  placeKindRow: { flexDirection: "row", gap: 8 },
  placeKindBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  placeKindText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular" },
  emptyVenues: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    paddingVertical: 30,
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  infoText: { fontSize: 14, fontFamily: "Inter_400Regular", flex: 1 },
  input: {
    padding: 13,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  fieldLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    marginTop: 4,
  },
  durationRow: { flexDirection: "row", gap: 8 },
  durationPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  durationText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  vibeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  vibeBtn: {
    width: "47%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  vibeText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  summaryCard: {
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  summaryRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  summaryText: { fontSize: 14, fontFamily: "Inter_400Regular", flex: 1 },
  reviewNote: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
  bottomBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  nextBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 14,
  },
  nextBtnText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
});
