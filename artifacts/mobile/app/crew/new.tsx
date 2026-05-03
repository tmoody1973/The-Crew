import React, { useState, useCallback } from "react";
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
import { useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import {
  listContacts,
  createCrew,
  type Contact,
} from "@workspace/api-client-react";
import { MonogramTile } from "@/components/MonogramTile";
import { HairlineDivider } from "@/components/HairlineDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, INTER_SB, INTER_MED } from "@/constants/fonts";

type Cadence = "weekly" | "biweekly" | "monthly" | "ad_hoc";
type HostPolicy = "rotating" | "fixed" | "none";
type ActivityType = "show" | "walk" | "meal" | "hobby" | "errand" | "game" | "work_side_by_side" | "build" | "talk";

const CADENCE_OPTIONS: Array<{ value: Cadence; label: string; hint: string }> = [
  { value: "weekly", label: "Weekly", hint: "every 7 days" },
  { value: "biweekly", label: "Biweekly", hint: "every 2 weeks" },
  { value: "monthly", label: "Monthly", hint: "once a month" },
  { value: "ad_hoc", label: "Ad hoc", hint: "no fixed cadence" },
];

const HOST_POLICY_OPTIONS: Array<{ value: HostPolicy; label: string; hint: string }> = [
  { value: "rotating", label: "Rotating", hint: "host queue cycles through eligible members" },
  { value: "fixed", label: "Fixed", hint: "same host every time" },
  { value: "none", label: "None", hint: "no designated host" },
];

const ACTIVITY_OPTIONS: Array<{ value: ActivityType; label: string }> = [
  { value: "show", label: "Show" },
  { value: "walk", label: "Walk" },
  { value: "meal", label: "Meal" },
  { value: "hobby", label: "Hobby" },
  { value: "errand", label: "Errand" },
  { value: "game", label: "Game" },
  { value: "work_side_by_side", label: "Co-work" },
  { value: "build", label: "Build" },
  { value: "talk", label: "Just talk" },
];

const STEPS = ["basics", "members", "activity"] as const;
type Step = (typeof STEPS)[number];

export default function NewCrewScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<Step>("basics");
  const [name, setName] = useState("");
  const [cadence, setCadence] = useState<Cadence>("monthly");
  const [hostPolicy, setHostPolicy] = useState<HostPolicy>("rotating");
  const [selectedContactIds, setSelectedContactIds] = useState<number[]>([]);
  const [defaultActivityType, setDefaultActivityType] = useState<ActivityType | null>(null);
  const [defaultVenueName, setDefaultVenueName] = useState("");

  const { data: contactsData, isLoading: loadingContacts } = useQuery({
    queryKey: ["contacts"],
    queryFn: () => listContacts(),
  });
  const contacts = (contactsData ?? []) as Contact[];

  const createMutation = useMutation({
    mutationFn: () =>
      createCrew({
        name: name.trim(),
        cadence,
        hostPolicy,
        contactIds: selectedContactIds,
        defaultActivityType: defaultActivityType ?? undefined,
        defaultVenueName: defaultVenueName.trim() || undefined,
      }),
    onSuccess: (crew) => {
      queryClient.invalidateQueries({ queryKey: ["crews"] });
      router.replace(`/crew/${crew.id}`);
    },
    onError: () => Alert.alert("Error", "Could not create crew"),
  });

  const stepIndex = STEPS.indexOf(step);

  const goNext = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (step === "basics") {
      if (!name.trim()) {
        Alert.alert("Give your crew a name.");
        return;
      }
    }
    if (step === "members") {
      if (selectedContactIds.length === 0) {
        Alert.alert("Add at least one member.");
        return;
      }
    }
    if (stepIndex < STEPS.length - 1) {
      setStep(STEPS[stepIndex + 1]);
    } else {
      createMutation.mutate();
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

  const toggleContact = useCallback((id: number) => {
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id],
    );
  }, []);

  return (
    <>
      <Stack.Screen
        options={{
          title: "New Standing Crew",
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
                <Text style={[styles.stepNum, { color: active ? colors.terracotta : past ? colors.paper : colors.stone }]}>
                  {String(i + 1).padStart(2, "0")}
                </Text>
                <Text style={[styles.stepLabel, { color: active ? colors.terracotta : colors.stone }]}>
                  {s.toUpperCase()}
                </Text>
                <View style={[styles.stepRule, { backgroundColor: active ? colors.terracotta : past ? colors.paper : colors.ink2 }]} />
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
          {step === "basics" && (
            <View style={styles.stepContent}>
              <Eyebrow>STEP 01</Eyebrow>
              <Text style={[styles.stepTitle, { color: colors.paper }]}>Name your crew</Text>
              <Text style={[styles.stepSubtitle, { color: colors.stone }]}>
                Give the group a name — what do you call this gathering?
              </Text>
              <View style={{ height: 20 }} />
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="e.g. Tuesday Run, Last Friday Shows…"
                placeholderTextColor={colors.stone}
                style={[styles.nameInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
                autoFocus
                returnKeyType="next"
              />
              <View style={{ height: 28 }} />
              <Eyebrow color={colors.stone}>CADENCE</Eyebrow>
              <View style={{ height: 8 }} />
              {CADENCE_OPTIONS.map((opt) => {
                const active = cadence === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.optRow, { borderColor: active ? colors.terracotta : colors.ink2 }]}
                    onPress={() => setCadence(opt.value)}
                    activeOpacity={0.7}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optLabel, { color: active ? colors.terracotta : colors.paper }]}>{opt.label}</Text>
                      <Text style={[styles.optHint, { color: colors.stone }]}>{opt.hint}</Text>
                    </View>
                    <Text style={[styles.checkMark, { color: active ? colors.terracotta : colors.stone }]}>
                      {active ? "◆" : "◇"}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              <View style={{ height: 28 }} />
              <Eyebrow color={colors.stone}>HOST POLICY</Eyebrow>
              <View style={{ height: 8 }} />
              {HOST_POLICY_OPTIONS.map((opt) => {
                const active = hostPolicy === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.optRow, { borderColor: active ? colors.terracotta : colors.ink2 }]}
                    onPress={() => setHostPolicy(opt.value)}
                    activeOpacity={0.7}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optLabel, { color: active ? colors.terracotta : colors.paper }]}>{opt.label}</Text>
                      <Text style={[styles.optHint, { color: colors.stone }]}>{opt.hint}</Text>
                    </View>
                    <Text style={[styles.checkMark, { color: active ? colors.terracotta : colors.stone }]}>
                      {active ? "◆" : "◇"}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {step === "members" && (
            <View style={styles.stepContent}>
              <Eyebrow>STEP 02</Eyebrow>
              <Text style={[styles.stepTitle, { color: colors.paper }]}>Who's in it?</Text>
              <Text style={[styles.stepSubtitle, { color: colors.stone }]}>
                Pick the people who show up every time.
              </Text>
              <View style={{ height: 8 }} />
              <HairlineDivider />
              {loadingContacts ? (
                <ActivityIndicator color={colors.terracotta} style={{ marginTop: 20 }} />
              ) : (
                contacts
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((contact, idx) => {
                    const selected = selectedContactIds.includes(contact.id);
                    return (
                      <React.Fragment key={contact.id}>
                        {idx > 0 ? <HairlineDivider /> : null}
                        <TouchableOpacity
                          style={styles.contactRow}
                          onPress={() => toggleContact(contact.id)}
                          activeOpacity={0.6}
                        >
                          <MonogramTile name={contact.name} size={36} accent={selected} />
                          <Text style={[styles.contactName, { color: colors.paper }]}>{contact.name}</Text>
                          <Text style={[styles.checkMark, { color: selected ? colors.terracotta : colors.stone }]}>
                            {selected ? "◆" : "◇"}
                          </Text>
                        </TouchableOpacity>
                      </React.Fragment>
                    );
                  })
              )}
            </View>
          )}

          {step === "activity" && (
            <View style={styles.stepContent}>
              <Eyebrow>STEP 03</Eyebrow>
              <Text style={[styles.stepTitle, { color: colors.paper }]}>Default activity</Text>
              <Text style={[styles.stepSubtitle, { color: colors.stone }]}>
                What does this crew usually do? You can change it per session.
              </Text>
              <View style={{ height: 8 }} />
              <View style={styles.activityGrid}>
                {ACTIVITY_OPTIONS.map((opt) => {
                  const active = defaultActivityType === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      onPress={() => setDefaultActivityType(active ? null : opt.value)}
                      style={[
                        styles.activityTile,
                        { borderColor: active ? colors.terracotta : colors.ink2, backgroundColor: active ? colors.ink2 : "transparent" },
                      ]}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.activityLabel, { color: active ? colors.terracotta : colors.paper }]}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ height: 28 }} />
              <Eyebrow color={colors.stone}>DEFAULT VENUE (optional)</Eyebrow>
              <View style={{ height: 8 }} />
              <TextInput
                value={defaultVenueName}
                onChangeText={setDefaultVenueName}
                placeholder="e.g. Lakefront Trail, Mike's place…"
                placeholderTextColor={colors.stone}
                style={[styles.nameInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              />
            </View>
          )}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 16, backgroundColor: colors.ink }]}>
          <TouchableOpacity onPress={goBack} style={styles.backBtn}>
            <Text style={[styles.backText, { color: colors.stone }]}>← BACK</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={goNext}
            style={[styles.nextBtn, { backgroundColor: colors.terracotta }]}
            disabled={createMutation.isPending}
          >
            {createMutation.isPending ? (
              <ActivityIndicator color={colors.paper} />
            ) : (
              <Text style={[styles.nextText, { color: colors.paper }]}>
                {step === "activity" ? "CREATE CREW" : "NEXT →"}
              </Text>
            )}
          </TouchableOpacity>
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
    paddingTop: 14,
    paddingBottom: 6,
    gap: 16,
  },
  stepItem: { alignItems: "center", gap: 2 },
  stepNum: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
  stepLabel: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  stepRule: { height: 2, width: 40, marginTop: 4 },
  content: { flex: 1 },
  stepContent: { paddingHorizontal: 22, paddingTop: 20 },
  stepTitle: { fontSize: 26, fontFamily: SERIF, letterSpacing: -0.3, marginTop: 6, marginBottom: 6 },
  stepSubtitle: { fontSize: 14, fontFamily: SERIF, fontStyle: "italic", lineHeight: 20, marginBottom: 4 },
  nameInput: {
    fontSize: 22,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  optRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
    marginBottom: 8,
    gap: 12,
  },
  optLabel: { fontSize: 15, fontFamily: INTER_SB, letterSpacing: 0.5 },
  optHint: { fontSize: 12, fontFamily: SERIF, fontStyle: "italic", marginTop: 2 },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 12,
  },
  contactName: { flex: 1, fontSize: 17, fontFamily: SERIF },
  checkMark: { fontSize: 18, fontFamily: SERIF },
  activityGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  activityTile: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
  },
  activityLabel: { fontSize: 14, fontFamily: INTER_SB, letterSpacing: 0.8 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingTop: 14,
    gap: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  backBtn: { paddingVertical: 14, paddingHorizontal: 4 },
  backText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  nextBtn: {
    flex: 1,
    paddingVertical: 16,
    alignItems: "center",
  },
  nextText: { fontSize: 12, fontFamily: INTER_SB, letterSpacing: 1.8 },
});
