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
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system";
import * as Clipboard from "expo-clipboard";
import * as SMS from "expo-sms";

// expo-file-system v54 exposes both the legacy `writeAsStringAsync` API and a
// newer `File` class. Declare the narrow surface we use so we don't fall back
// to `any`.
type FileSystemSurface = {
  cacheDirectory?: string | null;
  documentDirectory?: string | null;
  writeAsStringAsync?: (path: string, content: string, options?: { encoding?: string }) => Promise<void>;
  File?: new (path: string) => { write: (content: string) => Promise<void> };
};

import { useColors } from "@/hooks/useColors";
import { InviteCard, type InviteCardData } from "@/components/InviteCard";
import {
  getHang,
  generateHangInvites,
  updateInvitationMessage,
  updateInvitation,
  deleteHang,
  updateHang,
  getHangIcs,
  resolveConflict,
} from "@workspace/api-client-react";
import { useAppContext } from "@/context/AppContext";

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  drafted: { label: "Draft", color: "#A09888" },
  sent: { label: "Sent", color: "#6B85A0" },
  yes: { label: "In ✓", color: "#7B9E87" },
  no: { label: "Can't make it", color: "#D94F3D" },
  maybe: { label: "Maybe", color: "#D4933C" },
  proposed_other: { label: "Proposed alternate", color: "#C45E3C" },
};

type Channel = "sms" | "email" | "whatsapp" | "copy";

function buildChannelUrl(channel: Channel, invite: InviteCardData, email?: string): string | null {
  const msg = encodeURIComponent(invite.messageText);
  if (channel === "sms" && invite.phone) {
    const phone = invite.phone.replace(/[^\d+]/g, "");
    return Platform.OS === "ios" ? `sms:${phone}&body=${msg}` : `sms:${phone}?body=${msg}`;
  }
  if (channel === "email" && email) {
    return `mailto:${email}?subject=${encodeURIComponent("Want to hang?")}&body=${msg}`;
  }
  if (channel === "whatsapp" && invite.phone) {
    const phone = invite.phone.replace(/[^\d]/g, "");
    return `whatsapp://send?phone=${phone}&text=${msg}`;
  }
  return null;
}

type ConflictResolverProps = {
  originalTime: string | null;
  placeName: string | null;
  pendingAlternates: Array<{ id: number; contactName: string; proposedAlternate: string | null }>;
  onAcceptAlternate: (invId: number, name: string, alt: string) => void;
  onLockAndConfirm: (chosenTime: string) => void | Promise<void>;
  isPending: boolean;
};

