import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Linking,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack, useFocusEffect, type Href } from "expo-router";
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

import { useColors } from "@/hooks/useColors";
import { InviteCard, type InviteCardData } from "@/components/InviteCard";
import { MonogramTile } from "@/components/MonogramTile";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { PrintHeader } from "@/components/PrintHeader";
import { IMessageHandoff } from "@/components/IMessageHandoff";
import { ChannelPickerSheet, type ChannelOption } from "@/components/ChannelPickerSheet";
import { DateTimePickerSheet } from "@/components/DateTimePickerSheet";
import { parseAlternateTime } from "@/utils/parseAlternateTime";
import { pushHangToAppleCalendar, forgetAppleCalendarMapping } from "@/utils/appleCalendar";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";
import {
  getHang,
  generateHangInvites,
  updateInvitationMessage,
  updateInvitation,
  deleteHang,
  cancelHang,
  updateHang,
  getHangIcs,
  resolveConflict,
  listIntegrations,
  sendInvitationViaGmail,
  pushHangToGoogleCalendar,
} from "@workspace/api-client-react";
import { useAppContext } from "@/context/AppContext";

const STATUS_GLYPH: Record<string, { glyph: string; label: string; tone: "ok" | "no" | "pending" | "alt" }> = {
  drafted: { glyph: "⋯", label: "DRAFT", tone: "pending" },
  sent: { glyph: "→", label: "SENT", tone: "pending" },
  yes: { glyph: "◆", label: "IN", tone: "ok" },
  no: { glyph: "◇", label: "NO", tone: "no" },
  maybe: { glyph: "⋯", label: "MAYBE", tone: "pending" },
  proposed_other: { glyph: "↺", label: "ALT", tone: "alt" },
  cancelled: { glyph: "✕", label: "CANCELLED", tone: "no" },
};

type Channel = "sms" | "email" | "whatsapp" | "gmail" | "copy";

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

type ClaudeSuggestsProps = {
  originalTime: string | null;
  placeName: string | null;
  pendingAlternates: Array<{ id: number; contactName: string; proposedAlternate: string | null }>;
  onAcceptAlternate: (invId: number, name: string, alt: string) => void;
  onLockAndConfirm: (chosenTime: string) => void | Promise<void>;
  isPending: boolean;
};

