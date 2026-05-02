import React, { useState } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { HairlineDivider } from "@/components/HairlineDivider";
import { MonogramTile } from "@/components/MonogramTile";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { useAppContext } from "@/context/AppContext";
import { useColors } from "@/hooks/useColors";
import { activatePro } from "@workspace/api-client-react";

interface Integration {
  id: string;
  name: string;
  desc: string;
  status: "live" | "pro" | "impossible";
}

const INTEGRATIONS: Integration[] = [
  { id: "contacts", name: "Apple Contacts", desc: "Import from your phone", status: "live" },
  { id: "sms", name: "iMessage / SMS", desc: "Native invite delivery", status: "live" },
  { id: "claude", name: "Anthropic Claude", desc: "Invites + venue scoring", status: "live" },
  { id: "google-places", name: "Google Places", desc: "Venue search + reviews", status: "live" },
  { id: "calendar", name: "Apple Calendar", desc: "Add hangs as .ics events", status: "live" },
  { id: "whatsapp", name: "WhatsApp", desc: "For diaspora friends abroad", status: "live" },
  { id: "revenuecat", name: "RevenueCat", desc: "Pro subscription billing", status: "live" },
  { id: "testflight", name: "TestFlight", desc: "Distribution to beta + App Store", status: "live" },
  { id: "google-oauth", name: "Google sign-in", desc: "Per-user Gmail + Calendar", status: "pro" },
  { id: "bio-enrich", name: "Bio enrichment", desc: "Obsession tags from social bios", status: "pro" },
  { id: "timezone", name: "Time-zone helper", desc: "Diaspora-mode planning", status: "pro" },
  { id: "free-busy", name: "Calendar free / busy", desc: "See who's free", status: "pro" },
  { id: "facebook", name: "Facebook friends", desc: "Meta deprecated graph 2015", status: "impossible" },
  { id: "instagram", name: "Instagram DMs", desc: "Display API deprecated 2024", status: "impossible" },
  { id: "imessage-history", name: "iMessage history", desc: "iOS sandboxes app data", status: "impossible" },
];

