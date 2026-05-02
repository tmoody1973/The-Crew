import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";

export const THESIS_CARDS: Array<{ no: string; eyebrow: string; title: string; body: string; quote: string }> = [
  {
    no: "01",
    eyebrow: "THE THESIS",
    title: "Adult friendship is a practice.",
    body: "Jeffrey Hall's research found 50 hours to call someone a casual friend. 90 hours to call them a friend. 200 hours to call them close.",
    quote: "Time is the substrate. The Crew counts it.",
  },
  {
    no: "02",
    eyebrow: "THE TIERS",
    title: "Your circle is layered.",
    body: "Robin Dunbar maps human social capacity in concentric rings: an inner 5, a sympathy group of 15, a band of 50, and a clan of 150.",
    quote: "We track the inner three.",
  },
  {
    no: "03",
    eyebrow: "THE LOOP",
    title: "Notice. Plan. Recap.",
    body: "We surface drift. You plan a hang. Afterwards we log Hall hours and ask who was there.",
    quote: "No streaks. No notifications. Just memory.",
  },
];

export default function OnboardingScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const card = THESIS_CARDS[step];
  const last = step === THESIS_CARDS.length - 1;

  const next = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (last) {
      router.replace("/(tabs)");
    } else {
      setStep((s) => s + 1);
    }
  };

  const skip = () => router.replace("/(tabs)");
  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.ink }]}>
      <View style={{ paddingTop: topPad }}>
        <StatusBar9to41 title="Welcome" />
      </View>

      <View style={styles.skipRow}>
        <Text style={[styles.pageMark, { color: colors.stone }]}>
          PAGE {String(step + 1).padStart(2, "0")} / {String(THESIS_CARDS.length).padStart(2, "0")}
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
        <Eyebrow color={colors.terracotta}>{`${card.no} · ${card.eyebrow}`}</Eyebrow>
        <View style={{ height: 14 }} />
        <Text style={[styles.title, { color: colors.paper }]}>{card.title}</Text>
        <View style={{ height: 18 }} />
        <DottedDivider />
        <View style={{ height: 18 }} />
        <Text style={[styles.body, { color: colors.paper }]}>{card.body}</Text>
        <View style={{ height: 22 }} />
        <View style={[styles.pullquote, { borderLeftColor: colors.terracotta }]}>
          <Text style={[styles.pullquoteText, { color: colors.paper }]}>{card.quote}</Text>
        </View>
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: colors.ink2 }]}>
        <View style={styles.dots}>
          {THESIS_CARDS.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dotMark,
                { backgroundColor: i === step ? colors.terracotta : colors.ink2 },
              ]}
            />
          ))}
        </View>
        <TouchableOpacity style={[styles.nextBtn, { borderColor: colors.terracotta }]} onPress={next}>
          <Text style={[styles.nextText, { color: colors.terracotta }]}>
            {last ? "ENTER THE CREW →" : "NEXT →"}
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
  title: { fontSize: 38, fontFamily: SERIF, letterSpacing: -0.8, lineHeight: 42 },
  body: { fontSize: 16, fontFamily: SERIF, lineHeight: 24 },
  pullquote: { borderLeftWidth: 3, paddingLeft: 14, paddingVertical: 4 },
  pullquoteText: { fontSize: 18, fontFamily: SERIF_ITALIC, lineHeight: 24 },
  footer: {
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  dots: { flexDirection: "row", gap: 6, alignSelf: "center" },
  dotMark: { width: 6, height: 6, borderRadius: 3 },
  nextBtn: { paddingVertical: 14, borderWidth: 1, alignItems: "center" },
  nextText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
