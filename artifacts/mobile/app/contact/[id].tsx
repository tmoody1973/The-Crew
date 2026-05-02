import React, { useState } from "react";
import {
  View,
  Text,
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
import { Feather } from "@expo/vector-icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as SMS from "expo-sms";

import { useColors } from "@/hooks/useColors";
import { HallHoursRuler } from "@/components/HallHoursRuler";
import {
  getContact,
  deleteContact,
  listContactLogs,
  type HangLog,
} from "@workspace/api-client-react";

function formatLogDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

const TIER_LABELS: Record<string, string> = {
  inner_5: "Inner 5",
  sympathy_15: "Sympathy 15",
  affinity_50: "Affinity 50",
  unranked: "Unranked",
};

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
      {
        text: "Remove",
        style: "destructive",
        onPress: () => deleteMutation.mutate(),
      },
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
        // fall through to URL scheme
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

  const tierColor = contact
    ? ({ inner_5: colors.inner5, sympathy_15: colors.sympathy15, affinity_50: colors.affinity50, unranked: colors.unranked })[contact.tier] || colors.unranked
    : colors.unranked;

  if (isLoading || !contact) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const daysSince = contact.daysSinceLastHang;

  return (
    <>
      <Stack.Screen
        options={{
          title: contact.name,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.foreground,
          headerRight: () => (
            <View style={{ flexDirection: "row", gap: 12, marginRight: 4 }}>
              <TouchableOpacity onPress={() => router.push(`/contact/${id}/edit`)}>
                <Feather name="edit-2" size={18} color={colors.foreground} />
              </TouchableOpacity>
              <TouchableOpacity onPress={handleDelete}>
                <Feather name="trash-2" size={18} color={colors.destructive} />
              </TouchableOpacity>
            </View>
          ),
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={[styles.hero, { backgroundColor: tierColor + "15" }]}>
          <View style={[styles.avatar, { backgroundColor: tierColor + "30" }]}>
            <Text style={[styles.initials, { color: tierColor }]}>
              {contact.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
            </Text>
          </View>
          <View style={[styles.tierBadge, { backgroundColor: tierColor + "22" }]}>
            <Text style={[styles.tierText, { color: tierColor }]}>{TIER_LABELS[contact.tier]}</Text>
          </View>
          {contact.locality === "diaspora" && (
            <View style={[styles.localityBadge, { backgroundColor: colors.affinity50 + "22" }]}>
              <Text style={[styles.localityText, { color: colors.affinity50 }]}>diaspora</Text>
            </View>
          )}
        </View>

        {/* Hall Hours */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>HALL HOURS</Text>
          <HallHoursRuler hours={contact.totalHallHours} showLabel />
          {daysSince != null && (
            <Text style={[styles.lastHang, { color: colors.mutedForeground }]}>
              Last hang: {daysSince} days ago
            </Text>
          )}
        </View>

        {/* Quick actions */}
        <View style={styles.actions}>
          {contact.phone && (
            <>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                onPress={handleSMS}
              >
                <Feather name="message-circle" size={20} color={colors.primary} />
                <Text style={[styles.actionLabel, { color: colors.foreground }]}>Message</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                onPress={handleCall}
              >
                <Feather name="phone" size={20} color={colors.primary} />
                <Text style={[styles.actionLabel, { color: colors.foreground }]}>Call</Text>
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.primary }]}
            onPress={handlePlanHang}
          >
            <Feather name="calendar" size={20} color="#fff" />
            <Text style={[styles.actionLabel, { color: "#fff" }]}>Plan hang</Text>
          </TouchableOpacity>
        </View>

        {/* Details */}
        {contact.familyNotes && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>FAMILY</Text>
            <Text style={[styles.cardText, { color: colors.foreground }]}>{contact.familyNotes}</Text>
          </View>
        )}

        {contact.obsessions && contact.obsessions.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>OBSESSIONS</Text>
            <View style={styles.tags}>
              {contact.obsessions.map((o: string) => (
                <View key={o} style={[styles.tag, { backgroundColor: colors.secondary }]}>
                  <Text style={[styles.tagText, { color: colors.secondaryForeground }]}>{o}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {contact.notes && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>NOTES</Text>
            <Text style={[styles.cardText, { color: colors.foreground }]}>{contact.notes}</Text>
          </View>
        )}

        {contact.howWeMet && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>HOW WE MET</Text>
            <Text style={[styles.cardText, { color: colors.foreground }]}>{contact.howWeMet}</Text>
          </View>
        )}

        {logs && logs.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>HANG HISTORY</Text>
            {logs.map((log: HangLog) => (
              <View key={log.id} style={[styles.logRow, { borderBottomColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.logTitle, { color: colors.foreground }]}>
                    {log.placeName || "Hang"}
                  </Text>
                  <Text style={[styles.logMeta, { color: colors.mutedForeground }]}>
                    {formatLogDate(log.occurredAt)} · {(log.durationMinutes / 60).toFixed(1)}h
                  </Text>
                  {log.activityDescription ? (
                    <Text
                      style={[styles.logNote, { color: colors.mutedForeground }]}
                      numberOfLines={2}
                    >
                      "{log.activityDescription}"
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  hero: {
    alignItems: "center",
    paddingVertical: 28,
    gap: 10,
    flexDirection: "column",
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: { fontSize: 28, fontFamily: "Inter_700Bold" },
  tierBadge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20 },
  tierText: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.5 },
  localityBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20 },
  localityText: { fontSize: 11, fontFamily: "Inter_500Medium", textTransform: "uppercase", letterSpacing: 0.5 },
  card: {
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  cardLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
  },
  cardText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    lineHeight: 20,
  },
  lastHang: { fontSize: 12, fontFamily: "Inter_400Regular" },
  actions: {
    flexDirection: "row",
    paddingHorizontal: 20,
    gap: 10,
    marginBottom: 16,
  },
  actionBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionLabel: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  tagText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  logRow: {
    flexDirection: "row",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  logTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  logMeta: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  logNote: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 4, fontStyle: "italic" },
});
