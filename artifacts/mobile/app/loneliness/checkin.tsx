import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
  Platform,
  Alert,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { Eyebrow } from "@/components/Eyebrow";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import { createLonelinessCheckin } from "@workspace/api-client-react";
import { UCLA3_ITEMS, UCLA3_OPTIONS } from "@/utils/loneliness";

// Two-screen flow: brief context → three items.
//
// Tone notes:
// - No streak language. No "great job" after submit. One neutral ack.
// - Skippable at every step. The cancel arrow is always visible.
// - The links live ONCE, on the context screen, so the items page stays clean.
type Step = "context" | "items";

type Answers = {
  q1Companionship: 1 | 2 | 3 | null;
  q2LeftOut: 1 | 2 | 3 | null;
  q3Isolated: 1 | 2 | 3 | null;
};

const SURGEON_GENERAL_URL =
  "https://www.hhs.gov/sites/default/files/surgeon-general-social-connection-advisory.pdf";
const UCLA3_SOURCE_URL =
  "https://pmc.ncbi.nlm.nih.gov/articles/PMC2792572/";

export default function LonelinessCheckinScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();

  const [step, setStep] = useState<Step>("context");
  const [answers, setAnswers] = useState<Answers>({
    q1Companionship: null,
    q2LeftOut: null,
    q3Isolated: null,
  });

  const submit = useMutation({
    mutationFn: () =>
      createLonelinessCheckin({
        q1Companionship: answers.q1Companionship!,
        q2LeftOut: answers.q2LeftOut!,
        q3Isolated: answers.q3Isolated!,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["loneliness-checkins"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      Haptics.selectionAsync();
      // Single neutral acknowledgement, then on to the baseline.
      // Deliberately not "Great job!" / "Streak +1" — just a quiet "Recorded."
      router.replace({
        pathname: "/loneliness/baseline",
        params: { ack: "1" },
      });
    },
    onError: () => {
      const msg = "Could not save your check-in. Please try again.";
      if (Platform.OS === "web") window.alert(msg);
      else Alert.alert("Save failed", msg);
    },
  });

  const allAnswered =
    answers.q1Companionship != null &&
    answers.q2LeftOut != null &&
    answers.q3Isolated != null;

  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <>
      <Stack.Screen
        options={{
          title: "Baseline",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <ScrollView
          contentContainerStyle={{
            paddingTop: topPad + 8,
            paddingBottom: insets.bottom + 120,
            paddingHorizontal: 22,
          }}
          showsVerticalScrollIndicator={false}
        >
          <Eyebrow>NO. 05 — BASELINE · UCLA-3</Eyebrow>
          <View style={{ height: 10 }} />
          <HairlineDivider />
          <View style={{ height: 18 }} />

          {step === "context" ? (
            <>
              <Text style={[styles.title, { color: colors.paper }]}>
                A quiet check on the only number that matters.
              </Text>
              <View style={{ height: 14 }} />
              <Text style={[styles.body, { color: colors.paper }]}>
                Three short questions, scored 1 to 3. Together they form a
                widely-used measure of loneliness — not a diagnosis.
              </Text>
              <View style={{ height: 10 }} />
              <Text style={[styles.body, { color: colors.paper }]}>
                Most people take this once a quarter. The point isn't to score
                well; it's to notice the trend so you can decide whether the
                small habits in this app are doing anything for you.
              </Text>
              <View style={{ height: 18 }} />
              <DottedDivider />
              <View style={{ height: 14 }} />
              <Text style={[styles.aside, { color: colors.stone }]}>
                Source: UCLA-3 (Hughes et al., 2004). Context: U.S. Surgeon
                General's 2023 advisory on social connection.
              </Text>
              <View style={{ height: 8 }} />
              <View style={styles.linkRow}>
                <TouchableOpacity onPress={() => Linking.openURL(UCLA3_SOURCE_URL)}>
                  <Text style={[styles.link, { color: colors.terracotta }]}>
                    UCLA-3 source →
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => Linking.openURL(SURGEON_GENERAL_URL)}>
                  <Text style={[styles.link, { color: colors.terracotta }]}>
                    Advisory →
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={{ height: 28 }} />
              <View style={styles.actionRow}>
                <TouchableOpacity onPress={() => router.back()} hitSlop={8}>
                  <Text style={[styles.secondary, { color: colors.stone }]}>
                    NOT NOW
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primaryBtn, { borderColor: colors.terracotta }]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setStep("items");
                  }}
                  testID="loneliness-begin-btn"
                >
                  <Text style={[styles.primaryText, { color: colors.terracotta }]}>
                    BEGIN →
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <Text style={[styles.title, { color: colors.paper }]}>
                In the past two weeks…
              </Text>
              <View style={{ height: 6 }} />
              <Text style={[styles.aside, { color: colors.stone }]}>
                Pick the answer that most fits how you've felt. There are no
                right answers.
              </Text>
              <View style={{ height: 18 }} />

              {UCLA3_ITEMS.map((item, idx) => {
                const value = answers[item.key];
                return (
                  <View key={item.key} style={{ marginBottom: 22 }}>
                    <Eyebrow>{`Q${idx + 1}`}</Eyebrow>
                    <View style={{ height: 6 }} />
                    <Text style={[styles.question, { color: colors.paper }]}>
                      {item.prompt}
                    </Text>
                    <View style={{ height: 12 }} />
                    {UCLA3_OPTIONS.map((opt) => {
                      const active = value === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          style={[
                            styles.optRow,
                            {
                              borderColor: active ? colors.terracotta : colors.ink2,
                            },
                          ]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setAnswers((prev) => ({ ...prev, [item.key]: opt.value }));
                          }}
                          testID={`loneliness-${item.key}-${opt.value}`}
                        >
                          <Text
                            style={[
                              styles.optLabel,
                              { color: active ? colors.terracotta : colors.paper },
                            ]}
                          >
                            {opt.label}
                          </Text>
                          <Text
                            style={[
                              styles.optValue,
                              { color: active ? colors.terracotta : colors.stone },
                            ]}
                          >
                            {opt.value}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                );
              })}

              <View style={{ height: 4 }} />
              <DottedDivider />
              <View style={{ height: 18 }} />
              <View style={styles.actionRow}>
                <TouchableOpacity onPress={() => setStep("context")} hitSlop={8}>
                  <Text style={[styles.secondary, { color: colors.stone }]}>
                    ← BACK
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    {
                      borderColor: allAnswered ? colors.terracotta : colors.ink2,
                      opacity: allAnswered && !submit.isPending ? 1 : 0.5,
                    },
                  ]}
                  disabled={!allAnswered || submit.isPending}
                  onPress={() => submit.mutate()}
                  testID="loneliness-submit-btn"
                >
                  <Text
                    style={[
                      styles.primaryText,
                      { color: allAnswered ? colors.terracotta : colors.stone },
                    ]}
                  >
                    {submit.isPending ? "SAVING…" : "RECORD →"}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  title: {
    fontSize: 28,
    fontFamily: SERIF,
    letterSpacing: -0.4,
    lineHeight: 32,
  },
  body: { fontSize: 15, fontFamily: SERIF, lineHeight: 22 },
  aside: { fontSize: 12, fontFamily: SERIF_ITALIC, lineHeight: 18 },
  linkRow: { flexDirection: "row", gap: 24, marginTop: 6 },
  link: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  question: { fontSize: 17, fontFamily: SERIF, lineHeight: 23 },
  optRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginBottom: 8,
  },
  optLabel: { fontSize: 14, fontFamily: SERIF },
  optValue: { fontSize: 12, fontFamily: INTER_SB, letterSpacing: 1.4 },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  secondary: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  primaryBtn: { paddingHorizontal: 18, paddingVertical: 14, borderWidth: 1 },
  primaryText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
