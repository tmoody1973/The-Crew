import React, { useState, useCallback } from "react";
import {
  View,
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
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system";
import * as Clipboard from "expo-clipboard";
import * as SMS from "expo-sms";

type FileSystemSurface = {
  cacheDirectory?: string | null;
  documentDirectory?: string | null;
  writeAsStringAsync?: (path: string, content: string, options?: { encoding?: string }) => Promise<void>;
  File?: new (path: string) => { write: (content: string) => Promise<void> };
};

import { ClaudeSuggestsCard } from "@/components/ClaudeSuggestsCard";
import { HairlineDivider } from "@/components/HairlineDivider";
import { InviteCard, type InviteCardData } from "@/components/InviteCard";
import { MonogramTile } from "@/components/MonogramTile";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { useAppContext } from "@/context/AppContext";
import { useColors } from "@/hooks/useColors";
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

const STATUS_LABEL: Record<string, { label: string; emoji: string }> = {
  drafted: { label: "PENDING", emoji: "··" },
  sent: { label: "SENT", emoji: "→" },
  yes: { label: "YES", emoji: "✓" },
  no: { label: "NO", emoji: "✗" },
  maybe: { label: "MAYBE", emoji: "?" },
  proposed_other: { label: "ALT TIME", emoji: "↻" },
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

interface ConflictResolverProps {
  originalTime: string | null;
  placeName: string | null;
  pendingAlternates: Array<{ id: number; contactName: string; proposedAlternate: string | null }>;
  onAcceptAlternate: (invId: number, name: string, alt: string) => void;
  onLockAndConfirm: (chosenTime: string) => void | Promise<void>;
  isPending: boolean;
}

function ConflictResolverCard({
  originalTime,
  placeName,
  pendingAlternates,
  onAcceptAlternate,
  onLockAndConfirm,
  isPending,
}: ConflictResolverProps) {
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
    <View style={resolverStyles.wrap} testID="conflict-resolver">
      <View style={resolverStyles.headerRow}>
        <PT preset="eyebrow" color={colors.terracotta}>
          {pendingAlternates.length} alternate{pendingAlternates.length > 1 ? "s" : ""} proposed
        </PT>
      </View>

      {pendingAlternates.map((inv) => (
        <View key={inv.id}>
          <View style={resolverStyles.altRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <PT preset="serifBody" style={{ fontSize: 17 }}>
                {inv.contactName.toLowerCase()}
              </PT>
              <PT preset="serifItalic" color={colors.stone}>
                "{inv.proposedAlternate || "no specific time provided"}"
              </PT>
            </View>
            {inv.proposedAlternate && (
              <TouchableOpacity
                onPress={() => onAcceptAlternate(inv.id, inv.contactName, inv.proposedAlternate!)}
                disabled={isPending}
              >
                <PT preset="cta" color={colors.terracotta}>
                  Accept  →
                </PT>
              </TouchableOpacity>
            )}
          </View>
          <HairlineDivider soft />
        </View>
      ))}

      {proposalStrings.length > 0 && (
        <View style={resolverStyles.suggestion} testID="claude-suggestion">
          <ClaudeSuggestsCard label="↑ Claude suggests" testID="claude-suggestion-card">
            {loadingSuggestion && !suggestion ? (
              <ActivityIndicator color={colors.terracotta} />
            ) : suggestion?.suggestion ? (
              <>
                <PT preset="serifTitle" style={{ fontSize: 20 }}>
                  {suggestion.suggestion.toLowerCase()}.
                </PT>
                {suggestion.reasoning && (
                  <PT preset="serifItalic" color={colors.stone} style={{ marginTop: 6 }}>
                    {suggestion.reasoning}
                  </PT>
                )}
                <TouchableOpacity
                  onPress={handleLock}
                  disabled={locking}
                  style={resolverStyles.lockBtn}
                  testID="lock-and-confirm-btn"
                >
                  {locking ? (
                    <ActivityIndicator color={colors.terracotta} size="small" />
                  ) : (
                    <PT preset="cta" color={colors.terracotta}>
                      lock this time & confirm  →
                    </PT>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <PT preset="serifItalic" color={colors.stone}>
                couldn't generate a suggestion yet.
              </PT>
            )}
          </ClaudeSuggestsCard>
        </View>
      )}
    </View>
  );
}

const resolverStyles = StyleSheet.create({
  wrap: { paddingTop: 12 },
  headerRow: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  altRow: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  suggestion: { paddingHorizontal: 20, paddingTop: 12 },
  lockBtn: {
    marginTop: 12,
    paddingTop: 8,
    alignItems: "flex-start",
  },
});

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
      const stored: "sms" | "email" | "phone" | "copy" =
        channel === "whatsapp" ? "sms" : channel;
      return updateInvitation(invId, { status: "sent", channel: stored });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["hang", id] }),
  });

  const acceptAlternateMutation = useMutation({
    mutationFn: async ({ invId, scheduledAt }: { invId: number; scheduledAt: string }) => {
      const parsed = new Date(scheduledAt);
      if (isNaN(parsed.getTime())) throw new Error("UNPARSEABLE_DATE");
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
      if (channel === "sms" && Platform.OS !== "web" && invite.phone) {
        try {
          const available = await SMS.isAvailableAsync();
          if (available) {
            await SMS.sendSMSAsync([invite.phone], invite.messageText);
            markSentMutation.mutate({ invId: invite.invitationId, channel });
            return;
          }
        } catch {
          // fall through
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
      if (Platform.OS === "web" && typeof window !== "undefined") {
        const options: Channel[] = [];
        if (invite.phone) options.push("sms", "whatsapp");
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
      if (email) buttons.push({ text: "Email", onPress: () => sendViaChannel(invite, "email", email) });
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
        const dir = FS.cacheDirectory ?? FS.documentDirectory ?? undefined;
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
    if (text) await updateMsgMutation.mutateAsync({ invId, text });
    setEditingId(null);
  };

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  if (isLoading || !hang) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink, paddingTop: topPad }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  const invitations = hang.invitations ?? [];
  const pendingAlternates = invitations.filter((i) => i.status === "proposed_other");
  const isCompleted = hang.status === "completed";
  const yesCount = invitations.filter((i) => i.status === "yes").length;

  const formatDate = (d: string | null | undefined) => {
    if (!d) return "date tbd";
    const date = new Date(d);
    if (isNaN(date.getTime())) return d;
    return date
      .toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
      .toLowerCase();
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
        <StatusBarRow />

        {/* Header row */}
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()}>
            <PT preset="meta" color={colors.stone}>
              ← Plan
            </PT>
          </TouchableOpacity>
          {!isCompleted && (
            <TouchableOpacity onPress={() => router.push(`/hang/${id}/recap`)}>
              <PT preset="meta" color={colors.terracotta}>
                Recap  →
              </PT>
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Place + time hero */}
          <View style={styles.hero}>
            <PT preset="eyebrow" color={colors.stone}>
              {hang.vibe ? hang.vibe.replace("_", " ") : "hang"}
            </PT>
            <PT preset="serifDisplay" style={styles.heroTitle}>
              {(hang.placeName || "place tbd").toLowerCase()}.
            </PT>
            <PT preset="meta" color={colors.stone}>
              {formatDate(hang.scheduledAt ?? undefined).toUpperCase()}
              {hang.durationMinutes ? `  ·  ${hang.durationMinutes / 60}H` : ""}
            </PT>
            {invitations.length > 0 && (
              <PT preset="meta" color={colors.stone} style={{ marginTop: 4 }}>
                {yesCount}/{invitations.length} YES
              </PT>
            )}
          </View>

          <HairlineDivider />

          {/* Invitee rows */}
          <View style={styles.section}>
            <PT preset="eyebrow" color={colors.stone}>
              The crew
            </PT>
          </View>
          {invitations.map((inv) => {
            const cfg = STATUS_LABEL[inv.status] ?? STATUS_LABEL.drafted;
            const isYes = inv.status === "yes";
            const isAlt = inv.status === "proposed_other";
            return (
              <View key={inv.id}>
                <View style={styles.inviteeRow}>
                  <MonogramTile name={inv.contact.name} active={isYes} />
                  <View style={styles.inviteeInfo}>
                    <PT preset="serifBody" style={styles.inviteeName}>
                      {inv.contact.name.toLowerCase()}
                    </PT>
                    <PT preset="meta" color={colors.stone}>
                      {inv.contact.tier === "inner_5"
                        ? "INNER 5"
                        : inv.contact.tier === "sympathy_15"
                          ? "SYMPATHY 15"
                          : "AFFINITY 50"}
                    </PT>
                  </View>
                  <PT
                    preset="tag"
                    color={isYes ? colors.terracotta : isAlt ? colors.terracotta : colors.stone}
                  >
                    {cfg.emoji} {cfg.label}
                  </PT>
                </View>
                <HairlineDivider soft />
              </View>
            );
          })}

          {/* Conflict resolver */}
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
                  const payload: { scheduledAt?: string; status: "confirmed" } = { status: "confirmed" };
                  if (!isNaN(parsed.getTime())) payload.scheduledAt = parsed.toISOString();
                  await updateHang(parseInt(id), payload);
                  await Promise.all(
                    pendingAlternates.map((p) => updateInvitation(p.id, { status: "yes" })),
                  );
                  queryClient.invalidateQueries({ queryKey: ["hang", id] });
                } catch {
                  Alert.alert("Error", "Could not lock time.");
                }
              }}
              isPending={acceptAlternateMutation.isPending}
            />
          )}

          {/* Invites */}
          {invitations.length > 0 && (
            <>
              <View style={[styles.section, { marginTop: 24 }]}>
                <View style={styles.sectionHeader}>
                  <PT preset="eyebrow" color={colors.stone}>
                    Invites
                  </PT>
                  {!invitations.some((i) => !!i.messageText) && (
                    <TouchableOpacity onPress={handleGenerateInvites} disabled={generatingInvites}>
                      <PT preset="cta" color={colors.terracotta}>
                        {generatingInvites ? "drafting…" : "↑ draft with Claude  →"}
                      </PT>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              {invitations.map((inv) => {
                const data: InviteCardData = {
                  invitationId: inv.id,
                  contactId: inv.contactId,
                  contactName: inv.contact.name,
                  messageText: localMessages[inv.id] ?? inv.messageText ?? "",
                  rsvpToken: inv.rsvpToken ?? undefined,
                  tier: inv.contact.tier,
                  phone: inv.contact.phone,
                  channel: inv.channel ?? undefined,
                };
                if (!data.messageText) return null;
                const isSent = ["sent", "yes", "no", "maybe"].includes(inv.status);
                return (
                  <InviteCard
                    key={inv.id}
                    invite={data}
                    isSent={isSent}
                    isEditing={editingId === inv.id}
                    onMessageChange={handleMessageChange}
                    onEditToggle={(invId) => {
                      if (editingId === invId) handleSaveEdit(invId);
                      else setEditingId(invId);
                    }}
                    onSend={(invite) => handlePickChannel(invite, inv.contact.email ?? undefined)}
                  />
                );
              })}
            </>
          )}

          {/* Footer actions */}
          {!isCompleted && (
            <View style={styles.footerActions}>
              <TouchableOpacity onPress={handleDownloadIcs} testID="download-ics-btn" style={styles.footerBtn}>
                <PT preset="cta" color={colors.terracotta}>
                  add to calendar  →
                </PT>
              </TouchableOpacity>
              <HairlineDivider soft />
              <TouchableOpacity onPress={handleCancelHang} testID="cancel-hang-btn" style={styles.footerBtn}>
                <PT preset="cta" color={colors.stone}>
                  cancel hang
                </PT>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </View>
    </>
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
  hero: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 18,
    gap: 4,
  },
  heroTitle: { fontSize: 32, lineHeight: 36, marginVertical: 4 },
  section: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 8,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  inviteeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  inviteeInfo: { flex: 1, gap: 4 },
  inviteeName: { fontSize: 18 },
  footerActions: { marginTop: 24 },
  footerBtn: {
    paddingVertical: 18,
    paddingHorizontal: 20,
    alignItems: "center",
  },
});
