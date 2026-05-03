import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  TextInput,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { useAppContext } from "@/context/AppContext";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import { updateGrowState } from "@workspace/api-client-react";

const STEPS = [
  {
    no: "01",
    eyebrow: "THE PROBLEM",
    title: "Adult friendship doesn't just happen.",
    body: "After school, work, and the early years of family, the easy infrastructures for new friends fall away. You have to build the conditions yourself.",
  },
  {
    no: "02",
    eyebrow: "THE METHOD",
    title: "Three small habits.",
    body: "Bridges (ask the friends you have for one intro). Regulars (become familiar in one place). Audience (treat replies from strangers as friend candidates).",
  },
  {
    no: "03",
    eyebrow: "THE PACE",
    title: "Slow on purpose.",
    body: "Most prospects won't become friends, and that's fine. We're not optimizing for conversion. We're keeping the door open and the floor swept.",
  },
];

export default function GrowOnboardingScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { refreshUser } = useAppContext();
  const [step, setStep] = useState(0);
  const [city, setCity] = useState("");
  const [interests, setInterests] = useState("");

  const finishMutation = useMutation({
    mutationFn: () =>
      updateGrowState({
        growEnabled: true,
        growCity: city || undefined,
        growInterests: interests
          ? interests.split(",").map((s) => s.trim()).filter(Boolean)
          : undefined,
        markOnboarded: true,
      }),
    onSuccess: async () => {
      await refreshUser();
      qc.invalidateQueries({ queryKey: ["grow-state"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      router.replace("/(tabs)/grow");
    },
    onError: () => Alert.alert("Could not save", "Please try again."),
  });

  const onIntro = step < STEPS.length;
  const card = onIntro ? STEPS[step] : null;
  const last = step === STEPS.length;

  const next = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (last) {
      finishMutation.mutate();
    } else {
      setStep((s) => s + 1);
    }
  };

  const skip = () => router.back();
  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.ink }]}>
      <View style={{ paddingTop: topPad }}>
        <StatusBar9to41 title="Grow · Onboarding" />
      </View>

      <View style={styles.skipRow}>
        <Text style={[styles.pageMark, { color: colors.stone }]}>
          STEP {String(step + 1).padStart(2, "0")} / {String(STEPS.length + 1).padStart(2, "0")}
        </Text>
        <TouchableOpacity onPress={skip} hitSlop={12}>
          <Text style={[styles.skip, { color: colors.stone }]}>SKIP →</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingHorizontal: 26 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ height: 28 }} />
        {card ? (
          <>
            <Eyebrow color={colors.paper}>{`${card.no} · ${card.eyebrow}`}</Eyebrow>
            <View style={{ height: 14 }} />
            <Text style={[styles.title, { color: colors.paper }]}>{card.title}</Text>
            <View style={{ height: 18 }} />
            <DottedDivider />
            <View style={{ height: 18 }} />
            <Text style={[styles.body, { color: colors.paper }]}>{card.body}</Text>
          </>
        ) : (
          <>
            <Eyebrow color={colors.paper}>04 · YOUR SETUP</Eyebrow>
            <View style={{ height: 14 }} />
            <Text style={[styles.title, { color: colors.paper }]}>Where, and what for?</Text>
            <View style={{ height: 18 }} />
            <DottedDivider />
            <View style={{ height: 18 }} />
            <Text style={[styles.body, { color: colors.paper }]}>
              Optional. We use this to seed bridge intros and frame the practice. You can change it later.
            </Text>
            <View style={{ height: 22 }} />
            <Text style={[styles.label, { color: colors.stone }]}>CITY (OR NEIGHBORHOOD)</Text>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="Brooklyn, Lisbon, Pittsburgh…"
              placeholderTextColor={colors.stone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 18 }} />
            <Text style={[styles.label, { color: colors.stone }]}>INTERESTS (COMMA-SEPARATED)</Text>
            <TextInput
              value={interests}
              onChangeText={setInterests}
              placeholder="climbing, jazz, kids in K, screenwriting…"
              placeholderTextColor={colors.stone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: colors.ink2 }]}>
        <TouchableOpacity
          style={[styles.nextBtn, { borderColor: colors.paper }]}
          onPress={next}
          disabled={finishMutation.isPending}
        >
          <Text style={[styles.nextText, { color: colors.paper }]}>
            {last ? (finishMutation.isPending ? "STARTING…" : "BEGIN →") : "NEXT →"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  skipRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingTop: 14,
  },
  pageMark: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  skip: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  title: { fontSize: 32, fontFamily: SERIF, letterSpacing: -0.6, lineHeight: 38 },
  body: { fontSize: 16, fontFamily: SERIF, lineHeight: 24 },
  label: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6, marginBottom: 6 },
  input: {
    fontSize: 16,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  nextBtn: { paddingVertical: 14, borderWidth: 1, alignItems: "center" },
  nextText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