// Hang-dashboard conflict-resolution card. Calls /claude/resolve-conflict
// with the proposed alternates, surfaces Claude's suggested merged time,
// and lets the host either accept a single invitee's proposal or lock the
// suggested time for everyone (which marks all "proposed_other" invitees as
// "yes" + flips the hang status to "confirmed").
function ConflictResolverCard(props: ConflictResolverProps) {
  const { originalTime, placeName, pendingAlternates, onAcceptAlternate, onLockAndConfirm, isPending } =
    props;
  const colors = useColors();

  const proposalStrings = pendingAlternates
    .map((p) => p.proposedAlternate)
    .filter((p): p is string => !!p && p.trim().length > 0);

  const { data: suggestion, isFetching: loadingSuggestion } = useQuery({
    queryKey: [
      "resolve-conflict",
      originalTime ?? "",
      placeName ?? "",
      proposalStrings.join("|"),
    ],
    queryFn: () =>
      resolveConflict({
        originalTime: originalTime ?? "TBD",
        placeName: placeName ?? "",
        alternateProposals: proposalStrings,
      }),
    enabled: proposalStrings.length > 0,
    staleTime: 60 * 1000,
  });

  const [locking, setLocking] = useState(false);
  const handleLock = async () => {
    if (!suggestion?.suggestion) return;
    setLocking(true);
    try {
      await onLockAndConfirm(suggestion.suggestion);
    } finally {
      setLocking(false);
    }
  };

  return (
    <View
      style={[
        styles.alternatesCard,
        { backgroundColor: colors.primary + "12", borderColor: colors.primary },
      ]}
      testID="conflict-resolver"
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Feather name="alert-circle" size={16} color={colors.primary} />
        <Text style={[styles.alternatesTitle, { color: colors.foreground }]}>
          {pendingAlternates.length} alternate time{pendingAlternates.length > 1 ? "s" : ""} proposed
        </Text>
      </View>

      {pendingAlternates.map((inv) => (
        <View key={inv.id} style={[styles.alternateRow, { borderTopColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.alternateName, { color: colors.foreground }]}>{inv.contactName}</Text>
            <Text style={[styles.alternateText, { color: colors.mutedForeground }]}>
              {inv.proposedAlternate || "(no specific time provided)"}
            </Text>
          </View>
          {inv.proposedAlternate ? (
            <TouchableOpacity
              style={[styles.acceptBtn, { backgroundColor: colors.primary }]}
              onPress={() => onAcceptAlternate(inv.id, inv.contactName, inv.proposedAlternate!)}
              disabled={isPending}
            >
              <Text style={styles.acceptBtnText}>Accept</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ))}

      {/* Claude suggestion + Lock & Confirm */}
      {proposalStrings.length > 0 && (
        <View
          style={[
            styles.suggestionBox,
            { backgroundColor: colors.background, borderColor: colors.border },
          ]}
          testID="claude-suggestion"
        >
          <Text style={[styles.suggestionLabel, { color: colors.mutedForeground }]}>
            Claude suggests
          </Text>
          {loadingSuggestion && !suggestion ? (
            <ActivityIndicator color={colors.primary} />
          ) : suggestion?.suggestion ? (
            <>
              <Text style={[styles.suggestionText, { color: colors.foreground }]}>
                {suggestion.suggestion}
              </Text>
              {suggestion.reasoning ? (
                <Text style={[styles.suggestionReason, { color: colors.mutedForeground }]}>
                  {suggestion.reasoning}
                </Text>
              ) : null}
              <TouchableOpacity
                style={[styles.lockBtn, { backgroundColor: colors.primary }]}
                onPress={handleLock}
                disabled={locking}
                testID="lock-and-confirm-btn"
              >
                {locking ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Feather name="lock" size={14} color="#fff" />
                    <Text style={styles.lockBtnText}>Lock this time & confirm</Text>
                  </>
                )}
              </TouchableOpacity>
            </>
          ) : (
            <Text style={[styles.suggestionReason, { color: colors.mutedForeground }]}>
              Couldn't generate a suggestion yet.
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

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

  const { data: hang, isLoading } = useQuery({
    queryKey: ["hang", id],
    queryFn: () => getHang(parseInt(id)),
    refetchInterval: 15000,
  });

  const updateMsgMutation = useMutation({
    mutationFn: ({ invId, text }: { invId: number; text: string }) =>
      updateInvitationMessage(invId, { messageText: text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["hang", id] }),
  });

  const markSentMutation = useMutation({
    mutationFn: ({ invId, channel }: { invId: number; channel: Channel }) => {
      // The DB only stores [sms, email, phone, copy] — record WhatsApp as "sms"
      // since it is fundamentally a phone-number messaging path.
      const stored: "sms" | "email" | "phone" | "copy" =
        channel === "whatsapp" ? "sms" : channel;
      return updateInvitation(invId, { status: "sent", channel: stored });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["hang", id] }),
  });

  const acceptAlternateMutation = useMutation({
    mutationFn: async ({ invId, scheduledAt }: { invId: number; scheduledAt: string }) => {
      // Make sure the proposed alternate is a real, parseable date before we
      // overwrite the hang time — otherwise the backend safe-parser will null
      // it out and the user thinks the reschedule succeeded silently.
      const parsed = new Date(scheduledAt);
      if (isNaN(parsed.getTime())) {
        throw new Error("UNPARSEABLE_DATE");
      }
      await updateHang(parseInt(id), { scheduledAt: parsed.toISOString() });
      return updateInvitation(invId, { status: "yes" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hang", id] });
      Alert.alert("Time updated", "The hang has been rescheduled.");
    },
    onError: (err: Error) => {
      if (err.message === "UNPARSEABLE_DATE") {
        Alert.alert(
          "Need a clearer time",
          "We couldn't read that proposed time. Please reschedule the hang manually with a specific date.",
        );
      } else {
        Alert.alert("Error", "Could not reschedule the hang.");
      }
    },
  });

  const deleteHangMutation = useMutation({
    mutationFn: () => deleteHang(parseInt(id)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hangs"] });
      router.back();
    },
    onError: () => Alert.alert("Error", "Could not cancel hang."),
  });

  const handleGenerateInvites = useCallback(async () => {
    if (!hang) return;
    setGeneratingInvites(true);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await generateHangInvites(hang.id);
      await queryClient.invalidateQueries({ queryKey: ["hang", id] });
    } catch {
      Alert.alert("Error", "Could not generate invites");
    } finally {
      setGeneratingInvites(false);
    }
  }, [hang, id, queryClient]);

  const sendViaChannel = useCallback(
    async (invite: InviteCardData, channel: Channel, email?: string) => {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      if (channel === "copy") {
        await Clipboard.setStringAsync(invite.messageText);
        Alert.alert("Copied", "Message copied. Paste it wherever you'd like to send.");
        markSentMutation.mutate({ invId: invite.invitationId, channel: "copy" });
        return;
      }
      // For SMS on native, prefer expo-sms so the system composer opens with
      // both the body and the recipient pre-filled. Fall back to the
      // sms:/mailto:/whatsapp: URL scheme via Linking on web or when the
      // device can't send SMS.
      if (channel === "sms" && Platform.OS !== "web" && invite.phone) {
        try {
          const available = await SMS.isAvailableAsync();
          if (available) {
            await SMS.sendSMSAsync([invite.phone], invite.messageText);
            markSentMutation.mutate({ invId: invite.invitationId, channel });
            return;
          }
        } catch {
          // fall through to the URL-scheme path below
        }
      }
      const url = buildChannelUrl(channel, invite, email);
      if (!url) {
        Alert.alert(
          "Missing contact info",
          channel === "email"
            ? "This contact doesn't have an email address yet."
            : "This contact doesn't have a phone number yet.",
        );
        return;
      }
      try {
        const supported = await Linking.canOpenURL(url);
        if (!supported && channel === "whatsapp") {
          Alert.alert("WhatsApp not installed", "Install WhatsApp to send invites this way.");
          return;
        }
        await Linking.openURL(url);
        markSentMutation.mutate({ invId: invite.invitationId, channel });
      } catch {
        Alert.alert("Could not open", "Your device couldn't open that messaging app.");
      }
    },
    [markSentMutation],
  );

  const handlePickChannel = useCallback(
    (invite: InviteCardData, email?: string) => {
      // On native we use Alert.alert's action-sheet style picker. On web that
      // renders only the title/message, so fall back to a window.prompt that
      // accepts a short channel keyword.
      if (Platform.OS === "web" && typeof window !== "undefined") {
        const options: Channel[] = [];
        if (invite.phone) {
          options.push("sms", "whatsapp");
        }
        if (email) options.push("email");
        options.push("copy");
        const choice = window.prompt(
          `Send to ${invite.contactName}\nType one: ${options.join(", ")}`,
          options[0] ?? "copy",
        );
        if (!choice) return;
        const trimmed = choice.trim().toLowerCase() as Channel;
        if (!options.includes(trimmed)) {
          window.alert(`"${choice}" isn't a valid channel.`);
          return;
        }
        sendViaChannel(invite, trimmed, trimmed === "email" ? email : undefined);
        return;
      }

      const buttons: Array<{ text: string; onPress?: () => void; style?: "cancel" | "destructive" }> = [];
      if (invite.phone) {
        buttons.push({ text: "iMessage / SMS", onPress: () => sendViaChannel(invite, "sms") });
        buttons.push({ text: "WhatsApp", onPress: () => sendViaChannel(invite, "whatsapp") });
      }
      if (email) {
        buttons.push({ text: "Email", onPress: () => sendViaChannel(invite, "email", email) });
      }
      buttons.push({ text: "Copy message", onPress: () => sendViaChannel(invite, "copy") });
      buttons.push({ text: "Cancel", style: "cancel" });
      Alert.alert(`Send to ${invite.contactName}`, "Choose how you want to send this invite.", buttons);
    },
    [sendViaChannel],
  );

  const handleDownloadIcs = useCallback(async () => {
    if (!hang) return;
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const ics = await getHangIcs(hang.id);
      if (Platform.OS === "web") {
        const blob = new Blob([ics], { type: "text/calendar" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `hang-${hang.id}.ics`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const FS = FileSystem as unknown as FileSystemSurface;
        const dir: string | undefined = FS.cacheDirectory ?? FS.documentDirectory ?? undefined;
        if (!dir) {
          Alert.alert("Saved", "Calendar generated but no writable directory.");
          return;
        }
        const path = `${dir}hang-${hang.id}.ics`;
        if (typeof FS.writeAsStringAsync === "function") {
          await FS.writeAsStringAsync(path, ics, { encoding: "utf8" });
        } else if (FS.File) {
          const file = new FS.File(path);
          await file.write(ics);
        }
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(path, { mimeType: "text/calendar", UTI: "com.apple.ical.ics" });
        } else {
          Alert.alert("Saved", `Calendar file saved to ${path}`);
        }
      }
    } catch (e) {
      console.warn("ics error", e);
      Alert.alert("Error", "Could not generate calendar file.");
    }
  }, [hang]);

  const handleCancelHang = () => {
    Alert.alert("Cancel hang?", "This removes the hang and all its invites.", [
      { text: "Keep", style: "cancel" },
      { text: "Cancel hang", style: "destructive", onPress: () => deleteHangMutation.mutate() },
    ]);
  };

  const handleAcceptAlternate = (invitationId: number, contactName: string, alternate: string) => {
    Alert.alert(
      "Accept alternate time?",
      `Reschedule the hang to "${alternate}" (proposed by ${contactName})?`,
      [
        { text: "Keep current", style: "cancel" },
        {
          text: "Reschedule",
          onPress: () => acceptAlternateMutation.mutate({ invId: invitationId, scheduledAt: alternate }),
        },
      ],
    );
  };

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
  const isCompleted = hang.status === "completed";
  const isConfirmed = hang.status === "confirmed";

  const formatDate = (d: string | null | undefined) => {
    if (!d) return "Date TBD";
    const date = new Date(d);
    if (isNaN(date.getTime())) return d;
    return date.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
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
            !isCompleted ? (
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
        contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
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

          {/* Action row: ICS + cancel */}
          {!isCompleted && (
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.smallBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
                onPress={handleDownloadIcs}
                testID="download-ics-btn"
              >
                <Feather name="calendar" size={13} color={colors.foreground} />
                <Text style={[styles.smallBtnText, { color: colors.foreground }]}>Add to calendar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallBtn, { backgroundColor: "#D94F3D22", borderColor: "#D94F3D" }]}
                onPress={handleCancelHang}
                testID="cancel-hang-btn"
              >
                <Feather name="x" size={13} color="#D94F3D" />
                <Text style={[styles.smallBtnText, { color: "#D94F3D" }]}>Cancel hang</Text>
              </TouchableOpacity>
            </View>
          )}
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

        {/* Alternates resolution */}
        {pendingAlternates.length > 0 && (
          <ConflictResolverCard
            originalTime={hang.scheduledAt ?? null}
            placeName={hang.placeName ?? null}
            pendingAlternates={pendingAlternates.map((inv) => ({
              id: inv.id,
              contactName: inv.contact.name,
              proposedAlternate: inv.proposedAlternate ?? null,
            }))}
            onAcceptAlternate={(invId, name, alt) => handleAcceptAlternate(invId, name, alt)}
            onLockAndConfirm={async (chosenTime) => {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              try {
                const parsed = new Date(chosenTime);
                const payload: { scheduledAt?: string; status: "confirmed" } = {
                  status: "confirmed",
                };
                if (!isNaN(parsed.getTime())) payload.scheduledAt = parsed.toISOString();
                await updateHang(parseInt(id), payload);
                // Mark every "proposed_other" invitee as "yes" so the host can
                // see the crew is locked in. Run in parallel.
                await Promise.all(
                  pendingAlternates.map((p) =>
                    updateInvitation(p.id, { status: "yes" }),
                  ),
                );
                await queryClient.invalidateQueries({ queryKey: ["hang", id] });
                Alert.alert("Locked in", "Hang confirmed and crew updated.");
              } catch {
                Alert.alert("Error", "Could not lock in this time.");
              }
            }}
            isPending={acceptAlternateMutation.isPending}
          />
        )}

        {isConfirmed && pendingAlternates.length === 0 && (
          <View
            style={[
              styles.confirmedBanner,
              { backgroundColor: "#7B9E8722", borderColor: "#7B9E87" },
            ]}
          >
            <Feather name="check-circle" size={16} color="#7B9E87" />
            <Text style={[styles.confirmedText, { color: colors.foreground }]}>
              Hang confirmed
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
              style={[
                styles.generateBtn,
                { backgroundColor: generatingInvites ? colors.secondary : colors.primary },
              ]}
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
            const email = inv.contact.email ?? undefined;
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
                  onSend={(invite) => handlePickChannel(invite, email)}
                />
                {message ? (
                  <View style={styles.editRow}>
                    {isEditing ? (
                      <>
                        <TouchableOpacity
                          onPress={() => handleSaveEdit(inv.id)}
                          style={[styles.editBtn, { backgroundColor: colors.primary }]}
                        >
                          <Text style={{ color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
                            Save
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => setEditingId(null)}
                          style={[styles.editBtn, { backgroundColor: colors.secondary }]}
                        >
                          <Text style={{ color: colors.foreground, fontSize: 12, fontFamily: "Inter_500Medium" }}>
                            Cancel
                          </Text>
                        </TouchableOpacity>
                      </>
                    ) : (
                      <TouchableOpacity onPress={() => setEditingId(inv.id)}>
                        <Text style={{ color: colors.mutedForeground, fontSize: 12, fontFamily: "Inter_500Medium" }}>
                          Edit message
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ) : null}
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
  summaryText: { fontSize: 14, fontFamily: "Inter_400Regular", flex: 1 },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 6 },
  smallBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
  },
  smallBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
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
    marginHorizontal: 20,
    marginBottom: 16,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  alternatesTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", flex: 1 },
  alternateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  alternateName: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  alternateText: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  acceptBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8 },
  acceptBtnText: { color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" },
  suggestionBox: {
    marginTop: 6,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 6,
  },
  suggestionLabel: {
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  suggestionText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  suggestionReason: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 },
  lockBtn: {
    marginTop: 8,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  lockBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  confirmedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 16,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  confirmedText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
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
