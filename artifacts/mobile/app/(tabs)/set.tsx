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
import { useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { useAppContext } from "@/context/AppContext";
import {
  activatePro,
  listContacts,
  listLonelinessCheckins,
  updateLonelinessPreferences,
} from "@workspace/api-client-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { PrintHeader } from "@/components/PrintHeader";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { MonogramTile } from "@/components/MonogramTile";
import { SERIF, INTER_SB } from "@/constants/fonts";

interface Integration {
  id: string;
  name: string;
  status: "live" | "pro" | "impossible";
}

const INTEGRATIONS: Integration[] = [
  { id: "contacts", name: "Apple Contacts", status: "live" },
  { id: "sms", name: "iMessage / SMS", status: "live" },
  { id: "claude", name: "Anthropic Claude", status: "live" },
  { id: "google-places", name: "Google Places", status: "live" },
  { id: "calendar", name: "Apple Calendar", status: "live" },
  { id: "whatsapp", name: "WhatsApp", status: "live" },
  { id: "revenuecat", name: "RevenueCat", status: "live" },
  { id: "bio-enrich", name: "Bio Enrichment", status: "pro" },
  { id: "free-busy", name: "Calendar Free/Busy", status: "pro" },
  { id: "facebook", name: "Facebook Friends", status: "impossible" },
  { id: "instagram", name: "Instagram DMs", status: "impossible" },
  { id: "imessage-history", name: "iMessage History", status: "impossible" },
];

const STATUS_LABEL: Record<string, string> = {
  live: "LIVE",
  pro: "PRO",
  impossible: "N/A",
};

type Section =
  | null
  | "integrations"
  | "pro"
  | "export"
  | "loneliness-baseline"
  | "loneliness-take"
  | "loneliness-snooze"
  | "loneliness-disable";

export default function SetScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isProActive, signOut, refreshUser } = useAppContext();
  const [open, setOpen] = useState<Section>(null);
  const [activatingPro, setActivatingPro] = useState(false);
  const [exporting, setExporting] = useState(false);

  const qc = useQueryClient();
  const { data: lonelinessCheckins } = useQuery({
    queryKey: ["loneliness-checkins"],
    queryFn: () => listLonelinessCheckins(),
  });
  const lastLonelinessAt = lonelinessCheckins?.[0]?.createdAt ?? null;
  const lonelinessSnoozedUntil = user?.lonelinessSnoozedUntil ?? null;
  const lonelinessDisabled = !!user?.lonelinessPromptDisabled;
  const snoozeActive =
    lonelinessSnoozedUntil != null &&
    new Date(lonelinessSnoozedUntil).getTime() > Date.now();

  const updatePrefs = useMutation({
    mutationFn: (body: { snoozeWeeks?: number; promptDisabled?: boolean }) =>
      updateLonelinessPreferences(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["me"] });
      refreshUser();
    },
  });

  const topPad = Platform.OS === "web" ? 32 : insets.top;

  const showInfo = (title: string, message: string) => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
      return;
    }
    Alert.alert(title, message);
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

  const toggle = (section: Section) =>
    setOpen((prev) => (prev === section ? null : section));

  const handleActivatePro = async () => {
    if (isProActive || activatingPro) return;
    const ok = await confirmDialog("Activate Pro", "Grant 30 days of Pro features (RevenueCat stub).");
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

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const contacts = await listContacts();
      const json = JSON.stringify(contacts, null, 2);
      if (Platform.OS === "web" && typeof window !== "undefined") {
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "the-crew-contacts.json";
        a.click();
        URL.revokeObjectURL(url);
        showInfo("Export ready", `Downloaded ${contacts.length} contacts.`);
      } else {
        showInfo("Export ready", `${contacts.length} contacts prepared. (File export coming in a follow-up.)`);
      }
    } catch {
      showInfo("Error", "Could not export your data.");
    } finally {
      setExporting(false);
    }
  };

  const handleSignOut = async () => {
    const ok = await confirmDialog("Sign out", "End your session on this device?");
    if (!ok) return;
    await signOut();
    router.replace("/login");
  };

  const directory: Array<{
    key: Exclude<Section, null> | "signout";
    label: string;
    hint: string;
    onPress: () => void;
    destructive?: boolean;
  }> = [
    {
      key: "integrations",
      label: "INTEGRATIONS",
      hint: "what's wired up",
      onPress: () => router.push("/integrations" as Href),
    },
    {
      key: "pro",
      label: "PRO",
      hint: isProActive
        ? user?.proSubscriptionExpiresAt
          ? `active through ${new Date(user.proSubscriptionExpiresAt).toLocaleDateString()}`
          : "active"
        : "$4.99 / mo · 30-day demo",
      onPress: () => router.push("/paywall" as Href),
    },
    {
      key: "export",
      label: "EXPORT YOUR DATA",
      hint: "JSON of your crew",
      onPress: handleExport,
    },
    {
      key: "loneliness-baseline" as Exclude<Section, null>,
      label: "BASELINE · UCLA-3",
      hint: lastLonelinessAt
        ? `last measured ${new Date(lastLonelinessAt).toLocaleDateString()}`
        : "set your first reference point",
      onPress: () => router.push("/loneliness/baseline" as Href),
    },
    {
      key: "loneliness-take" as Exclude<Section, null>,
      label: "TAKE A CHECK-IN NOW",
      hint: "three short questions, about a minute",
      onPress: () => router.push("/loneliness/checkin" as Href),
    },
    {
      key: "loneliness-snooze" as Exclude<Section, null>,
      label: snoozeActive ? "SNOOZED" : "SNOOZE PROMPT 4 WEEKS",
      hint: snoozeActive
        ? `until ${new Date(lonelinessSnoozedUntil!).toLocaleDateString()} · tap to extend`
        : "quiet the home reminder for a month",
      onPress: () => updatePrefs.mutate({ snoozeWeeks: 4 }),
    },
    {
      key: "loneliness-disable" as Exclude<Section, null>,
      label: lonelinessDisabled ? "RE-ENABLE PROMPT" : "TURN OFF PROMPT",
      hint: lonelinessDisabled
        ? "show the quarterly home card again"
        : "stop showing the quarterly home card",
      onPress: () =>
        updatePrefs.mutate({ promptDisabled: !lonelinessDisabled }),
    },
    {
      key: "signout",
      label: "SIGN OUT",
      hint: user?.email ?? "",
      onPress: handleSignOut,
      destructive: true,
    },
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.ink }]}
      contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ paddingTop: topPad }}>
        <StatusBar9to41 />
      </View>

      <PrintHeader title="Set." eyebrow="No. 04 — THE WORKSHOP" meta="" />

      {user && (
        <View style={styles.userBlock}>
          <MonogramTile name={user.name} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.userName, { color: colors.paper }]}>{user.name}</Text>
            <Text style={[styles.userEmail, { color: colors.stone }]}>{user.email}</Text>
          </View>
          {isProActive && (
            <Text style={[styles.proMark, { color: colors.terracotta }]}>◆ PRO</Text>
          )}
        </View>
      )}

      <View style={{ paddingHorizontal: 22 }}>
        <Eyebrow>DIRECTORY</Eyebrow>
        <View style={{ height: 8 }} />
        <HairlineDivider />
      </View>

      {directory.map((row) => {
        const isOpen = false;
        return (
          <React.Fragment key={row.key}>
            <TouchableOpacity style={styles.linkRow} onPress={row.onPress} activeOpacity={0.6}>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.linkLabel,
                    { color: row.destructive ? colors.terracotta : colors.paper },
                  ]}
                >
                  {row.label}
                </Text>
                {row.hint ? (
                  <Text style={[styles.linkHint, { color: colors.stone }]}>{row.hint}</Text>
                ) : null}
              </View>
              <Text style={[styles.chevron, { color: row.destructive ? colors.terracotta : colors.stone }]}>
                →
              </Text>
            </TouchableOpacity>
            <HairlineDivider />

            {isOpen && row.key === "integrations" && (
              <View style={styles.expandedBlock}>
                {(["live", "pro", "impossible"] as const).map((status) => (
                  <View key={status} style={{ marginTop: 6 }}>
                    <Eyebrow color={status === "pro" ? colors.terracotta : colors.stone}>
                      {status === "live" ? "LIVE IN V1" : status === "pro" ? "PRO" : "NOT POSSIBLE"}
                    </Eyebrow>
                    <View style={{ height: 6 }} />
                    {status === "pro" ? <DottedDivider /> : <HairlineDivider />}
                    {INTEGRATIONS.filter((i) => i.status === status).map((intg) => (
                      <React.Fragment key={intg.id}>
                        <View style={styles.intRow}>
                          <Text style={[styles.intName, { color: colors.paper }]}>{intg.name}</Text>
                          <Text
                            style={[
                              styles.intStatus,
                              {
                                color:
                                  status === "live"
                                    ? colors.stone
                                    : status === "pro"
                                      ? colors.terracotta
                                      : colors.ink3,
                              },
                            ]}
                          >
                            {STATUS_LABEL[status]}
                          </Text>
                        </View>
                        <HairlineDivider />
                      </React.Fragment>
                    ))}
                  </View>
                ))}
              </View>
            )}

            {isOpen && row.key === "pro" && (
              <View style={styles.expandedBlock}>
                <Text style={[styles.proCopy, { color: colors.paper }]}>
                  Bio Enrichment · Calendar Free/Busy · advanced Hall-hours analytics.
                </Text>
                <TouchableOpacity
                  disabled={isProActive || activatingPro}
                  style={[
                    styles.activateBtn,
                    { borderColor: isProActive ? colors.stone : colors.terracotta, opacity: isProActive ? 0.6 : 1 },
                  ]}
                  onPress={handleActivatePro}
                >
                  <Text
                    style={[
                      styles.activateText,
                      { color: isProActive ? colors.stone : colors.terracotta },
                    ]}
                  >
                    {isProActive ? "PRO ACTIVE ◆" : activatingPro ? "ACTIVATING…" : "ACTIVATE 30-DAY DEMO →"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </React.Fragment>
        );
      })}

      <View style={styles.colophon}>
        <DottedDivider />
        <View style={{ height: 16 }} />
        <Text style={[styles.colophonText, { color: colors.stone }]}>
          A friendship operating system for adults. Built on the research of Jeffrey Hall, Robin Dunbar, and the U.S. Surgeon General's 2023 advisory.
        </Text>
        <Text style={[styles.colophonCredit, { color: colors.ink3 }]}>
          Inspired by Monica HQ · Built for Replit 10 Buildathon
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  userBlock: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 18,
    gap: 14,
  },
  userName: { fontSize: 22, fontFamily: SERIF, letterSpacing: -0.3 },
  userEmail: { fontSize: 12, fontFamily: SERIF, fontStyle: "italic", marginTop: 2 },
  proMark: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 18,
    gap: 14,
  },
  linkLabel: { fontSize: 15, fontFamily: INTER_SB, letterSpacing: 1.8 },
  linkHint: { fontSize: 12, fontFamily: SERIF, fontStyle: "italic", marginTop: 4 },
  chevron: { fontSize: 22, fontFamily: SERIF, lineHeight: 22 },
  expandedBlock: { paddingHorizontal: 22, paddingVertical: 14, gap: 6 },
  intRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    justifyContent: "space-between",
  },
  intName: { fontSize: 14, fontFamily: SERIF },
  intStatus: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.6 },
  proCopy: { fontSize: 14, fontFamily: SERIF, lineHeight: 20 },
  activateBtn: { marginTop: 12, paddingVertical: 14, borderWidth: 1, alignItems: "center" },
  activateText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  colophon: { paddingHorizontal: 22, paddingTop: 30 },
  colophonText: { fontSize: 12, fontFamily: SERIF, fontStyle: "italic", lineHeight: 18 },
  colophonCredit: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 10 },
});