function ClaudeSuggestsCard(props: ClaudeSuggestsProps) {
  const { originalTime, placeName, pendingAlternates, onAcceptAlternate, onLockAndConfirm } = props;
  const colors = useColors();

  const proposalStrings = pendingAlternates
    .map((p) => p.proposedAlternate)
    .filter((p): p is string => !!p && p.trim().length > 0);

  const { data: suggestion, isFetching: loadingSuggestion } = useQuery({
    queryKey: ["resolve-conflict", originalTime ?? "", placeName ?? "", proposalStrings.join("|")],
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
    <View style={[styles.suggestsBlock, { borderColor: colors.terracotta }]} testID="conflict-resolver">
      <Eyebrow color={colors.terracotta}>
        ⚠ {pendingAlternates.length} ALTERNATE{pendingAlternates.length > 1 ? "S" : ""} PROPOSED
      </Eyebrow>
      <View style={{ height: 10 }} />
      <DottedDivider color={colors.terracotta} />

      {pendingAlternates.map((inv) => (
        <View key={inv.id} style={styles.altRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.altName, { color: colors.paper }]}>{inv.contactName}</Text>
            <Text style={[styles.altText, { color: colors.stone }]}>
              {inv.proposedAlternate || "(no specific time provided)"}
            </Text>
          </View>
          {inv.proposedAlternate ? (
            <TouchableOpacity
              style={[styles.acceptBtn, { borderColor: colors.terracotta }]}
              onPress={() => onAcceptAlternate(inv.id, inv.contactName, inv.proposedAlternate!)}
            >
              <Text style={[styles.acceptText, { color: colors.terracotta }]}>ACCEPT</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ))}

      {proposalStrings.length > 0 && (
        <View style={styles.suggestionInner} testID="claude-suggestion">
          <Eyebrow>CLAUDE SUGGESTS</Eyebrow>
          <View style={{ height: 6 }} />
          {loadingSuggestion && !suggestion ? (
            <ActivityIndicator color={colors.terracotta} />
          ) : suggestion?.suggestion ? (
            <>
              <Text style={[styles.suggestionText, { color: colors.paper }]}>{suggestion.suggestion}</Text>
              {suggestion.reasoning ? (
                <Text style={[styles.suggestionReason, { color: colors.stone }]}>{suggestion.reasoning}</Text>
              ) : null}
              <TouchableOpacity
                style={[styles.lockBtn, { borderColor: colors.terracotta }]}
                onPress={handleLock}
                disabled={locking}
                testID="lock-and-confirm-btn"
              >
                {locking ? (
                  <ActivityIndicator size="small" color={colors.terracotta} />
                ) : (
                  <Text style={[styles.lockText, { color: colors.terracotta }]}>LOCK THIS TIME →</Text>
                )}
              </TouchableOpacity>
            </>
          ) : (
            <Text style={[styles.suggestionReason, { color: colors.stone }]}>
              Couldn't generate a suggestion yet.
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

function defaultRescheduleDate(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(19, 0, 0, 0);
  return d;
}

export default function HangDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  useAppContext();
  const [generatingInvites, setGeneratingInvites] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [localMessages, setLocalMessages] = useState<Record<number, string>>({});
  const [handoff, setHandoff] = useState<{ recipient: string; message: string } | null>(null);
  const [picker, setPicker] = useState<{
    invite: InviteCardData;
    email?: string;
    options: ChannelOption[];
  } | null>(null);
  const [datePicker, setDatePicker] = useState<{
    invitationId: number;
    contactName: string;
    alternate: string;
    initialDate: Date;
  } | null>(null);
  const [reschedulePicker, setReschedulePicker] = useState<{
    initialDate: Date;
  } | null>(null);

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
        channel === "whatsapp" ? "sms" : channel === "gmail" ? "email" : channel;
      return updateInvitation(invId, { status: "sent", channel: stored });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["hang", id] }),
  });

  // Used to gate the Gmail / Google Calendar / Apple Calendar actions.
  // Cached briefly so we don't hammer the API on every render, but we
  // refetch on screen focus so a connection made in /integrations and
  // returning here doesn't leave a stale "not connected" gate.
  const { data: integrations, refetch: refetchIntegrations } = useQuery({
    queryKey: ["integrations"],
    queryFn: () => listIntegrations(),
    staleTime: 30_000,
  });
  useFocusEffect(
    useCallback(() => {
      void refetchIntegrations();
    }, [refetchIntegrations]),
  );
  const gmailConnected =
    integrations?.find((i) => i.id === "google-gmail")?.connected ?? false;
  const gcalConnected =
    integrations?.find((i) => i.id === "google-calendar")?.connected ?? false;
  const appleCalConnected =
    integrations?.find((i) => i.id === "calendar")?.connected ?? false;
  const [pushingApple, setPushingApple] = useState(false);

  const handlePushApple = useCallback(async () => {
    if (!hang) return;
    if (!appleCalConnected) {
      Alert.alert(
        "Apple Calendar not connected",
        "Connect Apple Calendar in Set → Integrations first.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Connect", onPress: () => router.push("/integrations" as Href) },
        ],
      );
      return;
    }
    setPushingApple(true);
    try {
      const result = await pushHangToAppleCalendar({
        id: hang.id,
        placeName: hang.placeName ?? null,
        placeAddress: hang.placeAddress ?? null,
        scheduledAt: hang.scheduledAt ?? null,
        durationMinutes: hang.durationMinutes ?? null,
        vibe: hang.vibe ?? null,
        recapNote: hang.recapNote ?? null,
      });
      switch (result.kind) {
        case "ok":
          Alert.alert(
            result.updated ? "Updated in Calendar" : "Added to Calendar",
            result.updated
              ? "The event in your iPhone Calendar has been updated."
              : "The hang is now on your iPhone Calendar.",
          );
          break;
        case "no_scheduled_at":
          Alert.alert("No time set", "Schedule the hang first.");
          break;
        case "permission_denied":
          Alert.alert(
            "Calendar permission needed",
            "Allow calendar access in your iPhone settings, then try again.",
          );
          break;
        case "no_writable_calendar":
          Alert.alert(
            "No writable calendar",
            "Your device doesn't have a calendar we can write to.",
          );
          break;
        case "unsupported_platform":
          Alert.alert(
            "Use the Google Calendar push",
            "Apple Calendar only works on iOS. On web, use → G·CAL or download the .ics.",
          );
          break;
        case "error":
          Alert.alert("Could not add to Calendar", result.message);
          break;
      }
    } finally {
      setPushingApple(false);
    }
  }, [appleCalConnected, hang, router]);

  const sendViaGmailMutation = useMutation({
    mutationFn: (invId: number) => sendInvitationViaGmail(invId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["hang", id] }),
  });

  const pushToGcalMutation = useMutation({
    mutationFn: () => pushHangToGoogleCalendar(parseInt(id)),
    onSuccess: (data) => {
      Alert.alert(
        "Added to Google Calendar",
        data.eventUrl ? "Opening the event…" : "Event created.",
        data.eventUrl
          ? [
              { text: "OK" },
              { text: "Open", onPress: () => Linking.openURL(data.eventUrl) },
            ]
          : undefined,
      );
    },
    onError: (err: Error) => {
      if (err.message.includes("not connected")) {
        Alert.alert(
          "Google Calendar not connected",
          "Connect your Google account in Set → Integrations first.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Connect", onPress: () => router.push("/integrations" as Href) },
          ],
        );
      } else {
        Alert.alert("Could not push to Google Calendar", err.message);
      }
    },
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
      setDatePicker(null);
      Alert.alert("Time updated", "The hang has been rescheduled.");
    },
    onError: (err: Error) => {
      if (err.message === "UNPARSEABLE_DATE") {
        Alert.alert("Need a clearer time", "We couldn't read that proposed time. Please reschedule manually.");
      } else {
        Alert.alert("Error", "Could not reschedule the hang.");
      }
    },
  });

  const rescheduleHangMutation = useMutation({
    mutationFn: (scheduledAt: string) =>
      updateHang(parseInt(id), { scheduledAt }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["hang", id] });
      await queryClient.invalidateQueries({ queryKey: ["hangs"] });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setReschedulePicker(null);
      Alert.alert("Time updated", "The hang has been rescheduled.");
    },
    onError: () => Alert.alert("Error", "Could not update the time. Try again."),
  });

  const handleOpenReschedule = useCallback(() => {
    if (!hang) return;
    let initial: Date;
    if (hang.scheduledAt) {
      const parsed = new Date(hang.scheduledAt);
      initial = isNaN(parsed.getTime()) ? defaultRescheduleDate() : parsed;
    } else {
      initial = defaultRescheduleDate();
    }
    setReschedulePicker({ initialDate: initial });
  }, [hang]);

  const deleteHangMutation = useMutation({
    mutationFn: () => deleteHang(parseInt(id)),
    onSuccess: () => {
      // Drop our local Apple Calendar event mapping so a future hang at the
      // same id (unlikely but possible) doesn't try to patch a stale event.
      void forgetAppleCalendarMapping(parseInt(id));
      queryClient.invalidateQueries({ queryKey: ["hangs"] });
      router.back();
    },
    onError: () => Alert.alert("Error", "Could not delete hang."),
  });

  // Soft-cancel: flips status to "cancelled" and surfaces the Recover screen
  // so the user has a no-fault path forward instead of just deleting the row
  // and pretending the plan never existed.
  const cancelHangMutation = useMutation({
    mutationFn: (cancelledBy: "host" | "attendee") =>
      cancelHang(parseInt(id), { cancelledBy }),
    onSuccess: () => {
      void forgetAppleCalendarMapping(parseInt(id));
      queryClient.invalidateQueries({ queryKey: ["hangs"] });
      queryClient.invalidateQueries({ queryKey: ["hang", id] });
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      router.replace(`/hang/${id}/recover` as Href);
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
      if (channel === "gmail") {
        if (!gmailConnected) {
          Alert.alert(
            "Gmail not connected",
            "Connect your Google account in Set → Integrations first.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Connect", onPress: () => router.push("/integrations" as Href) },
            ],
          );
          return;
        }
        try {
          const result = await sendViaGmailMutation.mutateAsync(invite.invitationId);
          Alert.alert("Sent via Gmail", `Delivered to ${result.sentTo}.`);
        } catch (err) {
          Alert.alert(
            "Could not send via Gmail",
            err instanceof Error ? err.message : "Try again.",
          );
        }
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
    [gmailConnected, markSentMutation, router, sendViaGmailMutation],
  );

  const handlePickChannel = useCallback(
    (invite: InviteCardData, email?: string) => {
      const options: ChannelOption[] = [];
      if (invite.phone) {
        options.push({
          key: "sms",
          label: "iMessage / SMS",
          hint: "TEXT MESSAGE",
          glyph: "✉",
        });
        options.push({
          key: "whatsapp",
          label: "WhatsApp",
          hint: "OPENS WHATSAPP",
          glyph: "◐",
        });
      }
      if (email) {
        options.push({
          key: "email",
          label: "Email",
          hint: "OPENS MAIL APP",
          glyph: "@",
        });
        // Surfaced even when not yet connected — tapping it explains how to
        // hook up Gmail. Hides the option entirely when there's no email
        // address to send to (covered by the outer `if (email)` guard).
        options.push({
          key: "gmail",
          label: gmailConnected ? "Send via Gmail" : "Connect Gmail…",
          hint: gmailConnected ? "FROM YOUR GMAIL" : "GO TO INTEGRATIONS",
          glyph: "G",
        });
      }
      options.push({
        key: "copy",
        label: "Copy message",
        hint: "PASTE ANYWHERE",
        glyph: "❐",
      });

      setPicker({ invite, email, options });
    },
    [gmailConnected],
  );

  const handlePickerChoice = useCallback(
    (key: Channel) => {
      if (!picker) return;
      const { invite, email } = picker;
      setPicker(null);

      // On native, when sending via SMS to a contact with a phone, show the
      // iMessage handoff preview briefly before launching the SMS app.
      if (key === "sms" && invite.phone && Platform.OS !== "web") {
        setHandoff({ recipient: invite.contactName, message: invite.messageText });
        setTimeout(() => {
          setHandoff(null);
          sendViaChannel(invite, "sms");
        }, 1300);
        return;
      }

      sendViaChannel(invite, key, key === "email" ? email : undefined);
    },
    [picker, sendViaChannel],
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
    if (hang?.status === "cancelled") {
      router.push(`/hang/${id}/recover` as Href);
      return;
    }
    Alert.alert(
      "Cancel hang?",
      "We'll mark it cancelled and walk you through a no-fault rebook. The plan stays in your history — drift won't grow because of this.",
      [
        { text: "Keep it", style: "cancel" },
        {
          text: "I had to bail",
          onPress: () => cancelHangMutation.mutate("host"),
        },
        {
          text: "They couldn't make it",
          onPress: () => cancelHangMutation.mutate("attendee"),
        },
      ],
    );
  };

  const handleAcceptAlternate = (invitationId: number, contactName: string, alternate: string) => {
    const initialDate = parseAlternateTime(alternate);
    setDatePicker({ invitationId, contactName, alternate, initialDate });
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
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  const invitations = hang.invitations ?? [];
  const hasMessages = invitations.some((i) => !!i.messageText);
  const pendingAlternates = invitations.filter((i) => i.status === "proposed_other");
  const isCompleted = hang.status === "completed";
  const isConfirmed = hang.status === "confirmed";
  const isCancelled = hang.status === "cancelled";
  // Cancelled hangs must not be recap-able: a recap would set lastHangAt and
  // increment hall hours, which would silently undo the whole "cancellation
  // doesn't count as a recent touch" guarantee. Hide RECAP for cancelled too.
  const canRecap = !isCompleted && !isCancelled;

  const formatDate = (d: string | null | undefined) => {
    if (!d) return "DATE TBD";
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
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () =>
            canRecap ? (
              <TouchableOpacity onPress={() => router.push(`/hang/${id}/recap`)}>
                <Text style={{ color: colors.terracotta, fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 }}>
                  RECAP →
                </Text>
              </TouchableOpacity>
            ) : isCancelled ? (
              <TouchableOpacity
                onPress={() => router.push(`/hang/${id}/recover` as Href)}
                testID="header-recover-btn"
              >
                <Text style={{ color: colors.terracotta, fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 }}>
                  RECOVER →
                </Text>
              </TouchableOpacity>
            ) : null,
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.ink }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
        showsVerticalScrollIndicator={false}
      >
        <PrintHeader
          title={hang.placeName || "Place TBD"}
          eyebrow={(hang.status || "draft").toUpperCase()}
          meta={`${formatDate(hang.scheduledAt ?? undefined)} · ${hang.durationMinutes || 90}m · ${(hang.vibe ?? "chill").replace("_", " ")}`}
        />

        {!isCompleted && (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.smallBtn, { borderColor: colors.ink2 }]}
              onPress={handleDownloadIcs}
              testID="download-ics-btn"
            >
              <Text style={[styles.smallBtnText, { color: colors.paper }]}>+ CALENDAR</Text>
            </TouchableOpacity>
            {hang.scheduledAt && Platform.OS === "ios" ? (
              <TouchableOpacity
                style={[styles.smallBtn, { borderColor: colors.ink2 }]}
                onPress={handlePushApple}
                disabled={pushingApple}
                testID="push-apple-cal-btn"
              >
                <Text style={[styles.smallBtnText, { color: colors.paper }]}>
                  {pushingApple ? "ADDING…" : "→ A·CAL"}
                </Text>
              </TouchableOpacity>
            ) : null}
            {hang.scheduledAt ? (
              <TouchableOpacity
                style={[styles.smallBtn, { borderColor: colors.ink2 }]}
                onPress={() => {
                  if (!gcalConnected) {
                    Alert.alert(
                      "Google Calendar not connected",
                      "Connect your Google account in Set → Integrations first.",
                      [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Connect",
                          onPress: () => router.push("/integrations" as Href),
                        },
                      ],
                    );
                    return;
                  }
                  pushToGcalMutation.mutate();
                }}
                disabled={pushToGcalMutation.isPending}
                testID="push-gcal-btn"
              >
                <Text style={[styles.smallBtnText, { color: colors.paper }]}>
                  {pushToGcalMutation.isPending ? "PUSHING…" : "→ G·CAL"}
                </Text>
              </TouchableOpacity>
            ) : null}
            {!isCancelled ? (
              <TouchableOpacity
                style={[styles.smallBtn, { borderColor: colors.ink2 }]}
                onPress={handleOpenReschedule}
                testID={hang.scheduledAt ? "reschedule-hang-btn" : "set-date-hang-btn"}
              >
                <Text style={[styles.smallBtnText, { color: colors.paper }]}>
                  {hang.scheduledAt ? "↻ RESCHEDULE" : "◷ SET DATE"}
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.smallBtn, { borderColor: colors.terracotta }]}
              onPress={handleCancelHang}
              testID="cancel-hang-btn"
            >
              <Text style={[styles.smallBtnText, { color: colors.terracotta }]}>
                {hang.status === "cancelled" ? "↺ RECOVER" : "✕ CANCEL"}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {hang.status === "cancelled" && (
          <View
            style={{
              marginHorizontal: 22,
              marginTop: 10,
              paddingVertical: 14,
              paddingHorizontal: 14,
              borderWidth: 1,
              borderColor: colors.terracotta,
            }}
            testID="cancel-banner"
          >
            <Text
              style={{
                fontSize: 10,
                fontFamily: INTER_SB,
                letterSpacing: 1.4,
                color: colors.terracotta,
              }}
            >
              CANCELLED · {hang.cancelledBy === "host" ? "YOU BAILED" : "THEY COULDN'T MAKE IT"}
            </Text>
            <Text
              style={{
                fontSize: 14,
                fontFamily: SERIF,
                fontStyle: "italic",
                color: colors.paper,
                marginTop: 6,
                lineHeight: 19,
              }}
            >
              No fault, no aggravated drift. Tap Recover for a no-apology rebook draft, a
              reschedule, or a softer ritual to keep momentum.
            </Text>
            <TouchableOpacity
              onPress={() => router.push(`/hang/${id}/recover` as Href)}
              style={{
                marginTop: 12,
                alignSelf: "flex-start",
                borderWidth: 1,
                borderColor: colors.terracotta,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
              testID="open-recover-btn"
            >
              <Text
                style={{
                  fontSize: 11,
                  fontFamily: INTER_SB,
                  letterSpacing: 1.6,
                  color: colors.terracotta,
                }}
              >
                ↺ OPEN RECOVER
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {invitations.length > 0 && (
          <View style={styles.rsvpSection}>
            <View style={{ paddingHorizontal: 22 }}>
              <Eyebrow>RSVP</Eyebrow>
              <View style={{ height: 8 }} />
              <HairlineDivider />
            </View>
            {invitations.map((inv, idx) => {
              const cfg = STATUS_GLYPH[inv.status] ?? STATUS_GLYPH.drafted;
              const tint =
                cfg.tone === "ok"
                  ? colors.paper
                  : cfg.tone === "alt"
                    ? colors.terracotta
                    : cfg.tone === "no"
                      ? colors.stone
                      : colors.stone;
              const isOpen = cfg.tone === "pending" || cfg.tone === "alt";
              return (
                <React.Fragment key={inv.id}>
                  <View style={styles.rsvpRow}>
                    <Text style={[styles.rsvpGlyph, { color: tint }]}>{cfg.glyph}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rsvpName, { color: colors.paper }]}>{inv.contact.name}</Text>
                      <Text style={[styles.rsvpStatusLine, { color: colors.stone }]}>{cfg.label}</Text>
                    </View>
                  </View>
                  {isOpen ? <DottedDivider /> : <HairlineDivider />}
                </React.Fragment>
              );
            })}
          </View>
        )}

        {pendingAlternates.length > 0 && (
          <View style={{ paddingHorizontal: 22, paddingTop: 18 }}>
            <ClaudeSuggestsCard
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
                  await queryClient.invalidateQueries({ queryKey: ["hang", id] });
                  Alert.alert("Locked in", "Hang confirmed and crew updated.");
                } catch {
                  Alert.alert("Error", "Could not lock in this time.");
                }
              }}
              isPending={acceptAlternateMutation.isPending}
            />
          </View>
        )}

        {isConfirmed && pendingAlternates.length === 0 && (
          <View style={[styles.confirmedBanner, { borderColor: colors.terracotta }]}>
            <Text style={[styles.confirmedText, { color: colors.terracotta }]}>◆ HANG CONFIRMED</Text>
          </View>
        )}

        <View style={styles.invitesSection}>
          <View style={styles.invitesHeader}>
            <Eyebrow>INVITES ({invitations.length})</Eyebrow>
            <TouchableOpacity
              style={[styles.regenBtn, { borderColor: colors.terracotta }]}
              onPress={handleGenerateInvites}
              disabled={generatingInvites}
            >
              {generatingInvites ? (
                <ActivityIndicator size="small" color={colors.terracotta} />
              ) : (
                <Text style={[styles.regenText, { color: colors.terracotta }]}>
                  ⚡ {hasMessages ? "REGENERATE" : "GENERATE"}
                </Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={{ height: 8 }} />
          <HairlineDivider />
          <View style={{ height: 14 }} />

          {invitations.map((inv) => {
            const isEditing = editingId === inv.id;
            const message = localMessages[inv.id] ?? inv.messageText ?? "";
            const email = inv.contact.email ?? undefined;
            return (
              <View key={inv.id} style={{ marginBottom: 14 }}>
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
                          style={[styles.editBtn, { borderColor: colors.terracotta }]}
                        >
                          <Text style={[styles.editBtnText, { color: colors.terracotta }]}>SAVE</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => setEditingId(null)}
                          style={[styles.editBtn, { borderColor: colors.ink2 }]}
                        >
                          <Text style={[styles.editBtnText, { color: colors.stone }]}>CANCEL</Text>
                        </TouchableOpacity>
                      </>
                    ) : (
                      <TouchableOpacity onPress={() => setEditingId(inv.id)}>
                        <Text style={[styles.editBtnText, { color: colors.stone }]}>EDIT MESSAGE</Text>
                      </TouchableOpacity>
                    )}
                    {["yes", "no", "maybe", "proposed_other"].includes(inv.status) ? (
                      <TouchableOpacity
                        onPress={() => router.push(`/hang/${id}/reply/${inv.contactId}` as Href)}
                        style={{ marginLeft: "auto" }}
                      >
                        <Text style={[styles.editBtnText, { color: colors.terracotta }]}>VIEW REPLY →</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </ScrollView>

      <IMessageHandoff
        visible={!!handoff}
        recipient={handoff?.recipient}
        message={handoff?.message}
        onClose={() => setHandoff(null)}
      />

      <ChannelPickerSheet
        visible={!!picker}
        recipient={picker?.invite.contactName}
        options={picker?.options ?? []}
        onPick={handlePickerChoice}
        onClose={() => setPicker(null)}
      />

      <DateTimePickerSheet
        visible={!!datePicker}
        initialDate={datePicker?.initialDate ?? new Date()}
        hint={datePicker?.alternate}
        recipient={datePicker?.contactName}
        isPending={acceptAlternateMutation.isPending}
        onClose={() => setDatePicker(null)}
        onConfirm={(iso) => {
          if (!datePicker) return;
          acceptAlternateMutation.mutate({ invId: datePicker.invitationId, scheduledAt: iso });
        }}
      />

      <DateTimePickerSheet
        visible={!!reschedulePicker}
        initialDate={reschedulePicker?.initialDate ?? defaultRescheduleDate()}
        isPending={rescheduleHangMutation.isPending}
        onClose={() => setReschedulePicker(null)}
        onConfirm={(iso) => {
          rescheduleHangMutation.mutate(iso);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 22,
    paddingTop: 16,
  },
  smallBtn: { flex: 1, paddingVertical: 10, borderWidth: 1, alignItems: "center" },
  smallBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  rsvpSection: { paddingTop: 22 },
  rsvpRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  rsvpGlyph: { fontSize: 18, fontFamily: SERIF, width: 22 },
  rsvpName: { fontSize: 16, fontFamily: SERIF, letterSpacing: -0.2 },
  rsvpStatusLine: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 2 },
  suggestsBlock: {
    borderWidth: 1,
    padding: 16,
  },
  altRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 12,
  },
  altName: { fontSize: 14, fontFamily: SERIF, letterSpacing: -0.2 },
  altText: { fontSize: 12, fontFamily: SERIF, fontStyle: "italic", marginTop: 2 },
  acceptBtn: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  acceptText: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
  suggestionInner: { marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#3a3d4a" },
  suggestionText: { fontSize: 18, fontFamily: SERIF, letterSpacing: -0.2 },
  suggestionReason: { fontSize: 12, fontFamily: SERIF, fontStyle: "italic", lineHeight: 18, marginTop: 4 },
  lockBtn: { marginTop: 12, paddingVertical: 11, alignItems: "center", borderWidth: 1 },
  lockText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  confirmedBanner: {
    marginHorizontal: 22,
    marginTop: 18,
    padding: 14,
    borderWidth: 1,
    alignItems: "center",
  },
  confirmedText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  invitesSection: { paddingHorizontal: 22, paddingTop: 26 },
  invitesHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  regenBtn: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  regenText: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
  editRow: { flexDirection: "row", gap: 10, paddingTop: 8, paddingLeft: 4 },
  editBtn: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
  editBtnText: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4 },
});
