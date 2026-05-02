import React from "react";
import { View, Text, StyleSheet, ScrollView, Platform } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { PrintHeader } from "@/components/PrintHeader";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";

interface Integration {
  id: string;
  name: string;
  blurb: string;
  status: "live" | "pro" | "impossible";
}

const INTEGRATIONS: Integration[] = [
  { id: "contacts", name: "Apple Contacts", blurb: "Imports name, phone, email, photo on demand.", status: "live" },
  { id: "sms", name: "iMessage / SMS", blurb: "expo-sms hand-off for invites.", status: "live" },
  { id: "claude", name: "Anthropic Claude", blurb: "Drafts invitation copy and resolves conflicts.", status: "live" },
  { id: "google-places", name: "Google Places", blurb: "Venue search + scoring for the Plan wizard.", status: "live" },
  { id: "calendar", name: "Apple Calendar", blurb: "Adds confirmed hangs to the system calendar.", status: "live" },
  { id: "whatsapp", name: "WhatsApp", blurb: "Deep-link handoff for international friends.", status: "live" },
  { id: "revenuecat", name: "RevenueCat", blurb: "Pro entitlement & 30-day demo trial.", status: "live" },
  { id: "bio-enrich", name: "Bio Enrichment", blurb: "Public-data refresh of contact bios.", status: "pro" },
  { id: "free-busy", name: "Free/Busy", blurb: "Privacy-preserving calendar overlap.", status: "pro" },
  { id: "voice", name: "Voice Memos", blurb: "30-second audio notes on any contact.", status: "pro" },
  { id: "facebook", name: "Facebook Friends", blurb: "API closed since 2018.", status: "impossible" },
  { id: "instagram", name: "Instagram DMs", blurb: "Not exposed to third-party developers.", status: "impossible" },
  { id: "imessage-history", name: "iMessage History", blurb: "Sandboxed, no developer access.", status: "impossible" },
];

const STATUS_LABEL: Record<string, string> = { live: "LIVE", pro: "PRO", impossible: "N/A" };

export default function IntegrationsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 32 : insets.top;

  const sections: Array<{ key: Integration["status"]; label: string; sub: string }> = [
    { key: "live", label: "LIVE IN V1", sub: "wired and shipping today" },
    { key: "pro", label: "PRO TIER", sub: "behind the $4.99/mo paywall" },
    { key: "impossible", label: "NOT POSSIBLE", sub: "platform-restricted, listed for honesty" },
  ];

  return (
    <>
      <Stack.Screen
        options={{
          title: "Integrations",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 title="Integrations" />
        </View>
        <PrintHeader
          title="The Wires."
          eyebrow="No. 04a — INTEGRATIONS"
          meta="thirteen entries · three buckets"
        />
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
        >
          {sections.map((sec) => {
            const items = INTEGRATIONS.filter((i) => i.status === sec.key);
            return (
              <View key={sec.key} style={{ marginTop: 18 }}>
                <Eyebrow color={sec.key === "pro" ? colors.terracotta : colors.stone}>{sec.label}</Eyebrow>
                <Text style={[styles.subLabel, { color: colors.stone }]}>{sec.sub}</Text>
                <View style={{ height: 8 }} />
                {sec.key === "pro" ? <DottedDivider /> : <HairlineDivider />}
                {items.map((intg) => (
                  <React.Fragment key={intg.id}>
                    <View style={styles.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.name, { color: colors.paper }]}>{intg.name}</Text>
                        <Text style={[styles.blurb, { color: colors.stone }]}>{intg.blurb}</Text>
                      </View>
                      <Text
                        style={[
                          styles.status,
                          {
                            color:
                              sec.key === "live"
                                ? colors.stone
                                : sec.key === "pro"
                                  ? colors.terracotta
                                  : colors.ink3,
                          },
                        ]}
                      >
                        {STATUS_LABEL[sec.key]}
                      </Text>
                    </View>
                    <HairlineDivider />
                  </React.Fragment>
                ))}
              </View>
            );
          })}
        </ScrollView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  subLabel: { fontSize: 11, fontFamily: SERIF_ITALIC, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 14, gap: 12 },
  name: { fontSize: 16, fontFamily: SERIF, letterSpacing: -0.2 },
  blurb: { fontSize: 12, fontFamily: SERIF_ITALIC, marginTop: 4, lineHeight: 17 },
  status: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
