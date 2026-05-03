import React, { useState, useCallback, useMemo } from "react";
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
  listProspects,
  promoteProspect,
} from "@workspace/api-client-react";
import type { Contact, Prospect } from "@workspace/api-client-react";
import { VenueCard, type VenueSummary } from "@/components/VenueCard";
import { MonogramTile } from "@/components/MonogramTile";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";

const STEPS = ["crew", "activity", "place", "time", "review"] as const;
type Step = (typeof STEPS)[number];

const STEP_LABELS: Record<Step, string> = {
  crew: "CREW",
  activity: "ACTIVITY",
  place: "PLACE",
  time: "TIME",
  review: "REVIEW",
};

type Vibe = "chill" | "catch_up" | "activity" | "celebration";

const VIBE_OPTIONS: ReadonlyArray<{ value: Vibe; label: string }> = [
  { value: "chill", label: "Chill" },
  { value: "catch_up", label: "Catch Up" },
  { value: "activity", label: "Activity" },
  { value: "celebration", label: "Celebration" },
];

const DURATION_OPTIONS = [60, 90, 120, 180];

// Activity-anchored hangs: shoulder-to-shoulder framings come first; "talk"
// is intentionally LAST so it isn't the visual default when scanning the grid.
type ActivityType =
  | "show"
  | "walk"
  | "meal"
  | "hobby"
  | "errand"
  | "game"
  | "work_side_by_side"
  | "build"
  | "talk";

const ACTIVITY_OPTIONS: ReadonlyArray<{
  value: ActivityType;
  label: string;
  hint: string;
  // Tags used to bias venue suggestions for this activity. Must overlap with
  // tags in artifacts/api-server/src/data/milwaukee-venues.ts.
  venueTags: string[];
}> = [
  { value: "show", label: "Show", hint: "live music · gig · gallery", venueTags: ["live-music", "gallery", "music"] },
  { value: "walk", label: "Walk", hint: "park · trail · river", venueTags: ["park", "trail", "outdoors", "lakefront"] },
  { value: "meal", label: "Meal", hint: "food · drinks · share a table", venueTags: ["restaurant", "cocktails", "lingerable", "coffee"] },
  { value: "hobby", label: "Hobby session", hint: "the thing you both nerd out on", venueTags: ["work-friendly", "lingerable"] },
  { value: "errand", label: "Errand together", hint: "groceries · hardware · pickup", venueTags: ["multi-vendor", "neighborhood"] },
  { value: "game", label: "Game", hint: "pickup · trivia · cards · bowling", venueTags: ["sports", "games"] },
  { value: "work_side_by_side", label: "Co-work", hint: "side-by-side, headphones in", venueTags: ["work-friendly", "coffee", "lingerable"] },
  { value: "build", label: "Build / make", hint: "project · workshop · garage time", venueTags: ["work-friendly", "community"] },
  { value: "talk", label: "Just talk", hint: "no agenda — keep it real", venueTags: ["quiet", "lingerable", "no-sports-tv"] },
];

// Map common obsession keywords to a likely activity. Used to pre-select a
// suggested activity in the wizard based on the people you invited — the user
// can still tap any other tile, this just saves them a beat when there's a
// clear winner.
const OBSESSION_TO_ACTIVITY: Array<{ match: RegExp; activity: ActivityType }> = [
  { match: /(vinyl|record|concert|gig|band|music|jazz|dj)/i, activity: "show" },
  { match: /(hike|trail|run|park|outdoor|cycling|bike|kayak)/i, activity: "walk" },
  { match: /(coffee|cook|food|restaurant|wine|whiskey|cocktail|brewery|baking)/i, activity: "meal" },
  { match: /(board ?game|chess|trivia|poker|bowling|pickup|basketball|soccer|tennis|golf)/i, activity: "game" },
  { match: /(woodwork|build|maker|workshop|garage|diy|3d ?print|electronics)/i, activity: "build" },
  { match: /(side ?project|writing|reading|study|design|deep ?work)/i, activity: "work_side_by_side" },
  { match: /(photography|chess|paint|draw|model|gear|hobby)/i, activity: "hobby" },
];

