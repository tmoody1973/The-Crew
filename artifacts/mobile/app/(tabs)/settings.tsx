import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import type { ComponentProps } from "react";

type FeatherIconName = ComponentProps<typeof Feather>["name"];
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { useAppContext } from "@/context/AppContext";
import { activatePro } from "@workspace/api-client-react";

interface Integration {
  id: string;
  name: string;
  description: string;
  status: "live" | "pro" | "impossible";
  icon: FeatherIconName;
}

const INTEGRATIONS: Integration[] = [
  { id: "contacts", name: "Apple Contacts", description: "Import contacts from your phone", status: "live", icon: "user" },
  { id: "sms", name: "iMessage / SMS", description: "Send personalized invites natively", status: "live", icon: "message-circle" },
  { id: "claude", name: "Anthropic Claude", description: "Personalized invites + venue scoring", status: "live", icon: "zap" },
  { id: "google-places", name: "Google Places", description: "Venue search + reviews", status: "live", icon: "map-pin" },
  { id: "calendar", name: "Apple Calendar", description: "Create events when hangs are confirmed", status: "live", icon: "calendar" },
  { id: "whatsapp", name: "WhatsApp", description: "For diaspora friends abroad", status: "live", icon: "phone" },
  { id: "revenuecat", name: "RevenueCat", description: "Pro subscription management", status: "live", icon: "credit-card" },
  { id: "testflight", name: "TestFlight / App Store", description: "Distribution to beta testers and the App Store", status: "live", icon: "send" },
  { id: "bio-enrich", name: "Bio Enrichment", description: "Extract obsession tags from social bios", status: "pro", icon: "linkedin" },
  { id: "timezone", name: "Time Zone Helper", description: "Diaspora-mode time planning", status: "pro", icon: "globe" },
  { id: "free-busy", name: "Calendar Free/Busy", description: "See who's free when planning", status: "pro", icon: "clock" },
  { id: "facebook", name: "Facebook Friends", description: "Meta deprecated friend-graph API in 2015", status: "impossible", icon: "facebook" },
  { id: "instagram", name: "Instagram DMs", description: "Basic Display API deprecated Dec 2024", status: "impossible", icon: "instagram" },
  { id: "imessage-history", name: "iMessage History", description: "iOS sandboxes app data — not accessible", status: "impossible", icon: "lock" },
];

const STATUS_CONFIG = {
  live: { label: "Live", color: "#7B9E87", bg: "#7B9E8722" },
  pro: { label: "Pro", color: "#C45E3C", bg: "#C45E3C22" },
  impossible: { label: "Not possible", color: "#A09888", bg: "#A0988822" },
};