export default function SettingsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isProActive, signOut, refreshUser } = useAppContext();
  const [seeding, setSeeding] = useState(false);
  const [activating, setActivating] = useState(false);

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  const confirm = (title: string, message: string): Promise<boolean> =>
    new Promise((resolve) => {
      if (Platform.OS === "web") {
        resolve(typeof window !== "undefined" ? window.confirm(`${title}\n\n${message}`) : true);
        return;
      }
      Alert.alert(title, message, [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "OK", onPress: () => resolve(true) },
      ]);
    });

  const showInfo = (title: string, message: string) => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
      return;
    }
    Alert.alert(title, message);
  };

  const handleActivatePro = async () => {
    const ok = await confirm(
      "Activate Pro (RevenueCat stub)",
      "In production this opens RevenueCat's purchase flow. For the demo, OK grants 30 days.",
    );
    if (!ok) return;
    setActivating(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await activatePro({ expiresAt: expires.toISOString() });
      await refreshUser();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showInfo("Pro active", "You're on Pro for 30 days.");
    } catch {
      showInfo("Error", "Could not activate Pro.");
    } finally {
      setActivating(false);
    }
  };

  const handleSignOut = async () => {
    const ok = await confirm("Sign out", "End your session on this device?");
    if (!ok) return;
    await signOut();
    router.replace("/login");
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await fetch(`https://${process.env.EXPO_PUBLIC_DOMAIN}/api/seed/demo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      showInfo("Demo seeded!", `${data.message ?? "Done"}\nDefault login: ${data.loginEmail ?? "—"}`);
    } catch {
      showInfo("Error", "Could not seed demo data");
    } finally {
      setSeeding(false);
    }
  };

  const grouped = {
    live: INTEGRATIONS.filter((i) => i.status === "live"),
    pro: INTEGRATIONS.filter((i) => i.status === "pro"),
    impossible: INTEGRATIONS.filter((i) => i.status === "impossible"),
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
      <StatusBarRow />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Title */}
        <View style={styles.titleRow}>
          <PT preset="serifDisplay">set.</PT>
        </View>

        {/* User strip */}
        {user && (
          <>
            <View style={styles.userRow}>
              <MonogramTile name={user.name} />
              <View style={styles.userCol}>
                <PT preset="serifBody" style={{ fontSize: 18 }}>
                  {user.name.toLowerCase()}
                </PT>
                <PT preset="meta" color={colors.stone}>
                  {user.email}
                  {isProActive ? "  ·  PRO" : ""}
                </PT>
              </View>
            </View>
            <HairlineDivider />
          </>
        )}

        {/* Directory rows */}
        <DirRow label="Pro"
          right={isProActive ? "Active" : "Upgrade →"}
          rightColor={isProActive ? colors.stone : colors.terracotta}
          onPress={isProActive ? undefined : handleActivatePro}
          disabled={activating}
        />
        <DirRow label="Export your data" right="Coming →" rightColor={colors.stone} />
        <DirRow
          label="Seed demo contacts"
          right={seeding ? "Seeding…" : "→"}
          rightColor={colors.stone}
          onPress={handleSeedDemo}
          disabled={seeding}
        />
        <DirRow label="Sign out" right="→" rightColor={colors.terracotta} onPress={handleSignOut} />

        {/* Integrations */}
        <View style={styles.section}>
          <PT preset="eyebrow" color={colors.stone}>
            Integrations
          </PT>
        </View>

        {(["live", "pro", "impossible"] as const).map((status) => (
          <View key={status}>
            <View style={styles.groupHeader}>
              <PT preset="meta" color={colors.stone}>
                {status === "live"
                  ? `Live in v1 · ${grouped.live.length}`
                  : status === "pro"
                    ? `Coming in pro · ${grouped.pro.length}`
                    : `Not possible · ${grouped.impossible.length}`}
              </PT>
            </View>
            {grouped[status].map((intg) => (
              <View key={intg.id}>
                <View style={styles.intgRow}>
                  <View style={styles.intgInfo}>
                    <PT
                      preset="serifBody"
                      color={status === "impossible" ? colors.stone : colors.paper}
                      style={status === "impossible" ? styles.struck : undefined}
                    >
                      {intg.name.toLowerCase()}
                    </PT>
                    <PT preset="meta" color={colors.stone}>
                      {intg.desc}
                    </PT>
                  </View>
                  {status === "pro" && (
                    <PT preset="tag" color={colors.terracotta}>
                      Pro
                    </PT>
                  )}
                </View>
                <HairlineDivider soft />
              </View>
            ))}
          </View>
        ))}

        {/* About */}
        <View style={styles.about}>
          <PT preset="serifItalic" color={colors.stone}>
            "a friendship is a function of hours · Hall, 2018."
          </PT>
          <PT preset="meta" color={colors.stone} style={styles.aboutTag}>
            The Crew · for the people who matter
          </PT>
        </View>
      </ScrollView>
    </View>
  );
}

interface DirRowProps {
  label: string;
  right: string;
  rightColor: string;
  onPress?: () => void;
  disabled?: boolean;
}

function DirRow({ label, right, rightColor, onPress, disabled }: DirRowProps) {
  const Container = onPress ? TouchableOpacity : View;
  return (
    <>
      <Container
        style={dirStyles.row}
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.65}
      >
        <PT preset="serifBody" style={dirStyles.label}>
          {label.toLowerCase()}
        </PT>
        <PT preset="meta" color={rightColor}>
          {right}
        </PT>
      </Container>
      <HairlineDivider />
    </>
  );
}

const dirStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  label: { fontSize: 18 },
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  titleRow: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 18 },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  userCol: { flex: 1, gap: 4 },
  section: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 8 },
  groupHeader: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  intgRow: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  intgInfo: { flex: 1, gap: 4 },
  struck: { textDecorationLine: "line-through" },
  about: {
    paddingHorizontal: 20,
    paddingTop: 32,
    gap: 8,
  },
  aboutTag: { textAlign: "left" },
});
