import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { InviteCard, type InviteCardData } from "@/components/InviteCard";
import { getHang, generateInvites, updateInvitationMessage } from "@workspace/api-client-react";
import { useAppContext } from "@/context/AppContext";

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  drafted: { label: "Draft", color: "#A09888" },
  sent: { label: "Sent", color: "#6B85A0" },
  yes: { label: "In ✓", color: "#7B9E87" },
  no: { label: "Can't make it", color: "#D94F3D" },
  maybe: { label: "Maybe", color: "#D4933C" },
  proposed_other: { label: "Proposed alternate", color: "#C45E3C" },
};

export default function HangDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { user } = useAppContext();
  const [generatingInvites, setGeneratingInvites] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [localMessages, setLocalMessages] = useState<Record<number, string>>({});

  const { data: hang, isLoading, refetch } = useQuery({
    queryKey: ["hang", id],
    queryFn: () => getHang(parseInt(id)),
    refetchInterval: 15000,
  });

  const updateMsgMutation = useMutation({
    mutationFn: ({ invId, text }: { invId: number; text: string }) =>
      updateInvitationMessage(invId, { messageText: text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["hang", id] }),
  });

  const handleGenerateInvites = useCallback(async () => {
    if (!hang) return;
    setGeneratingInvites(true);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await generateInvites({
        hangId: hang.id,
        hostName: user.name,
        placeName: hang.placeName ?? undefined,
        scheduledAt: hang.scheduledAt ?? undefined,
        durationMinutes: hang.durationMinutes ?? 90,
        vibe: hang.vibe ?? undefined,
        invitations: hang.invitations.map((inv) => ({
          invitationId: inv.id,
          contactId: inv.contactId,
          contactName: inv.contact.name,
          daysSinceLastHang: inv.contact.daysSinceLastHang ?? undefined,
          familyNotes: inv.contact.familyNotes ?? undefined,
          obsessions: inv.contact.obsessions ?? undefined,
          notes: inv.contact.notes ?? undefined,
          hallHours: inv.contact.totalHallHours,
        })),
      });
      await queryClient.invalidateQueries({ queryKey: ["hang", id] });
    } catch {
      Alert.alert("Error", "Could not generate invites");
    } finally {
      setGeneratingInvites(false);
    }
  }, [hang, user, id, queryClient]);

  const handleSendInvite = useCallback(async (invite: InviteCardData) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const msg = encodeURIComponent(invite.messageText);
    const phone = invite.phone;
    if (phone) {
      if (Platform.OS === "ios") {
        Linking.openURL(`sms:${phone}&body=${msg}`);
      } else {
        Linking.openURL(`sms:${phone}?body=${msg}`);
      }
    } else {
      Alert.alert("No phone number", "Copy the message to send manually.");
    }
  }, []);

  const handleMessageChange = (invitationId: number, text: string) => {
    setLocalMessages((prev) => ({ ...prev, [invitationId]: text }));
  };

  const handleSaveEdit = async (invId: number) => {
    const text = localMessages[invId];
    if (text) {
      await updateMsgMutation.mutateAsync({ invId, text });
    }
    setEditingId(null);
  };

  if (isLoading || !hang) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const invitations = hang.invitations ?? [];
  const hasMessages = invitations.some((i) => !!i.messageText);
  const pendingAlternates = invitations.filter((i) => i.status === "proposed_other");

  const formatDate = (d: string | null | undefined) => {
    if (!d) return "Date TBD";
    return new Date(d).toLocaleDateString("en-US", {
      weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit",
    });
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: hang.placeName ?? "Hang",
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.foreground,
          headerRight: () =>
            hang.status !== "completed" ? (
              <TouchableOpacity onPress={() => router.push(`/hang/${id}/recap`)}>
                <Text style={{ color: colors.primary, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                  Recap
                </Text>
              </TouchableOpacity>
            ) : null,
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Hang summary */}
        <View style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.summaryRow}>
            <Feather name="map-pin" size={14} color={colors.mutedForeground} />
            <Text style={[styles.summaryText, { color: colors.foreground }]}>
              {hang.placeName || "Place TBD"}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Feather name="calendar" size={14} color={colors.mutedForeground} />
            <Text style={[styles.summaryText, { color: colors.foreground }]}>
              {formatDate(hang.scheduledAt ?? undefined)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Feather name="clock" size={14} color={colors.mutedForeground} />
            <Text style={[styles.summaryText, { color: colors.foreground }]}>
              {hang.durationMinutes || 90} minutes · {hang.vibe?.replace("_", " ") ?? "chill"}
            </Text>
          </View>
        </View>

        {/* RSVP summary */}
        {invitations.length > 0 && (
          <View style={styles.rsvpGrid}>
            {invitations.map((inv) => {
              const sc = STATUS_CONFIG[inv.status] ?? STATUS_CONFIG.drafted;
              return (
                <View
                  key={inv.id}
                  style={[styles.rsvpChip, { backgroundColor: sc.color + "22", borderColor: sc.color }]}
                >
                  <Text style={[styles.rsvpName, { color: colors.foreground }]}>
                    {inv.contact.name.split(" ")[0]}
                  </Text>
                  <Text style={[styles.rsvpStatus, { color: sc.color }]}>{sc.label}</Text>
                </View>
              );
            })}
          </View>
        )}

        {/* Alternates warning */}
        {pendingAlternates.length > 0 && (
          <View style={[styles.alternatesCard, { backgroundColor: colors.primary + "15", borderColor: colors.primary }]}>
            <Feather name="alert-circle" size={16} color={colors.primary} />
            <Text style={[styles.alternatesText, { color: colors.foreground }]}>
              {pendingAlternates.length} person(s) proposed an alternate time.
            </Text>
          </View>
        )}

        {/* Invites section */}
        <View style={styles.invitesSection}>
          <View style={styles.invitesHeader}>
            <Text style={[styles.invitesTitle, { color: colors.foreground }]}>
              Invites ({invitations.length})
            </Text>
            <TouchableOpacity
              style={[styles.generateBtn, { backgroundColor: generatingInvites ? colors.secondary : colors.primary }]}
              onPress={handleGenerateInvites}
              disabled={generatingInvites}
            >
              {generatingInvites ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <>
                  <Feather name="zap" size={13} color="#fff" />
                  <Text style={styles.generateBtnText}>{hasMessages ? "Regenerate" : "Generate"}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {invitations.map((inv) => {
            const isEditing = editingId === inv.id;
            const message = localMessages[inv.id] ?? inv.messageText ?? "";
            return (
              <View key={inv.id}>
                <InviteCard
                  invite={{
                    invitationId: inv.id,
                    contactId: inv.contactId,
                    contactName: inv.contact.name,
                    messageText: message,
                    rsvpToken: inv.rsvpToken,
                    tier: inv.contact.tier,
                    phone: inv.contact.phone,
                    channel: inv.channel,
                  }}
                  isSent={["sent", "yes", "no", "maybe", "proposed_other"].includes(inv.status)}
                  isEditing={isEditing}
                  onMessageChange={handleMessageChange}
                  onSend={handleSendInvite}
                />
                {message && (
                  <View style={styles.editRow}>
                    {isEditing ? (
                      <>
                        <TouchableOpacity
                          onPress={() => handleSaveEdit(inv.id)}
                          style={[styles.editBtn, { backgroundColor: colors.primary }]}
                        >
                          <Text style={{ color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" }}>Save</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => setEditingId(null)}
                          style={[styles.editBtn, { backgroundColor: colors.secondary }]}
                        >
                          <Text style={{ color: colors.foreground, fontSize: 12, fontFamily: "Inter_500Medium" }}>Cancel</Text>
                        </TouchableOpacity>
                      </>
                    ) : (
                      <TouchableOpacity onPress={() => setEditingId(inv.id)}>
                        <Text style={{ color: colors.mutedForeground, fontSize: 12, fontFamily: "Inter_500Medium" }}>
                          Edit
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  summaryCard: {
    margin: 20,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  summaryRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  summaryText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  rsvpGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  rsvpChip: {
    alignItems: "center",
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    minWidth: 80,
  },
  rsvpName: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  rsvpStatus: { fontSize: 11, fontFamily: "Inter_500Medium", marginTop: 2 },
  alternatesCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 16,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  alternatesText: { fontSize: 13, fontFamily: "Inter_500Medium", flex: 1 },
  invitesSection: { paddingHorizontal: 20, gap: 12 },
  invitesHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  invitesTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  generateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  generateBtnText: { color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" },
  editRow: { flexDirection: "row", gap: 8, paddingTop: 4, paddingLeft: 4 },
  editBtn: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 6 },
});