function suggestActivityFromObsessions(obsessions: string[]): ActivityType | null {
  for (const ob of obsessions) {
    for (const rule of OBSESSION_TO_ACTIVITY) {
      if (rule.match.test(ob)) return rule.activity;
    }
  }
  return null;
}

export default function NewHangScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  useAppContext();
  const params = useLocalSearchParams<{ contactId?: string; start?: string; end?: string }>();

  const [step, setStep] = useState<Step>("crew");
  const [selectedContactIds, setSelectedContactIds] = useState<number[]>(
    params.contactId ? [parseInt(params.contactId)] : [],
  );
  const [placeKind, setPlaceKind] = useState<"suggested" | "searched" | "home" | "custom">("suggested");
  const [selectedVenue, setSelectedVenue] = useState<VenueSummary | null>(null);
  const [customPlace, setCustomPlace] = useState("");
  const [venueQuery, setVenueQuery] = useState("");
  const [scheduledAt, setScheduledAt] = useState(params.start ? `${params.start} 19:00` : "");
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [vibe, setVibe] = useState<Vibe>("chill");
  // Default to null so the user has to make a deliberate pick — we don't want
  // "talk" to win by default. We treat null as a guard in goNext().
  const [activityType, setActivityType] = useState<ActivityType | null>(null);
  const [activityTitle, setActivityTitle] = useState("");

  const { data: contactsData, isLoading: loadingContacts } = useQuery({
    queryKey: ["contacts"],
    queryFn: () => listContacts(),
  });

  const { data: prospectsData } = useQuery({
    queryKey: ["prospects"],
    queryFn: () => listProspects(),
  });

  const promoteProspectM = useMutation({
    mutationFn: (id: number) => promoteProspect(id, { tier: "affinity_50" }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      queryClient.invalidateQueries({ queryKey: ["prospects"] });
      queryClient.invalidateQueries({ queryKey: ["grow-dashboard"] });
      const newContactId = result.contact?.id;
      if (newContactId) {
        setSelectedContactIds((prev) =>
          prev.includes(newContactId) ? prev : [...prev, newContactId],
        );
      }
    },
    onError: () => Alert.alert("Could not add to crew"),
  });

  const openProspects = ((prospectsData ?? []) as Prospect[]).filter(
    (p) => p.status !== "promoted" && p.status !== "passed",
  );

  const onPickProspect = (p: Prospect) => {
    Alert.alert(
      `Bring ${p.name}?`,
      "Inviting them to a hang means they're ready to be a real friend, not just a prospect. We'll add them to your contacts (Affinity 50) and include them in this hang.",
      [
        { text: "Not yet", style: "cancel" },
        {
          text: "Add & invite",
          onPress: () => promoteProspectM.mutate(p.id),
        },
      ],
    );
  };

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

  const suggestedActivity = useMemo<ActivityType | null>(() => {
    const obs = (contactsData ?? [])
      .filter((c) => selectedContactIds.includes(c.id))
      .flatMap((c) => c.obsessions ?? []);
    return suggestActivityFromObsessions(obs);
  }, [contactsData, selectedContactIds]);

  // When the user lands on the activity step for the first time, pre-select
  // the obsession-derived suggestion if we have one. They can still tap any
  // other tile — this just makes the picker feel like an editable default
  // rather than a blank wall.
  React.useEffect(() => {
    if (step === "activity" && activityType === null && suggestedActivity) {
      setActivityType(suggestedActivity);
    }
  }, [step, activityType, suggestedActivity]);

  const activityConfig = activityType
    ? ACTIVITY_OPTIONS.find((a) => a.value === activityType) ?? null
    : null;

  // Activity-aware venue ordering: surface places whose tags overlap the
  // current activity's tags first, falling back to the global talk-friendly
  // ranking. We don't HIDE non-matching venues — we just push them down so
  // the wizard's "SUGGEST" tab feels like it understands the activity.
  const sortedVenuesForActivity = useMemo(() => {
    if (!activityConfig) return allVenues;
    const wanted = new Set(activityConfig.venueTags);
    const score = (v: VenueSummary) =>
      (v.tags ?? []).reduce((acc, t) => acc + (wanted.has(t) ? 1 : 0), 0);
    return [...allVenues].sort((a, b) => {
      const s = score(b) - score(a);
      if (s !== 0) return s;
      return (b.talkFriendlinessScore ?? 0) - (a.talkFriendlinessScore ?? 0);
    });
  }, [allVenues, activityConfig]);

  const filteredVenues = useMemo(() => {
    const q = venueQuery.trim().toLowerCase();
    if (!q) return sortedVenuesForActivity.slice(0, 8);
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

  const toggleContact = (id: number) => {
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id],
    );
  };

  const stepIndex = STEPS.indexOf(step);

  const goNext = async () => {
    if (step === "crew" && selectedContactIds.length === 0) {
      Alert.alert("Pick at least one person.");
      return;
    }
    if (step === "activity" && !activityType) {
      Alert.alert("Pick an activity.", "Even \"Just talk\" counts — making it explicit helps the invite text.");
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
      activityType: activityType ?? undefined,
      activityTitle: activityTitle.trim() || undefined,
    });
  }, [createMutation, placeKind, selectedVenue, customPlace, selectedContactIds, scheduledAt, durationMinutes, vibe, activityType, activityTitle]);

  return (
    <>
      <Stack.Screen
        options={{
          title: "Plan a Hang",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={styles.stepRow}>
          {STEPS.map((s, i) => {
            const active = i === stepIndex;
            const past = i < stepIndex;
            return (
              <View key={s} style={styles.stepItem}>
                <Text
                  style={[
                    styles.stepNum,
                    { color: active ? colors.terracotta : past ? colors.paper : colors.stone },
                  ]}
                >
                  {String(i + 1).padStart(2, "0")}
                </Text>
                <Text
                  style={[
                    styles.stepLabel,
                    { color: active ? colors.terracotta : colors.stone },
                  ]}
                >
                  {STEP_LABELS[s]}
                </Text>
                <View
                  style={[
                    styles.stepRule,
                    { backgroundColor: active ? colors.terracotta : past ? colors.paper : colors.ink2 },
                  ]}
                />
              </View>
            );
          })}
        </View>

        <ScrollView
          style={styles.content}
          contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {step === "crew" && (
            <View style={styles.stepContent}>
              <Eyebrow>STEP 01</Eyebrow>
              <Text style={[styles.stepTitle, { color: colors.paper }]}>Who's coming?</Text>
              <Text style={[styles.stepSubtitle, { color: colors.stone }]}>
                Sorted by drift — longest unseen first.
              </Text>
              {openProspects.length > 0 ? (
                <>
                  <View style={{ height: 14 }} />
                  <Eyebrow color={colors.stone}>FROM YOUR PROSPECTS</Eyebrow>
                  <View style={{ height: 4 }} />
                  <Text style={[styles.stepSubtitle, { color: colors.stone }]}>
                    Picking one means they're ready for a real hang — we'll add them to your contacts.
                  </Text>
                  <View style={{ height: 6 }} />
                  <HairlineDivider />
                  {openProspects.map((p, idx) => (
                    <React.Fragment key={`prospect-${p.id}`}>
                      {idx > 0 ? <HairlineDivider /> : null}
                      <TouchableOpacity
                        style={styles.contactRow}
                        onPress={() => onPickProspect(p)}
                        activeOpacity={0.6}
                        disabled={promoteProspectM.isPending}
                      >
                        <MonogramTile name={p.name} size={36} accent={false} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.contactName, { color: colors.paper }]}>{p.name}</Text>
                          <Text style={[styles.contactMeta, { color: colors.stone }]}>
                            PROSPECT · {(p.source ?? "").toUpperCase()}
                          </Text>
                        </View>
                        <Text style={[styles.checkMark, { color: colors.stone }]}>+</Text>
                      </TouchableOpacity>
                    </React.Fragment>
                  ))}
                  <View style={{ height: 18 }} />
                  <Eyebrow color={colors.stone}>YOUR CREW</Eyebrow>
                  <View style={{ height: 6 }} />
                </>
              ) : null}
              <View style={{ height: 6 }} />
              <HairlineDivider />
              {loadingContacts ? (
                <ActivityIndicator color={colors.terracotta} style={{ marginTop: 20 }} />
              ) : (
                contacts
                  .slice()
                  .sort(
                    (a: Contact, b: Contact) =>
                      (b.daysSinceLastHang ?? 0) - (a.daysSinceLastHang ?? 0),
                  )
                  .map((contact: Contact) => {
                    const selected = selectedContactIds.includes(contact.id);
                    return (
                      <TouchableOpacity
                        key={contact.id}
                        style={styles.contactRow}
                        onPress={() => toggleContact(contact.id)}
                        activeOpacity={0.6}
                      >
                        <MonogramTile name={contact.name} size={36} accent={selected} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.contactName, { color: colors.paper }]}>{contact.name}</Text>
                          <Text style={[styles.contactMeta, { color: colors.stone }]}>
                            {contact.daysSinceLastHang != null
                              ? `${contact.daysSinceLastHang}D AGO`
                              : "NEVER"}
                            {"  ·  "}
                            {contact.totalHallHours}H
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.checkMark,
                            { color: selected ? colors.terracotta : colors.stone },
                          ]}
                        >
                          {selected ? "◆" : "◇"}
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                  .reduce<React.ReactNode[]>((acc, row, idx) => {
                    if (idx > 0) acc.push(<HairlineDivider key={`d-${idx}`} />);
                    acc.push(row);
                    return acc;
                  }, [])
              )}
            </View>
          )}

          {step === "activity" && (
            <View style={styles.stepContent}>
              <Eyebrow>STEP 02</Eyebrow>
              <Text style={[styles.stepTitle, { color: colors.paper }]}>What are you doing?</Text>
              <Text style={[styles.stepSubtitle, { color: colors.stone }]}>
                Lead with the activity, not the relationship. Easier ask, easier yes.
              </Text>
              {(() => {
                // Pull obsessions from the people you're inviting and surface
                // a contextual hint above the picker — e.g. if everyone you
                // picked listed "vinyl", nudge toward Show.
                const sharedObsessions = Array.from(
                  new Set(
                    contacts
                      .filter((c) => selectedContactIds.includes(c.id))
                      .flatMap((c) => c.obsessions ?? []),
                  ),
                ).slice(0, 4);
                if (sharedObsessions.length === 0) return null;
                return (
                  <View style={{ marginTop: 10, marginBottom: 4 }}>
                    <Eyebrow color={colors.stone}>THEY'RE INTO</Eyebrow>
                    <Text style={[styles.stepSubtitle, { color: colors.stone }]}>
                      {sharedObsessions.join(" · ")}
                    </Text>
                  </View>
                );
              })()}
              <View style={{ height: 8 }} />
              <View style={styles.activityGrid}>
                {ACTIVITY_OPTIONS.map((opt) => {
                  const active = activityType === opt.value;
                  const suggested = suggestedActivity === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      onPress={() => setActivityType(opt.value)}
                      style={[
                        styles.activityTile,
                        {
                          borderColor: active ? colors.terracotta : colors.ink2,
                          backgroundColor: active ? colors.ink2 : "transparent",
                        },
                      ]}
                      activeOpacity={0.7}
                      testID={`activity-${opt.value}`}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <Text
                          style={[
                            styles.activityLabel,
                            { color: active ? colors.terracotta : colors.paper },
                          ]}
                        >
                          {opt.label}
                        </Text>
                        {suggested ? (
                          <Text
                            style={[styles.suggestedTag, { color: colors.terracotta }]}
                            testID={`activity-${opt.value}-suggested`}
                          >
                            ◆ SUGGESTED
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[styles.activityHint, { color: colors.stone }]}>
                        {opt.hint}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {activityType ? (
                <>
                  <View style={{ height: 18 }} />
                  <Eyebrow>SPECIFIC PLAN (OPTIONAL)</Eyebrow>
                  <TextInput
                    value={activityTitle}
                    onChangeText={setActivityTitle}
                    style={[
                      styles.fieldInput,
                      { color: colors.paper, borderBottomColor: colors.ink2 },
                    ]}
                    placeholder={
                      activityType === "show"
                        ? "e.g., the Wilco show at Pabst"
                        : activityType === "walk"
                          ? "e.g., loop around Lake Park"
                          : activityType === "talk"
                            ? "leave blank — no agenda is the point"
                            : "what specifically?"
                    }
                    placeholderTextColor={colors.stone}
                  />
                </>
              ) : null}
            </View>
          )}

          {step === "place" && (
            <View style={styles.stepContent}>
              <Eyebrow>STEP 03</Eyebrow>
              <Text style={[styles.stepTitle, { color: colors.paper }]}>Where?</Text>
              {activityConfig ? (
                <Text style={[styles.stepSubtitle, { color: colors.stone }]}>
                  Suggestions tuned for {activityConfig.label.toLowerCase()}.
                </Text>
              ) : null}

              <View style={styles.kindRow}>
                {(["suggested", "home", "custom"] as const).map((pk) => {
                  const active = placeKind === pk;
                  return (
                    <TouchableOpacity
                      key={pk}
                      onPress={() => {
                        setPlaceKind(pk);
                        if (pk !== "suggested") setSelectedVenue(null);
                      }}
                      style={styles.kindBtn}
                    >
                      <Text
                        style={[
                          styles.kindText,
                          { color: active ? colors.terracotta : colors.stone },
                        ]}
                      >
                        {pk === "suggested" ? "SUGGEST" : pk === "home" ? "HOME" : "CUSTOM"}
                      </Text>
                      {active ? (
                        <View style={[styles.kindRule, { backgroundColor: colors.terracotta }]} />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>

              <HairlineDivider />

              {placeKind === "suggested" && (
                <>
                  <View style={styles.searchRow}>
                    <Text style={[styles.searchPrefix, { color: colors.stone }]}>FIND.</Text>
                    <TextInput
                      value={venueQuery}
                      onChangeText={setVenueQuery}
                      placeholder="search venues…"
                      placeholderTextColor={colors.stone}
                      style={[styles.searchInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
                    />
                  </View>

                  {selectedVenue ? (
                    <View style={{ marginTop: 8 }}>
                      <Eyebrow color={colors.terracotta}>SELECTED</Eyebrow>
                      <View style={{ height: 8 }} />
                      <VenueCard venue={selectedVenue} selected large showScore />
                      <View style={{ height: 18 }} />
                      <Eyebrow>OTHER OPTIONS</Eyebrow>
                      <View style={{ height: 8 }} />
                      <HairlineDivider />
                    </View>
                  ) : null}

                  {loadingVenues || (searching && filteredVenues.length === 0) ? (
                    <ActivityIndicator color={colors.terracotta} style={{ marginTop: 20 }} />
                  ) : filteredVenues.length === 0 ? (
                    <Text style={[styles.emptyText, { color: colors.stone }]}>
                      No matches. Try Custom to enter your own.
                    </Text>
                  ) : (
                    <View style={{ gap: 12, marginTop: 8 }}>
                      {filteredVenues
                        .filter((v) => v.id !== selectedVenue?.id)
                        .map((venue) => (
                          <VenueCard
                            key={venue.id}
                            venue={venue}
                            onPress={() => setSelectedVenue(venue)}
                            selected={selectedVenue?.id === venue.id}
                          />
                        ))}
                    </View>
                  )}
                </>
              )}

              {placeKind === "home" && (
                <View style={styles.infoBox}>
                  <Text style={[styles.infoLine, { color: colors.paper }]}>
                    <Text style={{ color: colors.stone }}>HOME. </Text>
                    Your place. Private, comfortable, no time pressure.
                  </Text>
                </View>
              )}

              {placeKind === "custom" && (
                <View style={{ gap: 8 }}>
                  <Eyebrow>VENUE NAME</Eyebrow>
                  <TextInput
                    value={customPlace}
                    onChangeText={setCustomPlace}
                    style={[
                      styles.fieldInput,
                      { color: colors.paper, borderBottomColor: colors.ink2 },
                    ]}
                    placeholder="enter a place name or address"
                    placeholderTextColor={colors.stone}
                  />
                </View>
              )}
            </View>
          )}

          {step === "time" && (
            <View style={styles.stepContent}>
              <Eyebrow>STEP 04</Eyebrow>
              <Text style={[styles.stepTitle, { color: colors.paper }]}>When and how?</Text>
              <View style={{ height: 6 }} />
              <HairlineDivider />

              <Eyebrow>DATE & TIME</Eyebrow>
              <TextInput
                value={scheduledAt}
                onChangeText={setScheduledAt}
                style={[styles.fieldInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
                placeholder="e.g., Saturday 2pm (or leave blank)"
                placeholderTextColor={colors.stone}
              />

              <View style={{ height: 14 }} />
              <Eyebrow>DURATION</Eyebrow>
              <View style={styles.pillRow}>
                {DURATION_OPTIONS.map((d) => {
                  const active = durationMinutes === d;
                  return (
                    <TouchableOpacity
                      key={d}
                      onPress={() => setDurationMinutes(d)}
                      style={[
                        styles.pill,
                        {
                          borderColor: active ? colors.terracotta : colors.ink2,
                        },
                      ]}
                    >
                      <Text style={[styles.pillText, { color: active ? colors.terracotta : colors.paper }]}>
                        {d < 60 ? `${d}m` : `${d / 60}h`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={{ height: 14 }} />
              <Eyebrow>VIBE</Eyebrow>
              <View style={styles.pillRow}>
                {VIBE_OPTIONS.map((v) => {
                  const active = vibe === v.value;
                  return (
                    <TouchableOpacity
                      key={v.value}
                      onPress={() => setVibe(v.value)}
                      style={[
                        styles.pill,
                        {
                          borderColor: active ? colors.terracotta : colors.ink2,
                        },
                      ]}
                    >
                      <Text style={[styles.pillText, { color: active ? colors.terracotta : colors.paper }]}>
                        {v.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {step === "review" && (
            <View style={styles.stepContent}>
              <Eyebrow>STEP 05</Eyebrow>
              <Text style={[styles.stepTitle, { color: colors.paper }]}>Review</Text>
              <View style={{ height: 6 }} />
              <HairlineDivider />

              <View style={styles.reviewBlock}>
                <Eyebrow>WITH</Eyebrow>
                <Text style={[styles.reviewBody, { color: colors.paper }]}>
                  {contacts
                    .filter((c) => selectedContactIds.includes(c.id))
                    .map((c) => c.name.split(" ")[0])
                    .join(", ") || "—"}
                </Text>
              </View>
              <HairlineDivider />
              <View style={styles.reviewBlock}>
                <Eyebrow>DOING</Eyebrow>
                <Text style={[styles.reviewBody, { color: colors.paper }]}>
                  {activityConfig?.label ?? "—"}
                  {activityTitle.trim() ? ` · ${activityTitle.trim()}` : ""}
                </Text>
              </View>
              <HairlineDivider />
              <View style={styles.reviewBlock}>
                <Eyebrow>AT</Eyebrow>
                <Text style={[styles.reviewBody, { color: colors.paper }]}>
                  {placeKind === "suggested"
                    ? selectedVenue?.name ?? "Venue TBD"
                    : placeKind === "home"
                      ? "Home"
                      : customPlace || "TBD"}
                </Text>
              </View>
              <HairlineDivider />
              <View style={styles.reviewBlock}>
                <Eyebrow>WHEN</Eyebrow>
                <Text style={[styles.reviewBody, { color: colors.paper }]}>
                  {scheduledAt || "Time TBD"} · {durationMinutes / 60}h
                </Text>
              </View>
              <HairlineDivider />
              <View style={styles.reviewBlock}>
                <Eyebrow>VIBE</Eyebrow>
                <Text style={[styles.reviewBody, { color: colors.paper }]}>
                  {vibe.replace("_", " ")}
                </Text>
              </View>
              <DottedDivider />
              <Text style={[styles.reviewNote, { color: colors.stone }]}>
                Next: Claude drafts personalized invites — ready to hand off to iMessage.
              </Text>
            </View>
          )}
        </ScrollView>

        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: colors.ink,
              borderTopColor: colors.ink2,
              paddingBottom: insets.bottom + 14,
            },
          ]}
        >
          {stepIndex > 0 ? (
            <TouchableOpacity onPress={goBack} style={styles.backBtn}>
              <Text style={[styles.backText, { color: colors.stone }]}>← BACK</Text>
            </TouchableOpacity>
          ) : <View style={{ width: 60 }} />}
          {step === "review" ? (
            <TouchableOpacity
              style={[styles.nextBtn, { borderColor: colors.terracotta }]}
              onPress={handleCreate}
              disabled={createMutation.isPending}
              testID="create-hang-btn"
            >
              {createMutation.isPending ? (
                <ActivityIndicator color={colors.terracotta} />
              ) : (
                <Text style={[styles.nextText, { color: colors.terracotta }]}>SEND TO iMESSAGE →</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.nextBtn, { borderColor: colors.terracotta }]}
              onPress={goNext}
            >
              <Text style={[styles.nextText, { color: colors.terracotta }]}>CONTINUE →</Text>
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
    paddingHorizontal: 22,
    paddingVertical: 16,
    gap: 8,
  },
  stepItem: { flex: 1 },
  stepNum: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  stepLabel: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.6, marginTop: 2 },
  stepRule: { height: 1, marginTop: 6 },
  content: { flex: 1 },
  stepContent: { paddingHorizontal: 22, gap: 12 },
  stepTitle: { fontSize: 30, fontFamily: SERIF, letterSpacing: -0.4, marginTop: 4 },
  stepSubtitle: { fontSize: 13, fontFamily: SERIF, fontStyle: "italic", marginTop: -4 },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    gap: 14,
  },
  contactName: { fontSize: 17, fontFamily: SERIF, letterSpacing: -0.2 },
  contactMeta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 2 },
  checkMark: { fontSize: 22, fontFamily: SERIF },
  kindRow: { flexDirection: "row", gap: 22, paddingTop: 6, paddingBottom: 4 },
  kindBtn: { paddingBottom: 4 },
  kindText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  kindRule: { height: 1, marginTop: 4 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8, marginBottom: 4 },
  searchPrefix: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: SERIF,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  emptyText: { fontSize: 13, fontFamily: SERIF, fontStyle: "italic", textAlign: "center", paddingVertical: 30 },
  infoBox: { paddingVertical: 18 },
  infoLine: { fontSize: 14, fontFamily: SERIF, lineHeight: 20 },
  fieldInput: {
    fontSize: 15,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 4 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1 },
  pillText: { fontSize: 12, fontFamily: INTER_SB, letterSpacing: 1.2 },
  activityGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 },
  activityTile: {
    width: "48%",
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  activityLabel: { fontSize: 16, fontFamily: SERIF, letterSpacing: -0.2 },
  activityHint: { fontSize: 10, fontFamily: INTER_MED, letterSpacing: 0.6, marginTop: 4 },
  suggestedTag: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.2 },
  reviewBlock: { paddingVertical: 14 },
  reviewBody: { fontSize: 18, fontFamily: SERIF, marginTop: 6, letterSpacing: -0.2 },
  reviewNote: { fontSize: 12, fontFamily: SERIF, fontStyle: "italic", lineHeight: 18, marginTop: 14 },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { paddingVertical: 12 },
  backText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  nextBtn: { paddingHorizontal: 18, paddingVertical: 14, borderWidth: 1 },
  nextText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
