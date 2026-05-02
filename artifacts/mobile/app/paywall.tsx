import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Platform, Alert } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { useAppContext } from "@/context/AppContext";
import { activatePro } from "@workspace/api-client-react";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";

const FEATURES = [
  { glyph: "◆", name: "Bio Enrichment", body: "Auto-pull public bios so you remember who's working on what." },
  { glyph: "◇", name: "Calendar Free/Busy", body: "See when your friends are likely free, without seeing what they're doing." },
  { glyph: "△", name: "Hall-hours Analytics", body: "Tier breakdowns, drift cohorts, weekly recap charts." },
  { glyph: "○", name: "Voice Memos on Notes", body: "30-second voice notes attached to any contact." },
];

export default function PaywallScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isProActive, refreshUser } = useAppContext();
  const [activating, setActivating] = useState(false);
  const topPad = Platform.OS === "web" ? 32 : insets.top;

  const handleActivate = async () => {
    if (isProActive || activating) return;
    setActivating(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await activatePro({ expiresAt: expires.toISOString() });
      await refreshUser();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch {
      Alert.alert("Error", "Could not activate Pro.");
    } finally {
      setActivating(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 title="Pro" />
        </View>

        <View style={styles.closeRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
            <Text style={[styles.close, { color: colors.stone }]}>CLOSE ✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 26, paddingBottom: insets.bottom + 120 }}
          showsVerticalScrollIndicator={false}
        >
          <Eyebrow color={colors.terracotta}>VOL. PRO — THE WORKSHOP UPGRADE</Eyebrow>
          <View style={{ height: 12 }} />
          <Text style={[styles.title, { color: colors.paper }]}>The Crew, Pro.</Text>
          <View style={{ height: 8 }} />
          <Text style={[styles.lede, { color: colors.stone }]}>
            Four small upgrades for the people who treat friendship like a craft.
          </Text>
          <View style={{ height: 22 }} />
          <DottedDivider />
          <View style={{ height: 14 }} />

          {FEATURES.map((f, i) => (
            <React.Fragment key={f.name}>
              <View style={styles.featureRow}>
                <Text style={[styles.featureGlyph, { color: colors.terracotta }]}>{f.glyph}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.featureName, { color: colors.paper }]}>{f.name}</Text>
                  <Text style={[styles.featureBody, { color: colors.stone }]}>{f.body}</Text>
                </View>
              </View>
              {i < FEATURES.length - 1 ? <HairlineDivider /> : null}
            </React.Fragment>
          ))}

          <View style={{ height: 28 }} />
          <DottedDivider />
          <View style={{ height: 22 }} />

          <View style={styles.priceBlock}>
            <Text style={[styles.priceFigure, { color: colors.paper }]}>$4.99</Text>
            <Text style={[styles.priceUnit, { color: colors.stone }]}>per month · cancel anytime</Text>
          </View>
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: colors.ink2, paddingBottom: insets.bottom + 18 }]}>
          <TouchableOpacity
            style={[
              styles.cta,
              { borderColor: isProActive ? colors.stone : colors.terracotta, opacity: isProActive ? 0.5 : 1 },
            ]}
            onPress={handleActivate}
            disabled={isProActive || activating}
          >
            <Text
              style={[
                styles.ctaText,
                { color: isProActive ? colors.stone : colors.terracotta },
              ]}
            >
              {isProActive ? "PRO ACTIVE ◆" : activating ? "ACTIVATING…" : "ACTIVATE 30-DAY DEMO →"}
            </Text>
          </TouchableOpacity>
          <Text style={[styles.terms, { color: colors.ink3 }]}>
            Demo grants Pro for 30 days via RevenueCat stub. No card required.
          </Text>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  closeRow: { paddingHorizontal: 22, paddingTop: 12, alignItems: "flex-end" },
  close: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  title: { fontSize: 44, fontFamily: SERIF, letterSpacing: -1.0, lineHeight: 46 },
  lede: { fontSize: 15, fontFamily: SERIF_ITALIC, lineHeight: 22 },
  featureRow: { flexDirection: "row", paddingVertical: 16, gap: 14, alignItems: "flex-start" },
  featureGlyph: { fontSize: 22, fontFamily: SERIF, width: 28, lineHeight: 26 },
  featureName: { fontSize: 18, fontFamily: SERIF, letterSpacing: -0.2 },
  featureBody: { fontSize: 13, fontFamily: SERIF, lineHeight: 19, fontStyle: "italic", marginTop: 4 },
  priceBlock: { alignItems: "center", gap: 6 },
  priceFigure: { fontSize: 56, fontFamily: SERIF, letterSpacing: -1.5 },
  priceUnit: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  footer: {
    paddingHorizontal: 22,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  cta: { paddingVertical: 16, borderWidth: 1, alignItems: "center" },
  ctaText: { fontSize: 12, fontFamily: INTER_SB, letterSpacing: 1.6 },
  terms: { fontSize: 10, fontFamily: SERIF_ITALIC, textAlign: "center" },
});
