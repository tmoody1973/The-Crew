import React from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
  Platform,
  ActivityIndicator,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as SMS from "expo-sms";

import { HairlineDivider } from "@/components/HairlineDivider";
import { HallHoursRuler } from "@/components/HallHoursRuler";
import { MonogramTile } from "@/components/MonogramTile";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { useColors } from "@/hooks/useColors";
import {
  getContact,
  deleteContact,
  listContactLogs,
  type HangLog,
} from "@workspace/api-client-react";

const TIER_LABELS: Record<string, string> = {
  inner_5: "Inner 5",
  sympathy_15: "Sympathy 15",
  affinity_50: "Affinity 50",
  unranked: "Unranked",
};

function formatLogDate(iso: string): string {
  const d = new Date(iso);
  return d
    .toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    .toUpperCase();
}

export default function ContactDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const { data: contact, isLoading } = useQuery({
    queryKey: ["contact", id],
    queryFn: () => getContact(parseInt(id)),
    enabled: !!id,
  });

  const { data: logs } = useQuery({
    queryKey: ["contact-logs", id],
    queryFn: () => listContactLogs(parseInt(id)),
    enabled: !!id,
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteContact(parseInt(id)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      router.back();
    },
  });

  const handleDelete = () => {
    Alert.alert("Remove contact", `Remove ${contact?.name} from your crew?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => deleteMutation.mutate() },
    ]);
  };

  const handleCall = () => {
    if (contact?.phone) Linking.openURL(`tel:${contact.phone}`);
  };

  const handleSMS = async () => {
    if (!contact?.phone) return;
    if (Platform.OS !== "web") {
      try {
        const available = await SMS.isAvailableAsync();
        if (available) {
          await SMS.sendSMSAsync([contact.phone], "");
          return;
        }
      } catch {
        // fall through
      }
    }
    try {
      await Linking.openURL(`sms:${contact.phone}`);
    } catch {
      Alert.alert("Could not open", "Your device couldn't open the messaging app.");
    }
  };

  const handlePlanHang = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({ pathname: "/hang/new", params: { contactId: contact?.id } });
  };

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  if (isLoading || !contact) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink, paddingTop: topPad }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  const daysSince = contact.daysSinceLastHang;
  const tierLabel = TIER_LABELS[contact.tier] ?? contact.tier;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
        <StatusBarRow />

        {/* Header */}
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()}>
            <PT preset="meta" color={colors.stone}>
              ← Crew
            </PT>
          </TouchableOpacity>
          <View style={styles.headerActions}>
            <TouchableOpacity onPress={() => router.push(`/contact/${id}/edit`)}>
              <PT preset="meta" color={colors.stone}>
                Edit
              </PT>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleDelete}>
              <PT preset="meta" color={colors.terracotta}>
                Remove
              </PT>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Hero */}
          <View style={styles.hero}>
            <MonogramTile name={contact.name} size={56} active={contact.tier === "inner_5"} />
            <PT preset="serifDisplay" style={styles.heroName}>
              {contact.name.toLowerCase()}.
            </PT>
            <PT preset="meta" color={colors.stone}>
              {tierLabel.toUpperCase()}
              {contact.locality === "diaspora" ? "  ·  DIASPORA" : ""}
              {daysSince != null ? `  ·  ${daysSince}D AGO` : ""}
            </PT>
          </View>

          <HairlineDivider />

          {/* Hall hours */}
          <View style={styles.section}>
            <PT preset="eyebrow" color={colors.stone}>
              Hall hours
            </PT>
            <View style={styles.rulerWrap}>
              <HallHoursRuler hours={contact.totalHallHours} showLabel />
            </View>
          </View>

          <HairlineDivider />

          {/* Quick actions */}
          <View style={styles.actionsRow}>
            {contact.phone && (
              <>
                <TouchableOpacity onPress={handleSMS} style={styles.actionBtn}>
                  <PT preset="cta" color={colors.terracotta}>
                    Message
                  </PT>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleCall} style={styles.actionBtn}>
                  <PT preset="cta" color={colors.terracotta}>
                    Call
                  </PT>
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity onPress={handlePlanHang} style={styles.actionBtn}>
              <PT preset="cta" color={colors.terracotta}>
                + plan a hang  →
              </PT>
            </TouchableOpacity>
          </View>

          <HairlineDivider />

          {/* Details */}
          {contact.familyNotes && (
            <DetailBlock label="Family">{contact.familyNotes}</DetailBlock>
          )}

          {contact.obsessions && contact.obsessions.length > 0 && (
            <View style={styles.section}>
              <PT preset="eyebrow" color={colors.stone}>
                Obsessions
              </PT>
              <View style={styles.tagsRow}>
                {contact.obsessions.map((o: string) => (
                  <PT key={o} preset="serifBody" color={colors.paper} style={styles.tagChip}>
                    {o.toLowerCase()}
                  </PT>
                ))}
              </View>
              <HairlineDivider style={{ marginTop: 14 }} />
            </View>
          )}

          {contact.notes && <DetailBlock label="Notes">{contact.notes}</DetailBlock>}
          {contact.howWeMet && <DetailBlock label="How we met">{contact.howWeMet}</DetailBlock>}

          {/* Hang history */}
          {logs && logs.length > 0 && (
            <>
              <View style={styles.section}>
                <PT preset="eyebrow" color={colors.stone}>
                  Hang history
                </PT>
              </View>
              {logs.map((log: HangLog) => (
                <View key={log.id}>
                  <View style={styles.logRow}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <PT preset="serifBody" style={{ fontSize: 17 }}>
                        {(log.placeName || "hang").toLowerCase()}
                      </PT>
                      <PT preset="meta" color={colors.stone}>
                        {formatLogDate(log.occurredAt)}  ·  {(log.durationMinutes / 60).toFixed(1)}H
                      </PT>
                      {log.activityDescription && (
                        <PT preset="serifItalic" color={colors.stone} style={{ marginTop: 4 }}>
                          "{log.activityDescription}"
                        </PT>
                      )}
                    </View>
                  </View>
                  <HairlineDivider soft />
                </View>
              ))}
            </>
          )}
        </ScrollView>
      </View>
    </>
  );
}

interface DetailBlockProps {
  label: string;
  children: React.ReactNode;
}

function DetailBlock({ label, children }: DetailBlockProps) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      <PT preset="eyebrow" color={colors.stone}>
        {label}
      </PT>
      <PT preset="serifBody" style={{ fontSize: 16, lineHeight: 23, marginTop: 6 }}>
        {String(children)}
      </PT>
      <HairlineDivider style={{ marginTop: 14 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  headerActions: { flexDirection: "row", gap: 16 },
  hero: {
    alignItems: "center",
    paddingTop: 24,
    paddingBottom: 20,
    paddingHorizontal: 20,
    gap: 12,
  },
  heroName: { fontSize: 32, lineHeight: 36, marginTop: 4 },
  section: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 4 },
  rulerWrap: { paddingTop: 12, paddingBottom: 12 },
  actionsRow: {
    flexDirection: "row",
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 18,
    flexWrap: "wrap",
  },
  actionBtn: { paddingVertical: 4 },
  tagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 8,
  },
  tagChip: {
    fontSize: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#f4f1e8",
    paddingBottom: 1,
  },
  logRow: {
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
});