export default function SettingsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isProActive, signOut, refreshUser } = useAppContext();
  const [seeding, setSeeding] = useState(false);
  const [activatingPro, setActivatingPro] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await fetch(`https://${process.env.EXPO_PUBLIC_DOMAIN}/api/seed/demo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      Alert.alert("Demo seeded!", `${data.message ?? "Done"}\nDefault login: ${data.loginEmail ?? "—"}`);
    } catch {
      Alert.alert("Error", "Could not seed demo data");
    } finally {
      setSeeding(false);
    }
  };

  const confirmDialog = (title: string, message: string): Promise<boolean> =>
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
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
      return;
    }
    Alert.alert(title, message);
  };

  const handleActivatePro = async () => {
    const ok = await confirmDialog(
      "Activate Pro (RevenueCat stub)",
      "In production this opens RevenueCat's purchase flow. For the demo, tapping OK grants 30 days of Pro features.",
    );
    if (!ok) return;
    setActivatingPro(true);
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
      setActivatingPro(false);
    }
  };

  const handleSignOut = async () => {
    const ok = await confirmDialog("Sign out", "End your session on this device?");
    if (!ok) return;
    await signOut();
    router.replace("/login");
  };

  const grouped: Record<string, Integration[]> = {
    live: INTEGRATIONS.filter((i) => i.status === "live"),
    pro: INTEGRATIONS.filter((i) => i.status === "pro"),
    impossible: INTEGRATIONS.filter((i) => i.status === "impossible"),
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <Text style={[styles.title, { color: colors.foreground }]}>Settings</Text>
      </View>

      {/* User card */}
      {user && (
        <View style={[styles.userCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.userAvatar, { backgroundColor: colors.primary + "22" }]}>
            <Text style={[styles.userInitials, { color: colors.primary }]}>
              {user.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.userName, { color: colors.foreground }]}>{user.name}</Text>
            <Text style={[styles.userEmail, { color: colors.mutedForeground }]}>{user.email}</Text>
          </View>
          {isProActive && (
            <View style={[styles.proBadge, { backgroundColor: "#C45E3C22" }]}>
              <Text style={{ color: "#C45E3C", fontSize: 11, fontFamily: "Inter_700Bold" }}>PRO</Text>
            </View>
          )}
        </View>
      )}

      {/* Pro paywall */}
      <View style={[styles.section]}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>SUBSCRIPTION</Text>
        <View
          style={[
            styles.proCard,
            {
              backgroundColor: isProActive ? "#7B9E8722" : colors.card,
              borderColor: isProActive ? "#7B9E87" : colors.border,
            },
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Feather name="star" size={18} color={isProActive ? "#7B9E87" : colors.primary} />
            <Text style={[styles.proTitle, { color: colors.foreground }]}>
              {isProActive ? "The Crew Pro" : "Upgrade to Pro"}
            </Text>
          </View>
          <Text style={[styles.proDesc, { color: colors.mutedForeground }]}>
            {isProActive
              ? user?.proSubscriptionExpiresAt
                ? `Active through ${new Date(user.proSubscriptionExpiresAt).toLocaleDateString()}`
                : "Active"
              : "Bio enrichment · time-zone helper · calendar free/busy. $4.99/mo via RevenueCat."}
          </Text>
          {!isProActive && (
            <TouchableOpacity
              style={[styles.proBtn, { backgroundColor: colors.primary }]}
              onPress={handleActivatePro}
              disabled={activatingPro}
              testID="activate-pro-btn"
            >
              <Text style={styles.proBtnText}>{activatingPro ? "Activating…" : "Activate Pro (demo)"}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Account actions */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>ACCOUNT</Text>
        <TouchableOpacity
          style={[styles.actionRow, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={handleSignOut}
          testID="sign-out-btn"
        >
          <View style={[styles.iconBox, { backgroundColor: colors.secondary }]}>
            <Feather name="log-out" size={16} color="#D94F3D" />
          </View>
          <Text style={[styles.actionText, { color: colors.foreground }]}>Sign out</Text>
          <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
        </TouchableOpacity>
      </View>

      {/* Demo seed */}
      <View style={[styles.section]}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>DEMO</Text>
        <TouchableOpacity
          style={[styles.actionRow, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={handleSeedDemo}
          disabled={seeding}
        >
          <View style={[styles.iconBox, { backgroundColor: colors.secondary }]}>
            <Feather name="database" size={16} color={colors.primary} />
          </View>
          <Text style={[styles.actionText, { color: colors.foreground }]}>
            {seeding ? "Seeding…" : "Seed demo contacts"}
          </Text>
          <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
        </TouchableOpacity>
      </View>

      {/* Integrations */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>INTEGRATIONS</Text>

        {(["live", "pro", "impossible"] as const).map((status) => (
          <View key={status} style={{ marginBottom: 20 }}>
            <Text style={[styles.groupLabel, { color: STATUS_CONFIG[status].color }]}>
              {status === "live" ? "● Live in v1" : status === "pro" ? "● Pro" : "● Not possible"}
            </Text>
            {grouped[status].map((intg) => (
              <View
                key={intg.id}
                style={[
                  styles.integrationRow,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: STATUS_CONFIG[status].bg }]}>
                  <Feather name={intg.icon} size={16} color={STATUS_CONFIG[status].color} />
                </View>
                <View style={styles.integrationInfo}>
                  <Text style={[styles.integrationName, { color: colors.foreground }]}>{intg.name}</Text>
                  <Text style={[styles.integrationDesc, { color: colors.mutedForeground }]}>{intg.description}</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: STATUS_CONFIG[status].bg }]}>
                  <Text style={[styles.statusText, { color: STATUS_CONFIG[status].color }]}>
                    {STATUS_CONFIG[status].label}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ))}
      </View>

      {/* About */}
      <View style={[styles.aboutCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.aboutTitle, { color: colors.foreground }]}>The Crew</Text>
        <Text style={[styles.aboutText, { color: colors.mutedForeground }]}>
          A friendship operating system for adults. Built on the research of Jeffrey Hall (Hall hours), Robin Dunbar (the layered network), and the U.S. Surgeon General's 2023 loneliness advisory.
        </Text>
        <Text style={[styles.aboutCredit, { color: colors.mutedForeground }]}>
          Inspired by Monica HQ · Built for Replit 10 Buildathon
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 16 },
  title: { fontSize: 28, fontFamily: "Inter_700Bold", letterSpacing: -0.5 },
  userCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginHorizontal: 20,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 24,
  },
  userAvatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  userInitials: { fontSize: 18, fontFamily: "Inter_700Bold" },
  userName: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  userEmail: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 2 },
  proBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  section: { paddingHorizontal: 20, marginBottom: 24 },
  sectionTitle: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1, marginBottom: 10 },
  proCard: { padding: 16, borderRadius: 14, borderWidth: 1, gap: 10 },
  proTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  proDesc: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
  proBtn: { paddingVertical: 12, borderRadius: 10, alignItems: "center", marginTop: 4 },
  proBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  groupLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", marginBottom: 8, marginTop: 4 },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  integrationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
  iconBox: { width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  actionText: { flex: 1, fontSize: 14, fontFamily: "Inter_500Medium" },
  integrationInfo: { flex: 1 },
  integrationName: { fontSize: 14, fontFamily: "Inter_500Medium" },
  integrationDesc: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  aboutCard: { marginHorizontal: 20, padding: 16, borderRadius: 14, borderWidth: 1, gap: 8 },
  aboutTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  aboutText: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
  aboutCredit: { fontSize: 11, fontFamily: "Inter_400Regular" },
});
